package bookingreminder

import (
	"strings"
	"time"

	"ticpin-backend/config"
	"ticpin-backend/models"
	"ticpin-backend/services/booking"

	"github.com/gofiber/fiber/v2"
)

var istLoc = time.FixedZone("IST", 5*3600+1800)

// SendReminder sends a reminder to a specific booking
func SendReminder(c *fiber.Ctx) error {
	type Request struct {
		BookingID string `json:"booking_id"`
		Category  string `json:"category"` // "event", "play", "dining"
		Force     bool   `json:"force"`    // Force send even if already sent
	}

	var req Request
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request body"})
	}

	if req.BookingID == "" || req.Category == "" {
		return c.Status(400).JSON(fiber.Map{"error": "booking_id and category are required"})
	}

	// Admin sends are explicit manual sends and may resend a DONE booking.
	result, err := booking.SendBookingReminder(req.BookingID, req.Category, true)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": err.Error()})
	}

	return c.JSON(fiber.Map{
		"success":    result.Success,
		"booking_id": result.BookingID,
		"error":      result.Error,
	})
}

// ListPendingReminders lists all bookings that need reminders
func ListPendingReminders(c *fiber.Ctx) error {
	type Query struct {
		Category string `query:"category"`
		Status   string `query:"status"`
		Search   string `query:"search"`
		Page     int    `query:"page"`
		Limit    int    `query:"limit"`
	}

	var q Query
	if err := c.QueryParser(&q); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid query parameters"})
	}

	if q.Page <= 0 {
		q.Page = 1
	}
	if q.Limit <= 0 {
		q.Limit = 25
	}
	if q.Limit > 200 {
		q.Limit = 200
	}

	rows := make([]fiber.Map, 0)
	appendRow := func(category, id, bookingID, name, phone, email, item, venue, date, itemStatus string, sent bool, sentAt, attemptedAt interface{}, reminderStatus, reminderError string) {
		if reminderStatus == "" {
			reminderStatus = "NOT DONE"
		}
		if q.Status != "" && q.Status != "all" {
			switch q.Status {
			case "DONE":
				if reminderStatus != "DONE" {
					return
				}
			case "NOT DONE":
				if reminderStatus == "DONE" || reminderStatus == "FAILED" {
					return
				}
			case "FAILED":
				if reminderStatus != "FAILED" {
					return
				}
			}
		}
		if q.Search != "" && !strings.Contains(strings.ToLower(strings.Join([]string{bookingID, name, phone, email, item, venue}, " ")), strings.ToLower(q.Search)) {
			return
		}
		rows = append(rows, fiber.Map{
			"id": id, "booking_id": bookingID, "category": category,
			"item_name": item, "venue_name": venue, "date": date, "time": "",
			"user_name": name, "user_phone": phone, "user_email": email,
			"status": itemStatus, "booking_confirmation_sent": itemStatus == "confirmed" || itemStatus == "booked",
			"is_reminder_sent": sent, "reminder_sent_at": sentAt,
			"reminder_attempted_at": attemptedAt, "reminder_status": reminderStatus,
			"reminder_error": reminderError,
		})
	}

	if q.Category == "" || q.Category == "event" {
		type EventBookingRow struct {
			models.Booking
			EventVenueName string `gorm:"column:event_venue_name"`
		}
		var rowsE []EventBookingRow
		db := config.DB.Table("bookings").
			Select("bookings.*, COALESCE(events.venue_name, 'Main Venue') as event_venue_name").
			Joins("LEFT JOIN events ON events.id = bookings.event_id").
			Where("bookings.status IN ?", []string{"booked", "confirmed"})

		if err := db.Order("bookings.created_at desc").Find(&rowsE).Error; err == nil {
			for _, b := range rowsE {
				venue := b.EventVenueName
				if venue == "" {
					venue = "Main Venue"
				}
				appendRow("event", b.ID, b.BookingID, b.UserName, b.UserPhone, b.UserEmail, b.EventName, venue, b.BookedAt.In(istLoc).Format("02 January 2006"), b.Status, b.IsReminderSent, b.ReminderSentAt, b.ReminderAttemptedAt, b.ReminderStatus, b.ReminderError)
			}
		} else {
			return c.Status(500).JSON(fiber.Map{"error": err.Error()})
		}
	}
	if q.Category == "" || q.Category == "play" {
		var bookings []models.PlayBooking
		if err := config.DB.Where("status IN ?", []string{"booked", "confirmed"}).Find(&bookings).Error; err != nil {
			return c.Status(500).JSON(fiber.Map{"error": err.Error()})
		}
		for _, b := range bookings {
			appendRow("play", b.ID, b.BookingID, b.UserName, b.UserPhone, b.UserEmail, b.VenueName, b.VenueName, b.Date, b.Status, b.IsReminderSent, b.ReminderSentAt, b.ReminderAttemptedAt, b.ReminderStatus, b.ReminderError)
		}
	}
	if q.Category == "" || q.Category == "dining" {
		var bookings []models.DiningBooking
		if err := config.DB.Where("status IN ?", []string{"booked", "confirmed"}).Find(&bookings).Error; err != nil {
			return c.Status(500).JSON(fiber.Map{"error": err.Error()})
		}
		for _, b := range bookings {
			appendRow("dining", b.ID, b.BookingID, b.UserName, b.UserPhone, b.UserEmail, b.VenueName, b.VenueName, b.Date, b.Status, b.IsReminderSent, b.ReminderSentAt, b.ReminderAttemptedAt, b.ReminderStatus, b.ReminderError)
		}
	}

	total := len(rows)
	totalPages := 1
	if q.Limit > 0 {
		totalPages = (total + q.Limit - 1) / q.Limit
		if totalPages < 1 {
			totalPages = 1
		}
		if q.Page > totalPages && total > 0 {
			q.Page = totalPages
		}
	}
	start := (q.Page - 1) * q.Limit
	if start > total {
		start = total
	}
	end := start + q.Limit
	if end > total {
		end = total
	}

	return c.JSON(fiber.Map{
		"data":        rows[start:end],
		"total":       total,
		"page":        q.Page,
		"limit":       q.Limit,
		"total_pages": totalPages,
	})
}

// BulkSendReminder sends reminders to multiple bookings
func BulkSendReminder(c *fiber.Ctx) error {
	type Request struct {
		BookingIDs []string `json:"booking_ids"`
		Category   string   `json:"category"`
	}

	var req Request
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request body"})
	}

	if len(req.BookingIDs) == 0 || req.Category == "" {
		return c.Status(400).JSON(fiber.Map{"error": "booking_ids and category are required"})
	}

	results := make([]map[string]interface{}, 0, len(req.BookingIDs))
	successCount := 0

	for _, bookingID := range req.BookingIDs {
		result, err := booking.SendBookingReminder(bookingID, req.Category, true)
		if err != nil {
			results = append(results, map[string]interface{}{
				"booking_id": bookingID,
				"success":    false,
				"error":      err.Error(),
			})
			continue
		}

		if result.Success {
			successCount++
		}

		results = append(results, map[string]interface{}{
			"booking_id": bookingID,
			"success":    result.Success,
			"error":      result.Error,
		})
	}

	return c.JSON(fiber.Map{
		"total":   len(req.BookingIDs),
		"success": successCount,
		"failed":  len(req.BookingIDs) - successCount,
		"results": results,
	})
}
