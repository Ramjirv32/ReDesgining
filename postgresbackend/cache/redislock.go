package cache

import (
	"context"
	"fmt"
	"time"

	"github.com/redis/go-redis/v9"
)

const (
	// SlotLockTTL is how long a slot lock is held in Redis before auto-expiry.
	// 10 minutes — matches the reservation window.
	SlotLockTTL = 10 * time.Minute
)

// slotRedisKey returns a namespaced Redis key for a booking slot lock.
// Format: "slot_lock:<type>:<referenceID>:<date>:<slot>[:<courtName>]"
// redisKeyPrefix is a global namespace for all application keys in Redis.
const redisKeyPrefix = "tt"

func slotRedisKey(lockType, referenceID, date, slot, courtName string) string {
	// All keys are prefixed to avoid collisions with other apps.
	if courtName != "" {
		return fmt.Sprintf("%s:slot_lock:%s:%s:%s:%s:%s", redisKeyPrefix, lockType, referenceID, date, slot, courtName)
	}
	return fmt.Sprintf("%s:slot_lock:%s:%s:%s:%s", redisKeyPrefix, lockType, referenceID, date, slot)
}

// userLockSetKey returns the Redis key for tracking all slot locks owned by a user session.
// Format: "user_locks:<lockKey>:<type>"
func userLockSetKey(lockKey, lockType string) string {
	// Prefix the set key as well.
	return fmt.Sprintf("%s:user_locks:%s:%s", redisKeyPrefix, lockKey, lockType)
}

// AcquireSlotLock atomically acquires a Redis-based slot lock using SET NX (atomic)
// and enforces max active slot locks per user using a sorted set (ZSET).
func AcquireSlotLock(ctx context.Context, lockType, referenceID, date, slot, courtName, lockKey string, maxLocks int64) (bool, error) {
	if !isRedisConnected || redisClient == nil {
		return false, fmt.Errorf("redis unavailable")
	}

	key := slotRedisKey(lockType, referenceID, date, slot, courtName)

	// SET key lockKey NX PX ttl — atomic: only sets if key does NOT exist
	ok, err := redisClient.SetNX(ctx, key, lockKey, SlotLockTTL).Result()
	if err != nil {
		return false, fmt.Errorf("redis SetNX error: %w", err)
	}

	if !ok {
		// Key already exists — check if it belongs to the SAME user (idempotent re-lock)
		existing, err := redisClient.Get(ctx, key).Result()
		if err != nil {
			return false, fmt.Errorf("redis GET error: %w", err)
		}
		if existing != lockKey {
			// Different user holds this lock — slot is taken
			return false, nil
		}
		// Same user re-locking: refresh TTL
		_ = redisClient.Expire(ctx, key, SlotLockTTL).Err()
	}

	// Enforce limits for this user (lockKey) using a ZSET sorted by creation time
	setKey := userLockSetKey(lockKey, lockType)
	nowNano := float64(time.Now().UnixNano())

	// Prune expired entries from the user's tracking ZSET before checking capacity
	cutoffNano := nowNano - float64(SlotLockTTL.Nanoseconds())
	_ = redisClient.ZRemRangeByScore(ctx, setKey, "-inf", fmt.Sprintf("%f", cutoffNano)).Err()

	// Add/update key in the user's tracking ZSET
	_ = redisClient.ZAdd(ctx, setKey, redis.Z{Score: nowNano, Member: key}).Err()
	_ = redisClient.Expire(ctx, setKey, SlotLockTTL).Err()

	// Enforce capacity: if they have exceeded maxLocks, remove the oldest lock(s)
	count, err := redisClient.ZCard(ctx, setKey).Result()
	if err == nil && count > maxLocks {
		// Get oldest members to evict (from index 0 to count - maxLocks - 1)
		oldestKeys, err := redisClient.ZRange(ctx, setKey, 0, count-maxLocks-1).Result()
		if err == nil && len(oldestKeys) > 0 {
			for _, oldKey := range oldestKeys {
				existingVal, err := redisClient.Get(ctx, oldKey).Result()
				if err == nil && existingVal == lockKey {
					_ = redisClient.Del(ctx, oldKey).Err()
				}
			}
			// Convert oldestKeys slice to interface slice for ZRem
			members := make([]interface{}, len(oldestKeys))
			for i, v := range oldestKeys {
				members[i] = v
			}
			_ = redisClient.ZRem(ctx, setKey, members...).Err()
		}
	}

	return true, nil
}

// ReleaseSlotLock releases a Redis slot lock ONLY if this lockKey owns it.
func ReleaseSlotLock(ctx context.Context, lockType, referenceID, date, slot, courtName, lockKey string) error {
	if !isRedisConnected || redisClient == nil {
		return nil
	}

	key := slotRedisKey(lockType, referenceID, date, slot, courtName)

	existing, err := redisClient.Get(ctx, key).Result()
	if err != nil {
		return nil // already expired or doesn't exist
	}
	if existing != lockKey {
		return nil // someone else owns it
	}

	_ = redisClient.Del(ctx, key).Err()

	// Remove from user's tracking set
	setKey := userLockSetKey(lockKey, lockType)
	_ = redisClient.ZRem(ctx, setKey, key).Err()

	return nil
}

// ReleaseAllUserSlotLocks releases all Redis slot locks held by a lockKey + type.
func ReleaseAllUserSlotLocks(ctx context.Context, lockKey, lockType string) error {
	if !isRedisConnected || redisClient == nil {
		return nil
	}

	setKey := userLockSetKey(lockKey, lockType)
	keys, err := redisClient.ZRange(ctx, setKey, 0, -1).Result()
	if err != nil {
		return nil
	}

	for _, key := range keys {
		existing, err := redisClient.Get(ctx, key).Result()
		if err == nil && existing == lockKey {
			_ = redisClient.Del(ctx, key).Err()
		}
	}

	_ = redisClient.Del(ctx, setKey).Err()
	return nil
}

// GetUserActiveLockKeys returns the list of active lock keys held by a user.
func GetUserActiveLockKeys(ctx context.Context, lockKey, lockType string) ([]string, error) {
	if !isRedisConnected || redisClient == nil {
		return nil, fmt.Errorf("redis unavailable")
	}

	setKey := userLockSetKey(lockKey, lockType)
	return redisClient.ZRange(ctx, setKey, 0, -1).Result()
}

// IsRedisAvailable reports whether the Redis connection is alive.
func IsRedisAvailable() bool {
	return isRedisConnected && redisClient != nil
}
