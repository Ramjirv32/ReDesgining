package bookinguser

import (
	"strconv"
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
	if authUserID == "" {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized: user session not found"})
	}

	// Pagination parameters (optional)
	limitParam := c.Query("limit")
	offsetParam := c.Query("offset")
	var limit int = 0 // 0 means no limit
	var offset int = 0
	if limitParam != "" {
		if v, err := strconv.Atoi(limitParam); err == nil && v > 0 {
			limit = v
		}
	}
	if offsetParam != "" {
		if v, err := strconv.Atoi(offsetParam); err == nil && v >= 0 {
			offset = v
		}
	}

	allBookings := make([]fiber.Map, 0)

	// 1. Fetch Event Bookings
	var events []models.Booking
	query := config.DB.Where("user_id = ?", authUserID)
	if limit > 0 {
		query = query.Limit(limit).Offset(offset)
	}
	err := query.Find(&events).Error
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "could not load event booking history"})
	}
	if err == nil && len(events) > 0 {
		eventIDs := make([]string, 0, len(events))
		for _, b := range events {
			if b.EventID != "" {
				eventIDs = append(eventIDs, b.EventID)
			}
		}
		var eventsList []models.Event
		eventMap := make(map[string]models.Event)
		if len(eventIDs) > 0 {
			if err := config.DB.Where("id IN ?", eventIDs).Find(&eventsList).Error; err != nil {
				return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "could not load event details for booking history"})
			}
			for _, e := range eventsList {
				eventMap[e.ID] = e
			}
		}

		for _, b := range events {
			eventImageUrl := ""
			venueAddress := ""
			googleMapLink := ""
			if event, exists := eventMap[b.EventID]; exists {
				if event.LandscapeImageURL != "" {
					eventImageUrl = event.LandscapeImageURL
				} else {
					eventImageUrl = event.PortraitImageURL
				}
				venueAddress = event.VenueAddress
				googleMapLink = event.GoogleMapLink
			}

			allBookings = append(allBookings, fiber.Map{
				"id":              b.BookingID,
				"booking_id":      b.BookingID,
				"category":        "events",
				"event_name":      b.EventName,
				"order_amount":    b.OrderAmount,
				"grand_total":     b.GrandTotal,
				"status":          b.Status,
				"date":            b.BookedAt.In(istLoc).Format("2006-01-02"),
				"booked_at":       b.BookedAt,
				"user_name":       b.UserName,
				"user_phone":      b.UserPhone,
				"user_email":      b.UserEmail,
				"address":         b.Address,
				"city":            b.City,
				"state":           b.State,
				"pincode":         b.Pincode,
				"nationality":     b.Nationality,
				"event_image_url": eventImageUrl,
				"image_url":       eventImageUrl,
				"play_image":      eventImageUrl, // fallback
				"venue_address":   venueAddress,
				"google_map_link": googleMapLink,
			})
		}
	}

	// 2. Fetch Dining Bookings
	var dinings []models.DiningBooking
	query = config.DB.Where("user_id = ?", authUserID)
	if limit > 0 {
		query = query.Limit(limit).Offset(offset)
	}
	err = query.Find(&dinings).Error
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "could not load dining booking history"})
	}
	if err == nil && len(dinings) > 0 {
		diningIDs := make([]string, 0, len(dinings))
		for _, b := range dinings {
			if b.DiningID != "" {
				diningIDs = append(diningIDs, b.DiningID)
			}
		}
		var diningList []models.Dining
		diningMap := make(map[string]models.Dining)
		if len(diningIDs) > 0 {
			if err := config.DB.Where("id IN ?", diningIDs).Find(&diningList).Error; err != nil {
				return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "could not load dining details for booking history"})
			}
			for _, d := range diningList {
				diningMap[d.ID] = d
			}
		}

		for _, b := range dinings {
			diningImageUrl := ""
			venueAddress := ""
			googleMapLink := ""
			if dining, exists := diningMap[b.DiningID]; exists {
				if dining.LandscapeImageURL != "" {
					diningImageUrl = dining.LandscapeImageURL
				} else {
					diningImageUrl = dining.PortraitImageURL
				}
				venueAddress = dining.VenueAddress
				googleMapLink = dining.GoogleMapLink
			}

			allBookings = append(allBookings, fiber.Map{
				"id":              b.BookingID,
				"booking_id":      b.BookingID,
				"category":        "dining",
				"venue_name":      b.VenueName,
				"date":            b.Date,
				"time_slot":       b.TimeSlot,
				"order_amount":    b.OrderAmount,
				"grand_total":     b.GrandTotal,
				"status":          b.Status,
				"booked_at":       b.BookedAt,
				"user_name":       b.UserName,
				"user_phone":      b.UserPhone,
				"user_email":      b.UserEmail,
				"address":         b.Address,
				"city":            b.City,
				"state":           b.State,
				"pincode":         b.Pincode,
				"nationality":     b.Nationality,
				"venue_image_url": diningImageUrl,
				"image_url":       diningImageUrl,
				"play_image":      diningImageUrl, // fallback
				"venue_address":   venueAddress,
				"google_map_link": googleMapLink,
			})
		}
	}

	// 3. Fetch Play Bookings
	var plays []models.PlayBooking
	query = config.DB.Where("user_id = ?", authUserID)
	if limit > 0 {
		query = query.Limit(limit).Offset(offset)
	}
	err = query.Find(&plays).Error
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "could not load play booking history"})
	}
	if err == nil && len(plays) > 0 {
		playIDs := make([]string, 0, len(plays))
		for _, b := range plays {
			if b.PlayID != "" {
				playIDs = append(playIDs, b.PlayID)
			}
		}
		var playList []models.Play
		playMap := make(map[string]models.Play)
		if len(playIDs) > 0 {
			if err := config.DB.Where("id IN ?", playIDs).Find(&playList).Error; err != nil {
				return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "could not load play details for booking history"})
			}
			for _, p := range playList {
				playMap[p.ID] = p
			}
		}

		for _, b := range plays {
			playImage := ""
			venueAddress := ""
			googleMapLink := ""
			if play, exists := playMap[b.PlayID]; exists {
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
				"user_email":      b.UserEmail,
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

	authUserID, _ := c.Locals("userId").(string)
	if authUserID == "" {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized: user session not found"})
	}

	var allBookings []fiber.Map

	// 1. Fetch Event Bookings
	var events []models.Booking
	err := config.DB.Where("user_id = ?", authUserID).Find(&events).Error
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "could not load event booking history"})
	}
	if err == nil && len(events) > 0 {
		eventIDs := make([]string, 0, len(events))
		for _, b := range events {
			if b.EventID != "" {
				eventIDs = append(eventIDs, b.EventID)
			}
		}
		var eventsList []models.Event
		eventMap := make(map[string]models.Event)
		if len(eventIDs) > 0 {
			if err := config.DB.Where("id IN ?", eventIDs).Find(&eventsList).Error; err != nil {
				return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "could not load event details for booking history"})
			}
			for _, e := range eventsList {
				eventMap[e.ID] = e
			}
		}

		for _, b := range events {
			if b.UserID != authUserID {
				continue
			}

			eventImageUrl := ""
			venueAddress := ""
			googleMapLink := ""
			if event, exists := eventMap[b.EventID]; exists {
				if event.LandscapeImageURL != "" {
					eventImageUrl = event.LandscapeImageURL
				} else {
					eventImageUrl = event.PortraitImageURL
				}
				venueAddress = event.VenueAddress
				googleMapLink = event.GoogleMapLink
			}

			allBookings = append(allBookings, fiber.Map{
				"id":              b.BookingID,
				"booking_id":      b.BookingID,
				"category":        "events",
				"event_name":      b.EventName,
				"order_amount":    b.OrderAmount,
				"grand_total":     b.GrandTotal,
				"status":          b.Status,
				"date":            b.BookedAt.In(istLoc).Format("2006-01-02"),
				"booked_at":       b.BookedAt,
				"event_image_url": eventImageUrl,
				"image_url":       eventImageUrl,
				"play_image":      eventImageUrl, // fallback
				"venue_address":   venueAddress,
				"google_map_link": googleMapLink,
			})
		}
	}

	// 2. Fetch Dining Bookings
	var dinings []models.DiningBooking
	err = config.DB.Where("user_id = ?", authUserID).Find(&dinings).Error
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "could not load dining booking history"})
	}
	if err == nil && len(dinings) > 0 {
		diningIDs := make([]string, 0, len(dinings))
		for _, b := range dinings {
			if b.DiningID != "" {
				diningIDs = append(diningIDs, b.DiningID)
			}
		}
		var diningList []models.Dining
		diningMap := make(map[string]models.Dining)
		if len(diningIDs) > 0 {
			if err := config.DB.Where("id IN ?", diningIDs).Find(&diningList).Error; err != nil {
				return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "could not load dining details for booking history"})
			}
			for _, d := range diningList {
				diningMap[d.ID] = d
			}
		}

		for _, b := range dinings {
			if b.UserID != authUserID {
				continue
			}
			diningImageUrl := ""
			venueAddress := ""
			googleMapLink := ""
			if dining, exists := diningMap[b.DiningID]; exists {
				if dining.LandscapeImageURL != "" {
					diningImageUrl = dining.LandscapeImageURL
				} else {
					diningImageUrl = dining.PortraitImageURL
				}
				venueAddress = dining.VenueAddress
				googleMapLink = dining.GoogleMapLink
			}
			allBookings = append(allBookings, fiber.Map{
				"id":              b.BookingID,
				"booking_id":      b.BookingID,
				"category":        "dining",
				"venue_name":      b.VenueName,
				"date":            b.Date,
				"time_slot":       b.TimeSlot,
				"order_amount":    b.OrderAmount,
				"grand_total":     b.GrandTotal,
				"status":          b.Status,
				"booked_at":       b.BookedAt,
				"venue_image_url": diningImageUrl,
				"image_url":       diningImageUrl,
				"play_image":      diningImageUrl, // fallback
				"venue_address":   venueAddress,
				"google_map_link": googleMapLink,
			})
		}
	}

	// 3. Fetch Play Bookings
	var plays []models.PlayBooking
	err = config.DB.Where("user_id = ?", authUserID).Find(&plays).Error
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "could not load play booking history"})
	}
	if err == nil && len(plays) > 0 {
		playIDs := make([]string, 0, len(plays))
		for _, b := range plays {
			if b.PlayID != "" {
				playIDs = append(playIDs, b.PlayID)
			}
		}
		var playList []models.Play
		playMap := make(map[string]models.Play)
		if len(playIDs) > 0 {
			if err := config.DB.Where("id IN ?", playIDs).Find(&playList).Error; err != nil {
				return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "could not load play details for booking history"})
			}
			for _, p := range playList {
				playMap[p.ID] = p
			}
		}

		for _, b := range plays {
			if b.UserID != authUserID {
				continue
			}
			playImage := ""
			venueAddress := ""
			googleMapLink := ""
			if play, exists := playMap[b.PlayID]; exists {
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
