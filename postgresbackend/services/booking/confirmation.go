package booking

import (
	"crypto/rand"
	"fmt"
	"math/big"
	"strings"
	"time"

	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/golang-jwt/jwt/v5"
)

// generateShortToken generates a 10-digit random token string
func generateShortToken() string {
	n, err := rand.Int(rand.Reader, big.NewInt(9000000000))
	if err != nil {
		return fmt.Sprintf("%d", time.Now().UnixNano())
	}
	return fmt.Sprintf("%010d", n.Int64()+1000000000)
}

func SendConfirmationEmail(orderID string, category string) error {
	if orderID == "" {
		return fmt.Errorf("orderID cannot be empty")
	}
	switch category {
	case "play":
		var b models.PlayBooking
		err := config.DB.Where("id = ? OR order_id = ? OR payment_id = ?", orderID, orderID, orderID).First(&b).Error
		if err != nil {
			return err
		}

		// Trigger WhatsApp Confirmation
		go func() {
			dateStr := b.Date
			if dateStr != "" {
				if t, err := time.Parse("2006-01-02", dateStr); err == nil {
					dateStr = t.Format("02 Jan 2006")
				}
			} else {
				dateStr = b.BookedAt.Format("02 Jan 2006")
			}
			_ = config.SendWhatsAppBookingConfirmation(b.UserName, b.VenueName, "Play Slot Booking", dateStr, b.Slot)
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

		dayStr := b.BookedAt.Format("Monday")
		dateStr := b.BookedAt.Format("02")
		monthStr := b.BookedAt.Format("January")
		timeStr := b.Slot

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

		go func() {
			err := config.SendBookingConfirmation(b.UserEmail, "play", playData)
			if err != nil {
				fmt.Printf("❌ Failed to send play confirmation email to %s: %v\n", b.UserEmail, err)
			} else {
				fmt.Printf("✅ Play confirmation email sent successfully to %s\n", b.UserEmail)
			}
		}()

		return nil

	case "dining":
		var b models.DiningBooking
		err := config.DB.Where("id = ? OR order_id = ? OR payment_id = ?", orderID, orderID, orderID).First(&b).Error
		if err != nil {
			return err
		}

		var dining models.Dining
		var restaurantImageURL string
		err = config.DB.Where("id = ?", b.DiningID).First(&dining).Error
		if err == nil {
			restaurantImageURL = dining.LandscapeImageURL
			if restaurantImageURL == "" {
				restaurantImageURL = dining.PortraitImageURL
			}
		}

		data := config.BookingEmailData{
			Day:               b.BookedAt.Format("Monday"),
			Date:              b.BookedAt.Format("02"),
			Month:             b.BookedAt.Format("January"),
			Time:              b.TimeSlot,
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

		return config.SendBookingConfirmation(b.UserEmail, "dining", data)

	case "events":
		var b models.Booking
		err := config.DB.Where("id = ? OR order_id = ? OR payment_id = ?", orderID, orderID, orderID).First(&b).Error
		if err != nil {
			return err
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

		// Trigger WhatsApp Confirmation
		go func() {
			dateFormatted := ""
			if !event.Date.IsZero() {
				dateFormatted = event.Date.Format("02 Jan 2006")
			} else {
				dateFormatted = b.BookedAt.Format("02 Jan 2006")
			}
			formattedTime := formatConfirmationTime(event.Time)
			venueName := event.VenueName
			if venueName == "" {
				venueName = event.City
			}
			if venueName == "" {
				venueName = b.City
			}
			_ = config.SendWhatsAppBookingConfirmation(b.UserName, venueName, b.EventName, dateFormatted, formattedTime)
		}()

		// Trigger Email Confirmation
		ticketCount := 0
		for _, ticket := range b.Tickets {
			ticketCount += ticket.Quantity
		}

		dayStr := b.BookedAt.Format("Monday")
		dateStr := b.BookedAt.Format("02")
		monthStr := b.BookedAt.Format("January")
		formattedTime := formatConfirmationTime(event.Time)

		eventImage := event.LandscapeImageURL
		if eventImage == "" {
			eventImage = event.PortraitImageURL
		}

		location := eventConfirmationLocation(event, b)

		var tokenRow models.TicketQRToken
		if err := config.DB.Where("booking_id = ?", b.BookingID).First(&tokenRow).Error; err != nil {
			tokenRow.Token = generateShortToken()
			tokenRow.BookingID = b.BookingID
			tokenRow.EventID = b.EventID
			tokenRow.CreatedAt = time.Now()
			config.DB.Create(&tokenRow)
		}

		claims := jwt.MapClaims{
			"bookingId": b.BookingID,
			"eventId":   b.EventID,
			"token":     tokenRow.Token,
			"iat":       time.Now().Unix(),
		}
		secureToken := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
		signedPayload, _ := secureToken.SignedString(config.JWTSecret())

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
			GateOpeningTime: formattedTime,
			UserPhone:       b.UserPhone,
			Offer:           b.CouponCode,
			EventImageURL:   eventImage,
			QRPayload:       signedPayload,
		}

		go func() {
			err := config.SendBookingConfirmation(b.UserEmail, "events", eventData)
			if err != nil {
				fmt.Printf("❌ Failed to send event confirmation email to %s: %v\n", b.UserEmail, err)
			} else {
				fmt.Printf("✅ Event confirmation email sent successfully to %s\n", b.UserEmail)
			}
		}()

		// Send Sales Notifications to sales contacts in background
		go func() {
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
					BookedAt:      b.BookedAt.Format("02 Jan 2006, 03:04 PM"),
					Tickets:       ticketsList,
				}

				for _, sc := range event.SalesNotifications {
					if sc.Email != "" {
						err := config.SendSaleNotification(sc.Email, saleData)
						if err != nil {
							fmt.Printf("❌ Failed to send sales notification email to %s: %v\n", sc.Email, err)
						} else {
							fmt.Printf("✅ Sales notification email sent successfully to %s\n", sc.Email)
						}
					}
				}
			}
		}()

		return nil

	case "pass":
		return nil

	default:
		return fmt.Errorf("invalid category: %s", category)
	}
}

func formatConfirmationTime(raw string) string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return "TBA"
	}

	for _, layout := range []string{"15:04", "15:04:05", "3:04 PM", "03:04 PM", "3:04PM", "03:04PM"} {
		if t, err := time.Parse(layout, raw); err == nil {
			return t.Format("03:04 PM")
		}
	}

	return raw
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
