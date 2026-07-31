package event

import (
	"net/url"
	"ticpin-backend/cache"
	"ticpin-backend/models"
	bookingsvc "ticpin-backend/services/booking"
	eventservice "ticpin-backend/services/event"

	"github.com/gofiber/fiber/v2"
)

func GetAllEvents(c *fiber.Ctx) error {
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
		if e, ok := cached.(*models.Event); ok {
			if e.Status != "approved" {
				return c.Status(404).JSON(fiber.Map{"error": "Event not found"})
			}
			eventservice.UpdateDynamicPriceStartsFrom(e)
			eventservice.UpdateLayoutAvailability(e)
			return c.JSON(e)
		}
		return c.JSON(cached)
	}
	event, err := eventservice.GetByID(id, false)
	if err != nil || event == nil || event.Status != "approved" {
		return c.Status(404).JSON(fiber.Map{"error": "Event not found"})
	}
	eventservice.UpdateDynamicPriceStartsFrom(event)
	eventservice.UpdateLayoutAvailability(event)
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

	event, err := eventservice.GetByID(eventId, false)
	if err != nil || event == nil || event.Status != "approved" {
		return c.Status(404).JSON(fiber.Map{"error": "event not found"})
	}

	availability, err := bookingsvc.GetAvailability(event.ID)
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
