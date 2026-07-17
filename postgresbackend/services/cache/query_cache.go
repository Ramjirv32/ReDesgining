package cache

import (
	"context"
	"encoding/json"
	"fmt"
	"log"
	"time"

	"github.com/redis/go-redis/v9"
	"gorm.io/gorm"
)

// QueryCache provides a caching layer for expensive database queries
type QueryCache struct {
	redis *redis.Client
	ttl   time.Duration
}

// NewQueryCache creates a new query cache instance
func NewQueryCache(redisClient *redis.Client, ttl time.Duration) *QueryCache {
	if ttl == 0 {
		ttl = 10 * time.Second // Default TTL
	}
	return &QueryCache{
		redis: redisClient,
		ttl:   ttl,
	}
}

// CacheKey generates a consistent cache key
func (qc *QueryCache) CacheKey(prefix string, params ...interface{}) string {
	paramStr := fmt.Sprintf("%v", params)
	return fmt.Sprintf("%s:%s", prefix, paramStr)
}

// GetOrFetch retrieves from cache or executes the fetch function
func (qc *QueryCache) GetOrFetch(ctx context.Context, key string, dest interface{}, fetchFn func() (interface{}, error)) error {
	// Try to get from cache first
	val, err := qc.redis.Get(ctx, key).Result()
	if err == nil {
		// Found in cache, unmarshal and return
		if err := json.Unmarshal([]byte(val), dest); err != nil {
			log.Printf("⚠️  Failed to unmarshal cached value for %s: %v", key, err)
			// Continue to fetch fresh data
		} else {
			return nil
		}
	} else if err != redis.Nil {
		// Redis error (not just miss), log but continue
		log.Printf("⚠️  Redis cache error for %s: %v", key, err)
	}

	// Not in cache or error, fetch fresh data
	result, err := fetchFn()
	if err != nil {
		return err
	}

	// Store in cache
	jsonBytes, err := json.Marshal(result)
	if err != nil {
		log.Printf("⚠️  Failed to marshal value for cache %s: %v", key, err)
		// Still return the fresh data, just don't cache it
		if result != nil {
			if jsonDest, ok := result.(json.Marshaler); ok {
				jsonBytes, _ := json.Marshal(jsonDest)
				_ = json.Unmarshal(jsonBytes, dest)
			}
		}
		return nil
	}

	// Set in cache (fire and forget, don't block on cache write)
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		_ = qc.redis.Set(ctx, key, jsonBytes, qc.ttl).Err()
	}()

	// Unmarshal result into dest
	if err := json.Unmarshal(jsonBytes, dest); err != nil {
		return fmt.Errorf("failed to unmarshal fetched value: %w", err)
	}

	return nil
}

// InvalidateKey removes a specific key from cache
func (qc *QueryCache) InvalidateKey(ctx context.Context, key string) error {
	return qc.redis.Del(ctx, key).Err()
}

// InvalidatePattern removes all keys matching a pattern
func (qc *QueryCache) InvalidatePattern(ctx context.Context, pattern string) error {
	iter := qc.redis.Scan(ctx, 0, pattern, 100).Iterator()
	var keys []string

	for iter.Next(ctx) {
		keys = append(keys, iter.Val())
	}

	if err := iter.Err(); err != nil {
		return err
	}

	if len(keys) > 0 {
		return qc.redis.Del(ctx, keys...).Err()
	}

	return nil
}

// SetWithTTL sets a value with custom TTL
func (qc *QueryCache) SetWithTTL(ctx context.Context, key string, value interface{}, ttl time.Duration) error {
	jsonBytes, err := json.Marshal(value)
	if err != nil {
		return err
	}
	return qc.redis.Set(ctx, key, jsonBytes, ttl).Err()
}

// ============================================================================
// Common Cache Patterns
// ============================================================================

