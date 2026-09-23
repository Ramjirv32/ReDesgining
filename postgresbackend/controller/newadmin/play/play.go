package play

import (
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

func ListPlays(c *fiber.Ctx) error {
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

	var plays []models.Play
	var total int64

	db := config.DB.Model(&models.Play{})
	if search != "" {
		likePattern := "%" + search + "%"
		db = db.Where("name ILIKE ? OR venue_name ILIKE ?", likePattern, likePattern)
	}

	// Bug fix #1: clone the query before Count so LIMIT/OFFSET don't bleed in
	db.Session(&gorm.Session{}).Count(&total)

	if err := db.Order("created_at desc").Limit(limit).Offset(offset).Find(&plays).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	totalPages := (total + int64(limit) - 1) / int64(limit)

	return c.JSON(fiber.Map{
		"data":       plays,
		"total":      total,
		"page":       page,
		"limit":      limit,
		"totalPages": totalPages,
	})
}

func GetPlay(c *fiber.Ctx) error {
	id := c.Params("id")
	var play models.Play
	err := config.DB.Preload("Courts").
		Preload("Guide").
		Preload("PricingPlans").
		Preload("CustomAvailabilities").
		Preload("FAQs").
		Preload("Payment").
		Preload("PointsOfContact").
		Preload("SalesNotifications").
		Where("id = ?", id).First(&play).Error

	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "play listing not found"})
	}
	return c.JSON(play)
}

func CreatePlay(c *fiber.Ctx) error {
	var play models.Play
	if err := c.BodyParser(&play); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body"})
	}
	if play.OrganizerID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "organizer_id is required"})
	}

	if play.ID == "" {
		play.ID = uuid.New().String()
	}
	play.CreatedAt = time.Now()
	play.UpdatedAt = time.Now()

	// Ensure all Courts get generated with UUID keys if empty
	for i := range play.Courts {
		if play.Courts[i].ID == "" {
			play.Courts[i].ID = uuid.New().String()
		}
	}

	if err := config.DB.Session(&gorm.Session{FullSaveAssociations: true}).Create(&play).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	cacheUtil.InvalidateCache("play")
	return c.JSON(fiber.Map{"message": "play listing created successfully", "data": play})
}

func UpdatePlay(c *fiber.Ctx) error {
	id := c.Params("id")
	var play models.Play
	if err := c.BodyParser(&play); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body"})
	}

	var existing models.Play
	if err := config.DB.Where("id = ?", id).First(&existing).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "play listing not found"})
	}

	play.ID = id
	if play.OrganizerID == "" {
		play.OrganizerID = existing.OrganizerID
	}
	play.CreatedAt = existing.CreatedAt
	play.UpdatedAt = time.Now()

	for i := range play.Courts {
		if play.Courts[i].ID == "" {
			play.Courts[i].ID = uuid.New().String()
		}
	}

	// Wrap child-record replacement and save in a single transaction.
	if err := config.DB.Transaction(func(tx *gorm.DB) error {
		tx.Where("play_id = ?", id).Delete(&models.Court{})
		tx.Where("play_id = ?", id).Delete(&models.PlayPricingPlan{})
		tx.Where("play_id = ?", id).Delete(&models.PlayCustomAvailability{})
		tx.Where("play_id = ?", id).Delete(&models.PlayFAQ{})
		tx.Where("play_id = ?", id).Delete(&models.PlayContactPerson{})
		tx.Where("play_id = ?", id).Delete(&models.PlaySalesContact{})
		tx.Where("play_id = ?", id).Delete(&models.PlayGuide{})
		tx.Where("play_id = ?", id).Delete(&models.PlayPaymentDetails{})
		return tx.Session(&gorm.Session{FullSaveAssociations: true}).Save(&play).Error
	}); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	cacheUtil.InvalidateCache("play")
	return c.JSON(fiber.Map{"message": "play listing updated successfully", "data": play})
}

func DeletePlay(c *fiber.Ctx) error {
	id := c.Params("id")

	// Bug fix #6: cascade-delete all child records before deleting parent
	config.DB.Where("play_id = ?", id).Delete(&models.Court{})
	config.DB.Where("play_id = ?", id).Delete(&models.PlayPricingPlan{})
	config.DB.Where("play_id = ?", id).Delete(&models.PlayCustomAvailability{})
	config.DB.Where("play_id = ?", id).Delete(&models.PlayFAQ{})
	config.DB.Where("play_id = ?", id).Delete(&models.PlayContactPerson{})
	config.DB.Where("play_id = ?", id).Delete(&models.PlaySalesContact{})
	config.DB.Where("play_id = ?", id).Delete(&models.PlayGuide{})
	config.DB.Where("play_id = ?", id).Delete(&models.PlayPaymentDetails{})

	if err := config.DB.Where("id = ?", id).Delete(&models.Play{}).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	cacheUtil.InvalidateCache("play")
	return c.JSON(fiber.Map{"message": "play listing deleted successfully"})
}
