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
	if itemID == "" {
		itemID = c.Query("itemId", "")
	}
	if itemID == "" {
		itemID = c.Query("eventId", "")
	}
	if itemID == "" {
		itemID = c.Query("event_id", "")
	}
	category := c.Query("category", "event")
	page := c.QueryInt("page", 1)
	if page < 1 {
		page = 1
	}
	limit := c.QueryInt("limit", 200)
	if limit < 1 || limit > 500 {
		limit = 200
	}
	offset := (page - 1) * limit

	bookings, err := payouts.GetPayoutBookings(organizerID, itemID, category, limit, offset)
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
		ItemIDAlt  string   `json:"itemId"`
		EventID    string   `json:"eventId"`
		EventIDAlt string   `json:"event_id"`
		Category   string   `json:"category"`
		BookingIDs []string `json:"booking_ids"`
	}

	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Invalid request body"})
	}

	targetID := req.ItemID
	if targetID == "" {
		targetID = req.ItemIDAlt
	}
	if targetID == "" {
		targetID = req.EventID
	}
	if targetID == "" {
		targetID = req.EventIDAlt
	}

	if targetID == "" || req.Category == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "item_id and category are required"})
	}

	err := payouts.TriggerInstantSettlement(organizerID, targetID, req.Category, req.BookingIDs)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	return c.JSON(fiber.Map{"success": true, "message": "Payout requested successfully"})
}
