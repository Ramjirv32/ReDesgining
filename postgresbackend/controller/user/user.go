package user

import (
	"encoding/json"
	"net/mail"
	"strings"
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
	return c.Status(fiber.StatusForbidden).JSON(fiber.Map{
		"error": "direct passwordless login is disabled; please use OTP verification",
	})
}

func GetUser(c *fiber.Ctx) error {
	userID := c.Params("id")
	authUserID, _ := c.Locals("userId").(string)
	isAdmin, _ := c.Locals("isAdmin").(bool)

	if authUserID != userID && !isAdmin {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": "access denied"})
	}

	cm := cache.NewCacheManager()
	if cached, ok := cm.GetEntity("user", userID); ok {
		return c.JSON(withUserEmail(cached, userID))
	}

	u, err := userservice.GetByID(userID)
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "user not found"})
	}
	cm.SetEntity("user", userID, u, cache.TTLMedium)
	return c.JSON(withUserEmail(u, userID))
}

// withUserEmail adds the (separately stored) email to a user payload. The field
// is omitted when unset so the shape stays backward compatible.
func withUserEmail(u interface{}, userID string) interface{} {
	email := userservice.GetEmail(userID)
	if email == "" {
		return u
	}
	payload, err := json.Marshal(u)
	if err != nil {
		return u
	}
	response := map[string]interface{}{}
	if err := json.Unmarshal(payload, &response); err != nil {
		return u
	}
	response["email"] = email
	return response
}

// UpdateUser lets a signed-in user set their own display name and email.
// Kept separate from profilesvc.Update so the web profile flow is untouched.
func UpdateUser(c *fiber.Ctx) error {
	userID := c.Params("id")
	authUserID, _ := c.Locals("userId").(string)
	isAdmin, _ := c.Locals("isAdmin").(bool)

	if authUserID != userID && !isAdmin {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": "access denied"})
	}

	var req struct {
		Name  string `json:"name"`
		Email string `json:"email"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	updates := map[string]interface{}{}

	name := strings.TrimSpace(req.Name)
	if name != "" {
		if len(name) < 3 {
			return c.Status(400).JSON(fiber.Map{"error": "name must be at least 3 characters"})
		}
		updates["name"] = name
	}

	email := strings.TrimSpace(req.Email)
	if email != "" {
		if _, err := mail.ParseAddress(email); err != nil {
			return c.Status(400).JSON(fiber.Map{"error": "please enter a valid email address"})
		}
		taken, err := userservice.EmailTaken(email, userID)
		if err != nil {
			return c.Status(503).JSON(fiber.Map{"error": "email storage is not available right now"})
		}
		if taken {
			return c.Status(409).JSON(fiber.Map{"error": "that email is already linked to another account"})
		}
	}

	if len(updates) == 0 && email == "" {
		return c.Status(400).JSON(fiber.Map{"error": "nothing to update"})
	}

	if len(updates) > 0 {
		if err := config.DB.Model(&models.User{}).Where("id = ?", userID).Updates(updates).Error; err != nil {
			return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
		}
	}
	if email != "" {
		if err := userservice.SetEmail(userID, email); err != nil {
			return c.Status(503).JSON(fiber.Map{"error": "email storage is not available right now"})
		}
	}

	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("user")

	u, err := userservice.GetByID(userID)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	return c.JSON(fiber.Map{"message": "profile updated", "user": withUserEmail(u, userID)})
}
