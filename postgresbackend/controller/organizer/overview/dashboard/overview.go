package dashboard

import (
	"ticpin-backend/services/organizer/overview"
	"time"

	"github.com/gofiber/fiber/v2"
)

// GetDashboardOverviewHandler fetches all metrics for the organizer's selected event
func GetDashboardOverviewHandler(c *fiber.Ctx) error {
	orgID, _ := c.Locals("organizerId").(string)
	isAdmin, _ := c.Locals("isAdmin").(bool)
	role, _ := c.Locals("role").(string)
	if !isAdmin && role != "admin" && orgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "Unauthorized"})
	}
	if isAdmin || role == "admin" {
		isAdmin = true
	}

	eventID := c.Query("eventId")
	if eventID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "eventId is required"})
	}

	bypassCache := c.Query("bypassCache") == "true" || c.Query("refresh") == "true"
	var fromDate, toDate *time.Time
	if c.Query("fromDate") != "" || c.Query("toDate") != "" {
		start, err := time.Parse("2006-01-02", c.Query("fromDate"))
		if err != nil {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "valid fromDate is required"})
		}
		end, err := time.Parse("2006-01-02", c.Query("toDate"))
		if err != nil || end.Before(start) {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "valid toDate on or after fromDate is required"})
		}
		end = end.Add(24*time.Hour - time.Nanosecond)
		fromDate, toDate = &start, &end
		bypassCache = true
	}
	data, err := overview.GetEventDashboardOverview(orgID, eventID, isAdmin, bypassCache, fromDate, toDate)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	return c.JSON(fiber.Map{
		"success": true,
		"data":    data,
	})
}
