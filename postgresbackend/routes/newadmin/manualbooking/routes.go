package manualbooking

import (
	manualbookingCtrl "ticpin-backend/controller/newadmin/manualbooking"

	"github.com/gofiber/fiber/v2"
)

func RegisterRoutes(router fiber.Router) {
	r := router.Group("/manual-booking")
	r.Get("/events", manualbookingCtrl.ListEvents)
	r.Get("/events/:id/admins", manualbookingCtrl.ListAdmins)
	r.Post("/events/:id/admins", manualbookingCtrl.CreateAdmin)
	r.Delete("/admins/:id", manualbookingCtrl.DeleteAdmin)
	r.Get("/bookings", manualbookingCtrl.ListBookings)
}
