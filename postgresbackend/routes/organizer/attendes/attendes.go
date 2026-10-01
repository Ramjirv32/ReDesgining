package attendes

import (
	attctrl "ticpin-backend/controller/organizer/overview/attendes"
	"ticpin-backend/middleware"

	"github.com/gofiber/fiber/v2"
)

func AttendeesRoutes(app *fiber.App) {
	grp := app.Group("/api/organizer/overview/attendees", middleware.RequireLegacyOrAdminPanelAuth)
	grp.Get("", attctrl.GetAttendeesListHandler)
	grp.Post("/verify", attctrl.VerifyAttendeeHandler)
}

