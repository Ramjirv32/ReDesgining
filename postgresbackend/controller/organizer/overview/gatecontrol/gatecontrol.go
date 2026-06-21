package gatecontrol

import (
	"strconv"
	"ticpin-backend/config"
	"ticpin-backend/models"
	attendessvc "ticpin-backend/services/organizer/attendes"
	gatecontrolsvc "ticpin-backend/services/organizer/gatecontrol"

	"github.com/gofiber/fiber/v2"
)

// GetGateLogs handles fetching gate control logs and statistics
func GetGateLogs(c *fiber.Ctx) error {
	organizerID, ok := c.Locals("organizerId").(string)
	if !ok || organizerID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "Unauthorized"})
	}
	eventID := c.Query("eventId", "")
	if eventID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"success": false,
			"error":   "eventId is required",
		})
	}

	query := c.Query("query", "")
	gate := c.Query("gate", "")
	status := c.Query("status", "")
	page, _ := strconv.Atoi(c.Query("page", "1"))
	limit, _ := strconv.Atoi(c.Query("limit", "100"))

	if page < 1 {
		page = 1
	}
	if limit < 1 {
		limit = 100
	}

	data, err := gatecontrolsvc.GetGateControlData(organizerID, eventID, query, gate, status, page, limit)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
			"success": false,
			"error":   "Failed to fetch gate control data",
		})
	}

	return c.JSON(fiber.Map{
		"success": true,
		"data":    data,
	})
}

// EditGateLog handles updating the gate of a specific log
func EditGateLog(c *fiber.Ctx) error {
	organizerID, ok := c.Locals("organizerId").(string)
	if !ok || organizerID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "Unauthorized"})
	}
	logID := c.Params("id")
	if logID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"success": false,
			"error":   "log id is required",
		})
	}

	var req struct {
		EventID string `json:"eventId"`
		Gate    string `json:"gate"`
	}

	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"success": false,
			"error":   "Invalid request payload",
		})
	}

	if req.EventID == "" || req.Gate == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"success": false,
			"error":   "eventId and gate are required",
		})
	}

	err := gatecontrolsvc.EditGateLog(organizerID, req.EventID, logID, req.Gate)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
			"success": false,
			"error":   "Failed to update gate log",
		})
	}

	return c.JSON(fiber.Map{
		"success": true,
		"message": "Gate log updated successfully",
	})
}

// DeleteGateLog handles deleting a gate log
func DeleteGateLog(c *fiber.Ctx) error {
	organizerID, ok := c.Locals("organizerId").(string)
	if !ok || organizerID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "Unauthorized"})
	}
	logID := c.Params("id")
	if logID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"success": false,
			"error":   "log id is required",
		})
	}

	var req struct {
		EventID string `json:"eventId"`
	}

	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"success": false,
			"error":   "Invalid request payload",
		})
	}

	if req.EventID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"success": false,
			"error":   "eventId is required",
		})
	}

	err := gatecontrolsvc.DeleteGateLog(organizerID, req.EventID, logID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
			"success": false,
			"error":   "Failed to delete gate log",
		})
	}

	return c.JSON(fiber.Map{
		"success": true,
		"message": "Gate log deleted successfully",
	})
}

// ManualVerify handles admin override for ticket check-in
func ManualVerify(c *fiber.Ctx) error {
	organizerID, ok := c.Locals("organizerId").(string)
	if !ok || organizerID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "Unauthorized"})
	}

	var req struct {
		EventID   string `json:"eventId"`
		BookingID string `json:"bookingId"`
	}

	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	if req.EventID == "" || req.BookingID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "eventId and bookingId are required"})
	}

	var booking models.Booking
	if err := config.DB.Where("booking_id = ? AND event_id = ? AND organizer_id = ?", req.BookingID, req.EventID, organizerID).First(&booking).Error; err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"error": "Booking not found for this event"})
	}

	if err := attendessvc.VerifyAttendee(organizerID, req.BookingID, "Admin Panel", "Admin Override"); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": err.Error()})
	}

	return c.JSON(fiber.Map{"success": true})
}
