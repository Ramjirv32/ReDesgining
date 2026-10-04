package booking

import (
	"strconv"
	"strings"
	"time"

	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/rs/zerolog/log"
)

// StartBookingReminderWorker launches background workers that check periodically
// for upcoming bookings across all categories (Event, Play, Dining) and dispatch reminders.
func StartBookingReminderWorker() {
	go func() {
		time.Sleep(5 * time.Second)
		log.Info().Msg("⏰ [Booking-Reminder] Starting automatic booking reminder workers...")

		// Initial run
		ProcessUpcomingReminders("event")
		ProcessUpcomingReminders("play")
		ProcessUpcomingReminders("dining")

		// Run every 1 minute to catch reminder trigger windows promptly
		ticker := time.NewTicker(1 * time.Minute)
		defer ticker.Stop()
		for range ticker.C {
			ProcessUpcomingReminders("event")
			ProcessUpcomingReminders("play")
			ProcessUpcomingReminders("dining")
		}
	}()
}

// ProcessUpcomingReminders finds active unreminded bookings for a category and dispatches reminders.
func ProcessUpcomingReminders(category string) {
	if config.DB == nil {
		return
	}

	loc, err := time.LoadLocation("Asia/Kolkata")
	if err != nil {
		loc = time.Local
	}

	now := time.Now().In(loc)
	var remindersSentCount int

	switch category {
	case "event":
		var bookings []models.Booking
		err = config.DB.Where("status IN ('booked', 'confirmed') AND (is_reminder_sent IS FALSE OR is_reminder_sent IS NULL)").Find(&bookings).Error
		if err != nil {
			log.Error().Err(err).Str("category", category).Msg("[Booking-Reminder] Failed to query bookings")
			return
		}

		eventMap := make(map[string]*models.Event)
		for _, b := range bookings {
			if b.EventID == "" {
				continue
			}
			event, exists := eventMap[b.EventID]
			if !exists {
				var fetched models.Event
				if err := config.DB.Preload("Guide").Where("id = ?", b.EventID).First(&fetched).Error; err != nil {
					continue
				}
				event = &fetched
				eventMap[b.EventID] = event
			}

			_, gateOpenAt, eventEndAt, _ := calculateEventSchedule(event, loc)

			// 1. Cutoff: if event has already ended, mark expired and skip
			if now.After(eventEndAt) || now.Equal(eventEndAt) {
				config.DB.Model(&models.Booking{}).Where("id = ?", b.ID).Updates(map[string]interface{}{
					"is_reminder_sent": true,
					"reminder_status":  "EXPIRED",
				})
				continue
			}

			// 2. Eligibility: 24 hours before gate opening, 1 hour before gate opening, or catch-up
			earliestTrigger := gateOpenAt.Add(-24*time.Hour - 30*time.Minute)
			if now.Before(earliestTrigger) {
				// Too early for reminder
				continue
			}

			// In window or catch-up period
			res, err := SendBookingReminder(b.ID, "event", false)
			if err == nil && res.Success {
				remindersSentCount++
			}
		}

	case "play":
		var bookings []models.PlayBooking
		err = config.DB.Where("status IN ('booked', 'confirmed') AND (is_reminder_sent IS FALSE OR is_reminder_sent IS NULL)").Find(&bookings).Error
		if err != nil {
			log.Error().Err(err).Str("category", category).Msg("[Booking-Reminder] Failed to query bookings")
			return
		}

		for _, b := range bookings {
			parsedDate := parseReminderDateTime(b.Date, b.Slot, loc)
			if parsedDate.IsZero() {
				continue
			}
			eventEndAt := parsedDate.Add(3 * time.Hour)
			if now.After(eventEndAt) || now.Equal(eventEndAt) {
				config.DB.Model(&models.PlayBooking{}).Where("id = ?", b.ID).Updates(map[string]interface{}{
					"is_reminder_sent": true,
					"reminder_status":  "EXPIRED",
				})
				continue
			}

			earliestTrigger := parsedDate.Add(-24*time.Hour - 30*time.Minute)
			if now.Before(earliestTrigger) {
				continue
			}

			res, err := SendBookingReminder(b.ID, "play", false)
			if err == nil && res.Success {
				remindersSentCount++
			}
		}

	case "dining":
		var bookings []models.DiningBooking
		err = config.DB.Where("status IN ('booked', 'confirmed') AND (is_reminder_sent IS FALSE OR is_reminder_sent IS NULL)").Find(&bookings).Error
		if err != nil {
			log.Error().Err(err).Str("category", category).Msg("[Booking-Reminder] Failed to query bookings")
			return
		}

		for _, b := range bookings {
			parsedDate := parseReminderDateTime(b.Date, b.TimeSlot, loc)
			if parsedDate.IsZero() {
				continue
			}
			eventEndAt := parsedDate.Add(3 * time.Hour)
			if now.After(eventEndAt) || now.Equal(eventEndAt) {
				config.DB.Model(&models.DiningBooking{}).Where("id = ?", b.ID).Updates(map[string]interface{}{
					"is_reminder_sent": true,
					"reminder_status":  "EXPIRED",
				})
				continue
			}

			earliestTrigger := parsedDate.Add(-24*time.Hour - 30*time.Minute)
			if now.Before(earliestTrigger) {
				continue
			}

			res, err := SendBookingReminder(b.ID, "dining", false)
			if err == nil && res.Success {
				remindersSentCount++
			}
		}
	}

	if remindersSentCount > 0 {
		log.Info().Str("category", category).Int("count", remindersSentCount).Msg("[Booking-Reminder] Dispatched reminders successfully")
	}
}

