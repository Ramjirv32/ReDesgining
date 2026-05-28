package profile

import (
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

func RequestEmailChange(c *fiber.Ctx) error {
	organizerID, ok := c.Locals("organizerId").(string)
	if !ok || organizerID == "" {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized"})
	}

	var organizer models.Organizer
	err := config.DB.Where("id = ?", organizerID).First(&organizer).Error
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "organizer not found"})
	}

	otp := config.GenerateOTP()
	expiry := time.Now().Add(10 * time.Minute)

	config.DB.Where("organizer_id = ?", organizerID).Delete(&models.EmailChangeVerification{})

	verification := models.EmailChangeVerification{
		OrganizerID: organizerID,
		OTP:         otp,
		Expiry:      expiry,
		CreatedAt:   time.Now(),
	}

	if err := config.DB.Create(&verification).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to store OTP"})
	}

	err = config.SendUnifiedOTP(organizer.Email, otp, "admin")
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to send email"})
	}

	return c.JSON(fiber.Map{"message": "OTP sent to your current email"})
}

func VerifyEmailChange(c *fiber.Ctx) error {
	organizerID, ok := c.Locals("organizerId").(string)
	if !ok || organizerID == "" {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized"})
	}

	var req struct {
		NewEmail string `json:"newEmail"`
		OTP      string `json:"otp"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request"})
	}
	req.NewEmail = strings.TrimSpace(strings.ToLower(req.NewEmail))
	if req.NewEmail == "" {
		return c.Status(400).JSON(fiber.Map{"error": "newEmail is required"})
	}

	var verification models.EmailChangeVerification
	err := config.DB.Where("organizer_id = ?", organizerID).First(&verification).Error
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "no OTP requested"})
	}

	if (config.Cfg.Env != "development" || req.OTP != "123456") && verification.OTP != req.OTP {
		return c.Status(400).JSON(fiber.Map{"error": "invalid OTP"})
	}

	if (config.Cfg.Env != "development" || req.OTP != "123456") && time.Now().After(verification.Expiry) {
		return c.Status(400).JSON(fiber.Map{"error": "OTP expired"})
	}

	var oldOrg models.Organizer
	config.DB.Where("id = ?", organizerID).First(&oldOrg)
	oldEmail := oldOrg.Email
	if strings.TrimSpace(strings.ToLower(oldEmail)) == req.NewEmail {
		return c.Status(400).JSON(fiber.Map{"error": "new email must be different"})
	}

	var dupOrg models.Organizer
	dupErr := config.DB.Where("email = ? AND id != ?", req.NewEmail, organizerID).First(&dupOrg).Error
	if dupErr == nil {
		return c.Status(400).JSON(fiber.Map{"error": "email already in use"})
	}

	err = config.DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Model(&models.Organizer{}).Where("id = ?", organizerID).Updates(map[string]interface{}{"email": req.NewEmail, "updated_at": time.Now()}).Error; err != nil {
			return err
		}

		tx.Model(&models.OrganizerProfile{}).Where("organizer_id = ?", organizerID).Updates(map[string]interface{}{"email": req.NewEmail, "updated_at": time.Now()})

		tx.Model(&models.OrganizerSetup{}).Where("organizer_id = ? AND backup_email = ?", organizerID, oldEmail).Updates(map[string]interface{}{"backup_email": req.NewEmail})

		var events []models.Event
		tx.Where("organizer_id = ?", organizerID).Find(&events)
		for i := range events {
			changed := false
			for j := range events[i].SalesNotifications {
				if events[i].SalesNotifications[j].Email == oldEmail {
					events[i].SalesNotifications[j].Email = req.NewEmail
					changed = true
				}
			}
			for j := range events[i].PointsOfContact {
				if events[i].PointsOfContact[j].Email == oldEmail {
					events[i].PointsOfContact[j].Email = req.NewEmail
					changed = true
				}
			}
			if changed {
				tx.Save(&events[i])
			}
		}

		var plays []models.Play
		tx.Where("organizer_id = ?", organizerID).Find(&plays)
		for i := range plays {
			changed := false
			for j := range plays[i].SalesNotifications {
				if plays[i].SalesNotifications[j].Email == oldEmail {
					plays[i].SalesNotifications[j].Email = req.NewEmail
					changed = true
				}
			}
			for j := range plays[i].PointsOfContact {
				if plays[i].PointsOfContact[j].Email == oldEmail {
					plays[i].PointsOfContact[j].Email = req.NewEmail
					changed = true
				}
			}
			if changed {
				tx.Save(&plays[i])
			}
		}

		tx.Where("organizer_id = ?", organizerID).Delete(&models.EmailChangeVerification{})

		// Create change log
		changeLog := models.OrganizerEmailChangeLog{
			ID:          uuid.New().String(),
			OrganizerID: organizerID,
			OldEmail:    oldEmail,
			NewEmail:    req.NewEmail,
			Status:      "verified",
			CreatedAt:   time.Now(),
		}
		if err := tx.Create(&changeLog).Error; err != nil {
			return err
		}

		return nil
	})

	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to verify email change"})
	}

	return c.JSON(fiber.Map{"message": "email updated successfully across all records"})
}
