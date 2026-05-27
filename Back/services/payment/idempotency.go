package payment

import (
	"sync"
	"time"
)

// webhookCache stores processed webhook IDs to prevent duplicate processing
type webhookCache struct {
	mu    sync.RWMutex
	cache map[string]time.Time
}

var idempotencyCache = &webhookCache{
	cache: make(map[string]time.Time),
}

// IsProcessed checks if a webhook has already been processed
func IsWebhookProcessed(webhookID string) bool {
	idempotencyCache.mu.RLock()
	defer idempotencyCache.mu.RUnlock()
	
	if expiry, exists := idempotencyCache.cache[webhookID]; exists {
		// Check if not yet expired
		if time.Now().Before(expiry) {
			return true
		}
	}
	return false
}

// MarkProcessed marks a webhook as processed for 24 hours
func MarkWebhookProcessed(webhookID string) {
	idempotencyCache.mu.Lock()
	defer idempotencyCache.mu.Unlock()
	
	idempotencyCache.cache[webhookID] = time.Now().Add(24 * time.Hour)
	
	// Clean up expired entries if cache gets too large
	if len(idempotencyCache.cache) > 10000 {
		go cleanupExpiredWebhooks()
	}
}

// cleanupExpiredWebhooks removes expired entries from the cache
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
