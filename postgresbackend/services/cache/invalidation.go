package cache

import (
	"fmt"
	"ticpin-backend/cache"
)

// InvalidateOrganizerCache purges cached API responses for a specific organizer
func InvalidateOrganizerCache(organizerID string) {
	if organizerID == "" {
		return
	}
	cache.GlobalCache.DeleteByPrefix(fmt.Sprintf("resp:org_%s", organizerID))
	cache.GlobalCache.DeleteByPrefix("resp:anon")
	cache.GlobalCache.DeletePattern("event:*")
}

// InvalidateEventCache purges event-related caches and API responses
func InvalidateEventCache(eventID string) {
	if eventID == "" {
		return
	}
	cache.GlobalCache.DeletePattern(fmt.Sprintf("*%s*", eventID))
	cache.GlobalCache.DeleteByPrefix("resp:")
}

// InvalidateAllCaches flushes all cached response entries
func InvalidateAllCaches() {
	cache.GlobalCache.Clear()
}

// InvalidateResponseCaches purges only HTTP response entries. It does not
// flush the shared Redis database, which may contain slot locks and sessions.
func InvalidateResponseCaches() {
	cache.GlobalCache.DeleteByPrefix("resp:")
}
