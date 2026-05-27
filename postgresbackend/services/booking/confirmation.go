package booking

import (
	"fmt"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"
)

func SendConfirmationEmail(orderID string, category string) error {
	if orderID == "" {
		return fmt.Errorf("orderID cannot be empty")
	}
	switch category {
	case "play":
		var b models.PlayBooking
		err := config.DB.Where("order_id = ? OR payment_id = ?", orderID, orderID).First(&b).Error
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

		return nil

	case "dining":
		var b models.DiningBooking
		err := config.DB.Where("order_id = ? OR payment_id = ?", orderID, orderID).First(&b).Error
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
		err := config.DB.Where("order_id = ? OR payment_id = ?", orderID, orderID).First(&b).Error
		if err != nil {
			return err
		}

		var event models.Event
		err = config.DB.Where("id = ?", b.EventID).First(&event).Error
		if err != nil {
			event.VenueName = "Venue"
			event.Time = "All Day"
		}



		// Trigger WhatsApp Confirmation
		go func() {
			dateFormatted := ""
			if !event.Date.IsZero() {
				dateFormatted = event.Date.Format("02 Jan 2006")
			} else {
				dateFormatted = b.BookedAt.Format("02 Jan 2006")
			}
			timeStr := event.Time
			if timeStr == "" {
				timeStr = "TBA"
			}
			venueName := event.VenueName
			if venueName == "" {
				venueName = b.City
			}
			_ = config.SendWhatsAppBookingConfirmation(b.UserName, venueName, b.EventName, dateFormatted, timeStr)
		}()

		return nil

	case "pass":
		return nil

	default:
		return fmt.Errorf("invalid category: %s", category)
	}
}
