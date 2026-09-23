package myevents

import (
	myctrl "ticpin-backend/controller/organizer/overview/myevents"
	"ticpin-backend/middleware"

	"github.com/gofiber/fiber/v2"
)

func MyEventsRoutes(app *fiber.App) {
	grp := app.Group("/api/organizer/overview/myevents", middleware.RequireAuth)

	grp.Get("", myctrl.GetMyEventsHandler)
	grp.Get("/bookings", myctrl.GetEventBookingsHandler)
	grp.Post("/resend-confirmation", myctrl.ResendConfirmationHandler)
}
