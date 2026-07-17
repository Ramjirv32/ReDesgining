package user

import (
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/gofiber/fiber/v2"
)

// ToggleLike toggles the liked status for the authenticated user
func ToggleLike(c *fiber.Ctx) error {
	userID, ok := c.Locals("userId").(string)
	if !ok || userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}

	targetType := c.Params("type")
	targetID := c.Params("id")

	// Backward compatibility for old route if needed, but we'll assume new route
	if targetType == "" {
		targetType = "event"
		targetID = c.Params("eventId")
	}

	if targetID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "id is required"})
	}

	query := config.DB.Where("user_id = ?", userID)
	newLike := models.UserLike{UserID: userID}

	switch targetType {
	case "event":
		query = query.Where("event_id = ?", targetID)
		newLike.EventID = &targetID
	case "dining":
		query = query.Where("dining_id = ?", targetID)
		newLike.DiningID = &targetID
	case "play":
		query = query.Where("play_id = ?", targetID)
		newLike.PlayID = &targetID
	default:
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "invalid type"})
	}

	var userLike models.UserLike
	err := query.First(&userLike).Error
	if err == nil {
		// Already liked, so unlike (delete)
		if err := config.DB.Delete(&userLike).Error; err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "failed to unlike"})
		}
		return c.JSON(fiber.Map{"liked": false})
	}

	// Not liked, so like (create)
	if err := config.DB.Create(&newLike).Error; err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "failed to like"})
	}

	return c.JSON(fiber.Map{"liked": true})
}

// GetLikeStatus returns whether the specified item is liked by the current user
func GetLikeStatus(c *fiber.Ctx) error {
	userID, ok := c.Locals("userId").(string)
	if !ok || userID == "" {
		return c.JSON(fiber.Map{"liked": false})
	}

	targetType := c.Params("type")
	targetID := c.Params("id")

	if targetType == "" {
		targetType = "event"
		targetID = c.Params("eventId")
	}

	if targetID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "id is required"})
	}

	query := config.DB.Model(&models.UserLike{}).Where("user_id = ?", userID)
	switch targetType {
	case "event":
		query = query.Where("event_id = ?", targetID)
	case "dining":
		query = query.Where("dining_id = ?", targetID)
	case "play":
		query = query.Where("play_id = ?", targetID)
	default:
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "invalid type"})
	}

	var count int64
	query.Count(&count)

	return c.JSON(fiber.Map{"liked": count > 0})
}

// GetLikedItems returns all liked items grouped by type
func GetLikedEvents(c *fiber.Ctx) error {
	userID, ok := c.Locals("userId").(string)
	if !ok || userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}

	var likes []models.UserLike
	if err := config.DB.Where("user_id = ?", userID).Find(&likes).Error; err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "failed to retrieve likes"})
	}

	result := fiber.Map{
		"events": []string{},
		"dining": []string{},
		"play":   []string{},
	}

	eventIDs := []string{}
	diningIDs := []string{}
	playIDs := []string{}

	for _, l := range likes {
		if l.EventID != nil && *l.EventID != "" {
			eventIDs = append(eventIDs, *l.EventID)
		} else if l.DiningID != nil && *l.DiningID != "" {
			diningIDs = append(diningIDs, *l.DiningID)
		} else if l.PlayID != nil && *l.PlayID != "" {
			playIDs = append(playIDs, *l.PlayID)
		}
	}

	result["events"] = eventIDs
	result["dining"] = diningIDs
	result["play"] = playIDs
	// Keep compatibility for old field name if any
	result["likedEventIds"] = eventIDs

	return c.JSON(result)
}
