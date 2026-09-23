package manualbooking

import (
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/models"
	manualbookingsvc "ticpin-backend/services/manualbooking"

	"github.com/gofiber/fiber/v2"
	"gorm.io/gorm"
)

type EventListItem struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Date      string `json:"date"`
	City      string `json:"city"`
	VenueName string `json:"venue_name"`
	Status    string `json:"status"`
}

func ListEvents(c *fiber.Ctx) error {
	q := strings.TrimSpace(c.Query("q"))
	var events []EventListItem
	db := config.DB.Model(&models.Event{}).Where("status = ?", "approved")
	if q != "" {
		db = db.Where("name ILIKE ? OR city ILIKE ?", "%"+q+"%", "%"+q+"%")
	}
	if err := db.Order("date asc").Limit(50).Scan(&events).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	return c.JSON(fiber.Map{"data": events})
}

func ListAdmins(c *fiber.Ctx) error {
	eventID := c.Params("id")
	if eventID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "event id is required"})
	}
	admins, err := manualbookingsvc.ListAdminsByEvent(eventID)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	return c.JSON(fiber.Map{"data": admins})
}

func CreateAdmin(c *fiber.Ctx) error {
	eventID := c.Params("id")
	var req struct {
		Email string `json:"email"`
		Name  string `json:"name"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body"})
	}
	req.Email = strings.TrimSpace(strings.ToLower(req.Email))
	if eventID == "" || req.Email == "" {
		return c.Status(400).JSON(fiber.Map{"error": "event id and email are required"})
	}

	// Ensure event exists
	var event models.Event
	if err := config.DB.Where("id = ? AND status = ?", eventID, "approved").First(&event).Error; err != nil {
		if err == gorm.ErrRecordNotFound {
			return c.Status(404).JSON(fiber.Map{"error": "event not found"})
		}
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	admin, err := manualbookingsvc.CreateAdmin(eventID, req.Email, req.Name)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}
	return c.Status(201).JSON(fiber.Map{
		"message": "manual booking admin created",
		"admin":   admin,
	})
}

func DeleteAdmin(c *fiber.Ctx) error {
	id := c.Params("id")
	if id == "" {
		return c.Status(400).JSON(fiber.Map{"error": "admin id is required"})
	}
	if err := manualbookingsvc.DeleteAdmin(id); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	return c.JSON(fiber.Map{"message": "manual booking admin deleted"})
}

func ListBookings(c *fiber.Ctx) error {
	eventID := strings.TrimSpace(c.Query("eventId"))
	bookings, err := manualbookingsvc.ListAllManualBookings(eventID)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	return c.JSON(fiber.Map{"data": bookings})
}
