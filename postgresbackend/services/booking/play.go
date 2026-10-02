package booking

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

func parseTimeMins(s string) (int, error) {
	s = strings.TrimSpace(s)

	t, err := time.Parse("03:04 PM", s)
	if err != nil {
		t, err = time.Parse("3:04 PM", s)
		if err != nil {
			t, err = time.Parse("15:04", s)
			if err != nil {
				return 0, fmt.Errorf("cannot parse time %q", s)
			}
		}
	}
	return t.Hour()*60 + t.Minute(), nil
}

func formatTimeMins(mins int) string {
	h := mins / 60
	m := mins % 60
	period := "AM"
	if h >= 12 {
		period = "PM"
	}
	dh := h % 12
	if dh == 0 {
		dh = 12
	}
	return fmt.Sprintf("%02d:%02d %s", dh, m, period)
}

const slotMin = 30

func venueHours(play *models.Play) (open, close int) {
	const fallbackOpen = 6 * 60
	const fallbackClose = 22 * 60

	if len(play.PricingPlans) > 0 {
		earliestStart := 24 * 60
		latestEnd := 0

		for _, plan := range play.PricingPlans {
			s, err1 := parseTimeMins(plan.StartTime)
			e, err2 := parseTimeMins(plan.EndTime)
			if err1 == nil && err2 == nil {
				if s < earliestStart {
					earliestStart = s
				}
				if e > latestEnd {
					latestEnd = e
				}
			}
		}

		if earliestStart < latestEnd {
			return earliestStart, latestEnd
		}
	}

	parts := strings.SplitN(play.Time, " - ", 2)
	if len(parts) == 2 {
		openT := strings.TrimSpace(parts[0])
		closeT := strings.TrimSpace(parts[1])
		s, err1 := parseTimeMins(openT)
		e, err2 := parseTimeMins(closeT)
		if err1 == nil && err2 == nil && e > s {
			return s, e
		}
	}

	return fallbackOpen, fallbackClose
}

func venueHoursForDate(play *models.Play, date string) (open, close int) {
	if play.PricingFormat == "custom" {
		if parsedDate, err := time.Parse("2006-01-02", date); err == nil {
			dayName := parsedDate.Weekday().String()
			for _, ca := range play.CustomAvailabilities {
				matchesDay := strings.EqualFold(strings.TrimSpace(ca.Day), dayName)
				matchesDate := strings.TrimSpace(ca.Date) != "" && strings.TrimSpace(ca.Date) == date
				if !matchesDay && !matchesDate {
					continue
				}
				openRaw := ca.OpeningTime
				closeRaw := ca.ClosingTime
				if strings.TrimSpace(ca.OpeningPeriod) != "" {
					openRaw = strings.TrimSpace(ca.OpeningTime) + " " + strings.TrimSpace(ca.OpeningPeriod)
				}
				if strings.TrimSpace(ca.ClosingPeriod) != "" {
					closeRaw = strings.TrimSpace(ca.ClosingTime) + " " + strings.TrimSpace(ca.ClosingPeriod)
				}
				s, err1 := parseTimeMins(openRaw)
				e, err2 := parseTimeMins(closeRaw)
				if err1 == nil && err2 == nil && e > s {
					return s, e
				}
			}
		}
	}

	if play.PricingFormat == "fixed" && len(play.PricingPlans) > 0 {
		p := play.PricingPlans[0]
		s, err1 := parseTimeMins(p.StartTime)
		e, err2 := parseTimeMins(p.EndTime)
		if err1 == nil && err2 == nil && e > s {
			return s, e
		}
	}

	return venueHours(play)
}

func slotCount(open, close int) int {
	return (close - open) / slotMin
}

func slotIndex(open, startMin int) int {
	if startMin < open {
		return -1
	}
	rem := startMin - open
	if rem%slotMin != 0 {
		return -1
	}
	return rem / slotMin
}

