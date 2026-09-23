package mobile

import (
	// "fmt"
	"ticpin-backend/config"
	mobileservice "ticpin-backend/services/mobile"

	"github.com/gofiber/fiber/v2"
)

// GetMobileBookingHistory retrieves booking history for mobile clients
func GetMobileBookingHistory(c *fiber.Ctx) error {
	if config.DB == nil {
		return c.Status(503).JSON(fiber.Map{"error": "database not connected"})
	}

	authUserID, _ := c.Locals("userId").(string)
	authPhone, _ := c.Locals("phone").(string)

	if authUserID == "" && authPhone == "" {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized: user session not found"})
	}

	bookings, err := mobileservice.GetBookingHistory(authUserID, authPhone)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	return c.JSON(bookings)
}

// GetMobileBookingDetails retrieves details of a specific booking for mobile clients
func GetMobileBookingDetails(c *fiber.Ctx) error {
	if config.DB == nil {
		return c.Status(503).JSON(fiber.Map{"error": "database not connected"})
	}

	bookingID := c.Params("id")
	if bookingID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "booking ID is required"})
	}

	authUserID, _ := c.Locals("userId").(string)
	authPhone, _ := c.Locals("phone").(string)

	if authUserID == "" && authPhone == "" {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized: user session not found"})
	}

	booking, err := mobileservice.GetBookingDetails(bookingID, authUserID, authPhone)
	if err != nil {
		if err.Error() == "booking not found" {
			return c.Status(404).JSON(fiber.Map{"error": "booking not found"})
		}
		if err.Error() == "access denied" {
			return c.Status(403).JSON(fiber.Map{"error": "access denied: you do not own this booking"})
		}
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	return c.JSON(booking)
}
