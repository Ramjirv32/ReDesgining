package auth

import (
	ctrl "ticpin-backend/controller/auth"

	"github.com/gofiber/fiber/v2"
)

func AuthRoutes(app *fiber.App) {
	api := app.Group("/api/auth")

	api.Get("/session", ctrl.GetSession)
	api.Post("/switch/organizer", ctrl.SwitchOrganizer)
	api.Post("/switch/user", ctrl.SwitchUser)
	api.Post("/logout/user", ctrl.LogoutUser)
	api.Post("/logout/organizer", ctrl.LogoutOrganizer)
}