func generateSlots(open, close int) []string {
	var slots []string
	for cur := open; cur+slotMin <= close; cur += slotMin {
		slots = append(slots, formatTimeMins(cur)+" - "+formatTimeMins(cur+slotMin))
	}
	return slots
}

func findNextFromGrid(grid map[string][]bool, venueSlots []string, n, fromIdx, durationSlots int, courtName string) string {
	courtGrid := grid[courtName]
	for j := fromIdx; j+durationSlots <= n; j++ {
		free := true
		for k := 0; k < durationSlots; k++ {
			if courtGrid != nil && j+k < len(courtGrid) && courtGrid[j+k] {
				free = false
				break
			}
		}
		if free {
			return venueSlots[j]
		}
	}
	return ""
}

func slotLabelStartMin(label string) int {
	parts := strings.SplitN(label, " - ", 2)
	if len(parts) != 2 {
		return -1
	}
	m, err := parseTimeMins(parts[0])
	if err != nil {
		return -1
	}
	return m
}

func buildOccupiedGrid(
	db *gorm.DB,
	ctx context.Context,
	playID string,
	date string,
	open, close int,
	venueSlots []string,
	excludeLockKey string,
) (map[string][]bool, error) {
	var bookings []models.PlayBooking
	err := db.Where("play_id = ? AND date = ? AND status IN ?", playID, date, []string{"booked", "confirmed"}).Find(&bookings).Error
	if err != nil {
		return nil, err
	}

	n := slotCount(open, close)

	labelToIdx := make(map[string]int, len(venueSlots))
	for i, s := range venueSlots {
		labelToIdx[s] = i
	}

	grid := map[string][]bool{}

	// Process BOOKINGS
	for _, b := range bookings {
		startIdx, found := labelToIdx[b.Slot]
		if !found {
			sm := slotLabelStartMin(b.Slot)
			if sm < 0 {
				continue
			}
			startIdx = slotIndex(open, sm)
			if startIdx < 0 {
				continue
			}
		}

		dur := b.Duration
		if dur <= 0 {
			dur = 1
		}

		for _, ticket := range b.Tickets {
			courtName := ticket.Category
			if _, ok := grid[courtName]; !ok {
				grid[courtName] = make([]bool, n)
			}

			for i := 0; i < dur; i++ {
				idx := startIdx + i
				if idx < n {
					grid[courtName][idx] = true
				}
			}
		}
	}

	// Also check LOCKS table (pre-payment reservations)
	var locks []models.SlotLock
	lockQuery := db.Where("play_id = ? AND date = ? AND (booking_id IS NULL OR booking_id = '') AND expires_at > ?", playID, date, time.Now())
	if excludeLockKey != "" {
		lockQuery = lockQuery.Where("lock_key != ?", excludeLockKey)
	}
	err = lockQuery.Find(&locks).Error
	if err != nil {
		return nil, err
	}

	// Process LOCKS
	for _, lock := range locks {
		slot := lock.Slot
		courtName := lock.CourtName

		lockIdx, found := labelToIdx[slot]
		if !found {
			sm := slotLabelStartMin(slot)
			if sm < 0 {
				continue
			}
			lockIdx = slotIndex(open, sm)
			if lockIdx < 0 {
				continue
			}
		}

		if _, ok := grid[courtName]; !ok {
			grid[courtName] = make([]bool, n)
		}
		if lockIdx < n {
			grid[courtName][lockIdx] = true
		}
	}

	return grid, nil
}

