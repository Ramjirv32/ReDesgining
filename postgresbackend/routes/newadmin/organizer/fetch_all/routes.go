package fetch_all

import (
	"github.com/gofiber/fiber/v2"
	fetchallCtrl "ticpin-backend/controller/newadmin/organizer/fetch_all"
)

func RegisterRoutes(router fiber.Router) {
	router.Get("/organizers", fetchallCtrl.ListOrganizers)
}
