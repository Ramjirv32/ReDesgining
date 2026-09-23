package myevents

import (
	"strconv"
	"ticpin-backend/services/organizer/myevents"

	"github.com/gofiber/fiber/v2"
)

func GetMyEventsHandler(c *fiber.Ctx) error {
	orgID, ok := c.Locals("organizerId").(string)
	if !ok || orgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "Unauthorized"})
	}

	data, err := myevents.GetMyEvents(orgID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	return c.JSON(fiber.Map{
		"success": true,
		"data":    data,
	})
}

func GetEventBookingsHandler(c *fiber.Ctx) error {
	orgID, ok := c.Locals("organizerId").(string)
	if !ok || orgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "Unauthorized"})
	}

	eventID := c.Query("eventId")
	if eventID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "eventId is required"})
	}

	query := c.Query("query")
	tier := c.Query("tier")
	status := c.Query("status")
	emailStatus := c.Query("emailStatus")
	datePeriod := c.Query("datePeriod")
	fromDate := c.Query("fromDate")
	toDate := c.Query("toDate")

	page, _ := strconv.Atoi(c.Query("page", "1"))
	limit, _ := strconv.Atoi(c.Query("limit", "10"))
	if page < 1 {
		page = 1
	}
	if limit < 1 {
		limit = 10
	}

	data, err := myevents.GetEventBookings(orgID, eventID, query, tier, status, emailStatus, datePeriod, fromDate, toDate, page, limit)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	return c.JSON(fiber.Map{
		"success": true,
		"data":    data,
	})
}

type ResendConfirmationReq struct {
	BookingID string `json:"bookingId"`
}

func ResendConfirmationHandler(c *fiber.Ctx) error {
	orgID, ok := c.Locals("organizerId").(string)
	if !ok || orgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "Unauthorized"})
	}

	var req ResendConfirmationReq
	if err := c.BodyParser(&req); err != nil || req.BookingID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "bookingId is required"})
	}

	if err := myevents.ResendConfirmationEmail(orgID, req.BookingID); err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	return c.JSON(fiber.Map{
		"success": true,
		"message": "Confirmation email sent successfully",
	})
}
