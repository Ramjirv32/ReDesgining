package newadmin

import (
	"fmt"
	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

// InvalidateCache invalidates CDN and Redis cache for a horizontal type
func InvalidateCache(entityType string) {
	cm := cache.NewCacheManager()
	cm.InvalidateEntityType(entityType)
	fmt.Printf("[Cache] Invalidated all %s caches after update/create/delete\n", entityType)
}

// ─────────────────────────────────────────────────────────────────────────────
// 📅 EVENTS CRUD
// ─────────────────────────────────────────────────────────────────────────────

func ListEvents(c *fiber.Ctx) error {
	page := c.QueryInt("page", 1)
	limit := c.QueryInt("limit", 20)
	search := c.Query("search")
	offset := (page - 1) * limit

	var events []models.Event
	var total int64

	db := config.DB.Model(&models.Event{})
	if search != "" {
		db = db.Where("name ILIKE ? OR venue_name ILIKE ?", "%"+search+"%", "%"+search+"%")
	}

	db.Count(&total)

	if err := db.Order("created_at desc").Limit(limit).Offset(offset).Find(&events).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	return c.JSON(fiber.Map{
		"data":  events,
		"total": total,
		"page":  page,
		"limit": limit,
	})
}

func GetEvent(c *fiber.Ctx) error {
	id := c.Params("id")
	var event models.Event
	err := config.DB.Preload("Guide").
		Preload("FAQs").
		Preload("Artists").
		Preload("TicketCategories").
		Preload("Payment").
		Preload("PointsOfContact").
		Preload("SalesNotifications").
		Where("id = ?", id).First(&event).Error

	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "event listing not found"})
	}
	return c.JSON(event)
}

func CreateEvent(c *fiber.Ctx) error {
	var event models.Event
	if err := c.BodyParser(&event); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body"})
	}

	if event.ID == "" {
		event.ID = uuid.New().String()
	}
	if event.OrganizerID == "" {
		event.OrganizerID = "admin-system"
	}
	event.CreatedAt = time.Now()
	event.UpdatedAt = time.Now()

	if err := config.DB.Session(&gorm.Session{FullSaveAssociations: true}).Create(&event).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	InvalidateCache("event")
	return c.JSON(fiber.Map{"message": "event listing created successfully", "data": event})
}

func UpdateEvent(c *fiber.Ctx) error {
	id := c.Params("id")
	var event models.Event
	if err := c.BodyParser(&event); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body"})
	}

	var existing models.Event
	if err := config.DB.Where("id = ?", id).First(&existing).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "event listing not found"})
	}

	event.ID = id
	if event.OrganizerID == "" {
		event.OrganizerID = existing.OrganizerID
	}
	event.CreatedAt = existing.CreatedAt
	event.UpdatedAt = time.Now()

	// Clear old associated records first to allow clean overwrite
	config.DB.Where("event_id = ?", id).Delete(&models.FAQ{})
	config.DB.Where("event_id = ?", id).Delete(&models.Artist{})
	config.DB.Where("event_id = ?", id).Delete(&models.TicketCategory{})
	config.DB.Where("event_id = ?", id).Delete(&models.ContactPerson{})
	config.DB.Where("event_id = ?", id).Delete(&models.SalesContact{})
	config.DB.Where("event_id = ?", id).Delete(&models.EventGuide{})
	config.DB.Where("event_id = ?", id).Delete(&models.PaymentDetails{})

	if err := config.DB.Session(&gorm.Session{FullSaveAssociations: true}).Save(&event).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	InvalidateCache("event")
	return c.JSON(fiber.Map{"message": "event listing updated successfully", "data": event})
}

func DeleteEvent(c *fiber.Ctx) error {
	id := c.Params("id")
	if err := config.DB.Where("id = ?", id).Delete(&models.Event{}).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}
	InvalidateCache("event")
	return c.JSON(fiber.Map{"message": "event listing deleted successfully"})
}

// ─────────────────────────────────────────────────────────────────────────────
// 🎾 PLAY CRUD
// ─────────────────────────────────────────────────────────────────────────────

func ListPlays(c *fiber.Ctx) error {
	page := c.QueryInt("page", 1)
	limit := c.QueryInt("limit", 20)
	search := c.Query("search")
	offset := (page - 1) * limit

	var plays []models.Play
	var total int64

	db := config.DB.Model(&models.Play{})
	if search != "" {
		db = db.Where("name ILIKE ? OR venue_name ILIKE ?", "%"+search+"%", "%"+search+"%")
	}

	db.Count(&total)

	if err := db.Order("created_at desc").Limit(limit).Offset(offset).Find(&plays).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	return c.JSON(fiber.Map{
		"data":  plays,
		"total": total,
		"page":  page,
		"limit": limit,
	})
}

