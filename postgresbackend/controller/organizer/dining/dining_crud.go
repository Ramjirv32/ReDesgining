package dining

import (
	"fmt"
	"ticpin-backend/cache"
	"ticpin-backend/models"
	diningservice "ticpin-backend/services/dining"

	"github.com/gofiber/fiber/v2"
)

func CreateOrganizerDining(c *fiber.Ctx) error {
	authOrgID, ok := c.Locals("organizerId").(string)
	if !ok || authOrgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}

	var dining models.Dining
	if err := c.BodyParser(&dining); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": "Something went wrong. Please try again.",
		})
	}
	dining.OrganizerID = authOrgID

	if dining.Name == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": "dining name is required",
		})
	}
	if dining.Category == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": "category is required",
		})
	}
	if dining.City == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": "city is required",
		})
	}

	if err := diningservice.Create(&dining); err != nil {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{
			"error": "Something went wrong. Please try again.",
		})
	}

	return c.Status(fiber.StatusCreated).JSON(fiber.Map{
		"message": "dining created successfully",
		"dining":  dining,
	})
}

func GetOrganizerDinings(c *fiber.Ctx) error {
	authOrgID, ok := c.Locals("organizerId").(string)
	if !ok || authOrgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}

	dinings, err := diningservice.GetByOrganizer(authOrgID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
			"error": "Something went wrong. Please try again.",
		})
	}
	return c.JSON(dinings)
}

func UpdateOrganizerDining(c *fiber.Ctx) error {
	authOrgID, ok := c.Locals("organizerId").(string)
	if !ok || authOrgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}
	diningID := c.Params("id")

	var body models.Dining
	if err := c.BodyParser(&body); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": "Something went wrong. Please try again.",
		})
	}
	body.OrganizerID = ""

	if err := diningservice.Update(diningID, authOrgID, &body); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": "Something went wrong. Please try again.",
		})
	}

	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("dining")
	fmt.Printf("[Cache] Invalidated all dining caches after update\n")
	return c.JSON(fiber.Map{"message": "dining updated successfully"})
}

func DeleteOrganizerDining(c *fiber.Ctx) error {
	authOrgID, ok := c.Locals("organizerId").(string)
	if !ok || authOrgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}
	diningID := c.Params("id")

	if err := diningservice.Delete(diningID, authOrgID); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": "Something went wrong. Please try again.",
		})
	}

	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("dining")
	fmt.Printf("[Cache] Invalidated all dining caches after delete\n")
	return c.JSON(fiber.Map{"message": "dining deleted successfully"})
}
