package cache

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"path"
	"strings"
	"sync"
	"time"

	"github.com/redis/go-redis/v9"
)

type item struct {
	value      interface{}
	expiration int64
}

type TTLCache struct {
	items      map[string]item
	accessTime map[string]int64 // For LRU tracking
	mu         sync.RWMutex
	maxItems   int
}

var GlobalCache = NewTTLCache(1000)

func NewTTLCache(maxItems int) *TTLCache {
	cache := &TTLCache{
		items:      make(map[string]item),
		accessTime: make(map[string]int64),
		maxItems:   maxItems,
	}

	// Cleanup goroutine - removes expired items every 60 seconds
	go func() {
		ticker := time.NewTicker(1 * time.Minute)
		defer ticker.Stop()
		for range ticker.C {
			cache.cleanupExpiredItems()
		}
	}()
	return cache
}

// cleanupExpiredItems removes expired items from in-memory cache
func (c *TTLCache) cleanupExpiredItems() {
	c.mu.Lock()
	defer c.mu.Unlock()
	now := time.Now().UnixNano()
	for k, v := range c.items {
		if v.expiration > 0 && now > v.expiration {
			delete(c.items, k)
			delete(c.accessTime, k)
		}
	}
}

// evictLRU removes the least recently used item from cache
func (c *TTLCache) evictLRU() {
	var oldestKey string
	var oldestTime int64 = math.MaxInt64

	for k := range c.items {
		if accessTime, exists := c.accessTime[k]; exists && accessTime < oldestTime {
			oldestTime = accessTime
			oldestKey = k
		}
	}

	if oldestKey != "" {
		delete(c.items, oldestKey)
		delete(c.accessTime, oldestKey)
	}
}

func (c *TTLCache) Set(key string, value interface{}, ttl time.Duration) {
	if isRedisConnected {
		ctx, cancel := context.WithTimeout(context.Background(), redisTimeout)
		defer cancel()

		jsonBytes, err := json.Marshal(value)
		if err == nil {
			redisKey := fmt.Sprintf("%s:%s", redisKeyPrefix, key)
			err = redisClient.Set(ctx, redisKey, string(jsonBytes), ttl).Err()
			if err == nil {
				return // Successfully set in Redis
			}
			fmt.Printf("Redis Set error for key %s: %v. Falling back to memory cache.\n", key, err)
			isRedisConnected = false // Mark as disconnected on error
		} else {
			fmt.Printf("Failed to marshal cache value for key %s: %v\n", key, err)
		}
	}

	// In-memory fallback
	var expiration int64
	if ttl > 0 {
		expiration = time.Now().Add(ttl).UnixNano()
	}

	c.mu.Lock()
	defer c.mu.Unlock()

	// Evict LRU item if cache is at capacity
	if c.maxItems > 0 && len(c.items) >= c.maxItems {
		c.evictLRU()
	}

	c.items[key] = item{
		value:      value,
		expiration: expiration,
	}
	// Update access time for LRU tracking
	c.accessTime[key] = time.Now().UnixNano()
}

func (c *TTLCache) Get(key string) (interface{}, bool) {
	if isRedisConnected {
		ctx, cancel := context.WithTimeout(context.Background(), redisTimeout)
		defer cancel()

		redisKey := fmt.Sprintf("%s:%s", redisKeyPrefix, key)
		valStr, err := redisClient.Get(ctx, redisKey).Result()
		if err == nil {
			decoded, decodeErr := deserializeByKey(key, []byte(valStr))
			if decodeErr == nil {
				return decoded, true
			}
			fmt.Printf("Redis cache hit but deserialization failed for key %s: %v\n", key, decodeErr)
		} else if err != redis.Nil {
			fmt.Printf("Redis Get error for key %s: %v. Falling back to memory cache.\n", key, err)
			isRedisConnected = false // Mark as disconnected on error
		}
	}

	// In-memory fallback with LRU tracking
	c.mu.Lock()
	defer c.mu.Unlock()

	it, ok := c.items[key]
	if !ok {
		return nil, false
	}
	if it.expiration > 0 && time.Now().UnixNano() > it.expiration {
		// Item expired, clean it up
		delete(c.items, key)
		delete(c.accessTime, key)
		return nil, false
	}
	// Update access time for LRU tracking
	c.accessTime[key] = time.Now().UnixNano()
	return it.value, true
}

