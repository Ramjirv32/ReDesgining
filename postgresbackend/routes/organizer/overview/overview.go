package overview

import (
	"time"

	dbctrl "ticpin-backend/controller/organizer/overview/dashboard"
	"ticpin-backend/middleware"

	"github.com/gofiber/fiber/v2"
)

func OverviewRoutes(app *fiber.App) {
	overview := app.Group("/api/organizer/overview", middleware.RequireLegacyOrAdminPanelAuth)

	// Dashboard tab overview
	overview.Get("/dashboard", middleware.CacheResponse(2*time.Minute, "org_dashboard"), dbctrl.GetDashboardOverviewHandler)
}

