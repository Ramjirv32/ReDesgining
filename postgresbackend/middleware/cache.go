package middleware

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"log"
	"strings"
	"time"

	"ticpin-backend/cache"

	"github.com/gofiber/fiber/v2"
)

// CacheResponse creates a high-performance response cache middleware for Fiber routes.
// It caches GET responses in Redis/Memory and sets X-Cache headers.
func CacheResponse(ttl time.Duration, keyPrefix string) fiber.Handler {
	if ttl <= 0 {
		ttl = 2 * time.Minute
	}
	if keyPrefix == "" {
		keyPrefix = "resp"
	}

	return func(c *fiber.Ctx) error {
		// Only cache GET requests
		if c.Method() != fiber.MethodGet {
			return c.Next()
		}

		// Don't cache if explicit No-Cache header is present or bypassCache/refresh requested
		if strings.Contains(c.Get("Cache-Control"), "no-cache") || c.Query("bypassCache") == "true" || c.Query("refresh") == "true" {
			return c.Next()
		}

		// Scope key by authenticated user/organizer if available
		authScope := "anon"
		if orgID, ok := c.Locals("organizerId").(string); ok && orgID != "" {
			authScope = "org_" + orgID
		} else if orgID, ok := c.Locals("organizer_id").(string); ok && orgID != "" {
			authScope = "org_" + orgID
		} else if userID, ok := c.Locals("userId").(string); ok && userID != "" {
			authScope = "usr_" + userID
		} else if userID, ok := c.Locals("user_id").(string); ok && userID != "" {
			authScope = "usr_" + userID
		}

		rawKey := fmt.Sprintf("%s:%s:%s:%s", keyPrefix, authScope, c.Path(), string(c.Request().URI().QueryString()))
		hash := sha256.Sum256([]byte(rawKey))
		// Keep the authorization scope in the physical key so targeted
		// invalidation can remove only the affected tenant's responses.
		cacheKey := fmt.Sprintf("resp:%s:%s:%s", authScope, keyPrefix, hex.EncodeToString(hash[:16]))

		// Check cache hit
		if cached, ok := cache.GlobalCache.Get(cacheKey); ok {
			var bodyStr string
			switch v := cached.(type) {
			case string:
				bodyStr = v
			default:
				if b, err := json.Marshal(v); err == nil {
					bodyStr = string(b)
				}
			}
			if len(bodyStr) > 0 {
				log.Printf("[HTTP-Cache] HIT key: %s (bytes: %d)", cacheKey, len(bodyStr))
				c.Set("Content-Type", "application/json")
				c.Set("X-Cache", "HIT")
				return c.Status(fiber.StatusOK).SendString(bodyStr)
			}
		}

		log.Printf("[HTTP-Cache] MISS key: %s", cacheKey)
		// Cache Miss: execute downstream handler
		c.Set("X-Cache", "MISS")
		err := c.Next()
		if err != nil {
			return err
		}

		// Cache successful 200 OK responses
		if c.Response().StatusCode() == fiber.StatusOK {
			bodyBytes := c.Response().Body()
			if len(bodyBytes) > 0 {
				bodyStr := string(append([]byte(nil), bodyBytes...))
				log.Printf("[HTTP-Cache] SET key: %s (bytes: %d, ttl: %v)", cacheKey, len(bodyStr), ttl)
				cache.GlobalCache.Set(cacheKey, bodyStr, ttl)
			}
		}

		return nil
	}
}
