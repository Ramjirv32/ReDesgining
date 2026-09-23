package adminoffer

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"strings"
	"time"

	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	diningservice "ticpin-backend/services/dining"
	eventservice "ticpin-backend/services/event"
	offersvc "ticpin-backend/services/offer"
	playservice "ticpin-backend/services/play"

	"github.com/cloudinary/cloudinary-go/v2/api/uploader"
	"github.com/google/uuid"
	"github.com/gofiber/fiber/v2"
)

func parseOfferValidUntil(raw string) (time.Time, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return time.Time{}, errors.New("valid_until is required")
	}

	loc, err := time.LoadLocation("Asia/Kolkata")
	if err != nil {
		loc = time.Local
	}

	layouts := []string{
		time.RFC3339,
		"2006-01-02T15:04:05Z07:00",
		"2006-01-02T15:04:05",
		"2006-01-02 15:04:05",
		"2006-01-02",
	}

	for _, layout := range layouts {
		if layout == "2006-01-02" {
			if t, err := time.ParseInLocation(layout, raw, loc); err == nil {
				return time.Date(t.Year(), t.Month(), t.Day(), 23, 59, 59, 0, loc), nil
			}
		} else if strings.Contains(layout, "Z") || strings.Contains(layout, "07:00") {
			if t, err := time.Parse(layout, raw); err == nil {
				return t, nil
			}
		} else {
			if t, err := time.ParseInLocation(layout, raw, loc); err == nil {
				return t, nil
			}
		}
	}

	return time.Time{}, errors.New("invalid valid_until date format")
}

func validateEntityIDs(entityType string, entityIDs []string) error {
	if len(entityIDs) == 0 {
		return nil
	}
	switch entityType {
	case "event":
		var count int64
		if err := config.DB.Model(&models.Event{}).Where("id IN ?", entityIDs).Count(&count).Error; err != nil {
			return err
		}
		if int(count) != len(entityIDs) {
			return fmt.Errorf("one or more selected event IDs do not exist")
		}
	case "play":
		var count int64
		if err := config.DB.Model(&models.Play{}).Where("id IN ?", entityIDs).Count(&count).Error; err != nil {
			return err
		}
		if int(count) != len(entityIDs) {
			return fmt.Errorf("one or more selected play venue IDs do not exist")
		}
	case "dining":
		var count int64
		if err := config.DB.Model(&models.Dining{}).Where("id IN ?", entityIDs).Count(&count).Error; err != nil {
			return err
		}
		if int(count) != len(entityIDs) {
			return fmt.Errorf("one or more selected dining venue IDs do not exist")
		}
	default:
		return fmt.Errorf("unsupported applies_to: %s", entityType)
	}
	return nil
}

