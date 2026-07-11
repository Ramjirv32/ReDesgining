package dining

import (
	"ticpin-backend/config"
	"ticpin-backend/models"
	cacheUtil "ticpin-backend/services/newadmin/cache"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

func ListDinings(c *fiber.Ctx) error {
	page := c.QueryInt("page", 1)
	limit := c.QueryInt("limit", 20)
	search := c.Query("search")
	offset := (page - 1) * limit

	var dinings []models.Dining
	var total int64

	db := config.DB.Model(&models.Dining{})
	if search != "" {
		db = db.Where("name ILIKE ? OR venue_name ILIKE ?", "%"+search+"%", "%"+search+"%")
	}

	// Bug fix #1: clone the query before Count so LIMIT/OFFSET don't bleed in
	db.Session(&gorm.Session{NewDB: true}).Count(&total)

	if err := db.Order("created_at desc").Limit(limit).Offset(offset).Find(&dinings).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	totalPages := (total + int64(limit) - 1) / int64(limit)

	return c.JSON(fiber.Map{
		"data":       dinings,
		"total":      total,
		"page":       page,
		"limit":      limit,
		"totalPages": totalPages,
	})
}

func GetDining(c *fiber.Ctx) error {
	id := c.Params("id")
	var dining models.Dining
	err := config.DB.Preload("Guide").
		Preload("FAQs").
		Preload("Payment").
		Preload("PointsOfContact").
		Preload("SalesNotifications").
		Where("id = ?", id).First(&dining).Error

	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "dining listing not found"})
	}
	return c.JSON(dining)
}

func CreateDining(c *fiber.Ctx) error {
	var dining models.Dining
	if err := c.BodyParser(&dining); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body"})
	}
	if dining.OrganizerID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "organizer_id is required"})
	}

	if dining.ID == "" {
		dining.ID = uuid.New().String()
	}
	dining.CreatedAt = time.Now()
	dining.UpdatedAt = time.Now()

	if err := config.DB.Session(&gorm.Session{FullSaveAssociations: true}).Create(&dining).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	cacheUtil.InvalidateCache("dining")
	return c.JSON(fiber.Map{"message": "dining listing created successfully", "data": dining})
}

func UpdateDining(c *fiber.Ctx) error {
	id := c.Params("id")
	var dining models.Dining
	if err := c.BodyParser(&dining); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body"})
	}

	var existing models.Dining
	if err := config.DB.Where("id = ?", id).First(&existing).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "dining listing not found"})
	}

	dining.ID = id
	if dining.OrganizerID == "" {
		dining.OrganizerID = existing.OrganizerID
	}
	dining.CreatedAt = existing.CreatedAt
	dining.UpdatedAt = time.Now()

	// Wrap child-record replacement and save in a single transaction.
	if err := config.DB.Transaction(func(tx *gorm.DB) error {
		tx.Where("dining_id = ?", id).Delete(&models.DiningFAQ{})
		tx.Where("dining_id = ?", id).Delete(&models.DiningContactPerson{})
		tx.Where("dining_id = ?", id).Delete(&models.DiningSalesContact{})
		tx.Where("dining_id = ?", id).Delete(&models.DiningGuide{})
		tx.Where("dining_id = ?", id).Delete(&models.DiningPaymentDetails{})
		return tx.Session(&gorm.Session{FullSaveAssociations: true}).Save(&dining).Error
	}); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	cacheUtil.InvalidateCache("dining")
	return c.JSON(fiber.Map{"message": "dining listing updated successfully", "data": dining})
}

func DeleteDining(c *fiber.Ctx) error {
	id := c.Params("id")

	// Bug fix #6: cascade-delete all child records before deleting parent
	config.DB.Where("dining_id = ?", id).Delete(&models.DiningFAQ{})
	config.DB.Where("dining_id = ?", id).Delete(&models.DiningContactPerson{})
	config.DB.Where("dining_id = ?", id).Delete(&models.DiningSalesContact{})
	config.DB.Where("dining_id = ?", id).Delete(&models.DiningGuide{})
	config.DB.Where("dining_id = ?", id).Delete(&models.DiningPaymentDetails{})

	if err := config.DB.Where("id = ?", id).Delete(&models.Dining{}).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}
	cacheUtil.InvalidateCache("dining")
	return c.JSON(fiber.Map{"message": "dining listing deleted successfully"})
}
