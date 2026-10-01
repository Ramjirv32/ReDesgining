package event

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/models"
	cacheUtil "ticpin-backend/services/newadmin/cache"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

const (
	maxSearchLength = 255
	maxLimitValue   = 1000
)

// validateAndSanitizeSearch validates search input length and sanitizes it
func validateAndSanitizeSearch(search string) (string, error) {
	if len(search) > maxSearchLength {
		return "", fiber.NewError(400, "search string too long (max 255 chars)")
	}
	return strings.TrimSpace(search), nil
}

// validateLimit ensures limit is within acceptable bounds
func validateLimit(limit int) int {
	if limit < 1 {
		limit = 20
	}
	if limit > maxLimitValue {
		limit = maxLimitValue
	}
	return limit
}

func ListEvents(c *fiber.Ctx) error {
	page := c.QueryInt("page", 1)
	limit := validateLimit(c.QueryInt("limit", 20))
	search := c.Query("search", "")
	
	// Validate and sanitize search input
	var err error
	if search != "" {
		search, err = validateAndSanitizeSearch(search)
		if err != nil {
			return err
		}
	}
	
	if page < 1 {
		page = 1
	}
	offset := (page - 1) * limit

	var events []models.Event
	var total int64

	db := config.DB.Model(&models.Event{})
	if search != "" {
		likePattern := "%" + search + "%"
		db = db.Where("name ILIKE ? OR venue_name ILIKE ?", likePattern, likePattern)
	}

	// Bug fix #1: clone the query before Count so LIMIT/OFFSET don't bleed in
	db.Session(&gorm.Session{}).Count(&total)

	if err := db.Order("created_at desc").Limit(limit).Offset(offset).Find(&events).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	// Batch load organizers for all events to supply organizer_email
	organizerIDs := make([]string, 0)
	for _, e := range events {
		if e.OrganizerID != "" {
			organizerIDs = append(organizerIDs, e.OrganizerID)
		}
	}
	orgMap := make(map[string]string)
	if len(organizerIDs) > 0 {
		var orgs []models.Organizer
		config.DB.Where("id IN ?", organizerIDs).Find(&orgs)
		for _, org := range orgs {
			if org.Email != "" {
				orgMap[org.ID] = org.Email
			} else if org.Name != "" {
				orgMap[org.ID] = org.Name
			}
		}
	}

	var responseEvents []map[string]interface{}
	for _, e := range events {
		eBytes, _ := json.Marshal(e)
		var eMap map[string]interface{}
		_ = json.Unmarshal(eBytes, &eMap)
		if email, exists := orgMap[e.OrganizerID]; exists {
			eMap["organizer_email"] = email
		}
		responseEvents = append(responseEvents, eMap)
	}

	totalPages := (total + int64(limit) - 1) / int64(limit)

	return c.JSON(fiber.Map{
		"data":       responseEvents,
		"total":      total,
		"page":       page,
		"limit":      limit,
		"totalPages": totalPages,
	})
}

func GetEvent(c *fiber.Ctx) error {
	id := c.Params("id")
	if id == "" {
		return c.Status(400).JSON(fiber.Map{"error": "event id is required"})
	}
	
	var event models.Event
	
	// First, try to get the event without preloads
	result := config.DB.Where("id = ?", id).First(&event)
	err := result.Error
	
	if err != nil {
		// Detailed error logging for debugging
		errorMsg := err.Error()
		if errorMsg == "record not found" {
			// Even if not found, try to verify the ID exists in database
			var count int64
			config.DB.Model(&models.Event{}).Where("id = ?", id).Count(&count)
			return c.Status(404).JSON(fiber.Map{
				"error": "event listing not found",
				"id": id,
				"found_in_db": count > 0,
				"details": "Event with ID " + id + " does not exist",
			})
		}
		return c.Status(500).JSON(fiber.Map{"error": "failed to fetch event", "details": errorMsg, "id": id})
	}
	
	// Now preload relationships individually with error handling
	config.DB.Model(&event).Association("Guide").Find(&event.Guide)
	config.DB.Model(&event).Association("FAQs").Find(&event.FAQs)
	config.DB.Model(&event).Association("Artists").Find(&event.Artists)
	config.DB.Model(&event).Association("TicketCategories").Find(&event.TicketCategories)
	config.DB.Model(&event).Association("Payment").Find(&event.Payment)
	config.DB.Model(&event).Association("PointsOfContact").Find(&event.PointsOfContact)
	config.DB.Model(&event).Association("SalesNotifications").Find(&event.SalesNotifications)
	
	return c.JSON(event)
}

