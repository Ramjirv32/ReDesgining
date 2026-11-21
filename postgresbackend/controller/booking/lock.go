package bookingctrl

import (
	"errors"

	"github.com/gofiber/fiber/v2"

	"ticpin-backend/models"
	bookingService "ticpin-backend/services/booking"
)

// CreateSlotLock generates a temporary lock for a given slot.
func CreateSlotLock(c *fiber.Ctx) error {
	// Enforce no-cache for slot operations (must always reflect latest DB state)
	c.Set("Cache-Control", "no-store, max-age=0")

	var req models.LockRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "invalid request body", "details": "Internal request error"})
	}
	userID, _ := c.Locals("userId").(string)
	if userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}
	// The lock owner is derived from the authenticated account. A caller cannot
	// evade per-user lock limits by rotating arbitrary client-provided lock keys.
	req.LockKey = userID

	// Basic validation
	if req.LockKey == "" || req.Type == "" || req.ReferenceID == "" || req.Date == "" || req.Slot == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Missing required fields for lock"})
	}
	if req.Type != "event" && req.Type != "play" && req.Type != "dining" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "invalid lock type"})
	}
	if req.Type == "play" && req.CourtName == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "court_name is required for play slot locks"})
	}

	lock, err := bookingService.CreateSlotLock(c.Context(), req)
	if err != nil {
		if errors.Is(err, bookingService.ErrSlotAlreadyLocked) {
			return c.Status(fiber.StatusConflict).JSON(fiber.Map{
				"error":   "Slot Unavailable",
				"message": "This slot is currently unavailable.",
			})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
			"error":   "Failed to create slot lock",
			"details": "Internal request error",
		})
	}

	return c.JSON(fiber.Map{
		"success": true,
		"lock":    lock,
	})
}

// UnlockSlot explicitly removes a lock
func UnlockSlot(c *fiber.Ctx) error {
	// Enforce no-cache for slot operations (must always reflect latest DB state)
	c.Set("Cache-Control", "no-store, max-age=0")

	var req models.UnlockRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "invalid request body"})
	}
	userID, _ := c.Locals("userId").(string)
	if userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}
	req.LockKey = userID

	if err := bookingService.UnlockSlot(c.Context(), req); err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to remove slot lock"})
	}

	return c.JSON(fiber.Map{"success": true})
}

// UnlockAllSlots removes all locks for a given LockKey and type
func UnlockAllSlots(c *fiber.Ctx) error {
	// Enforce no-cache for slot operations (must always reflect latest DB state)
	c.Set("Cache-Control", "no-store, max-age=0")

	var req struct {
		LockKey string `json:"lock_key"`
		Type    string `json:"type"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "invalid request body"})
	}
	userID, _ := c.Locals("userId").(string)
	if userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}

	if err := bookingService.UnlockAllSlots(c.Context(), userID, req.Type); err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to remove all slot locks"})
	}

	return c.JSON(fiber.Map{"success": true})
}

// GetUserActiveLocks retrieves locks assigned to the current LockKey
func GetUserActiveLocks(c *fiber.Ctx) error {
	// Enforce no-cache for slot operations (must always reflect latest DB state)
	c.Set("Cache-Control", "no-store, max-age=0")

	lockKey := c.Query("lock_key")
	lockType := c.Query("type")

	if lockKey == "" || lockType == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "lock_key and type query parameters are required"})
	}
	userID, _ := c.Locals("userId").(string)
	if userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}
	lockKey = userID

	locks, err := bookingService.GetUserActiveLocks(c.Context(), lockKey, lockType)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Failed to retrieve user locks"})
	}

	return c.JSON(fiber.Map{
		"success": true,
		"locks":   locks,
	})
}
