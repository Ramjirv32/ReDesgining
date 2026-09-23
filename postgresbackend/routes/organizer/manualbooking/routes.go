package manualbooking

import (
	manualbookingCtrl "ticpin-backend/controller/organizer/manualbooking"
	"ticpin-backend/middleware"

	"github.com/gofiber/fiber/v2"
)

func ManualBookingRoutes(app *fiber.App) {
	grp := app.Group("/api/organizer/manual-booking", middleware.RequireAuth)
	grp.Get("", manualbookingCtrl.ListManualBookings)
	grp.Post("/book", manualbookingCtrl.CreateBooking)
}
