package booking

import (
	"crypto/rand"
	"fmt"
	"math/big"
	"strings"
	"time"

	"ticpin-backend/config"
	"ticpin-backend/models"
	"ticpin-backend/services/bookingstatus"
	whatsapp "ticpin-backend/services/whatsapp"

	"github.com/google/uuid"
)

var istLoc = time.FixedZone("IST", 5*3600+1800)

// generateShortToken generates a 10-digit random token string
func generateShortToken() string {
	n, err := rand.Int(rand.Reader, big.NewInt(9000000000))
	if err != nil {
		return strings.ReplaceAll(uuid.New().String(), "-", "")[:10]
	}
	return fmt.Sprintf("%010d", n.Int64()+1000000000)
}

func SendConfirmationEmail(orderID string, category string, force ...bool) error {
	if orderID == "" {
		return fmt.Errorf("orderID cannot be empty")
	}
	isForce := len(force) > 0 && force[0]
	switch category {
	case "play":
		var b models.PlayBooking
		err := config.DB.Where("id = ? OR booking_id = ? OR order_id = ? OR payment_id = ?", orderID, orderID, orderID, orderID).First(&b).Error
		if err != nil {
			return err
		}

		// Issue 36 Fix: Guard confirmation behind confirmed payment/sale status
		if !bookingstatus.IsSaleStatus(b.Status) {
			return fmt.Errorf("booking status is %s; cannot send confirmation for pending or failed bookings", b.Status)
		}

		// Atomic idempotency guard: ensure auto-confirmation notifications are only dispatched ONCE
		if !isForce {
			claimPlay := config.DB.Model(&models.PlayBooking{}).
				Where("id = ? AND confirmation_sent_at IS NULL", b.ID).
				Updates(map[string]interface{}{
					"confirmation_sent_at": time.Now(),
					"is_email_sent":        true,
				})
			if claimPlay.Error != nil {
				return claimPlay.Error
			}
			if claimPlay.RowsAffected == 0 {
				fmt.Printf("ℹ️ Confirmation notifications already sent or in-flight for play booking %s, skipping duplicate\n", b.BookingID)
				return nil
			}
		} else {
			config.DB.Model(&models.PlayBooking{}).Where("id = ?", b.ID).Update("confirmation_sent_at", time.Now())
		}

		timeStr := formatConfirmationTime(b.Slot)

		// Trigger WhatsApp Confirmation
		go func() {
			dateStr := b.Date
			if dateStr != "" {
				if t, err := time.Parse("2006-01-02", dateStr); err == nil {
					dateStr = t.In(istLoc).Format("02 Jan 2006")
				}
			} else {
				dateStr = b.BookedAt.In(istLoc).Format("02 Jan 2006")
			}
			_ = config.SendWhatsAppBookingConfirmation(b.UserName, b.VenueName, "Play Slot Booking", dateStr, timeStr)
		}()

		// Trigger Email Confirmation
		playImage := ""
		var play models.Play
		err = config.DB.Where("id = ?", b.PlayID).First(&play).Error
		if err == nil {
			if play.LandscapeImageURL != "" {
				playImage = play.LandscapeImageURL
			} else {
				playImage = play.PortraitImageURL
			}
		}

		ticketCount := 0
		for _, ticket := range b.Tickets {
			ticketCount += ticket.Quantity
		}

		dayStr := b.BookedAt.In(istLoc).Format("Monday")
		dateStr := b.BookedAt.In(istLoc).Format("02")
		monthStr := b.BookedAt.In(istLoc).Format("January")
		// Bug #11 Fix: use actual slot date, not booking creation date
		if b.Date != "" {
			if slotDate, err := time.Parse("2006-01-02", b.Date); err == nil {
				dayStr = slotDate.In(istLoc).Format("Monday")
				dateStr = slotDate.In(istLoc).Format("02")
				monthStr = slotDate.In(istLoc).Format("January")
			}
		}

		playName := play.Name
		if playName == "" {
			playName = b.VenueName
		}
		venueAddress := play.VenueAddress
		if venueAddress == "" {
			venueAddress = b.VenueName
		}

		playData := config.BookingEmailData{
			Day:          dayStr,
			Date:         dateStr,
			Month:        monthStr,
			Time:         timeStr,
			PlayName:     playName,
			VenueAddress: venueAddress,
			Location:     b.City,
			BookingID:    b.BookingID,
			TicketCount:  ticketCount,
			Duration:     b.Duration,
			UserPhone:    b.UserPhone,
			Offer:        b.CouponCode,
			PlayImageURL: playImage,
		}

		// Issue 34 Fix: Email sent synchronously to handle and return failures
		if err := config.SendBookingConfirmation(b.UserEmail, "play", playData); err != nil {
			fmt.Printf("❌ Failed to send play confirmation email to %s: %v\n", b.UserEmail, err)
			config.DB.Model(&models.PlayBooking{}).Where("id = ? OR booking_id = ?", b.ID, b.BookingID).Updates(map[string]interface{}{
				"is_email_sent":        false,
				"confirmation_sent_at": nil,
			})
			return fmt.Errorf("failed to send play confirmation email: %w", err)
		}
		fmt.Printf("✅ Play confirmation email sent successfully to %s\n", b.UserEmail)
		config.DB.Model(&models.PlayBooking{}).Where("id = ? OR booking_id = ?", b.ID, b.BookingID).Update("is_email_sent", true)
		return nil

	case "dining":
		var b models.DiningBooking
		err := config.DB.Where("id = ? OR booking_id = ? OR order_id = ? OR payment_id = ?", orderID, orderID, orderID, orderID).First(&b).Error
		if err != nil {
			return err
		}

		// Issue 36 Fix: Guard confirmation behind confirmed payment/sale status
		if !bookingstatus.IsSaleStatus(b.Status) {
			return fmt.Errorf("booking status is %s; cannot send confirmation for pending or failed bookings", b.Status)
		}

		// Atomic idempotency guard: ensure auto-confirmation notifications are only dispatched ONCE
		if !isForce {
			claimDining := config.DB.Model(&models.DiningBooking{}).
				Where("id = ? AND confirmation_sent_at IS NULL", b.ID).
				Updates(map[string]interface{}{
					"confirmation_sent_at": time.Now(),
					"is_email_sent":        true,
				})
			if claimDining.Error != nil {
				return claimDining.Error
			}
			if claimDining.RowsAffected == 0 {
				fmt.Printf("ℹ️ Confirmation notifications already sent or in-flight for dining booking %s, skipping duplicate\n", b.BookingID)
				return nil
			}
		} else {
			config.DB.Model(&models.DiningBooking{}).Where("id = ?", b.ID).Update("confirmation_sent_at", time.Now())
		}

		timeStr := formatConfirmationTime(b.TimeSlot)

		// Trigger WhatsApp Confirmation for Dining
		go func() {
			dateStr := b.Date
			if dateStr != "" {
				if t, err := time.Parse("2006-01-02", dateStr); err == nil {
					dateStr = t.In(istLoc).Format("02 Jan 2006")
				}
			} else {
				dateStr = b.BookedAt.In(istLoc).Format("02 Jan 2006")
			}
			_ = config.SendWhatsAppBookingConfirmation(b.UserName, b.VenueName, "Dining Reservation", dateStr, timeStr)
		}()

		var dining models.Dining
		var restaurantImageURL string
		err = config.DB.Where("id = ?", b.DiningID).First(&dining).Error
		if err == nil {
			restaurantImageURL = dining.LandscapeImageURL
			if restaurantImageURL == "" {
				restaurantImageURL = dining.PortraitImageURL
			}
		}

		// Issue 37 Fix: Dining confirmation uses actual reservation date, not booking creation date
		dayStr := b.BookedAt.In(istLoc).Format("Monday")
		dateStr := b.BookedAt.In(istLoc).Format("02")
		monthStr := b.BookedAt.In(istLoc).Format("January")
		if b.Date != "" {
			if parsedDate, err := time.Parse("2006-01-02", b.Date); err == nil {
				dayStr = parsedDate.In(istLoc).Format("Monday")
				dateStr = parsedDate.In(istLoc).Format("02")
				monthStr = parsedDate.In(istLoc).Format("January")
			}
		}

		data := config.BookingEmailData{
			Day:               dayStr,
			Date:              dateStr,
			Month:             monthStr,
			Time:              timeStr,
			RestaurantName:    b.VenueName,
			RestaurantAddress: b.City,
			Location:          b.City,
			BookingID:         b.BookingID,
			VoucherID:         b.BookingID,
			VoucherValue:      fmt.Sprintf("₹%.2f", b.OrderAmount),
			PartySize:         b.Guests,
			UserPhone:         b.UserPhone,
			Offer:             b.CouponCode,
			EventImageURL:     restaurantImageURL,
		}

		// Issue 34 Fix: Email sent synchronously to handle and return failures
		if err := config.SendBookingConfirmation(b.UserEmail, "dining", data); err != nil {
			fmt.Printf("❌ Failed to send dining confirmation email to %s: %v\n", b.UserEmail, err)
			config.DB.Model(&models.DiningBooking{}).Where("id = ? OR booking_id = ?", b.ID, b.BookingID).Updates(map[string]interface{}{
				"is_email_sent":        false,
				"confirmation_sent_at": nil,
			})
			return fmt.Errorf("failed to send dining confirmation email: %w", err)
		}
		fmt.Printf("✅ Dining confirmation email sent successfully to %s\n", b.UserEmail)
		config.DB.Model(&models.DiningBooking{}).Where("id = ? OR booking_id = ?", b.ID, b.BookingID).Update("is_email_sent", true)
		return nil

	case "events":
		var b models.Booking
		err := config.DB.Preload("Tickets").Where("id = ? OR booking_id = ? OR order_id = ? OR payment_id = ?", orderID, orderID, orderID, orderID).First(&b).Error
		if err != nil {
			return err
		}

		// Issue 36 Fix: Guard confirmation behind confirmed payment/sale status
		if !bookingstatus.IsSaleStatus(b.Status) {
			return fmt.Errorf("booking status is %s; cannot send confirmation for pending or failed bookings", b.Status)
		}

		// Atomic idempotency guard: ensure auto-confirmation notifications are only dispatched ONCE
		if !isForce {
			claimEvent := config.DB.Model(&models.Booking{}).
				Where("id = ? AND confirmation_sent_at IS NULL", b.ID).
				Updates(map[string]interface{}{
					"confirmation_sent_at": time.Now(),
					"is_email_sent":        true,
				})
			if claimEvent.Error != nil {
				return claimEvent.Error
			}
			if claimEvent.RowsAffected == 0 {
				fmt.Printf("ℹ️ Confirmation notifications already sent or in-flight for event booking %s (ID: %s), skipping duplicate\n", b.BookingID, b.ID)
				return nil
			}
		} else {
			config.DB.Model(&models.Booking{}).Where("id = ?", b.ID).Update("confirmation_sent_at", time.Now())
		}

		var event models.Event
		err = config.DB.Preload("SalesNotifications").Where("id = ?", b.EventID).First(&event).Error
		if err != nil {
			event.VenueName = "Venue"
			event.Time = "All Day"
		}

		// Create in-app user notification
		go func() {
			notificationTitle := fmt.Sprintf("Booking Confirmed - %s", b.EventName)
			notificationDescription := fmt.Sprintf("Your booking for %s is confirmed. Booking ID: %s", b.EventName, b.BookingID)
			_ = createUserNotification(b.UserID, b.BookingID, notificationTitle, notificationDescription, event.LandscapeImageURL)
		}()

		// Trigger WhatsApp Booking Confirmation via AiSensy for both User & Organizer in parallel
		go func() {
			dateStr := event.Date.In(istLoc).Format("02/01/2006")

			// 1. Send WhatsApp confirmation to User's entered phone number
			if b.UserPhone != "" {
				go func(targetPhone string) {
					if err := whatsapp.SendBookingConfirmation(targetPhone, b.EventName, b.BookingID, event.VenueName, dateStr, event.Time, "", event.QRTemplateURL); err != nil {
						fmt.Printf("❌ Failed to send AiSensy WhatsApp booking confirmation to user %s: %v\n", targetPhone, err)
					} else {
						fmt.Printf("✅ AiSensy WhatsApp booking confirmation sent to user %s\n", targetPhone)
					}
				}(b.UserPhone)
			}

			// 2. Send WhatsApp confirmation to Organizer's phone number
			if event.OrganizerID != "" {
				go func(orgID string) {
					var org models.Organizer
					if err := config.DB.Where("id = ?", orgID).First(&org).Error; err == nil && org.Phone != "" {
						if err := whatsapp.SendBookingConfirmation(org.Phone, b.EventName, b.BookingID, event.VenueName, dateStr, event.Time, "", event.QRTemplateURL); err != nil {
							fmt.Printf("❌ Failed to send AiSensy WhatsApp booking confirmation to organizer %s: %v\n", org.Phone, err)
						} else {
							fmt.Printf("✅ AiSensy WhatsApp booking confirmation sent to organizer %s\n", org.Phone)
						}
					}
				}(event.OrganizerID)
			}
		}()

		// Trigger Email Confirmation
		ticketCount := 0
		for _, ticket := range b.Tickets {
			ticketCount += ticket.Quantity
		}

		dayStr := b.BookedAt.In(istLoc).Format("Monday")
		dateStr := b.BookedAt.In(istLoc).Format("02")
		monthStr := b.BookedAt.In(istLoc).Format("January")
		// Issue 38 Fix: For events, if event.Date is set, use the event date for the email day/date/month
		if !event.Date.IsZero() {
			dayStr = event.Date.In(istLoc).Format("Monday")
			dateStr = event.Date.In(istLoc).Format("02")
			monthStr = event.Date.In(istLoc).Format("January")
		}
		formattedTime := formatConfirmationTime(event.Time)
		gateOpeningTime := formattedTime
		if event.Guide.GatesOpenBefore && event.Guide.GatesOpenBeforeValue > 0 {
			_, _, _, gateOpenStr := calculateEventSchedule(&event, istLoc)
			if gateOpenStr != "" {
				gateOpeningTime = gateOpenStr
			}
		}

		eventImage := event.LandscapeImageURL
		if eventImage == "" {
			eventImage = event.PortraitImageURL
		}

		location := eventConfirmationLocation(event, b)

		// Issue 41 Fix: Clean up expired tokens in database on token creation
		config.DB.Where("expires_at < ?", time.Now()).Delete(&models.TicketQRToken{})

		var tokenRow models.TicketQRToken
		if err := config.DB.Where("booking_id = ?", b.BookingID).First(&tokenRow).Error; err != nil {
			tokenRow.Token = generateShortToken()
			tokenRow.BookingID = b.BookingID
			tokenRow.EventID = b.EventID
			tokenRow.CreatedAt = time.Now()

			// Set expiration to 48 hours after the event, or 30 days from now if event date is missing
			var expiresAt time.Time
			if !event.Date.IsZero() {
				expiresAt = event.Date.Add(48 * time.Hour)
			} else {
				expiresAt = time.Now().Add(30 * 24 * time.Hour)
			}
			tokenRow.ExpiresAt = &expiresAt

			config.DB.Create(&tokenRow)
		}

		eventData := config.BookingEmailData{
			Day:             dayStr,
			Date:            dateStr,
			Month:           monthStr,
			Time:            formattedTime,
			EventName:       event.Name,
			Venue:           event.VenueName,
			VenueAddress:    event.VenueAddress,
			Location:        location,
			BookingID:       b.BookingID,
			TicketCount:     ticketCount,
			GateOpeningTime: gateOpeningTime,
			UserPhone:       b.UserPhone,
			Offer:           b.CouponCode,
			EventImageURL:   eventImage,
			QRPayload:       b.BookingID,
		}

		if !strings.Contains(b.UserEmail, "@") {
			fmt.Printf("⚠️ Skipped sending confirmation email: invalid email address '%s'\n", b.UserEmail)
			return nil
		}

		// Issue 34 Fix: Email sent synchronously to handle and return failures
		if err := config.SendBookingConfirmation(b.UserEmail, "events", eventData); err != nil {
			fmt.Printf("❌ Failed to send event confirmation email to %s: %v\n", b.UserEmail, err)
			config.DB.Model(&models.Booking{}).Where("id = ? OR booking_id = ?", b.ID, b.BookingID).Updates(map[string]interface{}{
				"is_email_sent":        false,
				"confirmation_sent_at": nil,
			})

			// Notify Admin email about email failure so admin/organizer can manually handle
			go func(bkID, evName, uEmail, sendErr string) {
				adminEmail := "ramjib929@gmail.com"
				subj := fmt.Sprintf("⚠️ Confirmation Email Failed: Booking %s", bkID)
				msgBody := fmt.Sprintf("Hello Admin,\n\nTicket confirmation email for booking %s (%s) to user %s failed to send.\nError details: %s\n\nPlease check the Organizer Portal or resend manually.", bkID, evName, uEmail, sendErr)
				_ = config.SendSimpleEmail(adminEmail, subj, msgBody)
			}(b.BookingID, b.EventName, b.UserEmail, err.Error())

			return fmt.Errorf("failed to send event confirmation email: %w", err)
		}
		fmt.Printf("✅ Event confirmation email sent successfully to %s\n", b.UserEmail)
		config.DB.Model(&models.Booking{}).Where("id = ? OR booking_id = ?", b.ID, b.BookingID).Update("is_email_sent", true)

		// Send Sales Notifications to sales contacts & organizer (Email & WhatsApp) in parallel background goroutines
		go func() {
			ticketDetailsParts := []string{}
			for _, t := range b.Tickets {
				ticketDetailsParts = append(ticketDetailsParts, fmt.Sprintf("%dx %s", t.Quantity, t.Category))
			}
			ticketSummary := strings.Join(ticketDetailsParts, ", ")

			// 1. Send Email Sales Notifications in parallel goroutines
			if len(event.SalesNotifications) > 0 {
				ticketsList := make([]config.SaleTicketDetail, len(b.Tickets))
				for i, t := range b.Tickets {
					ticketsList[i] = config.SaleTicketDetail{
						Category: t.Category,
						Price:    t.Price,
						Quantity: t.Quantity,
					}
				}

				saleData := config.SaleNotificationData{
					EventName:     b.EventName,
					CustomerName:  b.UserName,
					CustomerEmail: b.UserEmail,
					CustomerPhone: b.UserPhone,
					BookingID:     b.BookingID,
					AmountPaid:    b.GrandTotal,
					BookedAt:      b.BookedAt.In(istLoc).Format("02 Jan 2006, 03:04 PM"),
					Tickets:       ticketsList,
				}

				for _, sc := range event.SalesNotifications {
					if sc.Email != "" {
						go func(targetEmail string) {
							err := config.SendSaleNotification(targetEmail, saleData)
							if err != nil {
								fmt.Printf("❌ Failed to send sales notification email to %s: %v\n", targetEmail, err)
							} else {
								fmt.Printf("✅ Sales notification email sent successfully to %s\n", targetEmail)
							}
						}(sc.Email)
					}
				}
			}

			// 2. Send WhatsApp Sales Notification to Organizer (phone & backup phone) and sales contacts in parallel goroutines
			orgPhones := []string{}

			if event.OrganizerID != "" {
				var org models.Organizer
				if err := config.DB.Where("id = ?", event.OrganizerID).First(&org).Error; err == nil {
					if org.Phone != "" {
						orgPhones = append(orgPhones, org.Phone)
					}
				}

				var setup models.OrganizerSetup
				if err := config.DB.Where("organizer_id = ?", event.OrganizerID).First(&setup).Error; err == nil {
					if setup.BackupPhone != "" {
						orgPhones = append(orgPhones, setup.BackupPhone)
					}
					if setup.Phone != "" && setup.Phone != org.Phone {
						orgPhones = append(orgPhones, setup.Phone)
					}
				}
			}

			for _, sc := range event.SalesNotifications {
				if sc.Mobile != "" {
					orgPhones = append(orgPhones, sc.Mobile)
				}
			}

			bookingDateTime := b.BookedAt.In(istLoc).Format("02 January 2006 & 03:04 PM")
			eventImage := event.LandscapeImageURL
			if eventImage == "" {
				eventImage = event.PortraitImageURL
			}

			// Send to unique normalized phone numbers concurrently
			sentPhones := make(map[string]bool)
			for _, rawPhone := range orgPhones {
				phone := whatsapp.NormalizeIndianPhone(rawPhone)
				if phone == "" || sentPhones[phone] {
					continue
				}
				sentPhones[phone] = true

				go func(targetPhone string) {
					if err := whatsapp.SendSalesNotificationWhatsApp(targetPhone, b.EventName, b.BookingID, b.UserName, b.UserPhone, b.GrandTotal, ticketSummary, bookingDateTime, eventImage); err != nil {
						fmt.Printf("❌ Failed to send WhatsApp sales notification to %s: %v\n", targetPhone, err)
					} else {
						fmt.Printf("✅ WhatsApp sales notification sent to %s\n", targetPhone)
					}
				}(phone)
			}
		}()

		return nil

	case "pass":
		return nil

	default:
		return fmt.Errorf("invalid category: %s", category)
	}
}

