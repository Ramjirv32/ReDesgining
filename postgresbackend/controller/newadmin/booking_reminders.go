package newadmin

import (
	"fmt"
	"strconv"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
)

// GetVerifiedOrganizersForReminders retrieves verified organizers filtered by category
func GetVerifiedOrganizersForReminders(c *fiber.Ctx) error {
	if config.DB == nil {
		return c.Status(503).JSON(fiber.Map{"error": "database not connected"})
	}

	category := c.Query("category", "events") // events, dining, play

	var organizers []models.Organizer
	query := config.DB.Where("is_verified = ?", true)

	// Filter organizers that have items in the requested category
	switch category {
	case "dining":
		query = query.Where("id IN (SELECT DISTINCT organizer_id FROM dinings)")
	case "play":
		query = query.Where("id IN (SELECT DISTINCT organizer_id FROM plays)")
	default: // events
		query = query.Where("id IN (SELECT DISTINCT organizer_id FROM events)")
	}

	if err := query.Order("name ASC").Find(&organizers).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to fetch organizers", "details": err.Error()})
	}

	result := make([]fiber.Map, len(organizers))
	for i, org := range organizers {
		result[i] = fiber.Map{
			"id":          org.ID,
			"name":        org.Name,
			"email":       org.Email,
			"phone":       org.Phone,
			"is_verified": org.IsVerified,
		}
	}

	return c.JSON(fiber.Map{
		"category":   category,
		"organizers": result,
	})
}

// GetOrganizerItemsForReminders fetches events/dinings/plays belonging to a specific organizer
func GetOrganizerItemsForReminders(c *fiber.Ctx) error {
	if config.DB == nil {
		return c.Status(503).JSON(fiber.Map{"error": "database not connected"})
	}

	category := c.Query("category", "events")
	organizerID := c.Query("organizer_id")

	if organizerID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "organizer_id is required"})
	}

	var items []fiber.Map

	switch category {
	case "dining":
		var dinings []models.Dining
		if err := config.DB.Where("organizer_id = ?", organizerID).Order("created_at DESC").Find(&dinings).Error; err == nil {
			for _, d := range dinings {
				var count int64
				config.DB.Model(&models.DiningBooking{}).Where("dining_id = ? AND status = ?", d.ID, "booked").Count(&count)
				items = append(items, fiber.Map{
					"id":             d.ID,
					"name":           d.VenueName,
					"date":           d.City,
					"city":           d.City,
					"image_url":      d.LandscapeImageURL,
					"status":         d.Status,
					"total_bookings": count,
				})
			}
		}
	case "play":
		var plays []models.Play
		if err := config.DB.Where("organizer_id = ?", organizerID).Order("created_at DESC").Find(&plays).Error; err == nil {
			for _, p := range plays {
				var count int64
				config.DB.Model(&models.PlayBooking{}).Where("play_id = ? AND status = ?", p.ID, "booked").Count(&count)
				items = append(items, fiber.Map{
					"id":             p.ID,
					"name":           p.VenueName,
					"date":           p.City,
					"city":           p.City,
					"image_url":      p.LandscapeImageURL,
					"status":         p.Status,
					"total_bookings": count,
				})
			}
		}
	default: // events
		var events []models.Event
		if err := config.DB.Where("organizer_id = ?", organizerID).Order("created_at DESC").Find(&events).Error; err == nil {
			for _, e := range events {
				var count int64
				config.DB.Model(&models.Booking{}).Where("event_id = ? AND status = ?", e.ID, "booked").Count(&count)
				dateStr := ""
				if !e.Date.IsZero() {
					dateStr = e.Date.Format("2006-01-02")
				}
				items = append(items, fiber.Map{
					"id":             e.ID,
					"name":           e.Name,
					"date":           dateStr,
					"city":           e.City,
					"image_url":      e.LandscapeImageURL,
					"status":         e.Status,
					"total_bookings": count,
				})
			}
		}
	}

	return c.JSON(fiber.Map{
		"category":     category,
		"organizer_id": organizerID,
		"items":        items,
	})
}

