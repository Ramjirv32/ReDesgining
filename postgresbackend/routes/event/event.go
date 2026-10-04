package event

import (
	"time"

	ctrl "ticpin-backend/controller/event"
	"ticpin-backend/middleware"

	"github.com/gofiber/fiber/v2"
)

func EventRoutes(app *fiber.App) {
	events := app.Group("/api/events")
	events.Get("", middleware.CacheResponse(3*time.Second, "events_list"), ctrl.GetAllEvents)
	events.Get("/:id", middleware.CacheResponse(3*time.Second, "event_detail"), ctrl.GetEventByID)
	events.Get("/:id/availability", middleware.CacheResponse(5*time.Second, "event_avail"), ctrl.GetEventAvailability)
	events.Get("/:id/offers", middleware.CacheResponse(1*time.Minute, "event_offers"), ctrl.GetEventOffers)
}
