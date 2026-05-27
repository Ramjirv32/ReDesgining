package play

import (
	"fmt"
	"ticpin-backend/cache"
	"ticpin-backend/models"
	playservice "ticpin-backend/services/play"

	"github.com/gofiber/fiber/v2"
	"go.mongodb.org/mongo-driver/bson/primitive"
)

func CreateOrganizerPlay(c *fiber.Ctx) error {
	authOrgID, ok := c.Locals("organizerId").(string)
	if !ok || authOrgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}
	orgObjID, err := primitive.ObjectIDFromHex(authOrgID)
	if err != nil {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "invalid organizer token"})
	}

	var play models.Play
	if err := c.BodyParser(&play); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": "invalid request body: " + err.Error(),
		})
	}
	play.OrganizerID = orgObjID

	if play.Name == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": "play name is required",
		})
	}
	if play.Category == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": "category is required",
		})
	}
	if play.City == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": "city is required",
		})
	}

	if err := playservice.Create(&play); err != nil {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{
			"error": err.Error(),
		})
	}

	return c.Status(fiber.StatusCreated).JSON(fiber.Map{
		"message": "play created successfully",
		"play":    play,
	})
}

func GetOrganizerPlays(c *fiber.Ctx) error {
	authOrgID, ok := c.Locals("organizerId").(string)
	if !ok || authOrgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}

	plays, err := playservice.GetByOrganizer(authOrgID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
			"error": err.Error(),
		})
	}
	return c.JSON(plays)
}

func GetOrganizerPlayByID(c *fiber.Ctx) error {
	authOrgID, ok := c.Locals("organizerId").(string)
	if !ok || authOrgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}
	playID := c.Params("id")

	p, err := playservice.GetByID(playID, true)
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"error": "play not found"})
	}

	if p.OrganizerID.Hex() != authOrgID {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": "you do not own this listing"})
	}

	return c.JSON(p)
}

func UpdateOrganizerPlay(c *fiber.Ctx) error {
	authOrgID, ok := c.Locals("organizerId").(string)
	if !ok || authOrgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}
	playID := c.Params("id")

	var body models.Play
	if err := c.BodyParser(&body); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": "invalid request body: " + err.Error(),
		})
	}
	body.OrganizerID = primitive.NilObjectID

	if err := playservice.Update(playID, authOrgID, &body); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": err.Error(),
		})
	}

	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("play")
	fmt.Printf("[Cache] Invalidated all play caches after update\n")
	return c.JSON(fiber.Map{"message": "play updated successfully"})
}

func DeleteOrganizerPlay(c *fiber.Ctx) error {
	authOrgID, ok := c.Locals("organizerId").(string)
	if !ok || authOrgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}
	playID := c.Params("id")

	if _, err := primitive.ObjectIDFromHex(playID); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": "invalid play id",
		})
	}

	if err := playservice.Delete(playID, authOrgID); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": err.Error(),
		})
	}

	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("play")
	fmt.Printf("[Cache] Invalidated all play caches after delete\n")
	return c.JSON(fiber.Map{"message": "play deleted successfully"})
}
