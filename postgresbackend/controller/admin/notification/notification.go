package adminnotification

import (
	"ticpin-backend/models"
	notificationsvc "ticpin-backend/services/notification"

	"github.com/gofiber/fiber/v2"
)

type notificationRequest struct {
	Title            string                   `json:"title"`
	Description      string                   `json:"description"`
	ImageURL         string                   `json:"image_url"`
	TargetType       string                   `json:"target_type"`
	RecipientIDs     []string                 `json:"recipient_ids"`
	RecipientDetails []map[string]interface{} `json:"recipient_details"`
	Category         string                   `json:"category"`
	EntityID         string                   `json:"entity_id"`
	EntityName       string                   `json:"entity_name"`
	AudienceMode     string                   `json:"audience_mode"`
	BookingStatuses  []string                 `json:"booking_statuses"`
	DateFilter       string                   `json:"date_filter"`
}

func SendNotification(c *fiber.Ctx) error {
	var req notificationRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body"})
	}

	if req.Title == "" {
		return c.Status(400).JSON(fiber.Map{"error": "title is required"})
	}

	preview, err := notificationsvc.PreviewAudience(notificationsvc.AudienceRequest{
		TargetType:      req.TargetType,
		RecipientIDs:    req.RecipientIDs,
		Category:        req.Category,
		EntityID:        req.EntityID,
		EntityName:      req.EntityName,
		AudienceMode:    req.AudienceMode,
		BookingStatuses: req.BookingStatuses,
		DateFilter:      req.DateFilter,
	})
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}
	if preview.Count == 0 {
		return c.Status(400).JSON(fiber.Map{"error": "no recipients matched the selected audience"})
	}

	n := models.Notification{
		Title:        req.Title,
		Description:  req.Description,
		ImageURL:     req.ImageURL,
		TargetType:   req.TargetType,
		RecipientIDs: req.RecipientIDs,
		RecipientDetails: []map[string]interface{}{
			preview.Summary,
		},
	}

	if err := notificationsvc.Send(&n, notificationsvc.AudienceRequest{
		TargetType:      req.TargetType,
		RecipientIDs:    req.RecipientIDs,
		Category:        req.Category,
		EntityID:        req.EntityID,
		EntityName:      req.EntityName,
		AudienceMode:    req.AudienceMode,
		BookingStatuses: req.BookingStatuses,
		DateFilter:      req.DateFilter,
	}); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	return c.JSON(fiber.Map{
		"message":      "notification sent and saved",
		"notification": n,
		"audience":     preview,
	})
}

func PreviewNotificationAudience(c *fiber.Ctx) error {
	var req notificationRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body"})
	}

	preview, err := notificationsvc.PreviewAudience(notificationsvc.AudienceRequest{
		TargetType:      req.TargetType,
		RecipientIDs:    req.RecipientIDs,
		Category:        req.Category,
		EntityID:        req.EntityID,
		EntityName:      req.EntityName,
		AudienceMode:    req.AudienceMode,
		BookingStatuses: req.BookingStatuses,
		DateFilter:      req.DateFilter,
	})
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	return c.JSON(preview)
}

func ListNotifications(c *fiber.Ctx) error {
	list, err := notificationsvc.GetAll()
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	return c.JSON(list)
}
