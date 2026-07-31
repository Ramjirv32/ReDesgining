package manualbooking

import (
	"strings"

	manualbookingsvc "ticpin-backend/services/manualbooking"

	"github.com/gofiber/fiber/v2"
)

func ListManualBookings(c *fiber.Ctx) error {
	organizerID, ok := c.Locals("organizerId").(string)
	if !ok || organizerID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "Unauthorized"})
	}

	eventID := strings.TrimSpace(c.Query("eventId"))
	if eventID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "eventId is required"})
	}

	bookings, err := manualbookingsvc.ListAllManualBookings(eventID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": err.Error()})
	}

	return c.JSON(fiber.Map{"data": bookings})
}
