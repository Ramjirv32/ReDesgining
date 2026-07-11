package event

import (
	"ticpin-backend/config"
	"ticpin-backend/models"
	cacheUtil "ticpin-backend/services/newadmin/cache"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

func ListEvents(c *fiber.Ctx) error {
	page := c.QueryInt("page", 1)
	limit := c.QueryInt("limit", 20)
	search := c.Query("search")
	offset := (page - 1) * limit

	var events []models.Event
	var total int64

	db := config.DB.Model(&models.Event{})
	if search != "" {
		db = db.Where("name ILIKE ? OR venue_name ILIKE ?", "%"+search+"%", "%"+search+"%")
	}

	// Bug fix #1: clone the query before Count so LIMIT/OFFSET don't bleed in
	db.Session(&gorm.Session{NewDB: true}).Count(&total)

	if err := db.Order("created_at desc").Limit(limit).Offset(offset).Find(&events).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	totalPages := (total + int64(limit) - 1) / int64(limit)

	return c.JSON(fiber.Map{
		"data":       events,
		"total":      total,
		"page":       page,
		"limit":      limit,
		"totalPages": totalPages,
	})
}

func GetEvent(c *fiber.Ctx) error {
	id := c.Params("id")
	var event models.Event
	err := config.DB.Preload("Guide").
		Preload("FAQs").
		Preload("Artists").
		Preload("Organizer").
		Preload("TicketCategories").
		Preload("Payment").
		Preload("PointsOfContact").
		Preload("SalesNotifications").
		Where("id = ?", id).First(&event).Error

	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "event listing not found"})
	}
	return c.JSON(event)
}

func CreateEvent(c *fiber.Ctx) error {
	var event models.Event
	if err := c.BodyParser(&event); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body: " + err.Error()})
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
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	cacheUtil.InvalidateCache("event")
	return c.JSON(fiber.Map{"message": "event listing created successfully", "data": event})
}

func UpdateEvent(c *fiber.Ctx) error {
	id := c.Params("id")
	var event models.Event
	if err := c.BodyParser(&event); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body: " + err.Error()})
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
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	cacheUtil.InvalidateCache("event")
	return c.JSON(fiber.Map{"message": "event listing updated successfully", "data": event})
}

func DeleteEvent(c *fiber.Ctx) error {
	id := c.Params("id")

	// Bug fix #6: cascade-delete all child records before deleting parent
	config.DB.Where("event_id = ?", id).Delete(&models.FAQ{})
	config.DB.Where("event_id = ?", id).Delete(&models.Artist{})
	config.DB.Where("event_id = ?", id).Delete(&models.TicketCategory{})
	config.DB.Where("event_id = ?", id).Delete(&models.ContactPerson{})
	config.DB.Where("event_id = ?", id).Delete(&models.SalesContact{})
	config.DB.Where("event_id = ?", id).Delete(&models.EventGuide{})
	config.DB.Where("event_id = ?", id).Delete(&models.PaymentDetails{})

	if err := config.DB.Where("id = ?", id).Delete(&models.Event{}).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}
	cacheUtil.InvalidateCache("event")
	return c.JSON(fiber.Map{"message": "event listing deleted successfully"})
}
