package profile

import (
	"encoding/json"
	"errors"
	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

func CreateProfile(c *fiber.Ctx) error {
	organizerID, ok := c.Locals("organizerId").(string)
	if !ok || organizerID == "" {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized"})
	}

	var profile models.OrganizerProfile
	if err := c.BodyParser(&profile); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": err.Error()})
	}

	profile.ID = uuid.New().String()
	profile.OrganizerID = organizerID
	profile.CreatedAt = time.Now()
	profile.UpdatedAt = time.Now()

	err := config.DB.Create(&profile).Error
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}
	cacheMgr := cache.NewCacheManager()
	cacheMgr.InvalidateEntityType("organizer")
	return c.JSON(profile)
}

func GetProfile(c *fiber.Ctx) error {
	organizerID, ok := c.Locals("organizerId").(string)
	if !ok || organizerID == "" {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized"})
	}

	cm := cache.NewCacheManager()
	if cached, ok := cm.GetEntity("organizer", organizerID); ok {
		return c.JSON(cached)
	}

	var profile models.OrganizerProfile
	err := config.DB.Where("organizer_id = ?", organizerID).First(&profile).Error
	if err != nil {
		var setup models.OrganizerSetup
		setupErr := config.DB.Where("organizer_id = ?", organizerID).First(&setup).Error
		if setupErr == nil && setup.PANName != "" {
			defaultProfile := models.OrganizerProfile{
				ID:          uuid.New().String(),
				OrganizerID: organizerID,
				Name:        setup.PANName,
				Email:       "",
				CreatedAt:   time.Now(),
				UpdatedAt:   time.Now(),
			}
			cm.SetEntity("organizer", organizerID, defaultProfile, cache.TTLMedium)
			return c.JSON(defaultProfile)
		}
		return c.Status(404).JSON(fiber.Map{"error": "profile not found"})
	}
	cm.SetEntity("organizer", organizerID, profile, cache.TTLMedium)
	return c.JSON(profile)
}

func UpdateProfile(c *fiber.Ctx) error {
	organizerID, ok := c.Locals("organizerId").(string)
	if !ok || organizerID == "" {
		organizerID = c.Params("id")
		if organizerID == "" {
			return c.Status(400).JSON(fiber.Map{"error": "organizerId required"})
		}
	}

	var body map[string]interface{}
	if err := c.BodyParser(&body); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": err.Error()})
	}

	delete(body, "id")
	delete(body, "_id")
	delete(body, "organizerId")
	delete(body, "organizer_id")
	delete(body, "createdAt")
	delete(body, "updatedAt")
	delete(body, "created_at")
	delete(body, "updated_at")
	body["updated_at"] = time.Now()

	// Map camelCase JSON keys to snake_case DB columns
	renameKeys := map[string]string{
		"profilePhoto":            "profile_photo",
		"preferredLanguage":       "preferred_language",
		"organizerCategory":       "organizer_category",
		"notificationPreferences": "notification_preferences",
	}
	for jsonKey, dbCol := range renameKeys {
		if val, exists := body[jsonKey]; exists {
			body[dbCol] = val
			delete(body, jsonKey)
		}
	}

	// Serialize any map or slice values in body to JSON string because GORM Updates(map)
	// does not automatically serialize nested maps/slices when using map[string]interface{} updates.
	for k, v := range body {
		switch val := v.(type) {
		case map[string]interface{}, []interface{}:
			bytes, err := json.Marshal(val)
			if err == nil {
				body[k] = string(bytes)
			}
		}
	}

	var original models.OrganizerProfile
	err := config.DB.Where("organizer_id = ?", organizerID).First(&original).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			// Create new if not found
			profile := models.OrganizerProfile{
				ID:          uuid.New().String(),
				OrganizerID: organizerID,
				CreatedAt:   time.Now(),
				UpdatedAt:   time.Now(),
			}
			if err := config.DB.Create(&profile).Error; err != nil {
				return c.Status(500).JSON(fiber.Map{"error": err.Error()})
			}
			// Re-query or update the newly created one
			config.DB.Where("organizer_id = ?", organizerID).First(&original)
		} else {
			return c.Status(500).JSON(fiber.Map{"error": err.Error()})
		}
	}

	err = config.DB.Model(&original).Updates(body).Error
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	cacheMgr := cache.NewCacheManager()
	cacheMgr.InvalidateEntityType("organizer")
	return c.JSON(fiber.Map{"message": "profile updated"})
}
