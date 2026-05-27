package panctrl

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/gofiber/fiber/v2"
)

// GetPANCard generates a signed URL for viewing PAN card (admin only)
func GetPANCard(c *fiber.Ctx) error {
	organizerID := c.Params("id")
	if organizerID == "" {
		return c.Status(400).JSON(fiber.Map{
			"error": "Organizer ID is required",
		})
	}

	role := c.Locals("role").(string)
	if role != "admin" {
		return c.Status(403).JSON(fiber.Map{
			"error": "Access denied. Admin only.",
		})
	}

	var organizer models.Organizer
	err := config.DB.Where("id = ?", organizerID).First(&organizer).Error
	if err != nil {
		return c.Status(404).JSON(fiber.Map{
			"error": "Organizer not found",
		})
	}

	if organizer.PANCardPublicID == "" && organizer.PANCardURL == "" {
		return c.Status(404).JSON(fiber.Map{
			"error": "PAN card not uploaded",
		})
	}

	var signedURL string
	if organizer.PANCardPublicID != "" {
		signedURL, err = config.GenerateSignedPANURL(organizer.PANCardPublicID, 5)
		if err != nil {
			return c.Status(500).JSON(fiber.Map{
				"error": "Failed to generate signed URL",
			})
		}
	} else {
		signedURL = organizer.PANCardURL
	}

	status := organizer.PANCardStatus
	if status == "" && (organizer.PANCardPublicID != "" || organizer.PANCardURL != "") {
		status = "uploaded"
	}

	return c.JSON(fiber.Map{
		"url":            signedURL,
		"expires_in":     5 * 60,
		"organizer_name": organizer.Name,
		"uploaded_at":    organizer.PANCardUploadedAt,
		"status":         status,
		"is_legacy":      organizer.PANCardPublicID == "",
	})
}

// UploadPANCard handles PAN card upload for organizers
func UploadPANCard(c *fiber.Ctx) error {
	organizerID := c.Params("id")
	if organizerID == "" {
		return c.Status(400).JSON(fiber.Map{
			"error": "Organizer ID is required",
		})
	}

	role := c.Locals("role").(string)
	if role != "admin" {
		return c.Status(403).JSON(fiber.Map{
			"error": "Access denied. Admin only.",
		})
	}

	file, err := c.FormFile("pan_card")
	if err != nil {
		return c.Status(400).JSON(fiber.Map{
			"error": "No file uploaded",
		})
	}

	if !isValidImageType(file.Filename) {
		return c.Status(400).JSON(fiber.Map{
			"error": "Invalid file type. Only JPG, PNG, and PDF files are allowed",
		})
	}

	if file.Size > 5*1024*1024 {
		return c.Status(400).JSON(fiber.Map{
			"error": "File too large. Maximum size is 5MB",
		})
	}

	tempFilePath := filepath.Join("/tmp", fmt.Sprintf("pan_%s_%d", organizerID, time.Now().Unix()))
	err = c.SaveFile(file, tempFilePath)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{
			"error": "Failed to save file",
		})
	}
	defer os.Remove(tempFilePath)

	result, err := config.UploadPANCard(tempFilePath, organizerID)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{
			"error": "Failed to upload PAN card",
		})
	}

	var organizer models.Organizer
	err = config.DB.Where("id = ?", organizerID).First(&organizer).Error
	if err != nil {
		config.DeletePANCard(result.PublicID)
		return c.Status(404).JSON(fiber.Map{
			"error": "Organizer not found",
		})
	}

	updateTime := time.Now()
	err = config.DB.Model(&organizer).Updates(map[string]interface{}{
		"pan_card_public_id":   result.PublicID,
		"pan_card_uploaded_at": &updateTime,
		"pan_card_status":      "uploaded",
		"updated_at":           updateTime,
	}).Error
	if err != nil {
		config.DeletePANCard(result.PublicID)
		return c.Status(500).JSON(fiber.Map{
			"error": "Failed to update organizer record",
		})
	}

	config.DB.Model(&models.OrganizerSetup{}).Where("organizer_id = ?", organizerID).Update("pan_card_url", result.PublicID)

	return c.JSON(fiber.Map{
		"message":     "PAN card uploaded successfully",
		"public_id":   result.PublicID,
		"uploaded_at": time.Now(),
	})
}

