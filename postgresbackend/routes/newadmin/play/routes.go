package play

import (
	playctrl "ticpin-backend/controller/newadmin/play"

	"github.com/gofiber/fiber/v2"
)

func RegisterRoutes(router fiber.Router) {
	router.Get("/play", playctrl.ListPlays)
	router.Get("/play/:id", playctrl.GetPlay)
	router.Post("/play", playctrl.CreatePlay)
	router.Put("/play/:id", playctrl.UpdatePlay)
	router.Delete("/play/:id", playctrl.DeletePlay)
}
