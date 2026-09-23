package user

import (
	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	userservice "ticpin-backend/services/user"

	"github.com/gofiber/fiber/v2"
)

func CreateUser(c *fiber.Ctx) error {
	var u models.User
	if err := c.BodyParser(&u); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	if err := userservice.Create(&u); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Failed to create user. Please try again."})
	}
	return c.JSON(u)
}

func LoginUser(c *fiber.Ctx) error {
	var req struct {
		Phone string `json:"phone"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	u, err := userservice.Login(req.Phone)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Login failed. Please try again."})
	}

	if err := config.SetUserAuthCookies(c, u.ID, u.Phone, ""); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to set session"})
	}

	return c.JSON(u)
}

func GetUser(c *fiber.Ctx) error {
	userID := c.Params("id")
	cm := cache.NewCacheManager()
	if cached, ok := cm.GetEntity("user", userID); ok {
		return c.JSON(cached)
	}

	u, err := userservice.GetByID(userID)
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "user not found"})
	}
	cm.SetEntity("user", userID, u, cache.TTLMedium)
	return c.JSON(u)
}