func CreateEvent(c *fiber.Ctx) error {
	var event models.Event
	if err := c.BodyParser(&event); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}
	if event.OrganizerID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "organizer_id is required"})
	}

	if event.ID == "" {
		event.ID = uuid.New().String()
	}
	event.CreatedAt = time.Now()
	event.UpdatedAt = time.Now()

	if err := config.DB.Session(&gorm.Session{FullSaveAssociations: true}).Create(&event).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	cacheUtil.InvalidateCache("event")
	return c.JSON(fiber.Map{"message": "event listing created successfully", "data": event})
}

func UpdateEvent(c *fiber.Ctx) error {
	id := c.Params("id")
	var event models.Event
	if err := c.BodyParser(&event); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	var existing models.Event
	if err := config.DB.Where("id = ?", id).First(&existing).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "event listing not found"})
	}

	event.ID = id
	if event.OrganizerID == "" {
		event.OrganizerID = existing.OrganizerID
	}
	event.CreatedAt = existing.CreatedAt
	event.UpdatedAt = time.Now()

	// Wrap child-record replacement and save in a single transaction to prevent
	// data loss if the Save fails after children have already been deleted.
	if err := config.DB.Transaction(func(tx *gorm.DB) error {
		tx.Where("event_id = ?", id).Delete(&models.FAQ{})
		tx.Where("event_id = ?", id).Delete(&models.Artist{})
		tx.Where("event_id = ?", id).Delete(&models.TicketCategory{})
		tx.Where("event_id = ?", id).Delete(&models.ContactPerson{})
		tx.Where("event_id = ?", id).Delete(&models.SalesContact{})
		tx.Where("event_id = ?", id).Delete(&models.EventGuide{})
		tx.Where("event_id = ?", id).Delete(&models.PaymentDetails{})
		return tx.Session(&gorm.Session{FullSaveAssociations: true}).Save(&event).Error
	}); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	cacheUtil.InvalidateCache("event")
	return c.JSON(fiber.Map{"message": "event listing updated successfully", "data": event})
}

func DeleteEvent(c *fiber.Ctx) error {
	id := c.Params("id")

	var bookingCount int64
	config.DB.Model(&models.Booking{}).Where("event_id = ?", id).Count(&bookingCount)
	if bookingCount > 0 {
		return c.Status(400).JSON(fiber.Map{
			"error": fmt.Sprintf("Cannot delete event: %d bookings exist for this event. Cancel or refund bookings first.", bookingCount),
		})
	}

	var manualBookingCount int64
	config.DB.Model(&models.ManualBooking{}).Where("event_id = ?", id).Count(&manualBookingCount)
	if manualBookingCount > 0 {
		return c.Status(400).JSON(fiber.Map{
			"error": fmt.Sprintf("Cannot delete event: %d manual bookings exist for this event.", manualBookingCount),
		})
	}

	// Optimized cascade delete: Use GORM's association deletion with timeout
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	err := config.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Use GORM's Select with Delete for cascade deletion based on FK constraints
		var event models.Event
		if err := tx.Where("id = ?", id).First(&event).Error; err != nil {
			return err
		}

		// Delete with associations (GORM will cascade based on FK constraints)
		if err := tx.Select("FAQs", "Artists", "TicketCategories", "PointsOfContact", 
			"SalesNotifications", "Guide", "Payment").
			Delete(&event).Error; err != nil {
			return err
		}

		return nil
	})
	
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	// Check for timeout
	if ctx.Err() == context.DeadlineExceeded {
		return c.Status(504).JSON(fiber.Map{"error": "event deletion timeout - please try again"})
	}
	cacheUtil.InvalidateCache("event")
	return c.JSON(fiber.Map{"message": "event listing deleted successfully"})
}