func CreateOffer(c *fiber.Ctx) error {
	title := strings.TrimSpace(c.FormValue("title"))
	description := strings.TrimSpace(c.FormValue("description"))
	discountTypeStr := strings.TrimSpace(c.FormValue("discount_type"))
	discountValueStr := strings.TrimSpace(c.FormValue("discount_value"))
	appliesTo := strings.TrimSpace(c.FormValue("applies_to"))
	validUntil := strings.TrimSpace(c.FormValue("valid_until"))

	form, err := c.MultipartForm()
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}
	entityIDs := form.Value["entity_ids"]

	if title == "" {
		return c.Status(400).JSON(fiber.Map{"error": "title is required"})
	}
	if discountTypeStr != "percent" && discountTypeStr != "flat" {
		return c.Status(400).JSON(fiber.Map{"error": "discount_type must be 'percent' or 'flat'"})
	}

	var discountValue float64
	_, err = fmt.Sscanf(discountValueStr, "%f", &discountValue)
	if err != nil || discountValue <= 0 {
		return c.Status(400).JSON(fiber.Map{"error": "discount_value must be a number > 0"})
	}
	if discountTypeStr == "percent" && discountValue > 100 {
		return c.Status(400).JSON(fiber.Map{"error": "percentage discount cannot exceed 100%"})
	}

	if appliesTo != "event" && appliesTo != "play" && appliesTo != "dining" {
		return c.Status(400).JSON(fiber.Map{"error": "applies_to must be 'event', 'play', or 'dining'"})
	}

	validUntilTime, err := parseOfferValidUntil(validUntil)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": err.Error()})
	}
	if validUntilTime.Before(time.Now()) {
		return c.Status(400).JSON(fiber.Map{"error": "valid_until cannot be in the past"})
	}

	var validEntityIDs []string
	for _, id := range entityIDs {
		id = strings.TrimSpace(id)
		if id == "" {
			continue
		}
		validEntityIDs = append(validEntityIDs, id)
	}

	if err := validateEntityIDs(appliesTo, validEntityIDs); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": err.Error()})
	}

	var imageURL string
	fileHeader, err := c.FormFile("image")
	if err == nil && fileHeader != nil {
		file, err := fileHeader.Open()
		if err == nil {
			defer file.Close()

			var resp *uploader.UploadResult
			var uploadErr error
			for i := 0; i < 3; i++ {
				if i > 0 {
					file.Seek(0, 0)
					time.Sleep(2 * time.Second)
				}

				attemptCtx, attemptCancel := context.WithTimeout(context.Background(), 120*time.Second)
				resp, uploadErr = config.GetCloudinary().Upload.Upload(attemptCtx, file, uploader.UploadParams{
					Folder: "ticpin/offers",
				})
				attemptCancel()

				if uploadErr == nil {
					break
				}
			}

			if uploadErr == nil {
				imageURL = resp.SecureURL
			}
		}
	}

	offer := &models.EventOffer{
		ID:            uuid.New().String(),
		Title:         title,
		Description:   description,
		Image:         imageURL,
		DiscountType:  discountTypeStr,
		DiscountValue: discountValue,
		AppliesTo:     appliesTo,
		EntityIDs:     validEntityIDs,
		ValidUntil:    validUntilTime,
		IsActive:      true,
		CreatedAt:     time.Now(),
		UpdatedAt:     time.Now(),
	}

	if err := offersvc.Create(offer); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("offer")

	return c.Status(201).JSON(fiber.Map{"message": "offer created", "offer": offer})
}

func ListOffers(c *fiber.Ctx) error {
	offers, err := offersvc.GetAll()
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	return c.JSON(offers)
}

func GetEventOffers(c *fiber.Ctx) error {
	eventID := c.Params("id")

	for {
		decoded, err := url.PathUnescape(eventID)
		if err != nil || decoded == eventID {
			break
		}
		eventID = decoded
	}

	event, err := eventservice.GetByID(eventID, false)
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "event not found"})
	}

	offers, err := offersvc.GetForEntity("event", event.ID)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}
	return c.JSON(offers)
}

func GetDiningOffers(c *fiber.Ctx) error {
	diningID := c.Params("id")

	for {
		decoded, err := url.PathUnescape(diningID)
		if err != nil || decoded == diningID {
			break
		}
		diningID = decoded
	}

	dining, err := diningservice.GetByID(diningID, false)
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "dining not found"})
	}

	offers, err := offersvc.GetForEntity("dining", dining.ID)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}
	return c.JSON(offers)
}

func GetPlayOffers(c *fiber.Ctx) error {
	playID := c.Params("id")

	for {
		decoded, err := url.PathUnescape(playID)
		if err != nil || decoded == playID {
			break
		}
		playID = decoded
	}

	play, err := playservice.GetByID(playID, false)
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "play not found"})
	}

	offers, err := offersvc.GetForEntity("play", play.ID)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}
	return c.JSON(offers)
}

func GetOffersByCategory(c *fiber.Ctx) error {
	category := c.Params("category")
	offers, err := offersvc.GetByCategory(category)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	return c.JSON(offers)
}

