package adminpass

import (
	"fmt"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"

	"github.com/google/uuid"
	"github.com/gofiber/fiber/v2"
)

// ListUsersForPass lists users who don't have an unexpired active pass
func ListUsersForPass(c *fiber.Ctx) error {
	var users []models.User
	if err := config.DB.Find(&users).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	var activePasses []models.TicpinPass
	now := time.Now()
	_ = config.DB.Where("status = ? AND end_date > ?", "active", now).Find(&activePasses)

	activeUserMap := make(map[string]bool)
	for _, p := range activePasses {
		activeUserMap[p.UserID] = true
	}

	result := []map[string]interface{}{}
	for _, u := range users {
		if !activeUserMap[u.ID] {
			result = append(result, map[string]interface{}{
				"id":    u.ID,
				"name":  u.Name,
				"phone": u.Phone,
			})
		}
	}

	return c.JSON(result)
}

// CreateAdminPass allows admin to manually create a pass for a user
func CreateAdminPass(c *fiber.Ctx) error {
	var req struct {
		UserID         string  `json:"user_id"`
		DurationMonths int     `json:"duration_months"` // 3 or 6
		Price          float64 `json:"price"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request"})
	}

	if req.UserID == "" || (req.DurationMonths != 3 && req.DurationMonths != 6) {
		return c.Status(400).JSON(fiber.Map{"error": "user_id and valid duration (3 or 6 months) required"})
	}

	now := time.Now()
	expiryDate := now.AddDate(0, req.DurationMonths, 0)

	pass := models.TicpinPass{
		ID:        uuid.New().String(),
		UserID:    req.UserID,
		PaymentID: "ADMIN_CREATED_" + fmt.Sprintf("%d", now.Unix()),
		QRToken:   uuid.New().String(),
		Price:     req.Price,
		Status:    "active",
		StartDate: now,
		EndDate:   expiryDate,
		Benefits: models.PassBenefits{
			TurfBookings: models.BenefitCounter{
				Total:     2,
				Used:      0,
				Remaining: 2,
			},
			DiningVouchers: models.DiningVoucherBenefit{
				Total:     2,
				Used:      0,
				Remaining: 2,
				ValueEach: 250.0,
			},
			EventsDiscountActive: true,
		},
		Renewals:  []models.RenewalRecord{},
		CreatedAt: now,
		UpdatedAt: now,
	}

	if err := config.DB.Create(&pass).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	return c.Status(201).JSON(pass)
}

// ListAllPasses lists all passes with filters
func ListAllPasses(c *fiber.Ctx) error {
	status := c.Query("status") // active, expired, all

	query := config.DB.Model(&models.TicpinPass{})
	if status == "active" {
		query = query.Where("status = ? AND end_date > ?", "active", time.Now())
	} else if status == "expired" {
		query = query.Where("status = ? OR end_date <= ?", "expired", time.Now())
	}

	var passes []models.TicpinPass
	if err := query.Order("created_at DESC").Find(&passes).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	type EnrichedPass struct {
		models.TicpinPass
		UserName  string `json:"user_name"`
		UserPhone string `json:"user_phone"`
	}

	enriched := []EnrichedPass{}
	for _, p := range passes {
		var u models.User
		config.DB.Where("id = ?", p.UserID).First(&u)
		enriched = append(enriched, EnrichedPass{
			TicpinPass: p,
			UserName:   u.Name,
			UserPhone:  u.Phone,
		})
	}

	return c.JSON(enriched)
}

// UpdateAdminPass allows admin to manually update a pass
func UpdateAdminPass(c *fiber.Ctx) error {
	id := c.Params("id")

	var req struct {
		Status     string    `json:"status"`
		EndDate    time.Time `json:"end_date"`
		TurfLeft   int       `json:"turf_left"`
		DiningLeft int       `json:"dining_left"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request"})
	}

	var pass models.TicpinPass
	err := config.DB.Where("id = ?", id).First(&pass).Error
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "pass not found"})
	}

	if req.Status != "" {
		pass.Status = req.Status
	}
	if !req.EndDate.IsZero() {
		pass.EndDate = req.EndDate
	}
	if req.TurfLeft >= 0 {
		pass.Benefits.TurfBookings.Remaining = req.TurfLeft
	}
	if req.DiningLeft >= 0 {
		pass.Benefits.DiningVouchers.Remaining = req.DiningLeft
	}
	pass.UpdatedAt = time.Now()

	err = config.DB.Save(&pass).Error
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	return c.JSON(fiber.Map{"message": "pass updated successfully"})
}

// RenewAdminPass manually renews a pass for another duration
func RenewAdminPass(c *fiber.Ctx) error {
	id := c.Params("id")

	var req struct {
		DurationMonths int `json:"duration_months"` // 3 or 6
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request"})
	}

	if req.DurationMonths != 3 && req.DurationMonths != 6 {
		return c.Status(400).JSON(fiber.Map{"error": "valid duration (3 or 6 months) required"})
	}

	var p models.TicpinPass
	if err := config.DB.Where("id = ?", id).First(&p).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "pass not found"})
	}

	newStart := time.Now()
	if p.EndDate.After(newStart) && p.Status == "active" {
		newStart = p.EndDate
	}
	newEnd := newStart.AddDate(0, req.DurationMonths, 0)

	renewal := models.RenewalRecord{
		RenewedAt: time.Now(),
		StartDate: newStart,
		EndDate:   newEnd,
		PaymentID: "ADMIN_RENEW_" + fmt.Sprintf("%d", time.Now().Unix()),
		Price:     0,
	}

	p.Status = "active"
	p.EndDate = newEnd
	p.UpdatedAt = time.Now()
	p.Benefits.TurfBookings.Used = 0
	p.Benefits.TurfBookings.Remaining = 2
	p.Benefits.DiningVouchers.Used = 0
	p.Benefits.DiningVouchers.Remaining = 2
	p.Renewals = append(p.Renewals, renewal)

	err := config.DB.Save(&p).Error
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	return c.JSON(fiber.Map{"message": "pass renewed successfully", "new_expiry": newEnd})
}

// DeleteAdminPass deletes a pass record
func DeleteAdminPass(c *fiber.Ctx) error {
	id := c.Params("id")

	var pass models.TicpinPass
	err := config.DB.Where("id = ?", id).First(&pass).Error
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "pass not found"})
	}

	err = config.DB.Delete(&pass).Error
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	return c.JSON(fiber.Map{"message": "pass deleted successfully"})
}

// GetUserBySearch allows admin to search for a user by name or phone
func GetUserBySearch(c *fiber.Ctx) error {
	queryVal := c.Query("q")
	if queryVal == "" {
		return c.JSON([]models.User{})
	}

	var users []models.User
	err := config.DB.Where("name ILIKE ? OR phone ILIKE ?", "%"+queryVal+"%", "%"+queryVal+"%").Find(&users).Error
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	return c.JSON(users)
}