// GetItemBookingsForReminders fetches 50 paginated bookings for a selected event/venue
func GetItemBookingsForReminders(c *fiber.Ctx) error {
	if config.DB == nil {
		return c.Status(503).JSON(fiber.Map{"error": "database not connected"})
	}

	category := c.Query("category", "events")
	itemID := c.Query("item_id")
	page, _ := strconv.Atoi(c.Query("page", "1"))
	limit, _ := strconv.Atoi(c.Query("limit", "50"))

	if page < 1 {
		page = 1
	}
	if limit < 1 || limit > 200 {
		limit = 50
	}
	offset := (page - 1) * limit

	if itemID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "item_id is required"})
	}

	var totalCount int64
	var bookingsList []fiber.Map

	switch category {
	case "dining":
		config.DB.Model(&models.DiningBooking{}).Where("dining_id = ? AND status = ?", itemID, "booked").Count(&totalCount)
		var dinings []models.DiningBooking
		if err := config.DB.Where("dining_id = ? AND status = ?", itemID, "booked").
			Order("created_at DESC").Limit(limit).Offset(offset).Find(&dinings).Error; err == nil {
			for _, b := range dinings {
				bookingsList = append(bookingsList, fiber.Map{
					"booking_id":  b.BookingID,
					"id":          b.ID,
					"user_id":     b.UserID,
					"user_name":   b.UserName,
					"user_email":  b.UserEmail,
					"user_phone":  b.UserPhone,
					"grand_total": b.GrandTotal,
					"booked_at":   b.BookedAt,
					"date":        b.Date,
					"time_slot":   b.TimeSlot,
					"status":      b.Status,
				})
			}
		}
	case "play":
		config.DB.Model(&models.PlayBooking{}).Where("play_id = ? AND status = ?", itemID, "booked").Count(&totalCount)
		var plays []models.PlayBooking
		if err := config.DB.Where("play_id = ? AND status = ?", itemID, "booked").
			Order("created_at DESC").Limit(limit).Offset(offset).Find(&plays).Error; err == nil {
			for _, b := range plays {
				bookingsList = append(bookingsList, fiber.Map{
					"booking_id":  b.BookingID,
					"id":          b.ID,
					"user_id":     b.UserID,
					"user_name":   b.UserName,
					"user_email":  b.UserEmail,
					"user_phone":  b.UserPhone,
					"grand_total": b.GrandTotal,
					"booked_at":   b.BookedAt,
					"date":        b.Date,
					"time_slot":   b.Slot,
					"status":      b.Status,
				})
			}
		}
	default: // events
		config.DB.Model(&models.Booking{}).Where("event_id = ? AND status = ?", itemID, "booked").Count(&totalCount)
		var events []models.Booking
		if err := config.DB.Where("event_id = ? AND status = ?", itemID, "booked").
			Order("created_at DESC").Limit(limit).Offset(offset).Find(&events).Error; err == nil {
			for _, b := range events {
				bookingsList = append(bookingsList, fiber.Map{
					"booking_id":  b.BookingID,
					"id":          b.ID,
					"user_id":     b.UserID,
					"user_name":   b.UserName,
					"user_email":  b.UserEmail,
					"user_phone":  b.UserPhone,
					"grand_total": b.GrandTotal,
					"booked_at":   b.BookedAt,
					"date":        b.BookedAt.Format("2006-01-02"),
					"status":      b.Status,
				})
			}
		}
	}

	totalPages := (totalCount + int64(limit) - 1) / int64(limit)
	if totalPages == 0 {
		totalPages = 1
	}

	return c.JSON(fiber.Map{
		"category":    category,
		"item_id":     itemID,
		"total_count": totalCount,
		"page":        page,
		"limit":       limit,
		"total_pages": totalPages,
		"bookings":    bookingsList,
	})
}