// SendConfirmationEmailWithRetry retries a confirmation email a few times with
// backoff. This survives transient SMTP failures (rate limits, timeouts) and the
// brief window where a booking's status may not yet be committed as "booked".
func SendConfirmationEmailWithRetry(orderID string, category string, force ...bool) {
	const maxAttempts = 3
	isForce := len(force) > 0 && force[0]
	for attempt := 1; attempt <= maxAttempts; attempt++ {
		err := SendConfirmationEmail(orderID, category, isForce)
		if err == nil {
			return
		}
		if attempt < maxAttempts {
			fmt.Printf("Confirmation email attempt %d/%d failed for %s (%s): %v; retrying...\n", attempt, maxAttempts, orderID, category, err)
			time.Sleep(time.Duration(attempt) * 2 * time.Second)
		} else {
			fmt.Printf("Confirmation email failed after %d attempts for %s (%s): %v\n", maxAttempts, orderID, category, err)
		}
	}
}

func formatConfirmationTime(raw string) string {
	res := whatsapp.Format12HourTime(raw)
	if res == "" {
		return "TBA"
	}
	return res
}

func eventConfirmationLocation(event models.Event, b models.Booking) string {
	venueName := strings.TrimSpace(event.VenueName)
	city := strings.TrimSpace(event.City)

	if venueName != "" && city != "" {
		return venueName + ", " + city
	}
	if strings.TrimSpace(event.VenueAddress) != "" {
		return strings.TrimSpace(event.VenueAddress)
	}
	if city != "" {
		return city
	}
	if strings.TrimSpace(b.City) != "" {
		return strings.TrimSpace(b.City)
	}
	return venueName
}

// createUserNotification creates an in-app notification record for the user after successful booking
func createUserNotification(userID, bookingID, title, description, imageURL string) error {
	// Create the notification record
	notification := models.Notification{
		ID:          fmt.Sprintf("notif_%d_%s", time.Now().UnixNano(), bookingID),
		Title:       title,
		Description: description,
		ImageURL:    imageURL,
		TargetType:  "booking",
		CreatedAt:   time.Now(),
	}

	// Save notification
	if err := config.DB.Create(&notification).Error; err != nil {
		fmt.Printf("❌ Failed to create notification: %v\n", err)
		return err
	}

	// Create user notification link
	userNotification := models.UserNotification{
		UserID:         userID,
		NotificationID: notification.ID,
		IsRead:         false,
		CreatedAt:      time.Now(),
	}

	// Save user notification link
	if err := config.DB.Create(&userNotification).Error; err != nil {
		fmt.Printf("❌ Failed to create user notification link: %v\n", err)
		return err
	}

	fmt.Printf("✅ User notification created successfully for user %s\n", userID)
	return nil
}
