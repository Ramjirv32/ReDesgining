package payment

import (
	"context"
	"fmt"
	"sync"
	"time"

	"ticpin-backend/cache"
)

// webhookCache stores processed webhook IDs in-memory as a fallback when Redis is unavailable.
type webhookCache struct {
	mu    sync.RWMutex
	cache map[string]time.Time
}

var idempotencyCache = &webhookCache{
	cache: make(map[string]time.Time),
}

const webhookIdempotencyTTL = 24 * time.Hour

func webhookRedisKey(webhookID string) string {
	return fmt.Sprintf("tt:idempotency:webhook:%s", webhookID)
}

// IsWebhookProcessed checks if a webhook has already been processed (cluster-wide via Redis, or in-memory fallback).
func IsWebhookProcessed(webhookID string) bool {
	if webhookID == "" {
		return false
	}

	if rdb := cache.GetRedisClient(); rdb != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		exists, err := rdb.Exists(ctx, webhookRedisKey(webhookID)).Result()
		if err == nil {
			return exists > 0
		}
	}

	idempotencyCache.mu.RLock()
	defer idempotencyCache.mu.RUnlock()

	if expiry, exists := idempotencyCache.cache[webhookID]; exists {
		if time.Now().Before(expiry) {
			return true
		}
	}
	return false
}

// TryAcquireWebhookProcessing atomically checks and claims processing rights for a webhook ID.
// Returns true if processing was acquired; false if another replica/goroutine already acquired or processed it.
func TryAcquireWebhookProcessing(webhookID string) bool {
	if webhookID == "" {
		return true
	}

	if rdb := cache.GetRedisClient(); rdb != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		acquired, err := rdb.SetNX(ctx, webhookRedisKey(webhookID), "processing", webhookIdempotencyTTL).Result()
		if err == nil {
			return acquired
		}
	}

	idempotencyCache.mu.Lock()
	defer idempotencyCache.mu.Unlock()

	if expiry, exists := idempotencyCache.cache[webhookID]; exists && time.Now().Before(expiry) {
		return false
	}
	idempotencyCache.cache[webhookID] = time.Now().Add(webhookIdempotencyTTL)
	return true
}

// MarkWebhookProcessed marks a webhook as processed for 24 hours across the cluster.
func MarkWebhookProcessed(webhookID string) {
	if webhookID == "" {
		return
	}

	if rdb := cache.GetRedisClient(); rdb != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		_ = rdb.Set(ctx, webhookRedisKey(webhookID), "processed", webhookIdempotencyTTL).Err()
	}

	idempotencyCache.mu.Lock()
	defer idempotencyCache.mu.Unlock()

	idempotencyCache.cache[webhookID] = time.Now().Add(webhookIdempotencyTTL)

	if len(idempotencyCache.cache) > 10000 {
		go cleanupExpiredWebhooks()
	}
}

// cleanupExpiredWebhooks removes expired entries from the in-memory fallback cache.
func cleanupExpiredWebhooks() {
	idempotencyCache.mu.Lock()
	defer idempotencyCache.mu.Unlock()

	now := time.Now()
	for id, expiry := range idempotencyCache.cache {
		if now.After(expiry) {
			delete(idempotencyCache.cache, id)
		}
	}
}
