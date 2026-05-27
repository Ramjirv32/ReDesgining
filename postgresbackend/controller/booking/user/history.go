package bookinguser

import (
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/gofiber/fiber/v2"
)

func GetBookingHistory(c *fiber.Ctx) error {
	// Check if database is connected
	if config.DB == nil {
		return c.Status(503).JSON(fiber.Map{"error": "database not connected"})
	}

	authUserID, _ := c.Locals("userId").(string)
	authPhone, _ := c.Locals("phone").(string)

	if authUserID == "" && authPhone == "" {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized: user session not found"})
	}

	var allBookings []fiber.Map

	var events []models.Booking
	err := config.DB.Where("user_id = ? OR user_phone = ? OR user_id = ?", authUserID, authPhone, authPhone).Find(&events).Error
	if err == nil {
		for _, b := range events {
			allBookings = append(allBookings, fiber.Map{
				"id":           b.BookingID,
				"booking_id":   b.BookingID,
				"category":     "events",
				"event_name":   b.EventName,
				"order_amount": b.OrderAmount,
				"grand_total":  b.GrandTotal,
				"status":       b.Status,
				"date":         b.BookedAt.Format("2006-01-02"),
				"booked_at":    b.BookedAt,
				"user_name":    b.UserName,
				"user_phone":   b.UserPhone,
				"address":      b.Address,
				"city":         b.City,
				"state":        b.State,
				"pincode":      b.Pincode,
				"nationality":  b.Nationality,
			})
		}
	}

	var dinings []models.DiningBooking
	err = config.DB.Where("user_id = ? OR user_phone = ? OR user_id = ?", authUserID, authPhone, authPhone).Find(&dinings).Error
	if err == nil {
		for _, b := range dinings {
			allBookings = append(allBookings, fiber.Map{
				"id":           b.BookingID,
				"booking_id":   b.BookingID,
				"category":     "dining",
				"venue_name":   b.VenueName,
				"date":         b.Date,
				"time_slot":    b.TimeSlot,
				"order_amount": b.OrderAmount,
				"grand_total":  b.GrandTotal,
				"status":       b.Status,
				"booked_at":    b.BookedAt,
				"user_name":    b.UserName,
				"user_phone":   b.UserPhone,
				"address":      b.Address,
				"city":         b.City,
				"state":        b.State,
				"pincode":      b.Pincode,
				"nationality":  b.Nationality,
			})
		}
	}

	var plays []models.PlayBooking
	err = config.DB.Where("user_id = ? OR user_phone = ? OR user_id = ?", authUserID, authPhone, authPhone).Find(&plays).Error
	if err == nil {
		for _, b := range plays {
			playImage := ""
			venueAddress := ""
			googleMapLink := ""
			var play models.Play
			if err := config.DB.Where("id = ?", b.PlayID).First(&play).Error; err == nil {
				if play.LandscapeImageURL != "" {
					playImage = play.LandscapeImageURL
				} else {
					playImage = play.PortraitImageURL
				}
				venueAddress = play.VenueAddress
				googleMapLink = play.GoogleMapLink
			}

			courtName := ""
			if len(b.Tickets) > 0 {
				courtName = b.Tickets[0].Category
			}
			allBookings = append(allBookings, fiber.Map{
				"id":              b.BookingID,
				"booking_id":      b.BookingID,
				"category":        "play",
				"venue_name":      b.VenueName,
				"date":            b.Date,
				"slot":            b.Slot,
				"order_amount":    b.OrderAmount,
				"grand_total":     b.GrandTotal,
				"status":          b.Status,
				"booked_at":       b.BookedAt,
				"user_name":       b.UserName,
				"user_phone":      b.UserPhone,
				"address":         b.Address,
				"city":            b.City,
				"state":           b.State,
				"pincode":         b.Pincode,
				"nationality":     b.Nationality,
				"play_image":      playImage,
				"court_name":      courtName,
				"venue_address":   venueAddress,
				"tickets":         b.Tickets,
				"google_map_link": googleMapLink,
			})
		}
	}

	return c.JSON(allBookings)
}

