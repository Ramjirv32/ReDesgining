package shortlink

import (
	shortlinkctrl "ticpin-backend/controller/newadmin/shortlink"

	"github.com/gofiber/fiber/v2"
)

func RegisterRoutes(router fiber.Router) {
	r := router.Group("/short-links")
	r.Get("/events", shortlinkctrl.ListEligibleEvents)
	r.Get("", shortlinkctrl.List)
	r.Post("", shortlinkctrl.Create)
}
