package cache

import (
	"fmt"
	"ticpin-backend/cache"
)

// InvalidateCache invalidates CDN and Redis cache for a horizontal type
func InvalidateCache(entityType string) {
	cm := cache.NewCacheManager()
	cm.InvalidateEntityType(entityType)
	fmt.Printf("[Cache] Invalidated all %s caches after update/create/delete\n", entityType)
}
