package shortlink

import (
	"strings"

	shortlinksvc "ticpin-backend/services/shortlink"

	"github.com/gofiber/fiber/v2"
)

func ListEligibleEvents(c *fiber.Ctx) error {
	events, err := shortlinksvc.ListEligibleEvents()
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "failed to load events"})
	}
	return c.JSON(fiber.Map{"data": events})
}

func List(c *fiber.Ctx) error {
	links, err := shortlinksvc.List()
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "failed to load short links"})
	}
	return c.JSON(fiber.Map{"data": links})
}

func Create(c *fiber.Ctx) error {
	var req struct {
		EventID string `json:"event_id"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "invalid request body"})
	}
	createdBy, _ := c.Locals("email").(string)
	link, err := shortlinksvc.Create(req.EventID, strings.TrimSpace(createdBy))
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": err.Error()})
	}
	return c.Status(fiber.StatusCreated).JSON(fiber.Map{"data": link})
}
