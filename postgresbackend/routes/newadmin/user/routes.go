package user

import (
	userctrl "ticpin-backend/controller/newadmin/user"

	"github.com/gofiber/fiber/v2"
)

func RegisterRoutes(router fiber.Router) {
	router.Get("/users", userctrl.ListUsers)
	router.Get("/users/:id", userctrl.GetUser)
	router.Post("/users", userctrl.CreateUser)
	router.Put("/users/:id", userctrl.UpdateUser)
	router.Delete("/users/:id", userctrl.DeleteUser)
}