func IsAvailable(
	ctx context.Context,
	playID string,
	date string,
	startSlotLabel string,
	durationSlots int,
	courtName string,
	lockKey string,
) (bool, error) {
	var play models.Play
	if err := config.DB.Where("id = ?", playID).First(&play).Error; err != nil {
		return false, fmt.Errorf("play not found: %w", err)
	}

	validCourt := false
	for _, court := range play.Courts {
		if court.Name == courtName {
			validCourt = true
			break
		}
	}
	if !validCourt {
		return false, fmt.Errorf("court %q does not exist in this venue", courtName)
	}

	open, close := venueHoursForDate(&play, date)
	venueSlots := generateSlots(open, close)
	n := slotCount(open, close)

	startMin := slotLabelStartMin(startSlotLabel)
	if startMin < 0 {
		return false, fmt.Errorf("invalid slot label %q", startSlotLabel)
	}
	si := slotIndex(open, startMin)
	if si < 0 || si+durationSlots > n {
		return false, fmt.Errorf("slot %q is outside venue operating hours", startSlotLabel)
	}

	grid, err := buildOccupiedGrid(config.DB, ctx, playID, date, open, close, venueSlots, lockKey)
	if err != nil {
		return false, err
	}

	courtGrid := grid[courtName]
	if courtGrid == nil {
		return true, nil
	}

	for i := 0; i < durationSlots; i++ {
		if si+i < len(courtGrid) && courtGrid[si+i] {
			return false, nil
		}
	}
	return true, nil
}

func GetPlayBookedSlots(playIDHex string, date string, excludeLockKey string) ([]string, error) {
	ctx := context.Background()
	var play models.Play
	if err := config.DB.Where("id = ?", playIDHex).First(&play).Error; err != nil {
		return nil, fmt.Errorf("play not found: %w", err)
	}
	open, close := venueHoursForDate(&play, date)
	venueSlots := generateSlots(open, close)

	grid, err := buildOccupiedGrid(config.DB, ctx, playIDHex, date, open, close, venueSlots, excludeLockKey)
	if err != nil {
		return nil, err
	}

	var result []string
	for courtName, slots := range grid {
		for i, taken := range slots {
			if taken && i < len(venueSlots) {
				result = append(result, venueSlots[i]+"|"+courtName)
			}
		}
	}
	return result, nil
}

func FindNextAvailable(
	ctx context.Context,
	playID string,
	date string,
	requestedStartLabel string,
	durationSlots int,
	courtName string,
	lockKey string,
) (string, error) {
	var play models.Play
	if err := config.DB.Where("id = ?", playID).First(&play).Error; err != nil {
		return "", fmt.Errorf("play not found: %w", err)
	}

	validCourt := false
	for _, court := range play.Courts {
		if court.Name == courtName {
			validCourt = true
			break
		}
	}
	if !validCourt {
		return "", fmt.Errorf("court %q does not exist in this venue", courtName)
	}

	open, close := venueHoursForDate(&play, date)
	venueSlots := generateSlots(open, close)
	n := slotCount(open, close)

	fromIdx := 0
	if requestedStartLabel != "" {
		sm := slotLabelStartMin(requestedStartLabel)
		if sm >= 0 {
			idx := slotIndex(open, sm)
			if idx > 0 {
				fromIdx = idx
			}
		}
	}

	grid, err := buildOccupiedGrid(config.DB, ctx, playID, date, open, close, venueSlots, lockKey)
	if err != nil {
		return "", err
	}
	courtGrid := grid[courtName]
	if courtGrid == nil {
		if fromIdx < n {
			return venueSlots[fromIdx], nil
		}
		return "", nil
	}

	for j := fromIdx; j+durationSlots <= n; j++ {
		free := true
		for k := 0; k < durationSlots; k++ {
			if j+k < len(courtGrid) && courtGrid[j+k] {
				free = false
				break
			}
		}
		if free {
			return venueSlots[j], nil
		}
	}
	return "", nil
}

