package auth

import (
	"ticpin-backend/config"
	organizersvc "ticpin-backend/services/organizer"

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

	// For admin, we use the same OTP logic as organizers
	_, err := organizersvc.GetOrCreateByIdentifier(identifier)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	if err := organizersvc.SendOTP(identifier, "email"); err != nil {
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

	org, err := organizersvc.VerifyOTP(req.Identifier, req.OTP, "admin")
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": err.Error()})
	}

	isAdmin := organizersvc.IsAdmin(*org)
	if !isAdmin && org.Email != config.GetAdminEmail() {
		// If they aren't marked as admin yet, check if they are the designated admin email
		return c.Status(403).JSON(fiber.Map{"error": "not authorized as admin"})
	}

	if err := config.SetAuthCookies(c, org.ID, req.Identifier, "admin", "admin", true, org.CategoryStatus); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "session error"})
	}

	return c.JSON(fiber.Map{
		"id":             org.ID,
		"email":          req.Identifier,
		"isAdmin":        true,
		"categoryStatus": org.CategoryStatus,
	})
}
