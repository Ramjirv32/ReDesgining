package cache

import (
	cacheController "ticpin-backend/controller/cache"
	"ticpin-backend/middleware"

	"github.com/gofiber/fiber/v2"
)

func SetupCacheRoutes(app *fiber.App) {
	cacheGroup := app.Group("/api/cache", middleware.RequireLegacyOrAdminPanelAuth, middleware.RequireAdmin)

	cacheGroup.Get("/stats", cacheController.GetCacheStats)
	cacheGroup.Delete("/clear", cacheController.ClearCache)
	cacheGroup.Delete("/invalidate/:entityType", cacheController.InvalidateEntityType)
}
