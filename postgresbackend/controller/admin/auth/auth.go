package auth

import (
	"ticpin-backend/config"
	adminsvc "ticpin-backend/services/admin"

	"github.com/gofiber/fiber/v2"
)

func AdminLogin(c *fiber.Ctx) error {
	var req struct {
		Email string `json:"email"`
		Phone string `json:"phone"`
	}

	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request"})
	}

	identifier := req.Email
	if identifier == "" {
		identifier = req.Phone
	}

	if identifier == "" {
		return c.Status(400).JSON(fiber.Map{"error": "email or phone required"})
	}

	// Restriction: Only allow specific Admin Email or Phone from centralized config
	if identifier != config.Cfg.AdminEmail && identifier != config.Cfg.AdminPhone {
		return c.Status(403).JSON(fiber.Map{"error": "This account is not authorized as an administrator."})
	}

	_, err := adminsvc.GetOrCreateByIdentifier(identifier)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Failed to process admin user"})
	}

	if err := adminsvc.SendOTP(identifier); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to send otp"})
	}

	return c.JSON(fiber.Map{
		"message": "otp sent",
	})
}

func VerifyAdminOTP(c *fiber.Ctx) error {
	var req struct {
		Identifier string `json:"identifier"`
		OTP        string `json:"otp"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request"})
	}

	// Double check restriction on verification too using centralized config
	if req.Identifier != config.Cfg.AdminEmail && req.Identifier != config.Cfg.AdminPhone {
		return c.Status(403).JSON(fiber.Map{"error": "Unauthorized access"})
	}

	adminUser, err := adminsvc.VerifyOTP(req.Identifier, req.OTP)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid or expired OTP"})
	}

	if err := config.SetAuthCookies(c, adminUser.ID, req.Identifier, "admin", "admin", true, nil); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "session error"})
	}

	return c.JSON(fiber.Map{
		"id":             adminUser.ID,
		"email":          req.Identifier,
		"isAdmin":        true,
		"categoryStatus": nil,
	})
}
