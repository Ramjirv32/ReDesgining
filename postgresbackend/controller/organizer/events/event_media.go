package events

import (
	"context"
	"fmt"
	"time"

	"github.com/cloudinary/cloudinary-go/v2/api/uploader"
	"github.com/gofiber/fiber/v2"
	"gorm.io/gorm"
	eventservice "ticpin-backend/services/event"

	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
)

// UploadEventImage handles image uploads for events
// Supports: portrait, landscape, card, gallery images
func UploadEventImage(c *fiber.Ctx) error {
	authOrgID, ok := c.Locals("organizerId").(string)
	if !ok || authOrgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}

	eventID := c.Params("id")
	imageType := c.Query("type", "portrait") // portrait, landscape, card, gallery

	// PHASE 2 FIX #8: Image upload for events
	fileHeader, err := c.FormFile("image")
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": "image file is required",
		})
	}

	// Validate file size (max 10MB)
	if fileHeader.Size > 10*1024*1024 {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": "image file too large (max 10MB)",
		})
	}

	// Validate file type
	contentType := fileHeader.Header.Get("Content-Type")
	validTypes := map[string]bool{
		"image/jpeg":       true,
		"image/png":        true,
		"image/webp":       true,
		"image/gif":        true,
		"image/svg+xml":    true,
		"video/mp4":        imageType == "card", // Allow video for card
		"video/quicktime":  imageType == "card",
	}

	if !validTypes[contentType] {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": "invalid file type - only JPEG, PNG, WebP, GIF, SVG allowed (MP4 for card video)",
		})
	}

	file, err := fileHeader.Open()
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
			"error": "failed to open file",
		})
	}
	defer file.Close()

	// Verify event exists and belongs to organizer
	event, err := eventservice.GetByID(eventID, true)
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{
			"error": "event not found",
		})
	}

	if event.OrganizerID != authOrgID {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{
			"error": "you do not have permission to modify this event",
		})
	}

	// Upload to Cloudinary with retry logic
	var resp *uploader.UploadResult
	var uploadErr error

	folderPath := fmt.Sprintf("ticpin/events/%s", imageType)
	resourceType := "auto"

	// If it's a card video, use video resource type
	if imageType == "card" && contentType != "image/jpeg" && contentType != "image/png" && contentType != "image/webp" && contentType != "image/gif" && contentType != "image/svg+xml" {
		resourceType = "video"
	}

	for i := 0; i < 3; i++ {
		if i > 0 {
			file.Seek(0, 0)
			time.Sleep(2 * time.Second)
		}

		attemptCtx, attemptCancel := context.WithTimeout(context.Background(), 120*time.Second)
		resp, uploadErr = config.GetCloudinary().Upload.Upload(attemptCtx, file, uploader.UploadParams{
			Folder:       folderPath,
			ResourceType: resourceType,
			PublicID:     fmt.Sprintf("%s_%s", eventID, imageType),
			Overwrite:    getPtrTrue(),
		})
		attemptCancel()

		if uploadErr == nil {
			break
		}
		fmt.Printf("[Event Upload] Attempt %d failed for %s (type: %s): %v\n", i+1, eventID, imageType, uploadErr)
	}

	if uploadErr != nil {
		fmt.Printf("[Event Upload] Failed after all retries for %s: %v\n", eventID, uploadErr)
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
			"error": "image upload failed after retries",
		})
	}

	url := resp.SecureURL
	fmt.Printf("[Event Upload] Success: %s (type: %s) → %s\n", eventID, imageType, url)

	// Update event with new image URL
	update := map[string]interface{}{
		"updated_at": time.Now(),
	}

	switch imageType {
	case "portrait":
		update["portrait_image_url"] = url
	case "landscape":
		update["landscape_image_url"] = url
	case "card":
		update["card_video_url"] = url
	case "gallery":
		// For gallery, append to existing array
		if err := config.DB.Model(&models.Event{}).
			Where("id = ?", eventID).
			Update("gallery_urls", gorm.Expr("array_append(gallery_urls, ?)", url)).Error; err != nil {
			fmt.Printf("[Event Upload] Failed to update gallery URLs: %v\n", err)
		}
		// Clear cache
		cm := cache.NewCacheManager()
		cm.InvalidateEntityType("event")
		return c.JSON(fiber.Map{
			"url":     url,
			"type":    "gallery",
			"message": "image added to gallery",
		})
	}

	// Update event in database
	if err := config.DB.Model(&models.Event{}).Where("id = ?", eventID).Updates(update).Error; err != nil {
		fmt.Printf("[Event Upload] Failed to update event %s: %v\n", eventID, err)
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
			"error": "failed to save image URL to database",
		})
	}

	// Clear event cache
	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("event")

	return c.JSON(fiber.Map{
		"url":     url,
		"type":    imageType,
		"message": fmt.Sprintf("%s image uploaded successfully", imageType),
	})
}

