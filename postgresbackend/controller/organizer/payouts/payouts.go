package payouts

import (
	"ticpin-backend/services/organizer/payouts"
	"github.com/gofiber/fiber/v2"
)

// GetPayoutsList fetches the settlement history for an organizer
func GetPayoutsList(c *fiber.Ctx) error {
	organizerID, ok := c.Locals("organizerId").(string)
	if !ok || organizerID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "Unauthorized"})
	}

	itemID := c.Query("item_id", "")
	category := c.Query("category", "event")

	bookings, err := payouts.GetPayoutBookings(organizerID, itemID, category)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "failed to load payouts"})
	}

	return c.JSON(fiber.Map{"bookings": bookings})
}

// TriggerPayout initiates a settlement request for the day's payments
func TriggerPayout(c *fiber.Ctx) error {
	organizerID, ok := c.Locals("organizerId").(string)
	if !ok || organizerID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "Unauthorized"})
	}

	var req struct {
		ItemID     string   `json:"item_id"`
		Category   string   `json:"category"`
		BookingIDs []string `json:"booking_ids"`
	}

	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Invalid request body"})
	}

	if req.ItemID == "" || req.Category == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "item_id and category are required"})
	}

	err := payouts.TriggerInstantSettlement(organizerID, req.ItemID, req.Category, req.BookingIDs)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	return c.JSON(fiber.Map{"success": true, "message": "Payout requested successfully"})
}