func UpdateOffer(c *fiber.Ctx) error {
	id := c.Params("id")
	title := strings.TrimSpace(c.FormValue("title"))
	description := strings.TrimSpace(c.FormValue("description"))
	discountTypeStr := strings.TrimSpace(c.FormValue("discount_type"))
	discountValueStr := strings.TrimSpace(c.FormValue("discount_value"))
	appliesTo := strings.TrimSpace(c.FormValue("applies_to"))
	validUntil := strings.TrimSpace(c.FormValue("valid_until"))
	isActiveStr := strings.TrimSpace(c.FormValue("is_active"))

	form, _ := c.MultipartForm()
	entityIDs := []string{}
	if form != nil {
		entityIDs = form.Value["entity_ids"]
	}

	var discountValue float64
	if discountValueStr != "" {
		fmt.Sscanf(discountValueStr, "%f", &discountValue)
		if discountValue <= 0 {
			return c.Status(400).JSON(fiber.Map{"error": "discount_value must be a number > 0"})
		}
		if discountTypeStr == "percent" && discountValue > 100 {
			return c.Status(400).JSON(fiber.Map{"error": "percentage discount cannot exceed 100%"})
		}
	}

	var validUntilTime time.Time
	if validUntil != "" {
		var err error
		validUntilTime, err = parseOfferValidUntil(validUntil)
		if err != nil {
			return c.Status(400).JSON(fiber.Map{"error": err.Error()})
		}
	}

	if appliesTo != "" && appliesTo != "event" && appliesTo != "play" && appliesTo != "dining" {
		return c.Status(400).JSON(fiber.Map{"error": "applies_to must be 'event', 'play', or 'dining'"})
	}

	var imageURL string
	fileHeader, err := c.FormFile("image")
	if err == nil && fileHeader != nil {
		file, err := fileHeader.Open()
		if err == nil {
			defer file.Close()
			var resp *uploader.UploadResult
			var uploadErr error
			for i := 0; i < 3; i++ {
				if i > 0 {
					file.Seek(0, 0)
					time.Sleep(2 * time.Second)
				}
				attemptCtx, attemptCancel := context.WithTimeout(context.Background(), 120*time.Second)
				resp, uploadErr = config.GetCloudinary().Upload.Upload(attemptCtx, file, uploader.UploadParams{
					Folder: "ticpin/offers",
				})
				attemptCancel()
				if uploadErr == nil {
					break
				}
			}
			if uploadErr == nil {
				imageURL = resp.SecureURL
			}
		}
	}

	var validEntityIDs []string
	for _, eid := range entityIDs {
		eid = strings.TrimSpace(eid)
		if eid == "" {
			continue
		}
		validEntityIDs = append(validEntityIDs, eid)
	}

	if appliesTo != "" && len(validEntityIDs) > 0 {
		if err := validateEntityIDs(appliesTo, validEntityIDs); err != nil {
			return c.Status(400).JSON(fiber.Map{"error": err.Error()})
		}
	}

	offer := &models.EventOffer{
		Title:         title,
		Description:   description,
		DiscountType:  discountTypeStr,
		DiscountValue: discountValue,
		AppliesTo:     appliesTo,
		EntityIDs:     validEntityIDs,
		ValidUntil:    validUntilTime,
		IsActive:      isActiveStr == "true" || isActiveStr == "",
		UpdatedAt:     time.Now(),
	}
	if imageURL != "" {
		offer.Image = imageURL
	}

	if err := offersvc.Update(id, offer); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("offer")
	return c.JSON(fiber.Map{"message": "offer updated"})
}

func DeleteOffer(c *fiber.Ctx) error {
	id := c.Params("id")
	if err := offersvc.Delete(id); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}
	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("offer")
	return c.JSON(fiber.Map{"message": "offer deleted"})
}
