package gatecontrol

import (
	"ticpin-backend/controller/organizer/overview/gatecontrol"
	"ticpin-backend/middleware"

	"github.com/gofiber/fiber/v2"
)

// SetupGateControlRoutes configures the routing for gate control operations
func GateControlRoutes(app *fiber.App) {
	gateControlGroup := app.Group("/api/organizer/overview/gatecontrol", middleware.RequireLegacyOrAdminPanelAuth)

	// Fetch logs and stats
	gateControlGroup.Get("/", gatecontrol.GetGateLogs)

	// Edit assigned gate for a log
	gateControlGroup.Put("/logs/:id", gatecontrol.EditGateLog)

	// Delete a gate log
	gateControlGroup.Delete("/logs/:id", gatecontrol.DeleteGateLog)

	// Manual Admin Verification Override
	gateControlGroup.Post("/manual-verify", gatecontrol.ManualVerify)
}
