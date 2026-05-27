package otp

import (
	"fmt"
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/services/otp"
	userservice "ticpin-backend/services/user"

	"github.com/gofiber/fiber/v2"
)

func SendOTP(c *fiber.Ctx) error {
	var req struct {
		Email    string `json:"email"`
		Phone    string `json:"phone"`
		Category string `json:"category"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": err.Error()})
	}

	identifier := req.Email
	if identifier == "" {
		identifier = req.Phone
	}

	if identifier == "" {
		return c.Status(400).JSON(fiber.Map{"error": "email or phone is required"})
	}

	category := req.Category
	if category == "" {
		category = "play"
	}

	if err := otp.SendOTP(identifier, category); err != nil {
		if strings.HasPrefix(err.Error(), "cooldown:") {
			seconds := strings.TrimPrefix(err.Error(), "cooldown:")
			return c.Status(429).JSON(fiber.Map{"error": fmt.Sprintf("Please wait %s seconds before resending OTP", seconds)})
		}
		return c.Status(500).JSON(fiber.Map{"error": "failed to send otp"})
	}

	return c.JSON(fiber.Map{"message": "otp sent successfully"})
}

func VerifyOTP(c *fiber.Ctx) error {
	var req struct {
		Email string `json:"email"`
		Phone string `json:"phone"`
		OTP   string `json:"otp"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": err.Error()})
	}

	identifier := req.Email
	if identifier == "" {
		identifier = req.Phone
	}

	if identifier == "" || req.OTP == "" {
		return c.Status(400).JSON(fiber.Map{"error": "email/phone and otp are required"})
	}

	if err := otp.VerifyOTP(identifier, req.OTP); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": err.Error()})
	}

	// For user phone logins, automatically create/log in the user session
	if !strings.Contains(identifier, "@") {
		u, err := userservice.Login(identifier)
		if err != nil {
			return c.Status(500).JSON(fiber.Map{"error": err.Error()})
		}
		if err := config.SetUserAuthCookies(c, u.ID, u.Phone, ""); err != nil {
			return c.Status(500).JSON(fiber.Map{"error": "failed to set session"})
		}
		return c.JSON(fiber.Map{
			"message": "phone verified and logged in successfully",
			"user":    u,
			"id":      u.ID,
			"phone":   u.Phone,
			"name":    u.Name,
		})
	}

	return c.JSON(fiber.Map{"message": "email verified successfully"})
}