func (c *TTLCache) Delete(key string) {
	if isRedisConnected {
		ctx, cancel := context.WithTimeout(context.Background(), redisTimeout)
		defer cancel()
		redisKey := fmt.Sprintf("%s:%s", redisKeyPrefix, key)
		if err := redisClient.Del(ctx, redisKey).Err(); err != nil {
			fmt.Printf("Redis Delete error for key %s: %v\n", key, err)
		}
	}

	c.mu.Lock()
	defer c.mu.Unlock()
	delete(c.items, key)
	delete(c.accessTime, key)
}

func (c *TTLCache) DeletePattern(pattern string) {
	if isRedisConnected {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()

		redisPattern := fmt.Sprintf("%s:%s", redisKeyPrefix, pattern)
		keys, scanErr := ScanKeys(ctx, redisPattern)
		if scanErr != nil {
			fmt.Printf("Redis Scan error for pattern %s: %v\n", pattern, scanErr)
		} else if len(keys) > 0 {
			if err := redisClient.Del(ctx, keys...).Err(); err != nil {
				fmt.Printf("Redis Del error for scanned keys: %v\n", err)
			}
		}
	}

	c.mu.Lock()
	defer c.mu.Unlock()

	for key := range c.items {
		if matchesPattern(key, pattern) {
			delete(c.items, key)
			delete(c.accessTime, key)
		}
	}
}

func (c *TTLCache) DeleteByPrefix(prefix string) {
	if isRedisConnected {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()

		redisPattern := fmt.Sprintf("%s:%s*", redisKeyPrefix, prefix)
		keys, scanErr := ScanKeys(ctx, redisPattern)
		if scanErr != nil {
			fmt.Printf("Redis Scan error for prefix %s: %v\n", prefix, scanErr)
		} else if len(keys) > 0 {
			if err := redisClient.Del(ctx, keys...).Err(); err != nil {
				fmt.Printf("Redis Del error for scanned keys: %v\n", err)
			}
		}
	}

	c.mu.Lock()
	defer c.mu.Unlock()

	for key := range c.items {
		if len(key) >= len(prefix) && key[:len(prefix)] == prefix {
			delete(c.items, key)
			delete(c.accessTime, key)
		}
	}
}

func (c *TTLCache) Clear() {
	if isRedisConnected {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := redisClient.FlushDB(ctx).Err(); err != nil {
			fmt.Printf("Redis FlushDB error: %v\n", err)
		}
	}

	c.mu.Lock()
	defer c.mu.Unlock()
	c.items = make(map[string]item)
	c.accessTime = make(map[string]int64)
}

func (c *TTLCache) Stats() map[string]interface{} {
	c.mu.RLock()
	defer c.mu.RUnlock()

	expired := 0
	now := time.Now().UnixNano()
	for _, v := range c.items {
		if v.expiration > 0 && now > v.expiration {
			expired++
		}
	}

	stats := map[string]interface{}{
		"total_items":     len(c.items),
		"expired_items":   expired,
		"active_items":    len(c.items) - expired,
		"max_items":       c.maxItems,
		"timeout_ms":      redisTimeout.Milliseconds(),
		"redis_connected": isRedisConnected,
	}

	if isRedisConnected {
		ctx, cancel := context.WithTimeout(context.Background(), redisTimeout)
		defer cancel()
		info, err := redisClient.Info(ctx, "keyspace").Result()
		if err == nil {
			stats["redis_status"] = "connected"
			stats["redis_info"] = info
		} else {
			stats["redis_status"] = "error"
			stats["redis_error"] = err.Error()
		}
	} else {
		stats["redis_status"] = "disconnected"
	}

	return stats
}

func matchesPattern(key, pattern string) bool {
	if pattern == "*" {
		return true
	}
	if matched, err := path.Match(pattern, key); err == nil && matched {
		return true
	}
	if strings.Contains(pattern, "*") {
		parts := strings.Split(pattern, "*")
		curr := key
		for i, part := range parts {
			if part == "" {
				continue
			}
			idx := strings.Index(curr, part)
			if idx == -1 {
				return false
			}
			if i == 0 && idx != 0 {
				return false
			}
			curr = curr[idx+len(part):]
		}
		if !strings.HasSuffix(pattern, "*") && len(parts) > 0 && parts[len(parts)-1] != "" {
			return strings.HasSuffix(key, parts[len(parts)-1])
		}
		return true
	}
	return len(key) >= len(pattern) && key[:len(pattern)] == pattern
}
