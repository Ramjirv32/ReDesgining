package bookingctrl

import (
	"crypto/rand"
	"fmt"
	"math/big"
	"strings"
	"ticpin-backend/config"
	scannerctrl "ticpin-backend/controller/scanner"
	"ticpin-backend/models"
	bookingsvc "ticpin-backend/services/booking"
	"ticpin-backend/services/payment"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/golang-jwt/jwt/v5"
	"gorm.io/gorm"
)

func GetBookingDetails(c *fiber.Ctx) error {
	// Check if database is connected
	if config.DB == nil {
		return c.Status(503).JSON(fiber.Map{"error": "database not connected"})
	}

	bookingID := c.Params("id")
	fmt.Printf("DEBUG: GetBookingDetails called - ID: %s\n", bookingID)

	if bookingID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "booking ID is required"})
	}

	var booking interface{}
	var bookingType string

	fmt.Printf("DEBUG: Checking bookings table for booking_id: %s\n", bookingID)
	var eventBooking models.Booking
	err := config.DB.Preload("Tickets").Where("booking_id = ?", bookingID).First(&eventBooking).Error
	if err == nil {
		fmt.Printf("DEBUG: Found in bookings table\n")
		booking = &eventBooking
		bookingType = "event"
	}

	if booking == nil {
		var playBooking models.PlayBooking
		err = config.DB.Preload("Tickets").Where("booking_id = ?", bookingID).First(&playBooking).Error
		if err == nil {
			booking = &playBooking
			bookingType = "play"
		}
	}

	if booking == nil {
		var diningBooking models.DiningBooking
		err = config.DB.Where("booking_id = ?", bookingID).First(&diningBooking).Error
		if err == nil {
			booking = &diningBooking
			bookingType = "dining"
		}
	}

	if booking == nil {
		fmt.Printf("DEBUG: Booking not found with ID: %s\n", bookingID)
		return c.Status(404).JSON(fiber.Map{"error": "booking not found"})
	}

	authUserID, _ := c.Locals("userId").(string)
	authPhone, _ := c.Locals("phone").(string)

	isOwner := false
	switch b := booking.(type) {
	case *models.Booking:
		isOwner = (b.UserID != "" && b.UserID == authUserID) || (b.UserPhone != "" && b.UserPhone == authPhone)
		// Reconcile a pending booking with the payment gateway — uses a row-level lock
		// to prevent duplicate confirmation emails when two requests arrive concurrently.
		if isOwner && b.Status == "pending" {
			txErr := config.DB.Transaction(func(tx *gorm.DB) error {
				var locked models.Booking
				if err := tx.Set("gorm:query_option", "FOR UPDATE").Where("id = ? AND status = 'pending'", b.ID).First(&locked).Error; err != nil {
					return nil // Already updated by another request
				}
				resolved := false
				if locked.PaymentID != "" {
					if ok, _ := payment.VerifyPaymentWithRazorpay(locked.PaymentID); ok {
						tx.Model(&locked).Update("status", "booked")
						b.Status = "booked"
						resolved = true
					}
				}
				if !resolved && locked.OrderID != "" {
					if ok, _ := payment.VerifyPaymentWithCashfree(locked.OrderID); ok {
						tx.Model(&locked).Update("status", "booked")
						b.Status = "booked"
						resolved = true
					}
				}
				if resolved {
					go bookingsvc.SendConfirmationEmailWithRetry(locked.ID, "events")
				}
				return nil
			})
			if txErr != nil {
				fmt.Printf("WARN: Pending booking reconciliation failed for %s: %v\n", b.BookingID, txErr)
			}
		}
	case *models.PlayBooking:
		isOwner = (b.UserID != "" && b.UserID == authUserID) || (b.UserPhone != "" && b.UserPhone == authPhone)
		if isOwner && b.Status == "pending" {
			txErr := config.DB.Transaction(func(tx *gorm.DB) error {
				var locked models.PlayBooking
				if err := tx.Set("gorm:query_option", "FOR UPDATE").Where("id = ? AND status = 'pending'", b.ID).First(&locked).Error; err != nil {
					return nil
				}
				resolved := false
				if locked.PaymentID != "" {
					if ok, _ := payment.VerifyPaymentWithRazorpay(locked.PaymentID); ok {
						tx.Model(&locked).Update("status", "booked")
						b.Status = "booked"
						resolved = true
					}
				}
				if !resolved && locked.OrderID != "" {
					if ok, _ := payment.VerifyPaymentWithCashfree(locked.OrderID); ok {
						tx.Model(&locked).Update("status", "booked")
						b.Status = "booked"
						resolved = true
					}
				}
				if resolved {
					go bookingsvc.SendConfirmationEmail(locked.ID, "play")
				}
				return nil
			})
			if txErr != nil {
				fmt.Printf("WARN: Pending play booking reconciliation failed for %s: %v\n", b.BookingID, txErr)
			}
		}
	case *models.DiningBooking:
		isOwner = (b.UserID != "" && b.UserID == authUserID) || (b.UserPhone != "" && b.UserPhone == authPhone)
		if isOwner && b.Status == "pending" {
			txErr := config.DB.Transaction(func(tx *gorm.DB) error {
				var locked models.DiningBooking
				if err := tx.Set("gorm:query_option", "FOR UPDATE").Where("id = ? AND status = 'pending'", b.ID).First(&locked).Error; err != nil {
					return nil
				}
				resolved := false
				if locked.PaymentID != "" {
					if ok, _ := payment.VerifyPaymentWithRazorpay(locked.PaymentID); ok {
						tx.Model(&locked).Update("status", "booked")
						b.Status = "booked"
						resolved = true
					}
				}
				if !resolved && locked.OrderID != "" {
					if ok, _ := payment.VerifyPaymentWithCashfree(locked.OrderID); ok {
						tx.Model(&locked).Update("status", "booked")
						b.Status = "booked"
						resolved = true
					}
				}
				if resolved {
					go bookingsvc.SendConfirmationEmail(locked.ID, "dining")
				}
				return nil
			})
			if txErr != nil {
				fmt.Printf("WARN: Pending dining booking reconciliation failed for %s: %v\n", b.BookingID, txErr)
			}
		}
	}

	if !isOwner {
		fmt.Printf("SECURITY ALERT: Unauthorized access attempt to booking %s by user %s/%s\n", bookingID, authUserID, authPhone)
		return c.Status(403).JSON(fiber.Map{"error": "access denied: you do not own this booking"})
	}

	response := buildBookingResponse(booking, bookingType)

	if bookingType == "event" {
		// Only generate/return QR token for confirmed bookings.
		// Pending/cancelled bookings must not get a valid QR.
		confirmedStatuses := map[string]bool{"booked": true, "confirmed": true, "checked_in": true, "checked_out": true, "completed": true}
		if !confirmedStatuses[eventBooking.Status] {
			response["qr_token"] = ""
			response["qr_payload"] = ""
			return c.JSON(response)
		}
		var tokenRow models.TicketQRToken
		lookupErr := config.DB.Where("booking_id = ?", bookingID).First(&tokenRow).Error
		if lookupErr != nil {
			tokenRow.Token = generateShortToken()
			tokenRow.BookingID = bookingID
			tokenRow.EventID = eventBooking.EventID
			tokenRow.CreatedAt = time.Now()
			config.DB.Create(&tokenRow)
			fmt.Printf("DEBUG: Created new QR token for booking %s: token=%s\n", bookingID, tokenRow.Token)
		} else {
			fmt.Printf("DEBUG: Found existing QR token for booking %s: token=%s\n", bookingID, tokenRow.Token)
		}

		if strings.TrimSpace(tokenRow.Token) != "" {
			response["qr_token"] = tokenRow.Token
			response["qr_payload"] = tokenRow.Token
			fmt.Printf("DEBUG: GetBookingDetails returning qr_payload=%s for booking %s\n", tokenRow.Token, bookingID)
		} else {
			response["qr_token"] = ""
			response["qr_payload"] = ""
			fmt.Printf("DEBUG: GetBookingDetails token is empty for booking %s\n", bookingID)
		}
	}

	fmt.Printf("DEBUG: Returning booking details response\n")
	return c.JSON(response)
}

