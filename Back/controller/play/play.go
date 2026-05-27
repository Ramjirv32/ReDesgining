package play

import (
	"net/url"
	playservice "ticpin-backend/services/play"
	"ticpin-backend/cache"


	"github.com/gofiber/fiber/v2"
)

func GetAllPlays(c *fiber.Ctx) error {
	cm := cache.NewCacheManager()
	// Try cache first (no params used for list)
	if cached, ok := cm.GetList("play", nil); ok {
		return c.JSON(cached)
	}

	category := c.Query("category")
	limit := c.QueryInt("limit", 20)
	after := c.Query("after")

	plays, nextCursor, err := playservice.GetAll(category, "approved", limit, after)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}
	// Cache result for a short period (60s)
	cm.SetList("play", nil, fiber.Map{"data": plays, "next_cursor": nextCursor}, cache.TTLShort)
	return c.JSON(fiber.Map{"data": plays, "next_cursor": nextCursor})
}

func GetPlayByID(c *fiber.Ctx) error {
	id := c.Params("id")

	for {
		decoded, err := url.PathUnescape(id)
		if err != nil || decoded == id {
			break
		}
		id = decoded
	}
	cm := cache.NewCacheManager()
	// Try cache first
	if cached, ok := cm.GetEntity("play", id); ok {
		return c.JSON(cached)
	}

	bypass := c.Query("bypassCache") == "true"
	p, err := playservice.GetByID(id, bypass)
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "play not found"})
	}
	if p.Status != "approved" {
		return c.Status(404).JSON(fiber.Map{"error": "play not found"})
	}
	// Cache the approved play for medium period (15m)
	cm.SetEntity("play", id, p, cache.TTLMedium)
	return c.JSON(p)
}
