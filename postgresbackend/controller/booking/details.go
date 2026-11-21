package bookingctrl

import (
	"crypto/rand"
	"errors"
	"fmt"
	"math"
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
	"gorm.io/gorm/clause"
)

var istLoc = time.FixedZone("IST", 5*3600+1800)

func verifyPendingBookingPayment(gateway, paymentID, orderID string, amount float64) bool {
	switch strings.ToLower(strings.TrimSpace(gateway)) {
	case "razorpay":
		ok, err := payment.VerifyRazorpayPaymentForOrder(paymentID, orderID, int64(math.Round(amount*100)))
		return err == nil && ok
	case "cashfree":
		paid, err := payment.VerifyPaymentWithCashfree(orderID)
		if err != nil || !paid {
			return false
		}
		ok, err := payment.VerifyCashfreePaymentAmount(orderID, amount)
		return err == nil && ok
	default:
		return false
	}
}

func getOrCreateTicketQR(bookingID, eventID string) (models.TicketQRToken, error) {
	var token models.TicketQRToken
	err := config.DB.Where("booking_id = ?", bookingID).First(&token).Error
	if err == nil {
		return token, nil
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		return token, err
	}
	candidate := models.TicketQRToken{
		Token:     generateShortToken(),
		BookingID: bookingID,
		EventID:   eventID,
		CreatedAt: time.Now(),
	}
	if err := config.DB.Create(&candidate).Error; err != nil {
		if lookupErr := config.DB.Where("booking_id = ?", bookingID).First(&token).Error; lookupErr == nil {
			return token, nil
		}
		return token, err
	}
	return candidate, nil
}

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

	isOwner := false
	switch b := booking.(type) {
	case *models.Booking:
		isOwner = b.UserID != "" && b.UserID == authUserID
		if isOwner && b.Status == "pending" && verifyPendingBookingPayment(b.PaymentGateway, b.PaymentID, b.OrderID, b.GrandTotal) {
			confirmed := false
			txErr := config.DB.Transaction(func(tx *gorm.DB) error {
				if err := tx.Exec("SELECT pg_advisory_xact_lock(hashtext(?))", "event_booking:"+b.EventID).Error; err != nil {
					return err
				}
				var locked models.Booking
				if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).
					Where("id = ? AND user_id = ? AND event_id = ? AND status = 'pending'", b.ID, authUserID, b.EventID).
					First(&locked).Error; err != nil {
					if err == gorm.ErrRecordNotFound {
						return nil
					}
					return err
				}
				now := time.Now()
				var reservation models.EventReservation
				err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where(
					"booking_id = ? AND event_id = ? AND user_id = ? AND ((status = 'PENDING' AND expires_at > ?) OR (status = 'PENDING_PAYMENT' AND payment_expires_at > ?))",
					locked.ID, locked.EventID, locked.UserID, now, now,
				).First(&reservation).Error
				if err != nil {
					if err == gorm.ErrRecordNotFound {
						return nil
					}
					return err
				}
				transactionID := locked.PaymentID
				if transactionID == "" {
					transactionID = locked.OrderID
				}
				result := tx.Model(&models.Booking{}).Where(
					"id = ? AND user_id = ? AND status = 'pending'", locked.ID, authUserID,
				).Updates(map[string]interface{}{"status": "booked", "paid_at": now, "transaction_id": transactionID, "payment_status": "booked"})
				if result.Error != nil {
					return result.Error
				}
				if result.RowsAffected == 0 {
					return nil
				}
				if err := tx.Model(&reservation).Update("status", "CONFIRMED").Error; err != nil {
					return err
				}
				confirmed = true
				return nil
			})
			if txErr != nil {
				fmt.Printf("WARN: Pending booking reconciliation failed for %s: %v\n", b.BookingID, txErr)
			} else if confirmed {
				b.Status = "booked"
				go bookingsvc.SendConfirmationEmailWithRetry(b.ID, "events")
			}
		}
	case *models.PlayBooking:
		isOwner = b.UserID != "" && b.UserID == authUserID
		if isOwner && b.Status == "pending" && b.GrandTotal > 0 && verifyPendingBookingPayment(b.PaymentGateway, b.PaymentID, b.OrderID, b.GrandTotal) {
			txErr := config.DB.Transaction(func(tx *gorm.DB) error {
				_, err := bookingsvc.ConfirmPlayBookingTx(tx, b.ID, authUserID, b.PlayID, b.PaymentID, b.PaymentGateway, false)
				return err
			})
			if txErr != nil {
				fmt.Printf("WARN: Pending play booking reconciliation failed for %s: %v\n", b.BookingID, txErr)
			} else {
				b.Status = "booked"
				go bookingsvc.SendConfirmationEmail(b.ID, "play")
			}
		}
	case *models.DiningBooking:
		isOwner = b.UserID != "" && b.UserID == authUserID
		if isOwner && b.Status == "pending" && verifyPendingBookingPayment(b.PaymentGateway, b.PaymentID, b.OrderID, b.GrandTotal) {
			confirmed := false
			txErr := config.DB.Transaction(func(tx *gorm.DB) error {
				var locked models.DiningBooking
				if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ? AND user_id = ? AND status = 'pending'", b.ID, authUserID).First(&locked).Error; err != nil {
					if err == gorm.ErrRecordNotFound {
						return nil
					}
					return err
				}
				result := tx.Model(&models.DiningBooking{}).Where("id = ? AND user_id = ? AND status = 'pending'", locked.ID, authUserID).Update("status", "booked")
				if result.Error != nil {
					return result.Error
				}
				confirmed = result.RowsAffected > 0
				return nil
			})
			if txErr != nil {
				fmt.Printf("WARN: Pending dining booking reconciliation failed for %s: %v\n", b.BookingID, txErr)
			} else if confirmed {
				b.Status = "booked"
				go bookingsvc.SendConfirmationEmail(b.ID, "dining")
			}
		}
	}

	if !isOwner {
		fmt.Printf("SECURITY ALERT: Unauthorized access attempt to booking %s by user %s\n", bookingID, authUserID)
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
		tokenRow, lookupErr := getOrCreateTicketQR(bookingID, eventBooking.EventID)

		if lookupErr == nil && strings.TrimSpace(tokenRow.Token) != "" && tokenRow.EventID == eventBooking.EventID {
			response["qr_token"] = tokenRow.Token
			response["qr_payload"] = tokenRow.Token
		} else {
			response["qr_token"] = ""
			response["qr_payload"] = ""
			fmt.Printf("WARN: Ticket QR unavailable for booking %s\n", bookingID)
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

	// Authenticate scanner if scanner token is provided; otherwise allow customer ticket view
	claims, authErr := scannerctrl.AuthenticateScanner(c)
	isScanner := (authErr == nil && claims != nil)

	bookingID := c.Params("id")
	fmt.Printf("DEBUG: GetPublicBookingDetails called - ID: %s (isScanner=%v)\n", bookingID, isScanner)

	if bookingID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "booking ID is required"})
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
			if claimsMap, ok := token.Claims.(jwt.MapClaims); ok {
				if parsedBookingID, ok := claimsMap["bookingId"].(string); ok {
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
		bookingID = tokenRow.BookingID
		fmt.Printf("DEBUG: Resolved QR token to booking_id: %s\n", bookingID)
	}

	err := config.DB.Preload("Tickets").Where("booking_id = ?", bookingID).First(&eventBooking).Error
	if err != nil {
		return c.Status(404).JSON(fiber.Map{
			"code":  "BOOKING_NOT_FOUND",
			"error": "Ticket not found. Check the Booking ID",
		})
	}

	booking := interface{}(&eventBooking)
	bookingType := "event"
	response := buildBookingResponse(booking, bookingType)

	if isScanner {
		// Authorize scanner claims against the ticket's actual event
		activeEvent, errAuth := scannerctrl.AuthorizeScannerEvent(claims, eventBooking.EventID)
		if errAuth != nil {
			return c.Status(403).JSON(fiber.Map{
				"code":  "SCANNER_NOT_ASSIGNED",
				"error": "You are not a verifier of this event",
			})
		}

		if activeEvent.Guide.EventID == "" {
			config.DB.Where("event_id = ?", activeEvent.ID).First(&activeEvent.Guide)
		}

		access := scannerctrl.EvaluateScannerAccess(activeEvent)

		response["event_id"] = activeEvent.ID
		response["event_lifecycle"] = access.LifecycleStatus
		response["can_check_in"] = access.CanCheckIn
		response["can_check_out"] = access.CanCheckOut
		response["check_in_blocked_reason"] = access.CheckInBlockedReason
		response["check_in_button_text"] = access.CheckInButtonText
		response["status_message"] = access.StatusMessage
		response["scanner_opens_at"] = access.ScannerOpensAt.Format(time.RFC3339)
		response["event_starts_at"] = access.EventStartsAt.Format(time.RFC3339)
		response["event_ends_at"] = access.EventEndsAt.Format(time.RFC3339)
		if activeEvent.EventEndDate != nil {
			response["event_end_date"] = activeEvent.EventEndDate.Format(time.RFC3339)
		}
	} else {
		var event models.Event
		config.DB.Where("id = ?", eventBooking.EventID).First(&event)
		response["event_id"] = event.ID
		response["can_check_in"] = false
		response["can_check_out"] = false
	}

	var verifiedLog models.VerifiedBooking
	if errLog := config.DB.Where("booking_id = ?", eventBooking.BookingID).First(&verifiedLog).Error; errLog == nil {
		response["verified_status"] = verifiedLog.Status
		response["check_in_time_str"] = verifiedLog.CheckInTimeStr
		response["check_out_time_str"] = verifiedLog.CheckOutTimeStr
		response["verified_gate"] = verifiedLog.Gate
		response["verified_day"] = verifiedLog.Day
	}

	// Event tickets only: issue a QR only after payment confirms the booking.
	confirmedStatuses := map[string]bool{"booked": true, "confirmed": true, "checked_in": true, "checked_out": true, "completed": true}
	if bookingType == "event" && confirmedStatuses[eventBooking.Status] {
		tokenRow, lookupErr := getOrCreateTicketQR(bookingID, eventBooking.EventID)

		if lookupErr == nil && strings.TrimSpace(tokenRow.Token) != "" && tokenRow.EventID == eventBooking.EventID {
			response["qr_token"] = tokenRow.Token
			response["qr_payload"] = tokenRow.Token
		} else {
			response["qr_token"] = ""
			response["qr_payload"] = ""
			fmt.Printf("WARN: Public ticket QR unavailable for booking %s\n", bookingID)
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
			formattedDate = event.Date.In(istLoc).Format("2006-01-02")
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
		response["event_id"] = b.EventID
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
