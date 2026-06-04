package user

import (
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/gofiber/fiber/v2"
)

// ToggleLike toggles the liked status of an event for the authenticated user
func ToggleLike(c *fiber.Ctx) error {
	userID, ok := c.Locals("userId").(string)
	if !ok || userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}

	eventID := c.Params("eventId")
	if eventID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "eventId is required"})
	}

	var userLike models.UserLike
	err := config.DB.Where("user_id = ? AND event_id = ?", userID, eventID).First(&userLike).Error
	if err == nil {
		// Already liked, so unlike (delete)
		if err := config.DB.Delete(&userLike).Error; err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "failed to unlike event"})
		}
		return c.JSON(fiber.Map{"liked": false})
	}

	// Not liked, so like (create)
	newLike := models.UserLike{
		UserID:  userID,
		EventID: eventID,
	}
	if err := config.DB.Create(&newLike).Error; err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "failed to like event"})
	}

	return c.JSON(fiber.Map{"liked": true})
}

// GetLikeStatus returns whether the specified event is liked by the current user
func GetLikeStatus(c *fiber.Ctx) error {
	userID, ok := c.Locals("userId").(string)
	if !ok || userID == "" {
		// If not logged in, return liked: false instead of error
		return c.JSON(fiber.Map{"liked": false})
	}

	eventID := c.Params("eventId")
	if eventID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "eventId is required"})
	}

	var count int64
	config.DB.Model(&models.UserLike{}).Where("user_id = ? AND event_id = ?", userID, eventID).Count(&count)

	return c.JSON(fiber.Map{"liked": count > 0})
}

// GetLikedEvents returns the list of event IDs that the user has liked
func GetLikedEvents(c *fiber.Ctx) error {
	userID, ok := c.Locals("userId").(string)
	if !ok || userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}

	var likes []models.UserLike
	if err := config.DB.Where("user_id = ?", userID).Find(&likes).Error; err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "failed to retrieve liked events"})
	}

	eventIDs := make([]string, len(likes))
	for i, l := range likes {
		eventIDs[i] = l.EventID
	}

	return c.JSON(fiber.Map{"likedEventIds": eventIDs})
}
