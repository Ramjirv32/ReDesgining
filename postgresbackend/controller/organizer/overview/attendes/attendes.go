package attendes

import (
	"strconv"
	"ticpin-backend/services/organizer/attendes"

	"github.com/gofiber/fiber/v2"
)

func GetAttendeesListHandler(c *fiber.Ctx) error {
	orgID, ok := c.Locals("organizerId").(string)
	if !ok || orgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "Unauthorized"})
	}

	eventID := c.Query("eventId")
	if eventID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "eventId is required"})
	}

	query := c.Query("query")
	category := c.Query("category")
	gate := c.Query("gate")
	verifier := c.Query("verifier")
	status := c.Query("status")
	datePeriod := c.Query("datePeriod")
	fromDate := c.Query("fromDate")
	toDate := c.Query("toDate")
	timePeriod := c.Query("timePeriod")

	startMin, _ := strconv.Atoi(c.Query("startMinutes", "0"))
	endMin, _ := strconv.Atoi(c.Query("endMinutes", "1439"))

	page, _ := strconv.Atoi(c.Query("page", "1"))
	limit, _ := strconv.Atoi(c.Query("limit", "100"))

	data, err := attendes.GetAttendeesList(orgID, eventID, query, category, gate, verifier, status, datePeriod, fromDate, toDate, timePeriod, startMin, endMin, page, limit)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	return c.JSON(fiber.Map{
		"success": true,
		"data":    data,
	})
}

func VerifyAttendeeHandler(c *fiber.Ctx) error {
	orgID, ok := c.Locals("organizerId").(string)
	if !ok || orgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "Unauthorized"})
	}

	var req struct {
		BookingID string `json:"bookingId"`
		Gate      string `json:"gate"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Invalid request body"})
	}

	if req.BookingID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "bookingId is required"})
	}

	gate := req.Gate
	if gate == "" {
		gate = "Main Gate"
	}

	err := attendes.VerifyAttendee(orgID, req.BookingID, gate, "Organizer Dashboard")
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	return c.JSON(fiber.Map{
		"success": true,
		"message": "Attendee checked in successfully",
	})
}