func GetPublicBookingDetails(c *fiber.Ctx) error {
	// Check if database is connected
	if config.DB == nil {
		return c.Status(503).JSON(fiber.Map{"error": "database not connected"})
	}

	// Enforce scanner authorization so public QR requests can only be performed by logged-in scanner clients
	claims, authErr := scannerctrl.AuthenticateScanner(c)
	if authErr != nil {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized: scanner authentication required"})
	}

	bookingID := c.Params("id")
	fmt.Printf("DEBUG: GetPublicBookingDetails called - ID: %s\n", bookingID)

	if bookingID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "booking ID is required"})
	}
	requestedEventID := strings.TrimSpace(c.Query("event_id"))
	if requestedEventID == "" && claims.Role == "verifier" {
		return c.Status(400).JSON(fiber.Map{"error": "event_id is required for verifier ticket lookup"})
	}
	if requestedEventID != "" {
		if _, err := scannerctrl.AuthorizeScannerEvent(claims, requestedEventID); err != nil {
			return c.Status(403).JSON(fiber.Map{"error": "scanner is not authorized for this event"})
		}
	}

	// Intercept and decrypt JWT payload if provided
	if strings.HasPrefix(bookingID, "eyJ") {
		token, err := jwt.Parse(bookingID, func(token *jwt.Token) (interface{}, error) {
			if _, ok := token.Method.(*jwt.SigningMethodHMAC); !ok {
				return nil, fmt.Errorf("unexpected signing method")
			}
			return config.JWTSecret(), nil
		})

		if err == nil && token.Valid {
			if claims, ok := token.Claims.(jwt.MapClaims); ok {
				if parsedBookingID, ok := claims["bookingId"].(string); ok {
					bookingID = parsedBookingID
					fmt.Printf("DEBUG: Successfully decoded JWT to booking ID: %s\n", bookingID)
				}
			}
		} else {
			fmt.Printf("DEBUG: Failed to decode JWT or invalid token: %v\n", err)
			return c.Status(400).JSON(fiber.Map{"error": "invalid secure QR code payload"})
		}
	}

	var eventBooking models.Booking

	// Try to resolve param as a TicketQRToken first (10-digit numeric token encoded in QR)
	var tokenRow models.TicketQRToken
	if tokenLookupErr := config.DB.Where("token = ?", bookingID).First(&tokenRow).Error; tokenLookupErr == nil {
		// Found a QR token — resolve to its booking_id
		bookingID = tokenRow.BookingID
		fmt.Printf("DEBUG: Resolved QR token to booking_id: %s\n", bookingID)
	}

	bookingQuery := config.DB.Preload("Tickets").Where("booking_id = ?", bookingID)
	if requestedEventID != "" {
		bookingQuery = bookingQuery.Where("event_id = ?", requestedEventID)
	}
	err := bookingQuery.First(&eventBooking).Error
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "booking not found"})
	}
	if requestedEventID != "" && eventBooking.EventID != requestedEventID {
		return c.Status(403).JSON(fiber.Map{"error": "ticket belongs to a different event"})
	}

	// Validate event start/end date for scanner verifiers
	var activeEvent models.Event
	eventLifecycle := "live"
	canCheckIn := true
	checkInBlockedReason := ""
	checkInButtonText := "CHECK IN"

	if errEv := config.DB.Where("id = ?", eventBooking.EventID).First(&activeEvent).Error; errEv == nil {
		if !scannerctrl.ScannerEventBypassEnabled() {
			location, _ := time.LoadLocation("Asia/Kolkata")
			if location == nil {
				location = time.UTC
			}
			nowLocal := time.Now().In(location)
			eventStart, eventEnd := scannerctrl.ScannerEventWindow(&activeEvent, location)
			nowDay := time.Date(nowLocal.Year(), nowLocal.Month(), nowLocal.Day(), 0, 0, 0, 0, location)
			startDay := time.Date(eventStart.Year(), eventStart.Month(), eventStart.Day(), 0, 0, 0, 0, location)

			if nowLocal.Before(eventStart) {
				eventLifecycle = "upcoming"
				canCheckIn = false
				daysUntil := int(startDay.Sub(nowDay).Hours() / 24)
				if daysUntil == 1 {
					checkInBlockedReason = "Event is on tomorrow"
					checkInButtonText = "Event is Tomorrow"
				} else if daysUntil > 1 {
					checkInBlockedReason = fmt.Sprintf("Event starts on %s", activeEvent.Date.In(location).Format("02 Jan 2006"))
					checkInButtonText = fmt.Sprintf("Starts on %s", activeEvent.Date.In(location).Format("02 Jan 2006"))
				} else {
					checkInBlockedReason = fmt.Sprintf("Event starts today at %s", activeEvent.Time)
					checkInButtonText = fmt.Sprintf("Starts at %s", activeEvent.Time)
				}
			} else if nowLocal.After(eventEnd) {
				eventLifecycle = "past"
				canCheckIn = false
				checkInBlockedReason = "This event has ended"
				checkInButtonText = "EVENT ENDED"
			}
		}
	}

	booking := interface{}(&eventBooking)
	bookingType := "event"
	response := buildBookingResponse(booking, bookingType)
	response["event_lifecycle"] = eventLifecycle
	response["can_check_in"] = canCheckIn
	response["check_in_blocked_reason"] = checkInBlockedReason
	response["check_in_button_text"] = checkInButtonText
	if activeEvent.EventEndDate != nil {
		response["event_end_date"] = activeEvent.EventEndDate.Format(time.RFC3339)
	}

	// Event tickets only: generate/find a stable unique QR token mapped to BookingID.
	// QR payload will be: TICPIN:<token>
	if bookingType == "event" {
		var tokenRow models.TicketQRToken
		lookupErr := config.DB.Where("booking_id = ?", bookingID).First(&tokenRow).Error
		if lookupErr != nil {
			tokenRow.Token = generateShortToken()
			tokenRow.BookingID = bookingID
			tokenRow.EventID = eventBooking.EventID
			tokenRow.CreatedAt = time.Now()

			if errCreate := config.DB.Create(&tokenRow).Error; errCreate != nil {
				fmt.Printf("ERROR: failed creating TicketQRToken for booking_id=%s: %v\n", bookingID, errCreate)
			} else {
				fmt.Printf("DEBUG: Created new QR token in GetPublicBookingDetails for booking %s: token=%s\n", bookingID, tokenRow.Token)
			}
		} else {
			fmt.Printf("DEBUG: Found existing QR token in GetPublicBookingDetails for booking %s: token=%s\n", bookingID, tokenRow.Token)
		}

		if strings.TrimSpace(tokenRow.Token) != "" {
			response["qr_token"] = tokenRow.Token
			response["qr_payload"] = tokenRow.Token
			fmt.Printf("DEBUG: GetPublicBookingDetails returning qr_payload=%s for booking %s\n", tokenRow.Token, bookingID)
		} else {
			response["qr_token"] = ""
			response["qr_payload"] = ""
			fmt.Printf("DEBUG: GetPublicBookingDetails token is empty for booking %s\n", bookingID)
		}
	}

	var verified models.VerifiedBooking
	if errV := config.DB.Where("booking_id = ?", bookingID).First(&verified).Error; errV == nil {
		response["verified_status"] = verified.Status
		response["check_in_time_str"] = verified.CheckInTimeStr
		response["check_out_time_str"] = verified.CheckOutTimeStr
		response["verified_gate"] = verified.Gate
		response["verified_day"] = verified.Day
		response["verified_by"] = verified.VerifiedBy
		response["verified_at"] = verified.VerifiedAt
	} else {
		response["verified_status"] = ""
		response["check_in_time_str"] = ""
		response["check_out_time_str"] = ""
		response["verified_gate"] = ""
		response["verified_day"] = ""
		response["verified_by"] = ""
		response["verified_at"] = time.Time{}
	}

	// Always include booking.status as authoritative source for scanner app
	// (verified_status in VerifiedBooking may lag behind booking.status)
	if bookingStatus, ok := response["status"].(string); ok && bookingStatus != "" {
		if response["verified_status"] == "" ||
			bookingStatus == "checked_in" ||
			bookingStatus == "partially_checked_in" ||
			bookingStatus == "confirmed" ||
			bookingStatus == "booked" {
			response["verified_status"] = bookingStatus
		}
	}

	// Mask phone number and email in public scanner endpoint to protect PII
	if email, ok := response["user_email"].(string); ok && email != "" {
		parts := strings.Split(email, "@")
		if len(parts) == 2 {
			name := parts[0]
			domain := parts[1]
			if len(name) > 2 {
				response["user_email"] = name[:2] + "****@" + domain
			} else {
				response["user_email"] = "**@" + domain
			}
		}
	}
	if phone, ok := response["user_phone"].(string); ok && phone != "" {
		if len(phone) > 4 {
			response["user_phone"] = phone[:3] + "****" + phone[len(phone)-2:]
		} else {
			response["user_phone"] = "****"
		}
	}

	fmt.Printf("DEBUG: Returning public booking details response\n")
	return c.JSON(response)
}

func buildBookingResponse(booking interface{}, bookingType string) fiber.Map {
	response := fiber.Map{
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
			formattedDate = event.Date.Format("2006-01-02")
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
		return fmt.Sprintf("%d", time.Now().UnixNano())
	}
	return fmt.Sprintf("%010d", n.Int64()+1000000000)
}
