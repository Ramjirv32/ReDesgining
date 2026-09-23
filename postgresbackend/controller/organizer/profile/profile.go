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
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	profile.ID = uuid.New().String()
	profile.OrganizerID = organizerID
	profile.CreatedAt = time.Now()
	profile.UpdatedAt = time.Now()

	err := config.DB.Create(&profile).Error
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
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

	var profile models.OrganizerProfile
	err := config.DB.Where("organizer_id = ?", organizerID).First(&profile).Error
	if err != nil {
		// If profile not found, let's create a default blank profile record in DB
		var org models.Organizer
		_ = config.DB.Where("id = ?", organizerID).First(&org).Error

		var setup models.OrganizerSetup
		setupName := ""
		if setupErr := config.DB.Where("organizer_id = ?", organizerID).First(&setup).Error; setupErr == nil {
			setupName = setup.PANName
		}

		profile = models.OrganizerProfile{
			ID:                uuid.New().String(),
			OrganizerID:       organizerID,
			Name:              setupName,
			OrganizerCategory: []string{},
			CreatedAt:         time.Now(),
			UpdatedAt:         time.Now(),
		}

		if err := config.DB.Create(&profile).Error; err != nil {
			return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
		}
	}

	// Populate virtual fields for JSON compatibility
	var org models.Organizer
	if err := config.DB.Where("id = ?", organizerID).First(&org).Error; err == nil {
		profile.Email = org.Email
		profile.Phone = org.Phone
	}
	profile.GPS = models.GPS{
		Lat: profile.Latitude,
		Lng: profile.Longitude,
	}

	cm := cache.NewCacheManager()
	cm.SetEntity("organizer", organizerID, profile, cache.TTLMedium)
	return c.JSON(profile)
}

type UpdateProfileRequest struct {
	Name                    *string                         `json:"name"`
	OrganizerCategory       *[]string                       `json:"organizerCategory"`
	Address                 *string                         `json:"address"`
	Street                  *string                         `json:"street"`
	City                    *string                         `json:"city"`
	District                *string                         `json:"district"`
	State                   *string                         `json:"state"`
	Country                 *string                         `json:"country"`
	Latitude                *float64                        `json:"latitude"`
	Longitude               *float64                        `json:"longitude"`
	ProfilePhoto            *string                         `json:"profilePhoto"`
	DOB                     *string                         `json:"dob"`
	Gender                  *string                         `json:"gender"`
	NotificationPreferences *models.NotificationPreferences `json:"notificationPreferences"`
	PreferredLanguage       *string                         `json:"preferredLanguage"`
	GPS                     *models.GPS                     `json:"gps"`
}

func UpdateProfile(c *fiber.Ctx) error {
	organizerID, ok := c.Locals("organizerId").(string)
	if !ok || organizerID == "" {
		organizerID = c.Params("id")
		if organizerID == "" {
			return c.Status(400).JSON(fiber.Map{"error": "organizerId required"})
		}
	}

	var req UpdateProfileRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	updateData := map[string]interface{}{}
	if req.Name != nil {
		updateData["name"] = *req.Name
	}
	if req.OrganizerCategory != nil {
		bytes, err := json.Marshal(*req.OrganizerCategory)
		if err == nil {
			updateData["organizer_category"] = string(bytes)
		}
	}
	if req.Address != nil {
		updateData["address"] = *req.Address
	}
	if req.Street != nil {
		updateData["street"] = *req.Street
	}
	if req.City != nil {
		updateData["city"] = *req.City
	}
	if req.District != nil {
		updateData["district"] = *req.District
	}
	if req.State != nil {
		updateData["state"] = *req.State
	}
	if req.Country != nil {
		updateData["country"] = *req.Country
	}
	if req.Latitude != nil {
		updateData["latitude"] = *req.Latitude
	}
	if req.Longitude != nil {
		updateData["longitude"] = *req.Longitude
	}
	if req.ProfilePhoto != nil {
		updateData["profile_photo"] = *req.ProfilePhoto
	}
	if req.DOB != nil {
		updateData["dob"] = *req.DOB
	}
	if req.Gender != nil {
		updateData["gender"] = *req.Gender
	}
	if req.PreferredLanguage != nil {
		updateData["preferred_language"] = *req.PreferredLanguage
	}
	if req.NotificationPreferences != nil {
		bytes, err := json.Marshal(*req.NotificationPreferences)
		if err == nil {
			updateData["notification_preferences"] = string(bytes)
		}
	}
	if req.GPS != nil {
		updateData["latitude"] = req.GPS.Lat
		updateData["longitude"] = req.GPS.Lng
	}
	updateData["updated_at"] = time.Now()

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
				return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
			}
			// Re-query or update the newly created one
			config.DB.Where("organizer_id = ?", organizerID).First(&original)
		} else {
			return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
		}
	}

	err = config.DB.Model(&original).Updates(updateData).Error
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	cacheMgr := cache.NewCacheManager()
	cacheMgr.InvalidateEntityType("organizer")
	return c.JSON(fiber.Map{"message": "profile updated"})
}
