package event

import (
	"net/url"
	eventservice "ticpin-backend/services/event"
	"ticpin-backend/cache"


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

	decodedId, err := url.QueryUnescape(id)
	if err != nil {
		decodedId = id
	}
	cm := cache.NewCacheManager()
	if cached, ok := cm.GetEntity("event", decodedId); ok {
		return c.JSON(cached)
	}
	event, err := eventservice.GetByID(decodedId, false)
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "Event not found"})
	}
	cm.SetEntity("event", decodedId, event, cache.TTLMedium)
	return c.Status(fiber.StatusOK).JSON(event)
}

func GetEventAvailability(c *fiber.Ctx) error {
	eventId := c.Params("id")

	decodedId, err := url.QueryUnescape(eventId)
	if err != nil {
		decodedId = eventId
	}

	availability := map[string]interface{}{
		"booked":  map[string]int{},
		"total":   map[string]int{},
		"eventId": decodedId,
	}

	return c.Status(fiber.StatusOK).JSON(availability)
}

func GetEventOffers(c *fiber.Ctx) error {
	eventId := c.Params("id")

	decodedId, err := url.QueryUnescape(eventId)
	if err != nil {
		decodedId = eventId
	}

	offers, _ := eventservice.GetEventOffers(decodedId)

	return c.Status(fiber.StatusOK).JSON(offers)
}
