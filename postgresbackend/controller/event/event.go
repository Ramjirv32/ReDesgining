package event

import (
	"net/url"
	"time"
	"ticpin-backend/cache"
	"ticpin-backend/models"
	bookingsvc "ticpin-backend/services/booking"
	eventservice "ticpin-backend/services/event"

	"github.com/gofiber/fiber/v2"
)

func GetAllEvents(c *fiber.Ctx) error {
	cm := cache.NewCacheManager()
	if cached, ok := cm.GetList("event", nil); ok {
		return c.JSON(cached)
	}

	category := c.Query("category")
	artist := c.Query("artist")
	limit, _ := c.ParamsInt("limit", 20)
	if l := c.QueryInt("limit"); l > 0 {
		limit = l
	}
	after := c.Query("after")

	events, nextCursor, err := eventservice.GetAll(category, artist, limit, after)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	cm.SetList("event", nil, fiber.Map{"data": events, "next_cursor": nextCursor}, cache.TTLShort)
	return c.Status(fiber.StatusOK).JSON(fiber.Map{"data": events, "next_cursor": nextCursor})
}

func GetEventByID(c *fiber.Ctx) error {
	id := c.Params("id")

	for {
		decoded, err := url.PathUnescape(id)
		if err != nil || decoded == id {
			break
		}
		id = decoded
	}
	cm := cache.NewCacheManager()
	if cached, ok := cm.GetEntity("event", id); ok {
		if eventObj, ok := cached.(*models.Event); ok {
			if eventObj.EventEndDate != nil && eventObj.EventEndDate.Before(time.Now()) {
				return c.Status(404).JSON(fiber.Map{"error": "Event has ended"})
			}
		}
		return c.JSON(cached)
	}
	event, err := eventservice.GetByID(id, false)
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "Event not found"})
	}
	if event.EventEndDate != nil && event.EventEndDate.Before(time.Now()) {
		return c.Status(404).JSON(fiber.Map{"error": "Event has ended"})
	}
	cm.SetEntity("event", id, event, cache.TTLMedium)
	return c.Status(fiber.StatusOK).JSON(event)
}

func GetEventAvailability(c *fiber.Ctx) error {
	eventId := c.Params("id")

	for {
		decoded, err := url.PathUnescape(eventId)
		if err != nil || decoded == eventId {
			break
		}
		eventId = decoded
	}

	availability, err := bookingsvc.GetAvailability(eventId)
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": err.Error()})
	}

	return c.Status(fiber.StatusOK).JSON(fiber.Map{"booked": availability})
}

func GetEventOffers(c *fiber.Ctx) error {
	eventId := c.Params("id")

	for {
		decoded, err := url.PathUnescape(eventId)
		if err != nil || decoded == eventId {
			break
		}
		eventId = decoded
	}

	offers, _ := eventservice.GetEventOffers(eventId)

	return c.Status(fiber.StatusOK).JSON(offers)
}