// SendBookingReminderPush dispatches notification to booked users for an event/venue
func SendBookingReminderPush(c *fiber.Ctx) error {
	if config.DB == nil {
		return c.Status(503).JSON(fiber.Map{"error": "database not connected"})
	}

	var req struct {
		Category string   `json:"category"`
		ItemID   string   `json:"item_id"`
		ItemName string   `json:"item_name"`
		Title    string   `json:"title"`
		Body     string   `json:"body"`
		ImageURL string   `json:"image_url"`
		UserIDs  []string `json:"user_ids"` // specific user IDs, or empty/contains "all" for all booked users
	}

	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "cannot parse payload"})
	}

	if req.ItemID == "" || req.Title == "" {
		return c.Status(400).JSON(fiber.Map{"error": "item_id and title are required"})
	}

	type CustomerContact struct {
		UserID    string
		UserName  string
		UserEmail string
		UserPhone string
		BookingID string
	}

	targetMap := make(map[string]CustomerContact)
	targetAll := len(req.UserIDs) == 0 || (len(req.UserIDs) == 1 && (req.UserIDs[0] == "all" || req.UserIDs[0] == ""))

	switch req.Category {
	case "dining":
		var dinings []models.DiningBooking
		q := config.DB.Where("dining_id = ? AND status = ?", req.ItemID, "booked")
		if !targetAll {
			q = q.Where("user_id IN ? OR user_email IN ?", req.UserIDs, req.UserIDs)
		}
		if err := q.Find(&dinings).Error; err == nil {
			for _, b := range dinings {
				key := b.UserEmail
				if key == "" {
					key = b.UserID
				}
				if key != "" {
					if _, exists := targetMap[key]; !exists {
						targetMap[key] = CustomerContact{
							UserID:    b.UserID,
							UserName:  b.UserName,
							UserEmail: b.UserEmail,
							UserPhone: b.UserPhone,
							BookingID: b.BookingID,
						}
					}
				}
			}
		}
	case "play":
		var plays []models.PlayBooking
		q := config.DB.Where("play_id = ? AND status = ?", req.ItemID, "booked")
		if !targetAll {
			q = q.Where("user_id IN ? OR user_email IN ?", req.UserIDs, req.UserIDs)
		}
		if err := q.Find(&plays).Error; err == nil {
			for _, b := range plays {
				key := b.UserEmail
				if key == "" {
					key = b.UserID
				}
				if key != "" {
					if _, exists := targetMap[key]; !exists {
						targetMap[key] = CustomerContact{
							UserID:    b.UserID,
							UserName:  b.UserName,
							UserEmail: b.UserEmail,
							UserPhone: b.UserPhone,
							BookingID: b.BookingID,
						}
					}
				}
			}
		}
	default: // events
		var events []models.Booking
		q := config.DB.Where("event_id = ? AND status = ?", req.ItemID, "booked")
		if !targetAll {
			q = q.Where("user_id IN ? OR user_email IN ?", req.UserIDs, req.UserIDs)
		}
		if err := q.Find(&events).Error; err == nil {
			for _, b := range events {
				key := b.UserEmail
				if key == "" {
					key = b.UserID
				}
				if key != "" {
					if _, exists := targetMap[key]; !exists {
						targetMap[key] = CustomerContact{
							UserID:    b.UserID,
							UserName:  b.UserName,
							UserEmail: b.UserEmail,
							UserPhone: b.UserPhone,
							BookingID: b.BookingID,
						}
					}
				}
			}
		}
	}

	recipientIDs := make([]string, 0, len(targetMap))
	recipientDetails := make([]map[string]interface{}, 0, len(targetMap))

	for _, customer := range targetMap {
		if customer.UserID != "" {
			recipientIDs = append(recipientIDs, customer.UserID)
		}
		recipientDetails = append(recipientDetails, map[string]interface{}{
			"user_id":    customer.UserID,
			"name":       customer.UserName,
			"email":      customer.UserEmail,
			"phone":      customer.UserPhone,
			"booking_id": customer.BookingID,
		})

		// Log UserNotification entry for in-app inbox
		if customer.UserID != "" {
			notificationID := uuid.New().String()
			userNotif := models.UserNotification{
				UserID:         customer.UserID,
				NotificationID: notificationID,
				IsRead:         false,
				CreatedAt:      time.Now(),
			}
			config.DB.Create(&userNotif)
		}

		// Dispatch reminder email one by one with automatic rate-limit account rotation fallback
		if customer.UserEmail != "" {
			cCopy := customer
			go func() {
				if err := config.SendReminderEmailWithFallback(
					req.Category,
					cCopy.UserEmail,
					req.Title,
					req.Title,
					req.Body,
					req.ItemName,
					cCopy.BookingID,
					req.ImageURL,
				); err != nil {
					fmt.Printf("❌ Failed to send reminder email to %s after account rotation: %v\n", cCopy.UserEmail, err)
				}
			}()
		}
	}

	// Create Notification Log in DB
	notificationLog := models.Notification{
		ID:               uuid.New().String(),
		Title:            req.Title,
		Description:      req.Body,
		ImageURL:         req.ImageURL,
		TargetType:       fmt.Sprintf("booked_reminder:%s:%s", req.Category, req.ItemID),
		RecipientIDs:     recipientIDs,
		RecipientDetails: recipientDetails,
		CreatedAt:        time.Now(),
	}
	config.DB.Create(&notificationLog)

	return c.JSON(fiber.Map{
		"status":     "success",
		"message":    fmt.Sprintf("Booking push reminder sent successfully to %d customer(s)!", len(targetMap)),
		"sent_count": len(targetMap),
		"id":         notificationLog.ID,
	})
}
