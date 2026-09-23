package listings

import (
	"fmt"
	"time"

	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	diningservice "ticpin-backend/services/dining"
	eventservice "ticpin-backend/services/event"
	playservice "ticpin-backend/services/play"

	"github.com/gofiber/fiber/v2"
)

func deleteDoc(collection string, id string) error {
	var err error
	cm := cache.NewCacheManager()
	switch collection {
	case "events":
		err = config.DB.Where("id = ?", id).Delete(&models.Event{}).Error
		if err == nil {
			cm.InvalidateEntityType("event")
			fmt.Printf("[Cache] Invalidated all event caches after delete\n")
		}
	case "plays":
		err = config.DB.Where("id = ?", id).Delete(&models.Play{}).Error
		if err == nil {
			cm.InvalidateEntityType("play")
			fmt.Printf("[Cache] Invalidated all play caches after delete\n")
		}
	case "dinings":
		err = config.DB.Where("id = ?", id).Delete(&models.Dining{}).Error
		if err == nil {
			cm.InvalidateEntityType("dining")
			fmt.Printf("[Cache] Invalidated all dining caches after delete\n")
		}
	}
	return err
}

func ListAllEvents(c *fiber.Ctx) error {
	limit := c.QueryInt("limit", 20)
	after := c.Query("after")

	events, nextCursor, err := eventservice.GetAllForAdmin("", limit, after)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	return c.JSON(fiber.Map{
		"data":        events,
		"next_cursor": nextCursor,
	})
}

func UpdateEventStatus(c *fiber.Ctx) error {
	id := c.Params("id")
	var body struct {
		Status string `json:"status"`
	}
	if err := c.BodyParser(&body); err != nil || body.Status == "" {
		return c.Status(400).JSON(fiber.Map{"error": "status is required"})
	}
	if body.Status != "pending" && body.Status != "approved" && body.Status != "rejected" {
		return c.Status(400).JSON(fiber.Map{"error": "status must be pending, approved, or rejected"})
	}

	err := config.DB.Model(&models.Event{}).Where("id = ?", id).Updates(map[string]interface{}{
		"status":     body.Status,
		"updated_at": time.Now(),
	}).Error
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("event")
	fmt.Printf("[Cache] Invalidated all event caches after status update\n")
	return c.JSON(fiber.Map{"message": "event status updated", "status": body.Status})
}

func UpdateEvent(c *fiber.Ctx) error {
	id := c.Params("id")
	var update models.Event
	if err := c.BodyParser(&update); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid body"})
	}

	var existingEvent models.Event
	err := config.DB.Where("id = ?", id).First(&existingEvent).Error
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "event not found"})
	}

	update.ID = id
	update.OrganizerID = existingEvent.OrganizerID
	update.UpdatedAt = time.Now()

	err = config.DB.Save(&update).Error
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("event")
	fmt.Printf("[Cache] Invalidated all event caches after update\n")
	return c.JSON(fiber.Map{"message": "event updated"})
}

func ListAllDining(c *fiber.Ctx) error {
	limit := c.QueryInt("limit", 20)
	after := c.Query("after")

	dinings, nextCursor, err := diningservice.GetAllForAdmin("", limit, after)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	return c.JSON(fiber.Map{
		"data":        dinings,
		"next_cursor": nextCursor,
	})
}

func UpdateDiningStatus(c *fiber.Ctx) error {
	id := c.Params("id")
	var body struct {
		Status string `json:"status"`
	}
	if err := c.BodyParser(&body); err != nil || body.Status == "" {
		return c.Status(400).JSON(fiber.Map{"error": "status is required"})
	}
	if body.Status != "pending" && body.Status != "approved" && body.Status != "rejected" {
		return c.Status(400).JSON(fiber.Map{"error": "status must be pending, approved, or rejected"})
	}

	err := config.DB.Model(&models.Dining{}).Where("id = ?", id).Updates(map[string]interface{}{
		"status":     body.Status,
		"updated_at": time.Now(),
	}).Error
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("dining")
	fmt.Printf("[Cache] Invalidated all dining caches after status update\n")
	return c.JSON(fiber.Map{"message": "dining status updated", "status": body.Status})
}

func UpdateDining(c *fiber.Ctx) error {
	id := c.Params("id")
	var update models.Dining
	if err := c.BodyParser(&update); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid body"})
	}

	var existingDining models.Dining
	err := config.DB.Where("id = ?", id).First(&existingDining).Error
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "dining not found"})
	}

	update.ID = id
	update.OrganizerID = existingDining.OrganizerID
	update.UpdatedAt = time.Now()

	err = config.DB.Save(&update).Error
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("dining")
	fmt.Printf("[Cache] Invalidated all dining caches after update\n")
	return c.JSON(fiber.Map{"message": "dining updated"})
}

func ListAllPlay(c *fiber.Ctx) error {
	limit := c.QueryInt("limit", 20)
	after := c.Query("after")

	plays, nextCursor, err := playservice.GetAll("", "", limit, after)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	return c.JSON(fiber.Map{
		"data":        plays,
		"next_cursor": nextCursor,
	})
}

func GetPlayByID(c *fiber.Ctx) error {
	id := c.Params("id")

	play, err := playservice.GetByID(id, true)
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "play not found"})
	}

	return c.JSON(play)
}

func UpdatePlayStatus(c *fiber.Ctx) error {
	id := c.Params("id")
	var body struct {
		Status string `json:"status"`
	}
	if err := c.BodyParser(&body); err != nil || body.Status == "" {
		return c.Status(400).JSON(fiber.Map{"error": "status is required"})
	}
	if body.Status != "pending" && body.Status != "approved" && body.Status != "rejected" {
		return c.Status(400).JSON(fiber.Map{"error": "status must be pending, approved, or rejected"})
	}

	err := config.DB.Model(&models.Play{}).Where("id = ?", id).Updates(map[string]interface{}{
		"status":     body.Status,
		"updated_at": time.Now(),
	}).Error
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("play")
	fmt.Printf("[Cache] Invalidated all play caches after status update\n")
	return c.JSON(fiber.Map{"message": "play status updated", "status": body.Status})
}

func UpdatePlay(c *fiber.Ctx) error {
	id := c.Params("id")
	var update map[string]interface{}
	if err := c.BodyParser(&update); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid body"})
	}

	var existingPlay models.Play
	err := config.DB.Where("id = ?", id).First(&existingPlay).Error
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "play not found"})
	}

	// Never allow mutable updates for identity/system fields.
	delete(update, "id")
	delete(update, "organizer_id")
	delete(update, "createdAt")
	delete(update, "created_at")
	update["updated_at"] = time.Now()

	err = config.DB.Model(&existingPlay).Updates(update).Error
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("play")
	fmt.Printf("[Cache] Invalidated all play caches after update\n")
	return c.JSON(fiber.Map{"message": "play updated"})
}

func DeleteEvent(c *fiber.Ctx) error {
	if err := deleteDoc("events", c.Params("id")); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	return c.JSON(fiber.Map{"message": "event deleted"})
}

func DeleteDining(c *fiber.Ctx) error {
	if err := deleteDoc("dinings", c.Params("id")); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	return c.JSON(fiber.Map{"message": "dining deleted"})
}

func DeletePlay(c *fiber.Ctx) error {
	if err := deleteDoc("plays", c.Params("id")); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	return c.JSON(fiber.Map{"message": "play deleted"})
}