// CacheEventByID caches event details
func (qc *QueryCache) CacheEventByID(ctx context.Context, eventID string, event interface{}) error {
	key := qc.CacheKey("event", eventID)
	return qc.SetWithTTL(ctx, key, event, 10*time.Second)
}

// GetEventByID retrieves cached event or fetches from DB
func (qc *QueryCache) GetEventByID(ctx context.Context, eventID string, db *gorm.DB, event interface{}) error {
	key := qc.CacheKey("event", eventID)
	return qc.GetOrFetch(ctx, key, event, func() (interface{}, error) {
		// Fetch from database with eager loading
		result := db.Where("id = ?", eventID).
			Preload("Guide").
			Preload("FAQs").
			Preload("Artists").
			Preload("TicketCategories").
			Preload("Payment").
			Preload("PointsOfContact").
			Preload("SalesNotifications").
			First(event)
		if result.Error != nil {
			return nil, result.Error
		}
		return event, nil
	})
}

// CachePlayByID caches play/venue details
func (qc *QueryCache) CachePlayByID(ctx context.Context, playID string, play interface{}) error {
	key := qc.CacheKey("play", playID)
	return qc.SetWithTTL(ctx, key, play, 10*time.Second)
}

// GetPlayByID retrieves cached play or fetches from DB
func (qc *QueryCache) GetPlayByID(ctx context.Context, playID string, db *gorm.DB, play interface{}) error {
	key := qc.CacheKey("play", playID)
	return qc.GetOrFetch(ctx, key, play, func() (interface{}, error) {
		// Fetch from database with eager loading
		result := db.Where("id = ?", playID).
			Preload("Guide").
			Preload("Courts").
			Preload("PricingPlans").
			Preload("CustomAvailabilities").
			Preload("FAQs").
			Preload("Payment").
			Preload("PointsOfContact").
			Preload("SalesNotifications").
			First(play)
		if result.Error != nil {
			return nil, result.Error
		}
		return play, nil
	})
}

// CacheDiningByID caches dining/restaurant details
func (qc *QueryCache) CacheDiningByID(ctx context.Context, diningID string, dining interface{}) error {
	key := qc.CacheKey("dining", diningID)
	return qc.SetWithTTL(ctx, key, dining, 10*time.Second)
}

// InvalidateEventCache clears event-related caches
func (qc *QueryCache) InvalidateEventCache(ctx context.Context, eventID string) error {
	key := qc.CacheKey("event", eventID)
	return qc.InvalidateKey(ctx, key)
}

// InvalidatePlayCache clears play-related caches
func (qc *QueryCache) InvalidatePlayCache(ctx context.Context, playID string) error {
	key := qc.CacheKey("play", playID)
	return qc.InvalidateKey(ctx, key)
}

// InvalidateDiningCache clears dining-related caches
func (qc *QueryCache) InvalidateDiningCache(ctx context.Context, diningID string) error {
	key := qc.CacheKey("dining", diningID)
	return qc.InvalidateKey(ctx, key)
}

// InvalidateAllEventCaches clears all event caches
func (qc *QueryCache) InvalidateAllEventCaches(ctx context.Context) error {
	return qc.InvalidatePattern(ctx, "event:*")
}

// InvalidateAllPlayCaches clears all play caches
func (qc *QueryCache) InvalidateAllPlayCaches(ctx context.Context) error {
	return qc.InvalidatePattern(ctx, "play:*")
}

// InvalidateAllDiningCaches clears all dining caches
func (qc *QueryCache) InvalidateAllDiningCaches(ctx context.Context) error {
	return qc.InvalidatePattern(ctx, "dining:*")
}

// GetCacheStats returns cache statistics
func (qc *QueryCache) GetCacheStats(ctx context.Context) (map[string]interface{}, error) {
	info := qc.redis.Info(ctx, "memory")
	return map[string]interface{}{
		"memory": info.Val(),
		"ttl":    qc.ttl.String(),
	}, nil
}