// calculateEventSchedule extracts the full schedule: start time, gate opening time, end time, and gate display string.
func calculateEventSchedule(event *models.Event, defaultLoc *time.Location) (eventStartAt, gateOpenAt, eventEndAt time.Time, gateOpenStr string) {
	loc := defaultLoc
	if tz := strings.TrimSpace(event.Timezone); tz != "" {
		if l, err := time.LoadLocation(tz); err == nil {
			loc = l
		}
	}

	eventStartAt = parseEventStart(event.Date, event.Time, loc)
	gateOpenAt = eventStartAt

	if event.Guide.GatesOpenBefore && event.Guide.GatesOpenBeforeValue > 0 {
		unit := strings.ToLower(strings.TrimSpace(event.Guide.GatesOpenBeforeUnit))
		var duration time.Duration
		switch {
		case strings.HasPrefix(unit, "day"):
			duration = time.Duration(event.Guide.GatesOpenBeforeValue) * 24 * time.Hour
		case strings.HasPrefix(unit, "hour"):
			duration = time.Duration(event.Guide.GatesOpenBeforeValue) * time.Hour
		case strings.HasPrefix(unit, "min"):
			duration = time.Duration(event.Guide.GatesOpenBeforeValue) * time.Minute
		default:
			duration = time.Duration(event.Guide.GatesOpenBeforeValue) * time.Minute
		}
		gateOpenAt = eventStartAt.Add(-duration)
		gateOpenStr = gateOpenAt.In(loc).Format("03:04 PM")
	} else {
		gateOpenStr = eventStartAt.In(loc).Format("03:04 PM")
	}

	if event.EventEndDate != nil && !event.EventEndDate.IsZero() {
		eventEndAt = event.EventEndDate.In(loc)
	} else if durStr := strings.TrimSpace(event.Duration); durStr != "" {
		dur := parseDurationString(durStr)
		if dur > 0 {
			eventEndAt = eventStartAt.Add(dur)
		} else {
			eventEndAt = eventStartAt.Add(4 * time.Hour)
		}
	} else {
		eventEndAt = eventStartAt.Add(4 * time.Hour)
	}

	return eventStartAt, gateOpenAt, eventEndAt, gateOpenStr
}

func parseDurationString(raw string) time.Duration {
	trimmed := strings.ToLower(strings.TrimSpace(raw))
	if trimmed == "" {
		return 0
	}
	if d, err := time.ParseDuration(trimmed); err == nil {
		return d
	}

	fields := strings.Fields(trimmed)
	if len(fields) >= 2 {
		val, err := strconv.ParseFloat(fields[0], 64)
		if err == nil {
			unit := fields[1]
			switch {
			case strings.HasPrefix(unit, "hour") || strings.HasPrefix(unit, "hr"):
				return time.Duration(val * float64(time.Hour))
			case strings.HasPrefix(unit, "min"):
				return time.Duration(val * float64(time.Minute))
			case strings.HasPrefix(unit, "day"):
				return time.Duration(val * 24 * float64(time.Hour))
			}
		}
	}
	return 0
}

