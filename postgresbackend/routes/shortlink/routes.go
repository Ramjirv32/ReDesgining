package shortlink

import (
	shortlinkctrl "ticpin-backend/controller/shortlink"

	"github.com/gofiber/fiber/v2"
)

func RegisterRoutes(app *fiber.App) {
	app.Get("/api/short-links/events/:id", shortlinkctrl.GetOrCreateForEvent)
	app.Post("/api/short-links/events/:id", shortlinkctrl.GetOrCreateForEvent)
	app.Get("/api/short-links/TCPN/:code", shortlinkctrl.Resolve)
	app.Get("/api/short-links/tcpn/:code", shortlinkctrl.Resolve)
	app.Get("/api/short-links/:code", shortlinkctrl.Resolve)
}
