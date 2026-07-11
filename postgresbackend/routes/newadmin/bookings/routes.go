package bookings

import (
	"github.com/gofiber/fiber/v2"
	bookingsctrl "ticpin-backend/controller/newadmin/bookings"
)

func RegisterRoutes(router fiber.Router) {
	router.Get("/bookings/organizers", bookingsctrl.GetOrganizersByVertical)
	router.Get("/bookings/listings", bookingsctrl.GetListingsByOrganizer)
	router.Get("/bookings/bookings", bookingsctrl.GetBookingsByItem)
	router.Get("/bookings/:id", bookingsctrl.GetBookingDetails)
}
