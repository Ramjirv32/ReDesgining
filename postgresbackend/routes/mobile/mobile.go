package mobile

import (
	mobilecontroller "ticpin-backend/controller/mobile"
	paymentctrl "ticpin-backend/controller/payment"
	"ticpin-backend/middleware"

	"github.com/gofiber/fiber/v2"
)

func RegisterMobileRoutes(api fiber.Router) {
	mobile := api.Group("/api/mobile")
	mobile.Get("/home", mobilecontroller.GetMobileHomeData)
	mobile.Get("/events", mobilecontroller.GetMobileEvents)
	mobile.Get("/dining", mobilecontroller.GetMobileDinings)
	mobile.Get("/plays", mobilecontroller.GetMobilePlays)
	mobile.Get("/event/:id", mobilecontroller.GetEventDetails)
	mobile.Get("/event/:id/choose-tickets", mobilecontroller.GetEventChooseTickets)
	mobile.Get("/dining/:id", mobilecontroller.GetDiningDetails)
	mobile.Get("/play/:id", mobilecontroller.GetPlayDetails)

	// Mobile Booking Routes
	mobile.Get("/bookings", middleware.RequireUserAuth, mobilecontroller.GetMobileBookingHistory)
	mobile.Get("/bookings/:id", middleware.RequireUserAuth, mobilecontroller.GetMobileBookingDetails)
	mobile.Get("/payment/check-order-status", middleware.RequireUserAuth, paymentctrl.CheckMobileOrderStatusHandler)

	// Mobile Authentication Routes
	mobile.Post("/send-otp", mobilecontroller.SendOTP)
	mobile.Post("/verify-otp", mobilecontroller.VerifyOTP)
}