func GetPlay(c *fiber.Ctx) error {
	id := c.Params("id")
	var play models.Play
	err := config.DB.Preload("Courts").
		Preload("Guide").
		Preload("PricingPlans").
		Preload("CustomAvailabilities").
		Preload("FAQs").
		Preload("Payment").
		Preload("PointsOfContact").
		Preload("SalesNotifications").
		Where("id = ?", id).First(&play).Error

	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "play listing not found"})
	}
	return c.JSON(play)
}

func CreatePlay(c *fiber.Ctx) error {
	var play models.Play
	if err := c.BodyParser(&play); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body"})
	}

	if play.ID == "" {
		play.ID = uuid.New().String()
	}
	if play.OrganizerID == "" {
		play.OrganizerID = "admin-system"
	}
	play.CreatedAt = time.Now()
	play.UpdatedAt = time.Now()

	// Ensure all Courts get generated with UUID keys if empty
	for i := range play.Courts {
		if play.Courts[i].ID == "" {
			play.Courts[i].ID = uuid.New().String()
		}
	}

	if err := config.DB.Session(&gorm.Session{FullSaveAssociations: true}).Create(&play).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	InvalidateCache("play")
	return c.JSON(fiber.Map{"message": "play listing created successfully", "data": play})
}

func UpdatePlay(c *fiber.Ctx) error {
	id := c.Params("id")
	var play models.Play
	if err := c.BodyParser(&play); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body"})
	}

	var existing models.Play
	if err := config.DB.Where("id = ?", id).First(&existing).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "play listing not found"})
	}

	play.ID = id
	if play.OrganizerID == "" {
		play.OrganizerID = existing.OrganizerID
	}
	play.CreatedAt = existing.CreatedAt
	play.UpdatedAt = time.Now()

	for i := range play.Courts {
		if play.Courts[i].ID == "" {
			play.Courts[i].ID = uuid.New().String()
		}
	}

	// Clear associations to rewrite
	config.DB.Where("play_id = ?", id).Delete(&models.Court{})
	config.DB.Where("play_id = ?", id).Delete(&models.PlayPricingPlan{})
	config.DB.Where("play_id = ?", id).Delete(&models.PlayCustomAvailability{})
	config.DB.Where("play_id = ?", id).Delete(&models.PlayFAQ{})
	config.DB.Where("play_id = ?", id).Delete(&models.PlayContactPerson{})
	config.DB.Where("play_id = ?", id).Delete(&models.PlaySalesContact{})
	config.DB.Where("play_id = ?", id).Delete(&models.PlayGuide{})
	config.DB.Where("play_id = ?", id).Delete(&models.PlayPaymentDetails{})

	if err := config.DB.Session(&gorm.Session{FullSaveAssociations: true}).Save(&play).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	InvalidateCache("play")
	return c.JSON(fiber.Map{"message": "play listing updated successfully", "data": play})
}

func DeletePlay(c *fiber.Ctx) error {
	id := c.Params("id")
	if err := config.DB.Where("id = ?", id).Delete(&models.Play{}).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}
	InvalidateCache("play")
	return c.JSON(fiber.Map{"message": "play listing deleted successfully"})
}

// ─────────────────────────────────────────────────────────────────────────────
// 🍽️ DINING CRUD
// ─────────────────────────────────────────────────────────────────────────────

func ListDinings(c *fiber.Ctx) error {
	page := c.QueryInt("page", 1)
	limit := c.QueryInt("limit", 20)
	search := c.Query("search")
	offset := (page - 1) * limit

	var dinings []models.Dining
	var total int64

	db := config.DB.Model(&models.Dining{})
	if search != "" {
		db = db.Where("name ILIKE ? OR venue_name ILIKE ?", "%"+search+"%", "%"+search+"%")
	}

	db.Count(&total)

	if err := db.Order("created_at desc").Limit(limit).Offset(offset).Find(&dinings).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	return c.JSON(fiber.Map{
		"data":  dinings,
		"total": total,
		"page":  page,
		"limit": limit,
	})
}

func GetDining(c *fiber.Ctx) error {
	id := c.Params("id")
	var dining models.Dining
	err := config.DB.Preload("Guide").
		Preload("FAQs").
		Preload("Payment").
		Preload("PointsOfContact").
		Preload("SalesNotifications").
		Where("id = ?", id).First(&dining).Error

	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "dining listing not found"})
	}
	return c.JSON(dining)
}

func CreateDining(c *fiber.Ctx) error {
	var dining models.Dining
	if err := c.BodyParser(&dining); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body"})
	}

	if dining.ID == "" {
		dining.ID = uuid.New().String()
	}
	if dining.OrganizerID == "" {
		dining.OrganizerID = "admin-system"
	}
	dining.CreatedAt = time.Now()
	dining.UpdatedAt = time.Now()

	if err := config.DB.Session(&gorm.Session{FullSaveAssociations: true}).Create(&dining).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	InvalidateCache("dining")
	return c.JSON(fiber.Map{"message": "dining listing created successfully", "data": dining})
}

