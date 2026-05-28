package profile

import (
	"fmt"
	"regexp"
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

func RequestMobileChange(c *fiber.Ctx) error {
	organizerID, ok := c.Locals("organizerId").(string)
	if !ok || organizerID == "" {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized"})
	}

	var req struct {
		NewMobile string `json:"newMobile"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request"})
	}
	req.NewMobile = strings.TrimSpace(req.NewMobile)

	// Validate mobile number format (10 digits)
	if matched, _ := regexp.MatchString(`^[6-9]\d{9}$`, req.NewMobile); !matched {
		return c.Status(400).JSON(fiber.Map{"error": "invalid phone number: must be 10 digits starting with 6-9"})
	}

	var organizer models.Organizer
	err := config.DB.Where("id = ?", organizerID).First(&organizer).Error
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "organizer not found"})
	}

	if organizer.Phone == req.NewMobile {
		return c.Status(400).JSON(fiber.Map{"error": "new mobile number must be different"})
	}

	// Uniqueness checks
	var dupOrg models.Organizer
	if err := config.DB.Where("phone = ? AND id != ?", req.NewMobile, organizerID).First(&dupOrg).Error; err == nil {
		return c.Status(400).JSON(fiber.Map{"error": "mobile number already in use by another organizer"})
	}

	var dupSetup models.OrganizerSetup
	if err := config.DB.Where("phone = ? AND organizer_id != ?", req.NewMobile, organizerID).First(&dupSetup).Error; err == nil {
		return c.Status(400).JSON(fiber.Map{"error": "mobile number already in use in another organizer's setup"})
	}

	otp := config.GenerateOTP()
	expiry := time.Now().Add(10 * time.Minute)

	// Clean any previous mobile change verification for this organizer
	config.DB.Where("organizer_id = ?", organizerID).Delete(&models.MobileChangeVerification{})

	verification := models.MobileChangeVerification{
		OrganizerID: organizerID,
		OTP:         otp,
		NewMobile:   req.NewMobile,
		Expiry:      expiry,
		CreatedAt:   time.Now(),
	}

	if err := config.DB.Create(&verification).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to store OTP"})
	}

	// Send OTP (Mock SMS in local setup)
	fmt.Printf("[MOCK SMS] Sending OTP %s to %s for mobile change\n", otp, req.NewMobile)

	return c.JSON(fiber.Map{"message": "OTP sent to your new mobile number"})
}

func VerifyMobileChange(c *fiber.Ctx) error {
	organizerID, ok := c.Locals("organizerId").(string)
	if !ok || organizerID == "" {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized"})
	}

	var req struct {
		NewMobile string `json:"newMobile"`
		OTP       string `json:"otp"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request"})
	}
	req.NewMobile = strings.TrimSpace(req.NewMobile)

	var verification models.MobileChangeVerification
	err := config.DB.Where("organizer_id = ?", organizerID).First(&verification).Error
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "no OTP requested"})
	}

	if verification.NewMobile != req.NewMobile {
		return c.Status(400).JSON(fiber.Map{"error": "new mobile number does not match current request"})
	}

	if (config.Cfg.Env != "development" || req.OTP != "123456") && verification.OTP != req.OTP {
		return c.Status(400).JSON(fiber.Map{"error": "invalid OTP"})
	}

	if (config.Cfg.Env != "development" || req.OTP != "123456") && time.Now().After(verification.Expiry) {
		return c.Status(400).JSON(fiber.Map{"error": "OTP expired"})
	}

	var oldOrg models.Organizer
	if err := config.DB.Where("id = ?", organizerID).First(&oldOrg).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "organizer not found"})
	}
	oldMobile := oldOrg.Phone

	// Check duplicates again right before updating
	var dupOrg models.Organizer
	if err := config.DB.Where("phone = ? AND id != ?", req.NewMobile, organizerID).First(&dupOrg).Error; err == nil {
		return c.Status(400).JSON(fiber.Map{"error": "mobile number already in use"})
	}

	err = config.DB.Transaction(func(tx *gorm.DB) error {
		// 1. Update in organizers table
		if err := tx.Model(&models.Organizer{}).Where("id = ?", organizerID).Updates(map[string]interface{}{"phone": req.NewMobile, "updated_at": time.Now()}).Error; err != nil {
			return err
		}

		// 2. Update in organizer_profiles table
		tx.Model(&models.OrganizerProfile{}).Where("organizer_id = ?", organizerID).Updates(map[string]interface{}{"phone": req.NewMobile, "updated_at": time.Now()})

		// 3. Update in organizer_setups table
		tx.Model(&models.OrganizerSetup{}).Where("organizer_id = ?", organizerID).Updates(map[string]interface{}{"phone": req.NewMobile, "updated_at": time.Now()})

		// 4. Update in related events (SalesNotifications & PointsOfContact)
		var events []models.Event
		tx.Where("organizer_id = ?", organizerID).Find(&events)
		for i := range events {
			changed := false
			for j := range events[i].SalesNotifications {
				if events[i].SalesNotifications[j].Mobile == oldMobile {
					events[i].SalesNotifications[j].Mobile = req.NewMobile
					changed = true
				}
			}
			for j := range events[i].PointsOfContact {
				if events[i].PointsOfContact[j].Mobile == oldMobile {
					events[i].PointsOfContact[j].Mobile = req.NewMobile
					changed = true
				}
			}
			if changed {
				tx.Save(&events[i])
			}
		}

		// 5. Update in related plays (SalesNotifications & PointsOfContact)
		var plays []models.Play
		tx.Where("organizer_id = ?", organizerID).Find(&plays)
		for i := range plays {
			changed := false
			for j := range plays[i].SalesNotifications {
				if plays[i].SalesNotifications[j].Mobile == oldMobile {
					plays[i].SalesNotifications[j].Mobile = req.NewMobile
					changed = true
				}
			}
			for j := range plays[i].PointsOfContact {
				if plays[i].PointsOfContact[j].Mobile == oldMobile {
					plays[i].PointsOfContact[j].Mobile = req.NewMobile
					changed = true
				}
			}
			if changed {
				tx.Save(&plays[i])
			}
		}

		// 6. Delete verification record
		tx.Where("organizer_id = ?", organizerID).Delete(&models.MobileChangeVerification{})

		// 7. Write to change log
		changeLog := models.OrganizerMobileChangeLog{
			ID:          uuid.New().String(),
			OrganizerID: organizerID,
			OldMobile:   oldMobile,
			NewMobile:   req.NewMobile,
			Status:      "verified",
			CreatedAt:   time.Now(),
		}
		if err := tx.Create(&changeLog).Error; err != nil {
			return err
		}

		return nil
	})

	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to verify mobile number change"})
	}

	return c.JSON(fiber.Map{"message": "mobile number updated successfully across all records"})
}
