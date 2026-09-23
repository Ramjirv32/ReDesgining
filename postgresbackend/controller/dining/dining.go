package dining

import (
	"net/url"
	"ticpin-backend/cache"
	"ticpin-backend/models"
	diningservice "ticpin-backend/services/dining"

	"github.com/gofiber/fiber/v2"
)

func GetAllDinings(c *fiber.Ctx) error {
	limit := c.QueryInt("limit", 20)
	after := c.Query("after")
	category := c.Query("category")

	dinings, nextCursor, err := diningservice.GetAll(category, limit, after)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	return c.JSON(fiber.Map{"data": dinings, "next_cursor": nextCursor})
}

func GetDiningByID(c *fiber.Ctx) error {
	id := c.Params("id")

	for {
		decoded, err := url.PathUnescape(id)
		if err != nil || decoded == id {
			break
		}
		id = decoded
	}
	cm := cache.NewCacheManager()
	if cached, ok := cm.GetEntity("dining", id); ok {
		if d, ok := cached.(*models.Dining); ok {
			if d.Status != "approved" {
				return c.Status(404).JSON(fiber.Map{"error": "dining not found"})
			}
		}
		return c.JSON(cached)
	}

	bypass := c.Query("bypassCache") == "true"
	d, err := diningservice.GetByID(id, bypass)
	if err != nil || d == nil {
		return c.Status(404).JSON(fiber.Map{"error": "dining not found"})
	}
	if d.Status != "approved" {
		return c.Status(404).JSON(fiber.Map{"error": "dining not found"})
	}
	cm.SetEntity("dining", id, d, cache.TTLMedium)
	return c.JSON(d)
}