func UpdateDining(c *fiber.Ctx) error {
	id := c.Params("id")
	var dining models.Dining
	if err := c.BodyParser(&dining); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body"})
	}

	var existing models.Dining
	if err := config.DB.Where("id = ?", id).First(&existing).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "dining listing not found"})
	}

	dining.ID = id
	if dining.OrganizerID == "" {
		dining.OrganizerID = existing.OrganizerID
	}
	dining.CreatedAt = existing.CreatedAt
	dining.UpdatedAt = time.Now()

	// Clear associations to rewrite
	config.DB.Where("dining_id = ?", id).Delete(&models.DiningFAQ{})
	config.DB.Where("dining_id = ?", id).Delete(&models.DiningContactPerson{})
	config.DB.Where("dining_id = ?", id).Delete(&models.DiningSalesContact{})
	config.DB.Where("dining_id = ?", id).Delete(&models.DiningGuide{})
	config.DB.Where("dining_id = ?", id).Delete(&models.DiningPaymentDetails{})

	if err := config.DB.Session(&gorm.Session{FullSaveAssociations: true}).Save(&dining).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	InvalidateCache("dining")
	return c.JSON(fiber.Map{"message": "dining listing updated successfully", "data": dining})
}

func DeleteDining(c *fiber.Ctx) error {
	id := c.Params("id")
	if err := config.DB.Where("id = ?", id).Delete(&models.Dining{}).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}
	InvalidateCache("dining")
	return c.JSON(fiber.Map{"message": "dining listing deleted successfully"})
}

// ─────────────────────────────────────────────────────────────────────────────
// 🧑‍💼 ORGANIZERS DIRECTORY
// ─────────────────────────────────────────────────────────────────────────────

func ListOrganizers(c *fiber.Ctx) error {
	page := c.QueryInt("page", 1)
	limit := c.QueryInt("limit", 20)
	search := c.Query("search")
	offset := (page - 1) * limit

	var organizers []models.Organizer
	var total int64

	db := config.DB.Model(&models.Organizer{})
	if search != "" {
		query := "%" + search + "%"
		db = db.Where("name ILIKE ? OR email ILIKE ? OR phone ILIKE ?", query, query, query)
	}

	db.Count(&total)
	if err := db.Order("created_at desc").Limit(limit).Offset(offset).Find(&organizers).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	return c.JSON(fiber.Map{
		"data":  organizers,
		"total": total,
		"page":  page,
		"limit": limit,
	})
}

// ─────────────────────────────────────────────────────────────────────────────
// 👥 SYSTEM USERS CRUD
// ─────────────────────────────────────────────────────────────────────────────

func ListUsers(c *fiber.Ctx) error {
	page := c.QueryInt("page", 1)
	limit := c.QueryInt("limit", 20)
	search := c.Query("search")
	offset := (page - 1) * limit

	var users []models.User
	var total int64

	db := config.DB.Model(&models.User{})
	if search != "" {
		db = db.Where("name ILIKE ? OR phone ILIKE ?", "%"+search+"%", "%"+search+"%")
	}

	db.Count(&total)

	if err := db.Order("created_at desc").Limit(limit).Offset(offset).Find(&users).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	return c.JSON(fiber.Map{
		"data":  users,
		"total": total,
		"page":  page,
		"limit": limit,
	})
}

func GetUser(c *fiber.Ctx) error {
	id := c.Params("id")
	var user models.User
	if err := config.DB.Where("id = ?", id).First(&user).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "user not found"})
	}

	// Also retrieve User Profile details if they exist
	var profile models.Profile
	var profileData interface{}
	if err := config.DB.Where("user_id = ?", id).First(&profile).Error; err == nil {
		profileData = profile
	}

	return c.JSON(fiber.Map{
		"user":    user,
		"profile": profileData,
	})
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
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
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
		_ = config.DB.Create(&profile).Error
	}

	InvalidateCache("user")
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
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	// Update profile table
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

	InvalidateCache("user")
	return c.JSON(fiber.Map{"message": "user updated successfully"})
}

func DeleteUser(c *fiber.Ctx) error {
	id := c.Params("id")
	// Cascade deletes associated configurations safely
	config.DB.Where("user_id = ?", id).Delete(&models.Profile{})
	config.DB.Where("user_id = ?", id).Delete(&models.TicpinPass{})
	config.DB.Where("user_id = ?", id).Delete(&models.UserLike{})

	if err := config.DB.Where("id = ?", id).Delete(&models.User{}).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	InvalidateCache("user")
	return c.JSON(fiber.Map{"message": "user deleted successfully"})
}
