package dashboard

import (
	"ticpin-backend/services/organizer/overview"

	"github.com/gofiber/fiber/v2"
)

// GetDashboardOverviewHandler fetches all metrics for the organizer's selected event
func GetDashboardOverviewHandler(c *fiber.Ctx) error {
	orgID, ok := c.Locals("organizerId").(string)
	if !ok || orgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "Unauthorized"})
	}

	eventID := c.Query("eventId")
	if eventID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "eventId is required"})
	}

	bypassCache := c.Query("bypassCache") == "true" || c.Query("refresh") == "true"
	data, err := overview.GetEventDashboardOverview(orgID, eventID, bypassCache)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": err.Error()})
	}

	return c.JSON(fiber.Map{
		"success": true,
		"data":    data,
	})
}
