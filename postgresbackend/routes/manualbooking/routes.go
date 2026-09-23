package manualbooking

import (
	"time"

	"github.com/gofiber/fiber/v2"
	manualbookingCtrl "ticpin-backend/controller/manualbooking"
	"ticpin-backend/middleware"
)

func RegisterRoutes(app *fiber.App) {
	r := app.Group("/api/manual-booking")
	r.Get("/events", middleware.CacheResponse(2*time.Minute, "mb_events"), manualbookingCtrl.ListPublicEvents)
	r.Get("/events/:id", middleware.CacheResponse(2*time.Minute, "mb_event_detail"), manualbookingCtrl.GetPublicEvent)
	r.Post("/auth/send-otp", manualbookingCtrl.SendOTP)
	r.Post("/auth/verify-otp", manualbookingCtrl.VerifyOTP)
	r.Post("/events/:id/book", manualbookingCtrl.CreateBooking)
	r.Get("/bookings", manualbookingCtrl.ListMyBookings)
	r.Get("/bookings/:id/status", manualbookingCtrl.CheckPayment)
	r.Post("/bookings/:id/send-whatsapp", manualbookingCtrl.ResendWhatsApp)
}
