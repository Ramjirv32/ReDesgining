package media

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/models"
	organizersvc "ticpin-backend/services/organizer"
	"time"

	"github.com/cloudinary/cloudinary-go/v2/api/uploader"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

func UploadPANCard(c *fiber.Ctx) error {
	organizerID, ok := c.Locals("organizerId").(string)
	if !ok || organizerID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "organizerId not found in context"})
	}

	fileHeader, err := c.FormFile("file")
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "file required"})
	}

	file, err := fileHeader.Open()
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to open file"})
	}
	defer file.Close()

	var resp *uploader.UploadResult
	var uploadErr error
	overwrite := true
	for i := 0; i < 3; i++ {
		if i > 0 {
			file.Seek(0, 0)
			time.Sleep(2 * time.Second)
		}

		attemptCtx, attemptCancel := context.WithTimeout(context.Background(), 120*time.Second)
		resp, uploadErr = config.GetCloudinary().Upload.Upload(attemptCtx, file, uploader.UploadParams{
			Folder:       "pan_docs",
			ResourceType: "auto",
			Type:         "authenticated",
			PublicID:     fmt.Sprintf("pan_%s", organizerID),
			Overwrite:    &overwrite,
		})
		attemptCancel()

		if uploadErr == nil {
			break
		}
	}

	if uploadErr != nil {
		return c.Status(500).JSON(fiber.Map{"error": "upload failed after retries: " + uploadErr.Error()})
	}

	now := time.Now()
	err = config.DB.Model(&models.Organizer{}).Where("id = ?", organizerID).Updates(map[string]interface{}{
		"pan_card_public_id":   resp.PublicID,
		"pan_card_uploaded_at": &now,
		"pan_card_status":      "uploaded",
		"pan_card_url":         resp.PublicID,
		"updated_at":           now,
	}).Error
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "database update failed"})
	}

	// Also update existing organizer setup records if they exist
	config.DB.Model(&models.OrganizerSetup{}).Where("organizer_id = ?", organizerID).Update("pan_card_url", resp.PublicID)

	return c.JSON(fiber.Map{"url": resp.PublicID})
}

func UploadMedia(c *fiber.Ctx) error {
	fileHeader, err := c.FormFile("file")
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "file required"})
	}
	const maxMediaSize = 5 * 1024 * 1024
	if fileHeader.Size <= 0 || fileHeader.Size > maxMediaSize {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "file must be smaller than 5MB"})
	}
	contentType := strings.ToLower(strings.TrimSpace(fileHeader.Header.Get("Content-Type")))
	allowedTypes := map[string]bool{
		"image/jpeg": true, "image/png": true, "image/webp": true,
		"image/gif": true, "image/avif": true,
		"video/mp4": true, "video/quicktime": true, "video/webm": true,
	}
	if !allowedTypes[contentType] {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "unsupported media type; upload JPG, PNG, WebP, GIF, AVIF, MP4, MOV, or WebM"})
	}

	file, err := fileHeader.Open()
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to open file"})
	}
	defer file.Close()

	organizerID := c.FormValue("organizerId")
	if organizerID == "" {
		if val, ok := c.Locals("organizerId").(string); ok {
			organizerID = val
		}
	}

	var resp *uploader.UploadResult
	var uploadErr error
	for i := 0; i < 3; i++ {
		if i > 0 {
			file.Seek(0, 0)
			time.Sleep(2 * time.Second)
		}

		attemptCtx, attemptCancel := context.WithTimeout(context.Background(), 120*time.Second)
		resp, uploadErr = config.GetCloudinary().Upload.Upload(attemptCtx, file, uploader.UploadParams{
			Folder:       "ticpin/media",
			ResourceType: "auto",
		})
		attemptCancel()

		if uploadErr == nil {
			break
		}
		fmt.Printf("Upload attempt %d failed: %v\n", i+1, uploadErr)
	}

	if uploadErr != nil {
		fmt.Printf("Upload failed after all retries: %v\n", uploadErr)
		return c.Status(500).JSON(fiber.Map{"error": "upload failed after retries: " + uploadErr.Error()})
	}

	url := resp.SecureURL
	fmt.Printf("Upload successful, URL: %s\n", url)

	if organizerID != "" {
		log := models.MediaLog{
			ID:          uuid.New().String(),
			OrganizerID: organizerID,
			URL:         url,
			Type:        "general_media_upload",
			Filename:    fileHeader.Filename,
			MimeType:    fileHeader.Header.Get("Content-Type"),
			CreatedAt:   time.Now(),
		}
		_ = config.DB.Create(&log).Error
	}

	return c.JSON(fiber.Map{"url": url})
}

func UploadProfilePhoto(c *fiber.Ctx) error {
	fileHeader, err := c.FormFile("file")
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "file required"})
	}

	file, err := fileHeader.Open()
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to open file"})
	}
	defer file.Close()

	organizerID := c.FormValue("organizerId")
	if organizerID == "" {
		if val, ok := c.Locals("organizerId").(string); ok {
			organizerID = val
		}
	}

	if organizerID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "organizerId not found"})
	}

	var resp *uploader.UploadResult
	var uploadErr error
	for i := 0; i < 3; i++ {
		if i > 0 {
			file.Seek(0, 0)
			time.Sleep(2 * time.Second)
		}

		attemptCtx, attemptCancel := context.WithTimeout(context.Background(), 120*time.Second)
		resp, uploadErr = config.GetCloudinary().Upload.Upload(attemptCtx, file, uploader.UploadParams{
			Folder:       "ticpin/organizer-profiles",
			ResourceType: "auto",
		})
		attemptCancel()

		if uploadErr == nil {
			break
		}
		fmt.Printf("Upload attempt %d failed: %v\n", i+1, uploadErr)
	}

	if uploadErr != nil {
		fmt.Printf("Upload failed after all retries: %v\n", uploadErr)
		return c.Status(500).JSON(fiber.Map{"error": "upload failed after retries: " + uploadErr.Error()})
	}

	url := resp.SecureURL
	fmt.Printf("Profile photo upload successful, URL: %s\n", url)

	var original models.OrganizerProfile
	err = config.DB.Where("organizer_id = ?", organizerID).First(&original).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			original = models.OrganizerProfile{
				ID:           uuid.New().String(),
				OrganizerID:  organizerID,
				ProfilePhoto: url,
				CreatedAt:    time.Now(),
				UpdatedAt:    time.Now(),
			}
			config.DB.Create(&original)
		} else {
			return c.Status(500).JSON(fiber.Map{"error": "failed to save profile photo"})
		}
	} else {
		original.ProfilePhoto = url
		original.UpdatedAt = time.Now()
		config.DB.Save(&original)
	}

	// Also update updated_at in organizers table
	config.DB.Model(&models.Organizer{}).Where("id = ?", organizerID).Update("updated_at", time.Now())

	return c.JSON(fiber.Map{"url": url})
}

func GetOrganizerMe(c *fiber.Ctx) error {
	organizerID, ok := c.Locals("organizerId").(string)
	if !ok || organizerID == "" {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized"})
	}

	var org models.Organizer
	err := config.DB.Where("id = ?", organizerID).First(&org).Error
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "organizer not found"})
	}

	isAdmin := organizersvc.IsAdmin(org)
	role := "organizer"
	if isAdmin {
		role = "admin"
	}

	err = config.SetAuthCookies(c, org.ID, org.Email, role, "", isAdmin, org.CategoryStatus)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to refresh session"})
	}

	return c.JSON(org)
}
