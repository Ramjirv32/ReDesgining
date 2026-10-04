package booking

import (
	"fmt"
	"strings"
	"time"

	"ticpin-backend/config"
	"ticpin-backend/models"
	whatsapp "ticpin-backend/services/whatsapp"
)

type ReminderResult struct {
	BookingID string
	Success   bool
	Error     error
}

// SendBookingReminder is the single entry point for sending a reminder to a specific booking.
// It handles all three categories: Event, Play, and Dining with per-channel tracking and rich schedule derivation.
func SendBookingReminder(bookingID string, category string, force bool) (*ReminderResult, error) {
	loc, err := time.LoadLocation("Asia/Kolkata")
	if err != nil {
		loc = time.Local
	}

	var remindable models.Remindable
	var model interface{}
	var eventName, venueName, eventDate, eventTime, timeDisplay, mediaURL string

	defaultMediaURL := "https://res.cloudinary.com/dk4oxsddy/image/upload/v1787851890/ticpin/media/lkxyk2ww9tubqqstiqpn.jpg"

	// 1. Resolve booking and rich details based on category
	switch category {
	case "event":
		var b models.Booking
		if err := config.DB.Where("id = ? OR booking_id = ?", bookingID, bookingID).First(&b).Error; err != nil {
			return nil, fmt.Errorf("event booking not found: %w", err)
		}
		remindable = &b
		model = &b

		eventName = b.EventName
		venueName = "Venue"
		eventDate = b.BookedAt.In(loc).Format("02 January 2006")
		eventTime = "TBD"
		timeDisplay = "TBD"
		mediaURL = defaultMediaURL

		if b.EventID != "" {
			var ev models.Event
			if err := config.DB.Preload("Guide").Where("id = ?", b.EventID).First(&ev).Error; err == nil {
				if ev.Name != "" {
					eventName = ev.Name
				}
				if ev.VenueName != "" {
					venueName = ev.VenueName
				} else if ev.City != "" {
					venueName = ev.City
				}
				eventDate = ev.Date.In(loc).Format("02 January 2006")
				formattedTime := whatsapp.Format12HourTime(ev.Time)
				if formattedTime == "" {
					formattedTime = "TBD"
				}
				eventTime = formattedTime
				_, _, _, gateOpenStr := calculateEventSchedule(&ev, loc)
				if gateOpenStr != "" && gateOpenStr != formattedTime {
					timeDisplay = fmt.Sprintf("%s (Gates open at %s)", formattedTime, gateOpenStr)
				} else {
					timeDisplay = formattedTime
				}
				if ev.LandscapeImageURL != "" {
					mediaURL = ev.LandscapeImageURL
				} else if ev.PortraitImageURL != "" {
					mediaURL = ev.PortraitImageURL
				}
			}
		}

	case "play":
		var b models.PlayBooking
		if err := config.DB.Where("id = ? OR booking_id = ?", bookingID, bookingID).First(&b).Error; err != nil {
			return nil, fmt.Errorf("play booking not found: %w", err)
		}
		remindable = &b
		model = &b

		eventName = b.VenueName
		venueName = b.VenueName
		eventDate = b.Date
		if parsedDate, err := time.Parse("2006-01-02", b.Date); err == nil {
			eventDate = parsedDate.In(loc).Format("02 January 2006")
		}
		formattedSlot := whatsapp.Format12HourTime(b.Slot)
		if formattedSlot == "" {
			formattedSlot = b.Slot
		}
		eventTime = formattedSlot
		timeDisplay = formattedSlot
		mediaURL = defaultMediaURL

	case "dining":
		var b models.DiningBooking
		if err := config.DB.Where("id = ? OR booking_id = ?", bookingID, bookingID).First(&b).Error; err != nil {
			return nil, fmt.Errorf("dining booking not found: %w", err)
		}
		remindable = &b
		model = &b

		eventName = b.VenueName
		venueName = b.VenueName
		eventDate = b.Date
		if parsedDate, err := time.Parse("2006-01-02", b.Date); err == nil {
			eventDate = parsedDate.In(loc).Format("02 January 2006")
		}
		formattedTimeSlot := whatsapp.Format12HourTime(b.TimeSlot)
		if formattedTimeSlot == "" {
			formattedTimeSlot = b.TimeSlot
		}
		eventTime = formattedTimeSlot
		timeDisplay = formattedTimeSlot
		mediaURL = defaultMediaURL

	default:
		return nil, fmt.Errorf("unsupported category: %s", category)
	}

	// 2. Idempotency check for automatic sends
	if !force && remindable.GetIsReminderSent() {
		return &ReminderResult{BookingID: bookingID, Success: true}, nil
	}

	// 3. Prepare Notification Content
	title := fmt.Sprintf("REMINDER: %s is coming up! 🎪", eventName)
	description := fmt.Sprintf("Hello %s, this is a reminder for your booking %s for %s at %s (%s, %s). We look forward to seeing you!",
		remindable.GetUserName(), remindable.GetBookingID(), eventName, venueName, eventDate, timeDisplay)

	attemptedAt := time.Now()
	var waErr, emailErr error

	// 4. Per-channel dispatch: WhatsApp
	if force || remindable.GetReminderWhatsappSentAt() == nil {
		waErr = whatsapp.SendEventReminderWhatsApp(remindable.GetUserPhone(), eventName, eventDate, eventTime, venueName, remindable.GetBookingID(), description, mediaURL)
		if waErr == nil {
			nowWa := time.Now()
			remindable.SetChannelSent("whatsapp", &nowWa)
		}
	}

	// 5. Per-channel dispatch: Email
	if force || remindable.GetReminderEmailSentAt() == nil {
		emailErr = config.SendNotificationEmail(remindable.GetUserEmail(), title, description, mediaURL)
		if emailErr == nil {
			nowEmail := time.Now()
			remindable.SetChannelSent("email", &nowEmail)
		}
	}

	// 6. Update Status and Error tracking in DB
	waSent := remindable.GetReminderWhatsappSentAt() != nil
	emailSent := remindable.GetReminderEmailSentAt() != nil
	success := (waSent || emailSent)
	now := time.Now()

	failureReasons := make([]string, 0)
	if !waSent && waErr != nil {
		failureReasons = append(failureReasons, fmt.Sprintf("whatsapp: %v", waErr))
	}
	if !emailSent && emailErr != nil {
		failureReasons = append(failureReasons, fmt.Sprintf("email: %v", emailErr))
	}
	failureReason := strings.Join(failureReasons, "; ")

	status := "NOT DONE"
	if success {
		status = "DONE"
	} else if len(failureReasons) > 0 {
		status = "FAILED"
	}

	remindable.SetReminderStatus(success, status, func() *time.Time {
		if success {
			return &now
		}
		return nil
	}())
	remindable.SetReminderAttempt(&attemptedAt, failureReason)

	if err := config.DB.Save(model).Error; err != nil {
		return nil, fmt.Errorf("failed to update reminder status in DB: %w", err)
	}

	return &ReminderResult{
		BookingID: bookingID,
		Success:   success,
		Error: func() error {
			if failureReason == "" {
				return nil
			}
			return fmt.Errorf("%s", failureReason)
		}(),
	}, nil
}