// DeletePANCard deletes PAN card (admin only)
func DeletePANCard(c *fiber.Ctx) error {
	organizerID := c.Params("id")
	if organizerID == "" {
		return c.Status(400).JSON(fiber.Map{
			"error": "Organizer ID is required",
		})
	}

	role := c.Locals("role").(string)
	if role != "admin" {
		return c.Status(403).JSON(fiber.Map{
			"error": "Access denied. Admin only.",
		})
	}

	var organizer models.Organizer
	err := config.DB.Where("id = ?", organizerID).First(&organizer).Error
	if err != nil {
		return c.Status(404).JSON(fiber.Map{
			"error": "Organizer not found",
		})
	}

	publicID := organizer.PANCardPublicID
	isLegacy := false
	if publicID == "" {
		if organizer.PANCardURL == "" {
			return c.Status(404).JSON(fiber.Map{
				"error": "PAN card not found",
			})
		}
		urlParts := strings.Split(organizer.PANCardURL, "/upload/")
		if len(urlParts) > 1 {
			path := urlParts[1]
			if strings.HasPrefix(path, "v") {
				firstSlash := strings.Index(path, "/")
				if firstSlash != -1 {
					path = path[firstSlash+1:]
				}
			}
			lastDot := strings.LastIndex(path, ".")
			if lastDot != -1 {
				publicID = path[:lastDot]
			} else {
				publicID = path
			}
			isLegacy = true
		}
	}

	if publicID != "" {
		err = config.DeletePANCard(publicID)
		if err != nil {
			fmt.Printf("Warning: Could not delete from Cloudinary: %v\n", err)
		}
	}

	updateTime := time.Now()
	err = config.DB.Model(&organizer).Updates(map[string]interface{}{
		"pan_card_public_id":   "",
		"pan_card_uploaded_at": nil,
		"pan_card_status":      "deleted",
		"pan_card_url":         "",
		"updated_at":           updateTime,
	}).Error
	if err != nil {
		return c.Status(500).JSON(fiber.Map{
			"error": "Failed to update organizer record",
		})
	}

	config.DB.Model(&models.OrganizerSetup{}).Where("organizer_id = ?", organizerID).Update("pan_card_url", "")

	message := "PAN card deleted successfully"
	if isLegacy {
		message = "Legacy PAN card deleted successfully"
	}

	return c.JSON(fiber.Map{
		"message": message,
	})
}

// SecureLegacyPANCard migrates a legacy public PAN card to authenticated storage
func SecureLegacyPANCard(c *fiber.Ctx) error {
	organizerID := c.Params("id")
	if organizerID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "id required"})
	}

	role := c.Locals("role").(string)
	if role != "admin" {
		return c.Status(403).JSON(fiber.Map{"error": "admin only"})
	}

	var organizer models.Organizer
	err := config.DB.Where("id = ?", organizerID).First(&organizer).Error
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "not found"})
	}

	if organizer.PANCardURL == "" {
		return c.Status(400).JSON(fiber.Map{"error": "no legacy pan card found"})
	}

	result, err := config.UploadPANCard(organizer.PANCardURL, organizerID)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "migration failed during upload"})
	}

	oldPublicID := ""
	urlParts := strings.Split(organizer.PANCardURL, "/upload/")
	if len(urlParts) > 1 {
		path := urlParts[1]
		if strings.HasPrefix(path, "v") {
			if firstSlash := strings.Index(path, "/"); firstSlash != -1 {
				path = path[firstSlash+1:]
			}
		}
		if lastDot := strings.LastIndex(path, "."); lastDot != -1 {
			oldPublicID = path[:lastDot]
		} else {
			oldPublicID = path
		}
	}

	if oldPublicID != "" {
		config.DeletePANCard(oldPublicID)
	}

	updateTime := time.Now()
	config.DB.Model(&organizer).Updates(map[string]interface{}{
		"pan_card_public_id":   result.PublicID,
		"pan_card_uploaded_at": &updateTime,
		"pan_card_status":      "uploaded",
		"pan_card_url":         result.PublicID,
		"updated_at":           updateTime,
	})

	config.DB.Model(&models.OrganizerSetup{}).Where("organizer_id = ?", organizerID).Update("pan_card_url", result.PublicID)

	return c.JSON(fiber.Map{
		"message":   "PAN card secured successfully",
		"public_id": result.PublicID,
	})
}

func isValidImageType(filename string) bool {
	ext := strings.ToLower(filepath.Ext(filename))
	allowedExts := []string{".jpg", ".jpeg", ".png", ".pdf"}

	for _, allowedExt := range allowedExts {
		if ext == allowedExt {
			return true
		}
	}
	return false
}
