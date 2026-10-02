package adminusers

import (
	"fmt"
	"sort"
	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	admin "ticpin-backend/services/admin"
	"time"

	"github.com/gofiber/fiber/v2"
	"gorm.io/gorm"
)

var istLoc = time.FixedZone("IST", 5*3600+1800)

func GetUser(c *fiber.Ctx) error {
	id := c.Params("id")

	var u models.User
	if err := config.DB.Where("id = ? AND deleted_at IS NULL", id).First(&u).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "user not found"})
	}
	return c.JSON(u)
}

func UpdateUser(c *fiber.Ctx) error {
	id := c.Params("id")

	var req struct {
		Name  string `json:"name"`
		Phone string `json:"phone"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request"})
	}

	update := make(map[string]interface{})
	if req.Name != "" {
		update["name"] = req.Name
	}
	if req.Phone != "" {
		update["phone"] = req.Phone
	}

	err := config.DB.Model(&models.User{}).Where("id = ?", id).Updates(update).Error
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("user")
	fmt.Printf("[Cache] Invalidated user cache after update\n")

	return c.JSON(fiber.Map{"message": "user updated"})
}

func DeleteUser(c *fiber.Ctx) error {
	id := c.Params("id")

	deleteErr := admin.CascadeDeleteUser(id)
	if deleteErr != nil {
		return c.Status(500).JSON(fiber.Map{"error": deleteErr.Error()})
	}

	return c.JSON(fiber.Map{"message": "user deleted securely - booking history preserved"})
}

func GetUserBookings(c *fiber.Ctx) error {
	id := c.Params("id")

	var u models.User
	if err := config.DB.Where("id = ? AND deleted_at IS NULL", id).First(&u).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "user not found"})
	}

	var profile models.Profile
	profileErr := config.DB.Where("user_id = ?", id).First(&profile).Error

	buildCond := func(q *gorm.DB) *gorm.DB {
		cond := "user_id = ? OR user_phone = ?"
		args := []interface{}{u.ID, u.Phone}
		if profileErr == nil && profile.Email != "" {
			cond += " OR user_email = ?"
			args = append(args, profile.Email)
		}
		return q.Where(cond, args...)
	}

	var results []fiber.Map

	var bE []models.Booking
	if err := buildCond(config.DB).Find(&bE).Error; err == nil {
		for _, b := range bE {
			results = append(results, fiber.Map{
				"id":               b.ID,
				"booking_id":       b.BookingID,
				"booking_category": "event",
				"grand_total":      b.GrandTotal,
				"status":           b.Status,
				"booked_at":        b.BookedAt,
				"user_name":        b.UserName,
				"user_email":       b.UserEmail,
				"user_phone":       b.UserPhone,
				"event_name":       b.EventName,
			})
		}
	}

	var bP []models.PlayBooking
	if err := buildCond(config.DB).Find(&bP).Error; err == nil {
		for _, b := range bP {
			results = append(results, fiber.Map{
				"id":               b.ID,
				"booking_id":       b.BookingID,
				"booking_category": "play",
				"grand_total":      b.GrandTotal,
				"status":           b.Status,
				"booked_at":        b.BookedAt,
				"user_name":        b.UserName,
				"user_email":       b.UserEmail,
				"user_phone":       b.UserPhone,
				"venue_name":       b.VenueName,
			})
		}
	}

	var bD []models.DiningBooking
	if err := buildCond(config.DB).Find(&bD).Error; err == nil {
		for _, b := range bD {
			results = append(results, fiber.Map{
				"id":               b.ID,
				"booking_id":       b.BookingID,
				"booking_category": "dining",
				"grand_total":      b.GrandTotal,
				"status":           b.Status,
				"booked_at":        b.BookedAt,
				"user_name":        b.UserName,
				"user_email":       b.UserEmail,
				"user_phone":       b.UserPhone,
				"venue_name":       b.VenueName,
			})
		}
	}

	return c.JSON(results)
}

func GetUserDetails(c *fiber.Ctx) error {
	id := c.Params("id")

	var u models.User
	if err := config.DB.Where("id = ? AND deleted_at IS NULL", id).First(&u).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "user not found"})
	}

	var profile models.Profile
	profileErr := config.DB.Where("user_id = ?", id).First(&profile).Error

	type BookingDetail struct {
		ID          string      `json:"id"`
		Type        string      `json:"type"`
		EntityName  string      `json:"entityName"`
		Status      string      `json:"status"`
		BookingDate string      `json:"bookingDate"`
		Amount      *int        `json:"amount,omitempty"`
		CreatedAt   string      `json:"createdAt"`
		Metadata    interface{} `json:"metadata"`
	}

	var allBookings []BookingDetail

	buildCond := func(q *gorm.DB) *gorm.DB {
		cond := "user_id = ? OR user_phone = ?"
		args := []interface{}{u.ID, u.Phone}
		if profileErr == nil && profile.Email != "" {
			cond += " OR user_email = ?"
			args = append(args, profile.Email)
		}
		return q.Where(cond, args...)
	}

	// 1. Generic/Event Bookings
	var bE []models.Booking
	if err := buildCond(config.DB).Find(&bE).Error; err == nil {
		for _, b := range bE {
			amt := int(b.GrandTotal)
			allBookings = append(allBookings, BookingDetail{
				ID:          b.ID,
				Type:        "event",
				EntityName:  b.EventName,
				Status:      b.Status,
				BookingDate: b.BookedAt.In(istLoc).Format("02 Jan 2006"),
				Amount:      &amt,
				CreatedAt:   b.BookedAt.Format(time.RFC3339),
				Metadata:    b,
			})
		}
	}

	// 2. Dining Bookings
	var bD []models.DiningBooking
	if err := buildCond(config.DB).Find(&bD).Error; err == nil {
		for _, b := range bD {
			amt := int(b.GrandTotal)
			allBookings = append(allBookings, BookingDetail{
				ID:          b.ID,
				Type:        "dining",
				EntityName:  b.VenueName,
				Status:      b.Status,
				BookingDate: b.Date + " " + b.TimeSlot,
				Amount:      &amt,
				CreatedAt:   b.BookedAt.Format(time.RFC3339),
				Metadata:    b,
			})
		}
	}

	// 3. Play Bookings
	var bP []models.PlayBooking
	if err := buildCond(config.DB).Find(&bP).Error; err == nil {
		for _, b := range bP {
			amt := int(b.GrandTotal)
			allBookings = append(allBookings, BookingDetail{
				ID:          b.ID,
				Type:        "play",
				EntityName:  b.VenueName,
				Status:      b.Status,
				BookingDate: b.Date + " " + b.Slot,
				Amount:      &amt,
				CreatedAt:   b.BookedAt.Format(time.RFC3339),
				Metadata:    b,
			})
		}
	}

	sort.Slice(allBookings, func(i, j int) bool {
		return allBookings[i].CreatedAt > allBookings[j].CreatedAt
	})

	response := fiber.Map{
		"id":        u.ID,
		"name":      u.Name,
		"phone":     u.Phone,
		"createdAt": u.CreatedAt,
		"bookings":  allBookings,
	}

	if profileErr == nil {
		response["email"] = profile.Email
		response["profilePhoto"] = profile.ProfilePhoto
	}

	return c.JSON(response)
}

func GetUserStats(c *fiber.Ctx) error {
	id := c.Params("id")

	var u models.User
	if err := config.DB.Where("id = ? AND deleted_at IS NULL", id).First(&u).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "user not found"})
	}

	var profile models.Profile
	profileErr := config.DB.Where("user_id = ?", id).First(&profile).Error

	buildCond := func(q *gorm.DB) *gorm.DB {
		cond := "user_id = ? OR user_phone = ?"
		args := []interface{}{u.ID, u.Phone}
		if profileErr == nil && profile.Email != "" {
			cond += " OR user_email = ?"
			args = append(args, profile.Email)
		}
		return q.Where(cond, args...)
	}

	var eventCount, diningCount, playCount int64
	buildCond(config.DB.Model(&models.Booking{})).Count(&eventCount)
	buildCond(config.DB.Model(&models.DiningBooking{})).Count(&diningCount)
	buildCond(config.DB.Model(&models.PlayBooking{})).Count(&playCount)

	return c.JSON(fiber.Map{
		"events": eventCount,
		"dining": diningCount,
		"play":   playCount,
	})
}
