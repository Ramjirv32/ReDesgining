package booking

import (
	admincoupon "ticpin-backend/controller/admin/coupon"
	bookingctrl "ticpin-backend/controller/booking"
	bookinguser "ticpin-backend/controller/booking/user"
	"ticpin-backend/middleware"

	"github.com/gofiber/fiber/v2"
)

func BookingRoutes(app *fiber.App) {

	// ── Static-segment routes MUST come before parametric /:id routes ──────────
	// Event Ticket Reservation routes (all under /api/bookings/events/*)
	app.Post("/api/bookings/events/quote", middleware.OptionalUserAuth, bookingctrl.GetEventQuote)
	app.Post("/api/bookings/events", middleware.RequireUserAuth, bookingctrl.CreateEventBooking)
	app.Get("/api/bookings/events/active-reservation", middleware.RequireUserAuth, bookingctrl.GetActiveReservation)
	app.Post("/api/bookings/events/reserve", middleware.RequireUserAuth, bookingctrl.CreateReservation)
	app.Post("/api/bookings/events/unlock-reservation", middleware.RequireUserAuth, bookingctrl.UnlockReservation)
	app.Post("/api/bookings/events/verify-reservation", middleware.RequireUserAuth, bookingctrl.VerifyReservation)
	app.Post("/api/bookings/events/start-payment", middleware.RequireUserAuth, bookingctrl.StartPaymentProcess)
	app.Post("/api/bookings/events/fail-payment", middleware.RequireUserAuth, bookingctrl.FailPaymentProcess)

	app.Post("/api/bookings/dining", middleware.RequireUserAuth, bookingctrl.CreateDiningBooking)
	app.Post("/api/bookings/play", middleware.RequireUserAuth, bookingctrl.CreatePlayBooking)
	app.Get("/api/bookings/user/history", middleware.RequireUserAuth, bookinguser.GetBookingHistory)
	app.Get("/api/bookings/user/:email", middleware.RequireUserAuth, bookinguser.GetBookingsByEmail)
	app.Get("/api/bookings/public/:id", bookingctrl.GetPublicBookingDetails)

	// Parametric /:id routes last so they don't shadow the static routes above
	app.Get("/api/bookings/:id", middleware.RequireUserAuth, bookingctrl.GetBookingDetails)
	app.Put("/api/bookings/:id/cancel", middleware.RequireUserAuth, bookinguser.CancelBooking)

	app.Get("/api/play/:id/booked-slots", middleware.OptionalUserAuth, bookingctrl.GetPlaySlotAvailability)

	// Unified Slot Locking APIs
	app.Post("/api/booking/lock", middleware.RequireUserAuth, bookingctrl.CreateSlotLock)
	app.Post("/api/booking/unlock", middleware.RequireUserAuth, bookingctrl.UnlockSlot)
	app.Post("/api/booking/unlock-all", middleware.RequireUserAuth, bookingctrl.UnlockAllSlots)
	app.Get("/api/booking/lock/status", middleware.RequireUserAuth, bookingctrl.GetUserActiveLocks)

	app.Post("/api/coupons/validate", middleware.OptionalUserAuth, admincoupon.ValidateCoupon)
}
