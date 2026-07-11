package events

import (
	"fmt"
	"time"

	"github.com/gofiber/fiber/v2"

	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	eventservice "ticpin-backend/services/event"
)

// PHASE 2 FIX #5: Event publish workflow endpoints

// PublishEvent publishes a draft event and submits it for admin approval
func PublishEvent(c *fiber.Ctx) error {
	authOrgID, ok := c.Locals("organizerId").(string)
	if !ok || authOrgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}

	eventID := c.Params("id")

	// Get event
	event, err := eventservice.GetByID(eventID, true)
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{
			"error": "event not found",
		})
	}

	// Verify ownership
	if event.OrganizerID != authOrgID {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{
			"error": "you do not have permission to modify this event",
		})
	}

	// Validate event can be published
	if errors := validateEventForPublish(event); len(errors) > 0 {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error":  "event cannot be published - missing required fields",
			"errors": errors,
		})
	}

	// Only allow publishing draft events
	if event.Status != "draft" && event.Status != "rejected" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": fmt.Sprintf("only draft events can be published (current status: %s)", event.Status),
		})
	}

	// Update event status to pending
	now := time.Now()
	if err := config.DB.Model(&models.Event{}).
		Where("id = ?", eventID).
		Updates(map[string]interface{}{
			"status":     "pending",
			"updated_at": now,
		}).Error; err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
			"error": "failed to publish event",
		})
	}

	// Clear cache
	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("event")

	fmt.Printf("[Event Publish] Event %s submitted for approval by %s\n", eventID, authOrgID)

	return c.JSON(fiber.Map{
		"message": "event submitted for admin approval",
		"status":  "pending",
	})
}

// UnpublishEvent reverts a pending event back to draft
func UnpublishEvent(c *fiber.Ctx) error {
	authOrgID, ok := c.Locals("organizerId").(string)
	if !ok || authOrgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}

	eventID := c.Params("id")

	// Get event
	event, err := eventservice.GetByID(eventID, true)
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{
			"error": "event not found",
		})
	}

	// Verify ownership
	if event.OrganizerID != authOrgID {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{
			"error": "you do not have permission to modify this event",
		})
	}

	// Only allow unpublishing pending events
	if event.Status != "pending" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": fmt.Sprintf("only pending events can be unpublished (current status: %s)", event.Status),
		})
	}

	// Check if event has active bookings
	var bookingCount int64
	if err := config.DB.Model(&models.Booking{}).
		Where("event_id = ?", eventID).
		Count(&bookingCount).Error; err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
			"error": "failed to check bookings",
		})
	}

	if bookingCount > 0 {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": fmt.Sprintf("cannot unpublish event with %d active bookings", bookingCount),
		})
	}

	// Update event status back to draft
	now := time.Now()
	if err := config.DB.Model(&models.Event{}).
		Where("id = ?", eventID).
		Updates(map[string]interface{}{
			"status":     "draft",
			"updated_at": now,
		}).Error; err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
			"error": "failed to unpublish event",
		})
	}

	// Clear cache
	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("event")

	fmt.Printf("[Event Unpublish] Event %s reverted to draft by %s\n", eventID, authOrgID)

	return c.JSON(fiber.Map{
		"message": "event reverted to draft status",
		"status":  "draft",
	})
}

// GetEventStatus returns current event status and workflow information
func GetEventStatus(c *fiber.Ctx) error {
	authOrgID, ok := c.Locals("organizerId").(string)
	if !ok || authOrgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}

	eventID := c.Params("id")

	// Get event
	event, err := eventservice.GetByID(eventID, true)
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{
			"error": "event not found",
		})
	}

	// Verify ownership
	if event.OrganizerID != authOrgID {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{
			"error": "you do not have permission to view this event",
		})
	}

	// Get validation errors if in draft
	validationErrors := []string{}
	if event.Status == "draft" {
		validationErrors = validateEventForPublish(event)
	}

	// Get booking count
	var bookingCount int64
	config.DB.Model(&models.Booking{}).
		Where("event_id = ?", eventID).
		Count(&bookingCount)

	return c.JSON(fiber.Map{
		"eventId":           event.ID,
		"status":            event.Status,
		"canPublish":        event.Status == "draft" && len(validationErrors) == 0,
		"validationErrors":  validationErrors,
		"bookingCount":      bookingCount,
		"createdAt":         event.CreatedAt,
		"updatedAt":         event.UpdatedAt,
		"possibleActions":   getPossibleActions(event),
	})
}

// Helper functions

func validateEventForPublish(event *models.Event) []string {
	var errors []string

	if event.Name == "" {
		errors = append(errors, "event_name_required")
	}
	if event.Description == "" {
		errors = append(errors, "event_description_required")
	}
	if event.Category == "" {
		errors = append(errors, "event_category_required")
	}
	if event.City == "" {
		errors = append(errors, "event_city_required")
	}
	if event.VenueName == "" {
		errors = append(errors, "event_venue_name_required")
	}
	if event.Date.IsZero() {
		errors = append(errors, "event_date_required")
	}
	if event.Time == "" {
		errors = append(errors, "event_time_required")
	}

	// Check ticket categories
	if len(event.TicketCategories) == 0 {
		errors = append(errors, "no_ticket_categories")
	} else {
		totalCapacity := 0
		for _, tc := range event.TicketCategories {
			totalCapacity += tc.Capacity
		}

		if event.TotalTicketsAvailable > 0 && totalCapacity > event.TotalTicketsAvailable {
			errors = append(errors, "ticket_capacity_exceeds_total")
		}
	}

	// Check if at least one image is present
	if event.PortraitImageURL == "" && event.LandscapeImageURL == "" {
		errors = append(errors, "no_event_images")
	}

	return errors
}

func getPossibleActions(event *models.Event) []string {
	actions := []string{}

	switch event.Status {
	case "draft":
		actions = append(actions, "publish")
		actions = append(actions, "edit")
		actions = append(actions, "delete")
	case "pending":
		actions = append(actions, "unpublish")
		actions = append(actions, "edit")
	case "approved":
		actions = append(actions, "edit")
		// Can't delete approved events, admin must revoke approval first
	case "live":
		actions = append(actions, "edit")
		// Can't delete live events
	case "cancelled":
		actions = append(actions, "reactivate")
	}

	return actions
}
