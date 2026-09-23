package events

import (
	"encoding/json"
	"fmt"
	"log"
	"strings"
	"ticpin-backend/cache"
	"ticpin-backend/models"
	eventservice "ticpin-backend/services/event"
	"time"

	"github.com/gofiber/fiber/v2"
)

func eventMutationError(c *fiber.Ctx, operation string, err error) error {
	message := err.Error()
	lowerMessage := strings.ToLower(message)

	if strings.Contains(lowerMessage, "not verified") || strings.Contains(lowerMessage, "not approved") {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": message})
	}

	for _, validationMessage := range []string{
		"must be", "cannot be", "has already passed", "not found or not owned",
	} {
		if strings.Contains(lowerMessage, strings.ToLower(validationMessage)) {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": message})
		}
	}

	log.Printf("event %s failed for organizer %s: %v", operation, c.Locals("organizerId"), err)
	return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
		"error": "We couldn't save the event due to a server error. Please try again. If it continues, contact support.",
	})
}

func CreateOrganizerEvent(c *fiber.Ctx) error {
	authOrgID, ok := c.Locals("organizerId").(string)
	if !ok || authOrgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}

	var event models.Event
	if err := c.BodyParser(&event); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": "The event details could not be read. Please refresh the page and try again.",
		})
	}
	event.OrganizerID = authOrgID

	// CRITICAL FIX #1: Add missing required field validations
	if event.Name == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": "event name is required",
		})
	}
	if event.Description == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": "event description is required",
		})
	}
	if event.Category == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": "category is required",
		})
	}
	if event.City == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": "city is required",
		})
	}
	if event.VenueName == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": "venue name is required",
		})
	}
	if event.Date.IsZero() || event.Date.Before(time.Now().AddDate(0, 0, -1)) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": "event date cannot be in the past",
		})
	}

	if err := eventservice.Create(&event); err != nil {
		return eventMutationError(c, "creation", err)
	}

	return c.Status(fiber.StatusCreated).JSON(fiber.Map{
		"message": "event created successfully",
		"event":   event,
	})
}

func GetOrganizerEvents(c *fiber.Ctx) error {
	authOrgID, ok := c.Locals("organizerId").(string)
	if !ok || authOrgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}

	events, err := eventservice.GetByOrganizer(authOrgID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
			"error": "Something went wrong. Please try again.",
		})
	}
	return c.JSON(events)
}

// FIX #6: Add endpoint to get single event by ID (performance improvement)
func GetOrganizerEventByID(c *fiber.Ctx) error {
	authOrgID, ok := c.Locals("organizerId").(string)
	if !ok || authOrgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}
	eventID := c.Params("id")

	event, err := eventservice.GetByID(eventID, false)
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{
			"error": "event not found",
		})
	}

	// Verify ownership
	if event.OrganizerID != authOrgID {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{
			"error": "you do not have permission to view this event",
		})
	}

	return c.JSON(event)
}

func UpdateOrganizerEvent(c *fiber.Ctx) error {
	authOrgID, ok := c.Locals("organizerId").(string)
	if !ok || authOrgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}
	eventID := c.Params("id")

	var body models.Event
	if err := c.BodyParser(&body); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": "The updated event details could not be read. Please refresh the page and try again.",
		})
	}
	var suppliedFields map[string]json.RawMessage
	if err := json.Unmarshal(c.Body(), &suppliedFields); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "The updated event details are not valid JSON."})
	}
	body.OrganizerID = ""

	if err := eventservice.Update(eventID, authOrgID, &body, suppliedFields); err != nil {
		return eventMutationError(c, "update", err)
	}

	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("event")
	fmt.Printf("[Cache] Invalidated all event caches after update\n")
	return c.JSON(fiber.Map{"message": "event updated successfully"})
}

func DeleteOrganizerEvent(c *fiber.Ctx) error {
	authOrgID, ok := c.Locals("organizerId").(string)
	if !ok || authOrgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}
	eventID := c.Params("id")

	if err := eventservice.Delete(eventID, authOrgID); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": "Something went wrong. Please try again.",
		})
	}

	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("event")
	fmt.Printf("[Cache] Invalidated all event caches after delete\n")
	return c.JSON(fiber.Map{"message": "event deleted successfully"})
}