func parseReminderDateTime(dateStr string, timeStr string, loc *time.Location) time.Time {
	trimmedDate := strings.TrimSpace(dateStr)
	trimmedTime := strings.TrimSpace(timeStr)
	if trimmedDate == "" {
		return time.Time{}
	}

	for _, layout := range []string{
		time.RFC3339,
		"2006-01-02T15:04:05Z07:00",
		"2006-01-02T15:04:05",
		"2006-01-02 15:04:05",
		"2006-01-02 15:04",
		"2006-01-02",
		"02 January 2006",
		"2 January 2006",
		"02 Jan 2006",
		"2 Jan 2006",
	} {
		if parsed, err := time.ParseInLocation(layout, trimmedDate, loc); err == nil {
			if trimmedTime == "" {
				return time.Date(parsed.Year(), parsed.Month(), parsed.Day(), 9, 0, 0, 0, loc)
			}
			if parsedTime, ok := parseReminderTime(trimmedTime, loc); ok {
				return time.Date(parsed.Year(), parsed.Month(), parsed.Day(), parsedTime.Hour(), parsedTime.Minute(), 0, 0, loc)
			}
			return time.Date(parsed.Year(), parsed.Month(), parsed.Day(), 9, 0, 0, 0, loc)
		}
	}

	if trimmedTime != "" {
		if parsedTime, ok := parseReminderTime(trimmedTime, loc); ok {
			baseDate := time.Now().In(loc)
			return time.Date(baseDate.Year(), baseDate.Month(), baseDate.Day(), parsedTime.Hour(), parsedTime.Minute(), 0, 0, loc)
		}
	}

	return time.Time{}
}

func parseReminderTime(raw string, loc *time.Location) (time.Time, bool) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return time.Time{}, false
	}

	trimmed = strings.TrimSuffix(trimmed, ".0")
	trimmed = strings.TrimSuffix(trimmed, " onwards")
	trimmed = strings.TrimSuffix(trimmed, " onwards")
	trimmed = strings.TrimSuffix(trimmed, " onwards")
	trimmed = strings.TrimSpace(trimmed)
	if trimmed == "" {
		return time.Time{}, false
	}

	if strings.Contains(trimmed, "T") {
		for _, layout := range []string{time.RFC3339, "2006-01-02T15:04:05", "2006-01-02T15:04"} {
			if parsed, err := time.ParseInLocation(layout, trimmed, loc); err == nil {
				return parsed, true
			}
		}
	}

	for _, layout := range []string{"3:04 PM", "03:04 PM", "3:04PM", "03:04PM", "15:04", "15:04:05", "3:04 AM", "03:04 AM", "3:04AM", "03:04AM"} {
		if parsed, err := time.ParseInLocation(layout, trimmed, loc); err == nil {
			return parsed, true
		}
	}

	if idx := strings.IndexAny(trimmed, "-–to"); idx > 0 {
		candidate := strings.TrimSpace(trimmed[:idx])
		if candidate != "" {
			for _, layout := range []string{"3:04 PM", "03:04 PM", "3:04PM", "03:04PM", "15:04", "15:04:05", "3:04 AM", "03:04 AM", "3:04AM", "03:04AM"} {
				if parsed, err := time.ParseInLocation(layout, candidate, loc); err == nil {
					return parsed, true
				}
			}
		}
	}

	return time.Time{}, false
}

func isReminderEligibleForDate(eventTime time.Time, _ *time.Time, loc *time.Location) bool {
	if eventTime.IsZero() {
		return false
	}

	now := time.Now().In(loc)
	// Reminders are eligible if event has not passed and is within the 24-hour window.
	// Confirmed bookings receive reminders regardless of whether new ticket sales are closed.
	if eventTime.Before(now.Add(-30*time.Minute)) || eventTime.After(now.Add(24*time.Hour+30*time.Minute)) {
		return false
	}
	return true
}

// parseEventStart combines event.Date with event.Time string to get the exact start timestamp.
func parseEventStart(eventDate time.Time, timeStr string, loc *time.Location) time.Time {
	dateLocal := eventDate.In(loc)
	y, m, d := dateLocal.Date()

	cleanedTime := strings.TrimSpace(timeStr)
	if cleanedTime == "" {
		return time.Date(y, m, d, 9, 0, 0, 0, loc)
	}

	if parsedTime, ok := parseReminderTime(cleanedTime, loc); ok {
		return time.Date(y, m, d, parsedTime.Hour(), parsedTime.Minute(), 0, 0, loc)
	}

	return time.Date(y, m, d, 9, 0, 0, 0, loc)
}

