package user

import (
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/models"
	cacheUtil "ticpin-backend/services/newadmin/cache"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

const (
	maxSearchLength = 255
	maxLimitValue   = 1000
)

// validateAndSanitizeSearch validates search input length and sanitizes it
func validateAndSanitizeSearch(search string) (string, error) {
	if len(search) > maxSearchLength {
		return "", fiber.NewError(400, "search string too long (max 255 chars)")
	}
	return strings.TrimSpace(search), nil
}

// validateLimit ensures limit is within acceptable bounds
func validateLimit(limit int) int {
	if limit < 1 {
		limit = 20
	}
	if limit > maxLimitValue {
		limit = maxLimitValue
	}
	return limit
}

func ListUsers(c *fiber.Ctx) error {
	page := c.QueryInt("page", 1)
	limit := validateLimit(c.QueryInt("limit", 20))
	search := c.Query("search", "")
	
	// Validate and sanitize search input
	var err error
	if search != "" {
		search, err = validateAndSanitizeSearch(search)
		if err != nil {
			return err
		}
	}
	
	if page < 1 {
		page = 1
	}
	offset := (page - 1) * limit

	var users []models.User
	var total int64

	db := config.DB.Model(&models.User{}).Where("deleted_at IS NULL")
	if search != "" {
		likePattern := "%" + search + "%"
		var matchedUserIDs []string
		config.DB.Table("profiles").Where("email ILIKE ?", likePattern).Pluck("user_id", &matchedUserIDs)
		if len(matchedUserIDs) > 0 {
			db = db.Where("name ILIKE ? OR phone ILIKE ? OR id IN ?", likePattern, likePattern, matchedUserIDs)
		} else {
			db = db.Where("name ILIKE ? OR phone ILIKE ?", likePattern, likePattern)
		}
	}

	// Fix: clone before Count to prevent LIMIT/OFFSET bleed
	db.Session(&gorm.Session{}).Count(&total)

	if err := db.Order("created_at desc").Limit(limit).Offset(offset).Find(&users).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	type UserDirectoryItem struct {
		ID        string    `json:"id"`
		Name      string    `json:"name"`
		Phone     string    `json:"phone"`
		Email     string    `json:"email"`
		CreatedAt time.Time `json:"createdAt"`
		UpdatedAt time.Time `json:"updatedAt"`
	}

	userIDs := make([]string, len(users))
	for i, u := range users {
		userIDs[i] = u.ID
	}

	profileMap := make(map[string]string)
	if len(userIDs) > 0 {
		var profiles []models.Profile
		config.DB.Select("user_id, email").Where("user_id IN ?", userIDs).Find(&profiles)
		for _, p := range profiles {
			profileMap[p.UserID] = p.Email
		}
	}

	items := make([]UserDirectoryItem, len(users))
	for i, u := range users {
		items[i] = UserDirectoryItem{
			ID:        u.ID,
			Name:      u.Name,
			Phone:     u.Phone,
			Email:     profileMap[u.ID],
			CreatedAt: u.CreatedAt,
			UpdatedAt: u.UpdatedAt,
		}
	}

	totalPages := (total + int64(limit) - 1) / int64(limit)
	return c.JSON(fiber.Map{
		"data":       items,
		"total":      total,
		"page":       page,
		"limit":      limit,
		"totalPages": totalPages,
	})
}

func GetUser(c *fiber.Ctx) error {
	id := c.Params("id")
	var user models.User
	if err := config.DB.Where("id = ?", id).First(&user).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "user not found"})
	}
	var profile models.Profile
	var profileData interface{}
	if err := config.DB.Where("user_id = ?", id).First(&profile).Error; err == nil {
		profileData = profile
	}
	return c.JSON(fiber.Map{"user": user, "profile": profileData})
}

func CreateUser(c *fiber.Ctx) error {
	var req struct {
		Name  string `json:"name"`
		Phone string `json:"phone"`
		Email string `json:"email"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body"})
	}
	if req.Phone == "" {
		return c.Status(400).JSON(fiber.Map{"error": "phone number is required"})
	}

	newUser := models.User{
		ID:        uuid.New().String(),
		Name:      req.Name,
		Phone:     req.Phone,
		CreatedAt: time.Now(),
		UpdatedAt: time.Now(),
	}
	if err := config.DB.Create(&newUser).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	if req.Email != "" {
		profile := models.Profile{
			ID:        uuid.New().String(),
			UserID:    newUser.ID,
			Email:     req.Email,
			Name:      req.Name,
			CreatedAt: time.Now(),
			UpdatedAt: time.Now(),
		}
		// Fix: propagate profile creation errors
		if err := config.DB.Create(&profile).Error; err != nil {
			return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
		}
	}

	cacheUtil.InvalidateCache("user")
	return c.JSON(fiber.Map{"message": "user created successfully", "data": newUser})
}

func UpdateUser(c *fiber.Ctx) error {
	id := c.Params("id")
	var req struct {
		Name  string `json:"name"`
		Phone string `json:"phone"`
		Email string `json:"email"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body"})
	}

	var existing models.User
	if err := config.DB.Where("id = ?", id).First(&existing).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "user not found"})
	}

	updateMap := make(map[string]interface{})
	if req.Name != "" {
		updateMap["name"] = req.Name
	}
	if req.Phone != "" {
		updateMap["phone"] = req.Phone
	}
	updateMap["updated_at"] = time.Now()

	if err := config.DB.Model(&existing).Updates(updateMap).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	if req.Email != "" || req.Name != "" {
		var profile models.Profile
		if err := config.DB.Where("user_id = ?", id).First(&profile).Error; err == nil {
			profileUpdates := map[string]interface{}{"updated_at": time.Now()}
			if req.Email != "" {
				profileUpdates["email"] = req.Email
			}
			if req.Name != "" {
				profileUpdates["name"] = req.Name
			}
			config.DB.Model(&profile).Updates(profileUpdates)
		} else {
			newProfile := models.Profile{
				ID:        uuid.New().String(),
				UserID:    id,
				Email:     req.Email,
				Name:      req.Name,
				CreatedAt: time.Now(),
				UpdatedAt: time.Now(),
			}
			config.DB.Create(&newProfile)
		}
	}

	cacheUtil.InvalidateCache("user")
	return c.JSON(fiber.Map{"message": "user updated successfully"})
}

func DeleteUser(c *fiber.Ctx) error {
	id := c.Params("id")

	// Block deletion if any booking has a payout in progress.
	var pendingPayoutCount int64
	config.DB.Model(&models.Booking{}).
		Where("user_id = ? AND payout_status IN ('requested','processing')", id).
		Count(&pendingPayoutCount)
	if pendingPayoutCount > 0 {
		return c.Status(409).JSON(fiber.Map{
			"error": "cannot delete user: they have bookings with payouts currently in-flight",
		})
	}

	config.DB.Where("user_id = ?", id).Delete(&models.Profile{})
	config.DB.Where("user_id = ?", id).Delete(&models.TicpinPass{})
	config.DB.Where("user_id = ?", id).Delete(&models.UserLike{})
	config.DB.Where("user_id = ?", id).Delete(&models.Booking{})

	if err := config.DB.Where("id = ?", id).Delete(&models.User{}).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	cacheUtil.InvalidateCache("user")
	return c.JSON(fiber.Map{"message": "user deleted successfully"})
}
