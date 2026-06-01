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

		// Trigger Email Confirmation
		ticketCount := 0
		for _, ticket := range b.Tickets {
			ticketCount += ticket.Quantity
		}

		dayStr := b.BookedAt.Format("Monday")
		dateStr := b.BookedAt.Format("02")
		monthStr := b.BookedAt.Format("January")
		timeStr := event.Time
		if timeStr == "" {
			timeStr = "TBA"
		}

		eventImage := event.LandscapeImageURL
		if eventImage == "" {
			eventImage = event.PortraitImageURL
		}

		eventData := config.BookingEmailData{
			Day:             dayStr,
			Date:            dateStr,
			Month:           monthStr,
			Time:            timeStr,
			EventName:       event.Name,
			Venue:           event.VenueName,
			VenueAddress:    event.VenueAddress,
			Location:        b.City,
			BookingID:       b.BookingID,
			TicketCount:     ticketCount,
			GateOpeningTime: event.Time,
			UserPhone:       b.UserPhone,
			Offer:           b.CouponCode,
			EventImageURL:   eventImage,
		}

		go func() {
			err := config.SendBookingConfirmation(b.UserEmail, "events", eventData)
			if err != nil {
				fmt.Printf("❌ Failed to send event confirmation email to %s: %v\n", b.UserEmail, err)
			} else {
				fmt.Printf("✅ Event confirmation email sent successfully to %s\n", b.UserEmail)
			}
		}()

		return nil

	case "pass":
		return nil

	default:
		return fmt.Errorf("invalid category: %s", category)
	}
}