func GetBookingsByEmail(c *fiber.Ctx) error {
	// Check if database is connected
	if config.DB == nil {
		return c.Status(503).JSON(fiber.Map{"error": "database not connected"})
	}

	emailParam := c.Params("email")

	authUserID, _ := c.Locals("userId").(string)
	authPhone, _ := c.Locals("phone").(string)

	if authUserID == "" && authPhone == "" {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized: user session not found"})
	}

	var allBookings []fiber.Map

	var events []models.Booking
	err := config.DB.Where("user_id = ? OR user_phone = ? OR user_id = ? OR user_email = ?",
		authUserID, authPhone, authPhone, emailParam).Find(&events).Error
	if err == nil {
		for _, b := range events {
			if b.UserID != authUserID && b.UserPhone != authPhone && b.UserEmail != emailParam {
				continue
			}

			allBookings = append(allBookings, fiber.Map{
				"id":           b.BookingID,
				"booking_id":   b.BookingID,
				"category":     "events",
				"event_name":   b.EventName,
				"order_amount": b.OrderAmount,
				"grand_total":  b.GrandTotal,
				"status":       b.Status,
				"date":         b.BookedAt.Format("2006-01-02"),
				"booked_at":    b.BookedAt,
			})
		}
	}

	var dinings []models.DiningBooking
	err = config.DB.Where("user_id = ? OR user_phone = ? OR user_id = ? OR user_email = ?",
		authUserID, authPhone, authPhone, emailParam).Find(&dinings).Error
	if err == nil {
		for _, b := range dinings {
			if b.UserID != authUserID && b.UserPhone != authPhone && b.UserEmail != emailParam {
				continue
			}
			allBookings = append(allBookings, fiber.Map{
				"id":           b.BookingID,
				"booking_id":   b.BookingID,
				"category":     "dining",
				"venue_name":   b.VenueName,
				"date":         b.Date,
				"time_slot":    b.TimeSlot,
				"order_amount": b.OrderAmount,
				"grand_total":  b.GrandTotal,
				"status":       b.Status,
				"booked_at":    b.BookedAt,
			})
		}
	}

	var plays []models.PlayBooking
	err = config.DB.Where("user_id = ? OR user_phone = ? OR user_id = ? OR user_email = ?",
		authUserID, authPhone, authPhone, emailParam).Find(&plays).Error
	if err == nil {
		for _, b := range plays {
			if b.UserID != authUserID && b.UserPhone != authPhone && b.UserEmail != emailParam {
				continue
			}
			playImage := ""
			venueAddress := ""
			googleMapLink := ""
			var play models.Play
			if err := config.DB.Where("id = ?", b.PlayID).First(&play).Error; err == nil {
				if play.LandscapeImageURL != "" {
					playImage = play.LandscapeImageURL
				} else {
					playImage = play.PortraitImageURL
				}
				venueAddress = play.VenueAddress
				googleMapLink = play.GoogleMapLink
			}
			courtName := ""
			if len(b.Tickets) > 0 {
				courtName = b.Tickets[0].Category
			}
			allBookings = append(allBookings, fiber.Map{
				"id":              b.BookingID,
				"booking_id":      b.BookingID,
				"category":        "play",
				"venue_name":      b.VenueName,
				"date":            b.Date,
				"slot":            b.Slot,
				"order_amount":    b.OrderAmount,
				"grand_total":     b.GrandTotal,
				"status":          b.Status,
				"booked_at":       b.BookedAt,
				"play_image":      playImage,
				"court_name":      courtName,
				"venue_address":   venueAddress,
				"tickets":         b.Tickets,
				"google_map_link": googleMapLink,
			})
		}
	}

	return c.JSON(allBookings)
}
