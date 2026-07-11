package dining

import (
	diningctrl "ticpin-backend/controller/newadmin/dining"

	"github.com/gofiber/fiber/v2"
)

func RegisterRoutes(router fiber.Router) {
	router.Get("/dining", diningctrl.ListDinings)
	router.Get("/dining/:id", diningctrl.GetDining)
	router.Post("/dining", diningctrl.CreateDining)
	router.Put("/dining/:id", diningctrl.UpdateDining)
	router.Delete("/dining/:id", diningctrl.DeleteDining)
}