// UploadEventGalleryImages handles bulk gallery uploads
func UploadEventGalleryImages(c *fiber.Ctx) error {
	authOrgID, ok := c.Locals("organizerId").(string)
	if !ok || authOrgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}

	eventID := c.Params("id")

	// Verify event exists and belongs to organizer
	event, err := eventservice.GetByID(eventID, true)
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{
			"error": "event not found",
		})
	}

	if event.OrganizerID != authOrgID {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{
			"error": "you do not have permission to modify this event",
		})
	}

	form, err := c.MultipartForm()
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": "invalid form data",
		})
	}

	files := form.File["images"]
	if len(files) == 0 {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": "at least one image is required",
		})
	}

	if len(files) > 20 {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error": "maximum 20 images allowed",
		})
	}

	var uploadedURLs []string
	var uploadErrors []string

	for idx, fileHeader := range files {
		// Validate file size
		if fileHeader.Size > 10*1024*1024 {
			uploadErrors = append(uploadErrors, fmt.Sprintf("image %d: file too large", idx+1))
			continue
		}

		// Validate file type
		contentType := fileHeader.Header.Get("Content-Type")
		validTypes := map[string]bool{
			"image/jpeg": true,
			"image/png":  true,
			"image/webp": true,
			"image/gif":  true,
		}
		if !validTypes[contentType] {
			uploadErrors = append(uploadErrors, fmt.Sprintf("image %d: invalid file type", idx+1))
			continue
		}

		file, err := fileHeader.Open()
		if err != nil {
			uploadErrors = append(uploadErrors, fmt.Sprintf("image %d: failed to open", idx+1))
			continue
		}

		// Upload to Cloudinary
		var resp *uploader.UploadResult
		var uploadErr error

		for i := 0; i < 3; i++ {
			if i > 0 {
				file.Seek(0, 0)
				time.Sleep(1 * time.Second)
			}

			attemptCtx, attemptCancel := context.WithTimeout(context.Background(), 120*time.Second)
			resp, uploadErr = config.GetCloudinary().Upload.Upload(attemptCtx, file, uploader.UploadParams{
				Folder:       fmt.Sprintf("ticpin/events/gallery/%s", eventID),
				ResourceType: "auto",
			})
			attemptCancel()

			if uploadErr == nil {
				break
			}
		}

		file.Close()

		if uploadErr != nil {
			uploadErrors = append(uploadErrors, fmt.Sprintf("image %d: upload failed", idx+1))
			continue
		}

		uploadedURLs = append(uploadedURLs, resp.SecureURL)
	}

	// Update event with new gallery URLs
	if len(uploadedURLs) > 0 {
		// Append all new URLs to existing gallery
		for _, url := range uploadedURLs {
			if err := config.DB.Model(&models.Event{}).
				Where("id = ?", eventID).
				Update("gallery_urls", gorm.Expr("array_append(gallery_urls, ?)", url)).Error; err != nil {
				fmt.Printf("[Event Gallery] Failed to add URL: %v\n", err)
			}
		}

		// Clear cache
		cm := cache.NewCacheManager()
		cm.InvalidateEntityType("event")
	}

	return c.JSON(fiber.Map{
		"urls":   uploadedURLs,
		"errors": uploadErrors,
		"total":  len(files),
		"successful": len(uploadedURLs),
		"failed":     len(uploadErrors),
	})
}

// Helper function
func getPtrTrue() *bool {
	b := true
	return &b
}