func CreatePlay(b *models.PlayBooking) error {
	if b.UserEmail == "" {
		return errors.New("user email is required")
	}
	if b.PlayID == "" {
		return errors.New("play area id is required")
	}
	if b.Date == "" || b.Slot == "" {
		return errors.New("date and slot are required")
	}
	if len(b.Tickets) == 0 {
		return errors.New("at least one court/ticket is required")
	}

	todayStr := time.Now().In(istLoc).Format("2006-01-02")
	if b.Date < todayStr {
		return fmt.Errorf("cannot book a slot in the past (date: %s)", b.Date)
	}

	duration := b.Duration
	if duration <= 0 {
		duration = 1
	}

	const maxDuration = 16
	if duration > maxDuration {
		return fmt.Errorf("duration cannot exceed %d slots (%d hours)", maxDuration, maxDuration/2)
	}
	b.Duration = duration

	var play models.Play
	if err := config.DB.Where("id = ?", b.PlayID).First(&play).Error; err != nil {
		return fmt.Errorf("play not found: %w", err)
	}

	b.OrganizerID = play.OrganizerID

	open, close := venueHoursForDate(&play, b.Date)
	venueSlots := generateSlots(open, close)
	n := slotCount(open, close)

	startMin := slotLabelStartMin(b.Slot)
	if startMin < 0 {
		return fmt.Errorf("invalid slot format %q", b.Slot)
	}
	si := slotIndex(open, startMin)
	if si < 0 || si+duration > n {
		return fmt.Errorf(
			"slot %q is outside this venue's operating hours (%s – %s)",
			b.Slot, formatTimeMins(open), formatTimeMins(close),
		)
	}

	ctx := context.Background()

	return config.DB.Transaction(func(tx *gorm.DB) error {
		// Acquire exclusive advisory lock for the slot to prevent concurrency race conditions
		for _, ticket := range b.Tickets {
			lockKeyStr := fmt.Sprintf("slot_lock:%s:%s:%s:%s:%s", "play", b.PlayID, ticket.Category, b.Date, b.Slot)
			if err := tx.Exec("SELECT pg_advisory_xact_lock(hashtext(?))", lockKeyStr).Error; err != nil {
				return err
			}
		}

		grid, err := buildOccupiedGrid(tx, ctx, b.PlayID, b.Date, open, close, venueSlots, b.LockKey)
		if err != nil {
			return err
		}

		validCourts := make(map[string]bool)
		for _, court := range play.Courts {
			validCourts[court.Name] = true
		}

		for _, ticket := range b.Tickets {
			if !validCourts[ticket.Category] {
				return fmt.Errorf("court %q does not exist in this venue", ticket.Category)
			}
		}

		for _, ticket := range b.Tickets {
			courtGrid := grid[ticket.Category]
			if courtGrid == nil {
				courtGrid = make([]bool, n)
			}
			for i := 0; i < duration; i++ {
				idx := si + i
				if idx < n && courtGrid[idx] {
					nextLabel := findNextFromGrid(grid, venueSlots, n, si+1, duration, ticket.Category)
					msg := fmt.Sprintf(
						"court %q is already booked during %s",
						ticket.Category, b.Slot,
					)
					if nextLabel != "" {
						msg += fmt.Sprintf(". Next available slot: %s", nextLabel)
					}
					return errors.New(msg)
				}
			}
		}

		b.ID = uuid.New().String()
		b.BookingID = generateBookingID()
		if b.Status == "" {
			b.Status = "pending"
		}
		b.BookedAt = time.Now()

		if b.LockKey != "" {
			res := tx.Model(&models.SlotLock{}).Where(
				"lock_key = ? AND play_id = ? AND type = ?",
				b.LockKey, b.PlayID, "play",
			).Updates(map[string]interface{}{"booking_id": b.ID})

			if res.Error != nil {
				return fmt.Errorf("could not convert locks to booking: %w", res.Error)
			}
			if res.RowsAffected == 0 {
				return errors.New("slot locks expired, please retry booking")
			}
		}

		err = tx.Create(b).Error
		if err != nil {
			return err
		}
		return nil
	})
}

func DeletePlayLocks(bookingID string) error {
	return config.DB.Where("booking_id = ?", bookingID).Delete(&models.SlotLock{}).Error
}
