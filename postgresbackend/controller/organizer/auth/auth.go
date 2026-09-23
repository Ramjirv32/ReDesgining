package auth

import (
	"fmt"
	// "strconv"
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/models"
	otp "ticpin-backend/services/otp"
	organizer "ticpin-backend/services/organizer"

	"github.com/gofiber/fiber/v2"
)

func Logout(c *fiber.Ctx) error {
	config.ClearAuthCookies(c)
	return c.JSON(fiber.Map{"message": "logged out successfully"})
}

func Login(c *fiber.Ctx) error {
	var req struct {
		Email                  string `json:"email"`
		VerificationCredential string `json:"verification_credential"`
		Vertical               string `json:"vertical"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}
	if req.Email == "" {
		return c.Status(400).JSON(fiber.Map{"error": "email or phone required"})
	}

	vertical := req.Vertical
	if vertical == "" {
		vertical = "play"
	}

	// Check if organizer already exists
	var org models.Organizer
	isEmail := strings.Contains(req.Email, "@")
	var query string
	var args []interface{}
	if isEmail {
		query = "email = ? OR (backup_identifier = ? AND backup_type = 'email')"
		args = []interface{}{req.Email, req.Email}
	} else {
		normalized := otp.NormalizePhone(req.Email)
		query = "phone = ? OR (backup_identifier = ? AND backup_type = 'phone')"
		args = []interface{}{normalized, normalized}
	}

	err := config.DB.Where(query, args...).First(&org).Error
	if err == nil {
		// Organizer exists. Enforce dynamic verification credential matching if both exist
		if isEmail {
			if org.Phone != "" {
				if req.VerificationCredential == "" {
					return c.JSON(fiber.Map{
						"status":  "phone_verification_required",
						"message": "Please enter your registered mobile number for verification",
					})
				}
				if org.Phone != req.VerificationCredential {
					return c.Status(400).JSON(fiber.Map{"error": "Registered mobile number does not match"})
				}
			}
		} else {
			if org.Email != "" {
				if req.VerificationCredential == "" {
					return c.JSON(fiber.Map{
						"status":  "email_verification_required",
						"message": "Please enter your registered email address (Backup Email) for verification",
					})
				}
				if strings.TrimSpace(strings.ToLower(org.Email)) != strings.TrimSpace(strings.ToLower(req.VerificationCredential)) {
					return c.Status(400).JSON(fiber.Map{"error": "Registered email address (Backup Email) does not match"})
				}
			}
		}
	} else {
		// Organizer does not exist, auto-signup
		newOrg, createErr := organizer.GetOrCreateByIdentifier(req.Email)
		if createErr != nil {
			return c.Status(500).JSON(fiber.Map{"error": createErr.Error()})
		}
		org = *newOrg
	}

	if err := organizer.SendOTP(req.Email, vertical); err != nil {
		if strings.HasPrefix(err.Error(), "cooldown:") {
			msg := strings.TrimPrefix(err.Error(), "cooldown:")
			return c.Status(429).JSON(fiber.Map{"error": msg})
		}
		fmt.Printf("OTP Login Error for %s: %v\n", req.Email, err)
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	return c.JSON(fiber.Map{
		"status":      "otp_sent",
		"message":     "otp sent",
		"organizerId": org.ID,
	})
}

func VerifyOTP(c *fiber.Ctx) error {
	var req struct {
		Email    string `json:"email"`
		OTP      string `json:"otp"`
		Vertical string `json:"vertical"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	vertical := req.Vertical
	if vertical == "" {
		vertical = "play"
	}

	org, err := organizer.VerifyOTP(req.Email, req.OTP, vertical)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	isAdmin := organizer.IsAdmin(*org)
	role := "organizer"
	if isAdmin {
		role = "admin"
	}

	identifier := org.Email
	if identifier == "" {
		identifier = org.Phone
	}

	if err := config.SetAuthCookies(c, org.ID, identifier, role, vertical, isAdmin, org.CategoryStatus); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "session error"})
	}

	fmt.Printf("[AUTH DEBUG] SetAuthCookies called for %s (vertical: %s, isAdmin: %v)\n", identifier, vertical, isAdmin)
	fmt.Printf("[AUTH DEBUG] CategoryStatus: %v\n", org.CategoryStatus)
	fmt.Printf("[AUTH DEBUG] Response will include: ticpin_token, ticpin_session, active_role cookies\n")

	return c.JSON(fiber.Map{
		"id":             org.ID,
		"email":          identifier,
		"categoryStatus": org.CategoryStatus,
		"isAdmin":        isAdmin,
	})
}

func ResendOTP(c *fiber.Ctx) error {
	var req struct {
		Email    string `json:"email"`
		Vertical string `json:"vertical"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}
	if req.Email == "" {
		return c.Status(400).JSON(fiber.Map{"error": "email or phone required"})
	}

	vertical := req.Vertical
	if vertical == "" {
		vertical = "play"
	}

	if err := organizer.SendOTP(req.Email, vertical); err != nil {
		if strings.HasPrefix(err.Error(), "cooldown:") {
			msg := strings.TrimPrefix(err.Error(), "cooldown:")
			return c.Status(429).JSON(fiber.Map{"error": msg})
		}
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	return c.JSON(fiber.Map{"message": "otp resent"})
}

func CheckEmailExists(c *fiber.Ctx) error {
	email := c.Query("email")
	if email == "" {
		return c.Status(400).JSON(fiber.Map{"error": "email query parameter required"})
	}

	var exists bool
	var org models.Organizer
	err := config.DB.Where("email = ?", email).First(&org).Error
	if err == nil {
		exists = true
	} else {
		exists = false
	}

	return c.JSON(fiber.Map{
		"exists":      exists,
		"isOrganizer": exists,
	})
}
