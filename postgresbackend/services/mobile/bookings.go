package mobile

import (
	"crypto/rand"
	"fmt"
	"math/big"
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"
)

var istLoc = time.FixedZone("IST", 5*3600+1800)

// GetBookingHistory retrieves all bookings for a user formatted for mobile
func GetBookingHistory(authUserID, authPhone string) ([]map[string]interface{}, error) {
	if config.DB == nil {
		return nil, fmt.Errorf("database not connected")
	}

	var allBookings []map[string]interface{}

	// Fetch Event Bookings
	var events []models.Booking
	err := config.DB.Preload("Tickets").Where("user_id = ? OR user_phone = ? OR user_id = ?", authUserID, authPhone, authPhone).Order("created_at desc").Find(&events).Error
	if err == nil && len(events) > 0 {
		// Collect unique event IDs
		eventIDs := make([]string, 0, len(events))
		seenIDs := make(map[string]bool)
		for _, b := range events {
			if b.EventID != "" && !seenIDs[b.EventID] {
				eventIDs = append(eventIDs, b.EventID)
				seenIDs[b.EventID] = true
			}
		}

		// Fetch all related events in one query
		var relatedEvents []models.Event
		eventMap := make(map[string]models.Event)
		if len(eventIDs) > 0 {
			if err := config.DB.Where("id IN ?", eventIDs).Find(&relatedEvents).Error; err == nil {
				for _, e := range relatedEvents {
					eventMap[e.ID] = e
				}
			}
		}

		for _, b := range events {
			eventImageUrl := ""
			venueAddress := ""
			googleMapLink := ""
			eventDate := b.BookedAt // fallback to booking date
			if event, ok := eventMap[b.EventID]; ok {
				if event.LandscapeImageURL != "" {
					eventImageUrl = event.LandscapeImageURL
				} else {
					eventImageUrl = event.PortraitImageURL
				}
				venueAddress = event.VenueAddress
				googleMapLink = event.GoogleMapLink
				eventDate = event.Date // Use event date instead of booking date
			}

			// Format tickets for mobile response
			tickets := make([]map[string]interface{}, len(b.Tickets))
			for i, t := range b.Tickets {
				tickets[i] = map[string]interface{}{
					"category": t.Category,
					"quantity": t.Quantity,
				}
			}

			allBookings = append(allBookings, map[string]interface{}{
				"id":              b.BookingID,
				"booking_id":      b.BookingID,
				"category":        "events",
				"event_name":      b.EventName,
				"order_amount":    b.OrderAmount,
				"grand_total":     b.GrandTotal,
				"status":          b.Status,
				"date":            eventDate.In(istLoc).Format("2006-01-02"),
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
				"tickets":         tickets, // Add tickets array with category and quantity
			})
		}
	}

	// Fetch Dining Bookings
	var dinings []models.DiningBooking
	err = config.DB.Where("user_id = ? OR user_phone = ? OR user_id = ?", authUserID, authPhone, authPhone).Order("created_at desc").Find(&dinings).Error
	if err == nil && len(dinings) > 0 {
		// Collect unique dining IDs
		diningIDs := make([]string, 0, len(dinings))
		seenIDs := make(map[string]bool)
		for _, b := range dinings {
			if b.DiningID != "" && !seenIDs[b.DiningID] {
				diningIDs = append(diningIDs, b.DiningID)
				seenIDs[b.DiningID] = true
			}
		}

		// Fetch related dinings in one query
		var relatedDinings []models.Dining
		diningMap := make(map[string]models.Dining)
		if len(diningIDs) > 0 {
			if err := config.DB.Where("id IN ?", diningIDs).Find(&relatedDinings).Error; err == nil {
				for _, d := range relatedDinings {
					diningMap[d.ID] = d
				}
			}
		}

		for _, b := range dinings {
			diningImageUrl := ""
			venueAddress := ""
			googleMapLink := ""
			if dining, ok := diningMap[b.DiningID]; ok {
				if dining.LandscapeImageURL != "" {
					diningImageUrl = dining.LandscapeImageURL
				} else {
					diningImageUrl = dining.PortraitImageURL
				}
				venueAddress = dining.VenueAddress
				googleMapLink = dining.GoogleMapLink
			}

			allBookings = append(allBookings, map[string]interface{}{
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

	// Fetch Play Bookings
	var plays []models.PlayBooking
	err = config.DB.Where("user_id = ? OR user_phone = ? OR user_id = ?", authUserID, authPhone, authPhone).Order("created_at desc").Find(&plays).Error
	if err == nil && len(plays) > 0 {
		// Collect unique play IDs
		playIDs := make([]string, 0, len(plays))
		seenIDs := make(map[string]bool)
		for _, b := range plays {
			if b.PlayID != "" && !seenIDs[b.PlayID] {
				playIDs = append(playIDs, b.PlayID)
				seenIDs[b.PlayID] = true
			}
		}

		// Fetch related plays in one query
		var relatedPlays []models.Play
		playMap := make(map[string]models.Play)
		if len(playIDs) > 0 {
			if err := config.DB.Where("id IN ?", playIDs).Find(&relatedPlays).Error; err == nil {
				for _, p := range relatedPlays {
					playMap[p.ID] = p
				}
			}
		}

		for _, b := range plays {
			playImage := ""
			venueAddress := ""
			googleMapLink := ""
			if play, ok := playMap[b.PlayID]; ok {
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
			allBookings = append(allBookings, map[string]interface{}{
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

	return allBookings, nil
}

// GetBookingDetails retrieves a single booking's details formatted for mobile
func GetBookingDetails(bookingID, authUserID, authPhone string) (map[string]interface{}, error) {
	if config.DB == nil {
		return nil, fmt.Errorf("database not connected")
	}

	var booking interface{}
	var bookingType string

	var eventBooking models.Booking
	err := config.DB.Where("id = ? OR booking_id = ? OR order_id = ?", bookingID, bookingID, bookingID).First(&eventBooking).Error
	if err == nil {
		booking = &eventBooking
		bookingType = "event"
	}

	if booking == nil {
		var playBooking models.PlayBooking
		err = config.DB.Where("id = ? OR booking_id = ? OR order_id = ?", bookingID, bookingID, bookingID).First(&playBooking).Error
		if err == nil {
			booking = &playBooking
			bookingType = "play"
		}
	}

	if booking == nil {
		var diningBooking models.DiningBooking
		err = config.DB.Where("id = ? OR booking_id = ? OR order_id = ?", bookingID, bookingID, bookingID).First(&diningBooking).Error
		if err == nil {
			booking = &diningBooking
			bookingType = "dining"
		}
	}

	if booking == nil {
		return nil, fmt.Errorf("booking not found")
	}

	isOwner := false
	switch b := booking.(type) {
	case *models.Booking:
		isOwner = (b.UserID != "" && b.UserID == authUserID) || (b.UserPhone != "" && b.UserPhone == authPhone)
	case *models.PlayBooking:
		isOwner = (b.UserID != "" && b.UserID == authUserID) || (b.UserPhone != "" && b.UserPhone == authPhone)
	case *models.DiningBooking:
		isOwner = (b.UserID != "" && b.UserID == authUserID) || (b.UserPhone != "" && b.UserPhone == authPhone)
	}

	if !isOwner {
		return nil, fmt.Errorf("access denied")
	}

	response := buildBookingResponse(booking, bookingType)

	if bookingType == "event" {
		var tokenRow models.TicketQRToken
		lookupErr := config.DB.Where("booking_id = ?", bookingID).First(&tokenRow).Error
		if lookupErr != nil {
			tokenRow.Token = generateShortToken()
			tokenRow.BookingID = bookingID
			tokenRow.EventID = eventBooking.EventID
			tokenRow.CreatedAt = time.Now()
			config.DB.Create(&tokenRow)
			fmt.Printf("DEBUG: Mobile - Created new QR token for booking %s: token=%s\n", bookingID, tokenRow.Token)
		} else {
			fmt.Printf("DEBUG: Mobile - Found existing QR token for booking %s: token=%s\n", bookingID, tokenRow.Token)
		}

		if strings.TrimSpace(tokenRow.Token) != "" {
			response["qr_token"] = tokenRow.Token
			response["qr_payload"] = tokenRow.Token
			fmt.Printf("DEBUG: Mobile GetBookingDetails returning qr_payload=%s for booking %s\n", tokenRow.Token, bookingID)
		} else {
			response["qr_token"] = ""
			response["qr_payload"] = ""
			fmt.Printf("DEBUG: Mobile GetBookingDetails token is empty for booking %s\n", bookingID)
		}
	}

	return response, nil
}

func buildBookingResponse(booking interface{}, bookingType string) map[string]interface{} {
	response := map[string]interface{}{
		"id":        "",
		"type":      bookingType,
		"status":    "booked",
		"booked_at": time.Now(),
	}

	switch bookingType {
	case "event":
		b := booking.(*models.Booking)
		var event models.Event
		config.DB.Where("id = ?", b.EventID).First(&event)

		formattedDate := ""
		if !event.Date.IsZero() {
			formattedDate = event.Date.In(istLoc).Format("2006-01-02")
		} else if !b.BookedAt.IsZero() {
			formattedDate = b.BookedAt.In(istLoc).Format("2006-01-02")
		}

		eventName := event.Name
		if eventName == "" {
			eventName = b.EventName
		}
		venueName := event.VenueName
		if venueName == "" {
			venueName = eventName
		}
		venueAddress := event.VenueAddress
		if venueAddress == "" {
			venueAddress = event.City
		}
		if venueAddress == "" {
			venueAddress = b.City
		}

		response["id"] = b.BookingID
		response["booking_id"] = b.BookingID
		response["event_name"] = eventName
		if event.LandscapeImageURL != "" {
			response["event_image_url"] = event.LandscapeImageURL
		} else {
			response["event_image_url"] = event.PortraitImageURL
		}
		response["venue_name"] = venueName
		response["venue_address"] = venueAddress
		response["city"] = event.City
		if response["city"] == "" {
			response["city"] = b.City
		}
		response["google_map_link"] = event.GoogleMapLink
		response["date"] = formattedDate
		response["time"] = event.Time
		response["user_id"] = b.UserID
		response["user_name"] = b.UserName
		response["user_email"] = b.UserEmail
		response["user_phone"] = b.UserPhone
		response["tickets"] = b.Tickets
		response["order_amount"] = b.OrderAmount
		response["booking_fee"] = b.BookingFee
		response["discount_amount"] = b.DiscountAmount
		response["grand_total"] = b.GrandTotal
		response["payment_method"] = b.PaymentGateway
		response["booked_at"] = b.BookedAt
		response["status"] = b.Status
		response["coupon_code"] = b.CouponCode
		response["offer_id"] = b.OfferID
		response["ticpass_applied"] = b.TicpassApplied

	case "play":
		b := booking.(*models.PlayBooking)
		var play models.Play
		config.DB.Where("id = ?", b.PlayID).First(&play)

		playImage := ""
		if play.LandscapeImageURL != "" {
			playImage = play.LandscapeImageURL
		} else {
			playImage = play.PortraitImageURL
		}

		playName := play.Name
		if playName == "" {
			playName = b.VenueName
		}
		venueName := play.VenueName
		if venueName == "" {
			venueName = b.VenueName
		}
		venueAddress := play.VenueAddress
		if venueAddress == "" {
			venueAddress = play.City
		}
		if venueAddress == "" {
			venueAddress = b.City
		}
		if venueAddress == "" {
			venueAddress = b.VenueName
		}

		response["id"] = b.BookingID
		response["booking_id"] = b.BookingID
		response["event_name"] = playName
		response["event_image_url"] = play.PortraitImageURL
		response["play_image"] = playImage
		response["venue_name"] = venueName
		response["venue_address"] = venueAddress
		response["city"] = play.City
		if response["city"] == "" {
			response["city"] = b.City
		}
		response["google_map_link"] = play.GoogleMapLink
		response["date"] = b.Date
		response["time"] = b.Slot
		response["duration"] = b.Duration
		response["user_id"] = b.UserID
		response["user_name"] = b.UserName
		response["user_email"] = b.UserEmail
		response["user_phone"] = b.UserPhone
		response["tickets"] = b.Tickets
		response["order_amount"] = b.OrderAmount
		response["booking_fee"] = b.BookingFee
		response["discount_amount"] = b.DiscountAmount
		response["grand_total"] = b.GrandTotal
		response["payment_method"] = b.PaymentGateway
		response["booked_at"] = b.BookedAt
		response["status"] = b.Status
		response["coupon_code"] = b.CouponCode
		response["offer_id"] = b.OfferID
		response["ticpass_applied"] = b.TicpassApplied

	case "dining":
		b := booking.(*models.DiningBooking)
		var dining models.Dining
		config.DB.Where("id = ?", b.DiningID).First(&dining)

		diningName := dining.Name
		if diningName == "" {
			diningName = b.VenueName
		}
		venueName := dining.VenueName
		if venueName == "" {
			venueName = b.VenueName
		}
		venueAddress := dining.VenueAddress
		if venueAddress == "" {
			venueAddress = dining.City
		}
		if venueAddress == "" {
			venueAddress = b.City
		}
		if venueAddress == "" {
			venueAddress = b.VenueName
		}

		response["id"] = b.BookingID
		response["booking_id"] = b.BookingID
		response["event_name"] = diningName
		response["event_image_url"] = dining.PortraitImageURL
		response["venue_name"] = venueName
		response["venue_address"] = venueAddress
		response["city"] = dining.City
		if response["city"] == "" {
			response["city"] = b.City
		}
		response["google_map_link"] = dining.GoogleMapLink
		response["date"] = b.Date
		response["time"] = b.TimeSlot
		response["user_id"] = b.UserID
		response["user_name"] = b.UserName
		response["user_email"] = b.UserEmail
		response["user_phone"] = b.UserPhone
		response["tickets"] = []map[string]interface{}{
			{"category": "Table", "quantity": b.Guests, "price": b.OrderAmount},
		}
		response["order_amount"] = b.OrderAmount
		response["booking_fee"] = b.BookingFee
		response["discount_amount"] = b.DiscountAmount
		response["grand_total"] = b.GrandTotal
		response["payment_method"] = b.PaymentGateway
		response["booked_at"] = b.BookedAt
		response["status"] = b.Status
		response["coupon_code"] = b.CouponCode
		response["offer_id"] = b.OfferID
		response["ticpass_applied"] = b.TicpassApplied
	}

	return response
}

// generateShortToken generates a random token string.
// It uses cryptographically secure RNG and returns a numeric string safe for QR payloads.
func generateShortToken() string {
	// Range: 0..9_000_000_000 (9e9) -> 10 digits with offset; collisions are very unlikely.
	n, err := rand.Int(rand.Reader, big.NewInt(9000000000))
	if err != nil {
		return fmt.Sprintf("%010d", time.Now().UnixNano()%1000000000)
	}
	return fmt.Sprintf("%010d", n.Int64()+1000000000)
}
