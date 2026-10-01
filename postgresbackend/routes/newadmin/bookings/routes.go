package bookings

import (
	"github.com/gofiber/fiber/v2"
	bookingsctrl "ticpin-backend/controller/newadmin/bookings"
)

func RegisterRoutes(router fiber.Router) {
	router.Get("/bookings/organizers", bookingsctrl.GetOrganizersByVertical)
	router.Get("/bookings/listings", bookingsctrl.GetListingsByOrganizer)
	router.Get("/bookings/bookings", bookingsctrl.GetBookingsByItem)
	router.Put("/bookings/:id/contact", bookingsctrl.UpdateBookingContact)
	router.Post("/bookings/bulk-resend-confirmation", bookingsctrl.AdminBulkResendConfirmation)
	router.Post("/bookings/:id/resend-confirmation", bookingsctrl.AdminResendConfirmation)
	router.Get("/bookings/:id", bookingsctrl.GetBookingDetails)
}
