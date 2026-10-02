package auth

import (
	"strings"

	"ticpin-backend/config"
	"ticpin-backend/models"
	organizersvc "ticpin-backend/services/organizer"

	"github.com/gofiber/fiber/v2"
)

func SendAdminOTP(c *fiber.Ctx) error {
	var req struct {
		Email string `json:"email"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body"})
	}

	email := strings.TrimSpace(strings.ToLower(req.Email))
	if email == "" {
		email = strings.TrimSpace(strings.ToLower(config.Cfg.AdminEmail))
	}
	if email == "" {
		return c.Status(400).JSON(fiber.Map{"error": "admin email is required"})
	}

	if !organizersvc.IsAdminByEmail(email) {
		return c.Status(403).JSON(fiber.Map{"error": "forbidden: admin email is not allowed"})
	}

	org, err := organizersvc.GetOrCreateByIdentifier(email)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	if org.Role != "admin" {
		_ = config.DB.Model(&models.Organizer{}).Where("id = ?", org.ID).Updates(map[string]interface{}{
			"role":        "admin",
			"is_verified": true,
		}).Error
	}

	if err := organizersvc.SendOTP(email, "admin"); err != nil {
		if strings.HasPrefix(err.Error(), "cooldown:") {
			msg := strings.TrimPrefix(err.Error(), "cooldown:")
			return c.Status(429).JSON(fiber.Map{"error": msg})
		}
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	return c.JSON(fiber.Map{"message": "admin OTP sent", "email": email})
}

func VerifyAdminOTP(c *fiber.Ctx) error {
	var req struct {
		Email string `json:"email"`
		OTP   string `json:"otp"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body"})
	}

	email := strings.TrimSpace(strings.ToLower(req.Email))
	if email == "" {
		email = strings.TrimSpace(strings.ToLower(config.Cfg.AdminEmail))
	}
	if email == "" || strings.TrimSpace(req.OTP) == "" {
		return c.Status(400).JSON(fiber.Map{"error": "email and otp are required"})
	}
	if !organizersvc.IsAdminByEmail(email) {
		return c.Status(403).JSON(fiber.Map{"error": "forbidden: admin email is not allowed"})
	}

	org, err := organizersvc.VerifyOTP(email, strings.TrimSpace(req.OTP), "admin")
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	config.ClearAuthCookies(c)
	config.ClearNewAdminAuthCookies(c)

	if err := config.SetNewAdminAuthCookies(c, org.ID, email, org.CategoryStatus); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "session error"})
	}

	token, err := config.GenerateOrganizerToken(org.ID, email, "admin", true, org.CategoryStatus)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "session error"})
	}

	return c.JSON(fiber.Map{
		"message":        "admin verified",
		"id":             org.ID,
		"email":          email,
		"isAdmin":        true,
		"categoryStatus": org.CategoryStatus,
		"token":          token,
	})
}

func LogoutAdmin(c *fiber.Ctx) error {
	config.ClearNewAdminAuthCookies(c)
	return c.JSON(fiber.Map{"message": "admin logged out"})
}
