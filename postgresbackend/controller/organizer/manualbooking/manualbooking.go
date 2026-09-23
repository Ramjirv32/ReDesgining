package manualbooking

import (
	"errors"
	"strings"

	"ticpin-backend/config"
	"ticpin-backend/models"
	cachesvc "ticpin-backend/services/cache"
	manualbookingsvc "ticpin-backend/services/manualbooking"

	"github.com/gofiber/fiber/v2"
)

func requireOwnedEvent(organizerID, eventID string) error {
	var count int64
	if err := config.DB.Model(&models.Event{}).
		Where("id = ? AND organizer_id = ?", eventID, organizerID).
		Count(&count).Error; err != nil {
		return err
	}
	if count == 0 {
		return errors.New("event not found or not owned by this organizer")
	}
	return nil
}

func ListManualBookings(c *fiber.Ctx) error {
	organizerID, ok := c.Locals("organizerId").(string)
	if !ok || organizerID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "Unauthorized"})
	}

	eventID := strings.TrimSpace(c.Query("eventId"))
	if eventID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "eventId is required"})
	}
	if err := requireOwnedEvent(organizerID, eventID); err != nil {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": "You do not have permission to access this event."})
	}

	bookings, err := manualbookingsvc.ListAllManualBookings(eventID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	return c.JSON(fiber.Map{"data": bookings})
}

func CreateBooking(c *fiber.Ctx) error {
	organizerID, ok := c.Locals("organizerId").(string)
	if !ok || organizerID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "Unauthorized"})
	}

	type Request struct {
		EventID            string                 `json:"eventId"`
		CustomerName       string                 `json:"customerName"`
		CustomerPhone      string                 `json:"customerPhone"`
		CustomerEmail      string                 `json:"customerEmail"`
		Tickets            []models.BookingTicket `json:"tickets"`
		OrderAmount        float64                `json:"orderAmount"`
		BookingFee         float64                `json:"bookingFee"`
		PaymentMethod      string                 `json:"paymentMethod"`
		TransactionID      string                 `json:"transactionId"`
		OfflinePaymentMode string                 `json:"offlinePaymentMode"`
	}

	var req Request
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Invalid request body"})
	}

	if req.EventID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "eventId is required"})
	}
	if err := requireOwnedEvent(organizerID, req.EventID); err != nil {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": "You do not have permission to create bookings for this event."})
	}

	// To use the existing service CreateBooking, we need a ManualBookingAdmin.
	// Since the organizer is already authenticated, we create a virtual admin context.
	virtualAdmin := &models.ManualBookingAdmin{
		ID:       organizerID,
		EventID:  req.EventID,
		Email:    "organizer@ticpin.com", // Placeholder email for service layer
		Name:     "Organizer Admin",
		IsActive: true,
	}

	booking, manual, shortURL, qrImageURL, qrCodeID, err := manualbookingsvc.CreateBooking(
		virtualAdmin,
		req.CustomerName,
		req.CustomerPhone,
		req.CustomerEmail,
		req.Tickets,
		req.OrderAmount,
		req.BookingFee,
		req.PaymentMethod,
		req.TransactionID,
		req.OfflinePaymentMode,
	)

	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": err.Error()})
	}

	cachesvc.InvalidateOrganizerCache(organizerID)
	cachesvc.InvalidateEventCache(req.EventID)

	return c.JSON(fiber.Map{
		"message": "Manual booking created successfully",
		"data": fiber.Map{
			"booking":    booking,
			"manual":     manual,
			"shortUrl":   shortURL,
			"qrImageUrl": qrImageURL,
			"qrCodeId":   qrCodeID,
		},
	})
}
