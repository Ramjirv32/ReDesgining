package profile

import (
	"fmt"
	"strings"
	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	profilesvc "ticpin-backend/services/profile"

	"github.com/gofiber/fiber/v2"
)

func CreateProfile(c *fiber.Ctx) error {
	var p models.Profile
	if err := c.BodyParser(&p); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	if err := profilesvc.Create(&p); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	return c.Status(201).JSON(p)
}

func GetProfile(c *fiber.Ctx) error {
	p, err := profilesvc.GetByUserID(c.Params("userId"))
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "profile not found"})
	}
	return c.JSON(p)
}

type UpdateProfileRequest struct {
	Name                    string                         `json:"name"`
	Address                 string                         `json:"address"`
	Street                  string                         `json:"street"`
	City                    string                         `json:"city"`
	District                string                         `json:"district"`
	State                   string                         `json:"state"`
	Country                 string                         `json:"country"`
	Pincode                 string                         `json:"pincode"`
	Lat                     float64                        `json:"lat"`
	Lng                     float64                        `json:"lng"`
	GPS                     models.GPS                     `json:"gps"`
	DOB                     string                         `json:"dob"`
	Gender                  string                         `json:"gender"`
	PreferredLanguage       string                         `json:"preferredLanguage"`
	NotificationPreferences models.NotificationPreferences `json:"notificationPreferences"`
	Email                   string                         `json:"email"`
	Phone                   string                         `json:"phone"`
}

func UpdateProfile(c *fiber.Ctx) error {
	var req UpdateProfileRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	p := models.Profile{
		Name:                    req.Name,
		Address:                 req.Address,
		Street:                  req.Street,
		City:                    req.City,
		District:                req.District,
		State:                   req.State,
		Country:                 req.Country,
		Pincode:                 req.Pincode,
		Lat:                     req.Lat,
		Lng:                     req.Lng,
		GPS:                     req.GPS,
		DOB:                     req.DOB,
		Gender:                  req.Gender,
		PreferredLanguage:       req.PreferredLanguage,
		NotificationPreferences: req.NotificationPreferences,
		Email:                   req.Email,
		Phone:                   req.Phone,
	}

	if err := profilesvc.Update(c.Params("userId"), &p); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("user")
	fmt.Printf("[Cache] Invalidated user profile cache\n")

	return c.JSON(fiber.Map{"message": "profile updated"})
}

func UploadProfilePhoto(c *fiber.Ctx) error {
	userID := c.Params("userId")

	file, err := c.FormFile("photo")
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "photo required"})
	}

	src, err := file.Open()
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	defer src.Close()

	photoURL, err := profilesvc.UploadPhoto(src, userID)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "upload failed"})
	}

	if err := profilesvc.UpdatePhoto(userID, photoURL); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	return c.JSON(fiber.Map{"url": photoURL})
}

func LookupProfile(c *fiber.Ctx) error {
	email := c.Query("email")
	if email == "" {
		return c.Status(400).JSON(fiber.Map{"error": "email query parameter required"})
	}

	p, err := profilesvc.GetByEmail(email)
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "profile not found"})
	}
	return c.JSON(p)
}

func CheckEmailExists(c *fiber.Ctx) error {
	email := c.Query("email")
	if email == "" {
		return c.Status(400).JSON(fiber.Map{"error": "email query parameter required"})
	}

	var result struct {
		Exists      bool   `json:"exists"`
		IsUser      bool   `json:"isUser"`
		IsOrganizer bool   `json:"isOrganizer"`
		UserID      string `json:"userId,omitempty"`
	}

	// Check profiles (User account)
	var profile models.Profile
	errProfile := config.DB.Where("email = ?", email).First(&profile).Error
	if errProfile == nil {
		result.Exists = true
		result.IsUser = true
		result.UserID = profile.UserID
		return c.JSON(result)
	}

	// Check organizers (Organizer account)
	var org models.Organizer
	errOrganizer := config.DB.Where("email = ?", email).First(&org).Error
	if errOrganizer == nil {
		result.Exists = true
		result.IsOrganizer = true
		return c.JSON(result)
	}

	result.Exists = false
	return c.JSON(result)
}

func LookupProfilePublic(c *fiber.Ctx) error {
	email := strings.TrimSpace(c.Query("email"))
	if email == "" {
		return c.Status(400).JSON(fiber.Map{"error": "email query parameter required"})
	}

	p, err := profilesvc.GetByEmail(email)
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "profile not found"})
	}

	authUserID, _ := c.Locals("userId").(string)
	authUserEmail, _ := c.Locals("userEmail").(string)
	isAdmin, _ := c.Locals("isAdmin").(bool)

	// If not authenticated or not the owner/admin, do not leak phone/address
	if !isAdmin && (authUserID == "" || (p.UserID != authUserID && !strings.EqualFold(authUserEmail, email))) {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": "authentication required to view full profile details"})
	}

	return c.JSON(p)
}
