package otp

import (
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
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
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

	alreadySent, remaining, err := otp.SendOTP(identifier, category)
	if err != nil {
		if strings.HasPrefix(err.Error(), "cooldown:") {
			msg := strings.TrimPrefix(err.Error(), "cooldown:")
			return c.Status(429).JSON(fiber.Map{"error": msg})
		}
		return c.Status(500).JSON(fiber.Map{"error": "Unable to send OTP right now. Please try again shortly."})
	}

	return c.JSON(fiber.Map{
		"message":            "otp sent successfully",
		"already_sent":       alreadySent,
		"remaining_cooldown": remaining,
	})
}

func VerifyOTP(c *fiber.Ctx) error {
	var req struct {
		Token string `json:"token"`
		Phone string `json:"phone"`
		Email string `json:"email"`
		OTP   string `json:"otp"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	if req.Token == "" && req.OTP != "" {
		id := strings.TrimSpace(req.Email)
		if id == "" {
			id = strings.TrimSpace(req.Phone)
		}
		if id != "" {
			req.Token = id + ":" + strings.TrimSpace(req.OTP)
		}
	}

	if req.Token == "" {
		return c.Status(400).JSON(fiber.Map{"error": "OTP verification token is required"})
	}

	identifier, err := otp.VerifyOTP(req.Token)
	if err != nil {
		errStr := strings.ToLower(err.Error())
		if strings.Contains(errStr, "expired") {
			return c.Status(401).JSON(fiber.Map{"error": "OTP has expired. Please tap 'Resend OTP' to get a new code."})
		}
		if strings.Contains(errStr, "invalid otp") || strings.Contains(errStr, "not found") {
			return c.Status(401).JSON(fiber.Map{"error": "Invalid OTP. Please check the 6-digit code and try again."})
		}
		return c.Status(401).JSON(fiber.Map{"error": "Invalid OTP. Please check the 6-digit code and try again."})
	}

	// For user phone logins, automatically create/log in the user session
	// Clean identifier if it has +91
	phone := identifier
	if strings.HasPrefix(phone, "+91") {
		phone = phone[3:]
	}

	u, err := userservice.Login(phone)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	if err := config.SetUserAuthCookies(c, u.ID, u.Phone, ""); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to set session"})
	}

	return c.JSON(fiber.Map{
		"message": "logged in successfully",
		"user":    u,
		"id":      u.ID,
		"phone":   u.Phone,
		"name":    u.Name,
	})
}
