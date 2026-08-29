package attendes

import (
	"context"
	"crypto/md5"
	"encoding/json"
	"fmt"
	"math"
	"strings"
	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"ticpin-backend/services/bookingstatus"
	"ticpin-backend/services/organizer/gatecontrol"
	"ticpin-backend/services/organizer/myevents"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

// ─────────────────────────────────────────────────────────────────────────────
// Response Types
// ─────────────────────────────────────────────────────────────────────────────

type AttendeeLog struct {
	ID              uint      `json:"id"`
	BookingID       string    `json:"booking_id"`
	UserName        string    `json:"user_name"`
	UserEmail       string    `json:"user_email"`
	BookingCategory string    `json:"booking_category"`
	TicketCount     int       `json:"ticket_count"`
	GateEntered     string    `json:"gate_entered"`
	VerifiedBy      string    `json:"verified_by"`
	Status          string    `json:"status"` // "Checked-in" or "Checked-out"
	BookedAt        time.Time `json:"booked_at"`
	CheckInTimeStr  string    `json:"check_in_time_str"`
	CheckOutTimeStr string    `json:"check_out_time_str"`
}

type UnverifiedBooking struct {
	BookingID       string `json:"booking_id"`
	UserName        string `json:"user_name"`
	UserEmail       string `json:"user_email"`
	BookingCategory string `json:"booking_category"`
	TicketCount     int    `json:"ticket_count"`
	Status          string `json:"status"`
}

type AttendeesResponse struct {
	TotalCheckedIn int64               `json:"totalCheckedIn"`
	MainGateCount  int64               `json:"mainGateCount"`
	Gate2Count     int64               `json:"gate2Count"`
	VipGateCount   int64               `json:"vipGateCount"`
	TotalRecords   int64               `json:"totalRecords"`
	TotalPages     int                 `json:"totalPages"`
	Page           int                 `json:"page"`
	Limit          int                 `json:"limit"`
	CheckedIn      []AttendeeLog       `json:"checkedIn"`
	Unverified     []UnverifiedBooking `json:"unverified"`
}

// ─────────────────────────────────────────────────────────────────────────────
// Cache Helpers
// ─────────────────────────────────────────────────────────────────────────────

const attendeesCacheTTL = 10 * time.Second

func attendeesCacheKey(organizerID, eventID, query, category, gate, verifier, datePeriod, fromDate, toDate, timePeriod string, startMin, endMin, page, limit int) string {
	raw := fmt.Sprintf("%s|%s|%s|%s|%s|%s|%s|%s|%s|%s|%d|%d|%d|%d",
		organizerID, eventID, query, category, gate, verifier, datePeriod, fromDate, toDate, timePeriod, startMin, endMin, page, limit)
	hash := md5.Sum([]byte(raw))
	return fmt.Sprintf("org:%s:event:%s:attendees:%x", organizerID, eventID, hash[:6])
}

func redisGet(key string) ([]byte, bool) {
	rc := cache.GetRedisClient()
	if rc == nil {
		return nil, false
	}
	ctx, cancel := context.WithTimeout(context.Background(), 500*time.Millisecond)
	defer cancel()
	val, err := rc.Get(ctx, key).Bytes()
	if err != nil {
		return nil, false
	}
	return val, true
}

func redisSet(key string, data interface{}, ttl time.Duration) {
	rc := cache.GetRedisClient()
	if rc == nil {
		return
	}
	b, err := json.Marshal(data)
	if err != nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 500*time.Millisecond)
	defer cancel()
	rc.Set(ctx, key, b, ttl)
}

func InvalidateAttendeesCache(organizerID, eventID string) {
	// Invalidate attendees list cache
	cache.GlobalCache.DeleteByPrefix(fmt.Sprintf("org:%s:event:%s:attendees:", organizerID, eventID))
	// Invalidate gatecontrol logs cache
	cache.GlobalCache.DeleteByPrefix(fmt.Sprintf("org:%s:event:%s:gatecontrol:", organizerID, eventID))
	// Invalidate organizer overview dashboard cache
	cache.GlobalCache.DeleteByPrefix(fmt.Sprintf("organizer_overview:dashboard:%s:%s", organizerID, eventID))
	// Invalidate myevents bookings cache
	myevents.InvalidateEventBookings(organizerID, eventID)
	// Invalidate gatecontrol logs Redis cache
	gatecontrol.InvalidateGateCache(organizerID, eventID)
}

func InvalidateOrganizerEventCaches(organizerID, eventID string) {
	InvalidateAttendeesCache(organizerID, eventID)
	myevents.InvalidateMyEvents(organizerID)
}

// ─────────────────────────────────────────────────────────────────────────────
// Service Logic
// ─────────────────────────────────────────────────────────────────────────────

func GetAttendeesList(organizerID, eventID, query, category, gate, verifier, datePeriod, fromDate, toDate, timePeriod string, startMin, endMin, page, limit int) (*AttendeesResponse, error) {
	if page < 1 {
		page = 1
	}
	if limit < 1 || limit > 500 {
		limit = 100
	}

	cacheKey := attendeesCacheKey(organizerID, eventID, query, category, gate, verifier, datePeriod, fromDate, toDate, timePeriod, startMin, endMin, page, limit)

	if cached, ok := redisGet(cacheKey); ok {
		var resp AttendeesResponse
		if err := json.Unmarshal(cached, &resp); err == nil {
			return &resp, nil
		}
	}

	location, _ := time.LoadLocation("Asia/Kolkata")
	now := time.Now().In(location)
	applyFilters := func(tx *gorm.DB) *gorm.DB {
		if query != "" {
			tx = tx.Where("verified_bookings.user_name ILIKE ? OR bookings.user_email ILIKE ? OR verified_bookings.booking_id ILIKE ?",
				"%"+query+"%", "%"+query+"%", "%"+query+"%")
		}

		catUpper := strings.ToUpper(strings.TrimSpace(category))
		if category != "" && catUpper != "ALL" && catUpper != "ALL CATEGORIES" && catUpper != "ALL CATEGORY" {
			tx = tx.Where("EXISTS (SELECT 1 FROM booking_tickets bt WHERE bt.booking_id = bookings.id AND bt.category = ?)", category)
		}

		gateUpper := strings.ToUpper(strings.TrimSpace(gate))
		if gate != "" && gateUpper != "ALL" && gateUpper != "ALL GATES" && gateUpper != "ALL GATE" {
			tx = tx.Where("verified_bookings.gate = ?", gate)
		}

		verUpper := strings.ToUpper(strings.TrimSpace(verifier))
		if verifier != "" && verUpper != "ALL" && verUpper != "ALL VERIFIERS" && verUpper != "ALL VERIFIER" {
			tx = tx.Where("verified_bookings.verified_by = ?", verifier)
		}

		if datePeriod != "" && datePeriod != "All" && datePeriod != "All Time" {
			switch datePeriod {
			case "Today":
				startOfToday := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
				tx = tx.Where("verified_bookings.verified_at >= ?", startOfToday)
			case "Yesterday":
				yesterday := now.AddDate(0, 0, -1)
				start := time.Date(yesterday.Year(), yesterday.Month(), yesterday.Day(), 0, 0, 0, 0, now.Location())
				end := time.Date(yesterday.Year(), yesterday.Month(), yesterday.Day(), 23, 59, 59, 999999999, now.Location())
				tx = tx.Where("verified_bookings.verified_at >= ? AND verified_bookings.verified_at <= ?", start, end)
			case "Last Week":
				startOfLastWeek := now.AddDate(0, 0, -7)
				tx = tx.Where("verified_bookings.verified_at >= ?", startOfLastWeek)
			case "Custom Range":
				if fromDate != "" && toDate != "" {
					tFrom, errFrom := time.Parse("2006-01-02", fromDate)
					tTo, errTo := time.Parse("2006-01-02", toDate)
					if errFrom == nil && errTo == nil {
						end := time.Date(tTo.Year(), tTo.Month(), tTo.Day(), 23, 59, 59, 999999999, tTo.Location())
						tx = tx.Where("verified_bookings.verified_at >= ? AND verified_bookings.verified_at <= ?", tFrom, end)
					}
				}
			}
		}

		if timePeriod != "" && timePeriod != "Full Day" {
			if timePeriod == "AM" || timePeriod == "AM (Before 12 PM)" {
				tx = tx.Where("EXTRACT(HOUR FROM verified_bookings.verified_at) < 12")
			} else if timePeriod == "PM" || timePeriod == "PM (After 12 PM)" {
				tx = tx.Where("EXTRACT(HOUR FROM verified_bookings.verified_at) >= 12")
			} else if timePeriod == "Custom" || timePeriod == "Custom Time Range" {
				tx = tx.Where("(EXTRACT(HOUR FROM verified_bookings.verified_at) * 60 + EXTRACT(MINUTE FROM verified_bookings.verified_at)) BETWEEN ? AND ?", startMin, endMin)
			}
		}

		return tx
	}

	logsQuery := applyFilters(
		config.DB.Session(&gorm.Session{SkipHooks: true}).Table("verified_bookings").
			Select("verified_bookings.id, verified_bookings.booking_id, verified_bookings.user_name, bookings.user_email, "+
				"COALESCE((SELECT bt.category FROM booking_tickets bt WHERE bt.booking_id = bookings.id LIMIT 1), 'General Admission') AS booking_category, "+
				"COALESCE((SELECT SUM(bt.quantity) FROM booking_tickets bt WHERE bt.booking_id = bookings.id), 1) AS ticket_count, "+
				"verified_bookings.gate AS gate_entered, verified_bookings.verified_by, verified_bookings.status, verified_bookings.verified_at AS booked_at, "+
				"verified_bookings.check_in_time_str, verified_bookings.check_out_time_str").
			Joins("JOIN bookings ON bookings.booking_id = verified_bookings.booking_id").
			Where("verified_bookings.event_id = ? AND verified_bookings.organizer_id = ?", eventID, organizerID),
	)

	var totalRecords int64
	countQuery := applyFilters(
		config.DB.Session(&gorm.Session{SkipHooks: true}).Table("verified_bookings").
			Joins("JOIN bookings ON bookings.booking_id = verified_bookings.booking_id").
			Where("verified_bookings.event_id = ? AND verified_bookings.organizer_id = ?", eventID, organizerID),
	)
	if err := countQuery.Session(&gorm.Session{}).Count(&totalRecords).Error; err != nil {
		return nil, err
	}

	var checkedInLogs []AttendeeLog
	offset := (page - 1) * limit
	if err := logsQuery.Order("verified_bookings.verified_at DESC").
		Limit(limit).
		Offset(offset).
		Scan(&checkedInLogs).Error; err != nil {
		return nil, err
	}

	var mainGateCount, gate2Count, vipGateCount int64
	applyFilters(
		config.DB.Session(&gorm.Session{SkipHooks: true}).Table("verified_bookings").
			Joins("JOIN bookings ON bookings.booking_id = verified_bookings.booking_id").
			Where("verified_bookings.event_id = ? AND verified_bookings.organizer_id = ?", eventID, organizerID),
	).Where("verified_bookings.gate IN ('Main Gate', 'Gate 1')").Count(&mainGateCount)
	applyFilters(
		config.DB.Session(&gorm.Session{SkipHooks: true}).Table("verified_bookings").
			Joins("JOIN bookings ON bookings.booking_id = verified_bookings.booking_id").
			Where("verified_bookings.event_id = ? AND verified_bookings.organizer_id = ?", eventID, organizerID),
	).Where("verified_bookings.gate = 'Gate 2'").Count(&gate2Count)
	applyFilters(
		config.DB.Session(&gorm.Session{SkipHooks: true}).Table("verified_bookings").
			Joins("JOIN bookings ON bookings.booking_id = verified_bookings.booking_id").
			Where("verified_bookings.event_id = ? AND verified_bookings.organizer_id = ?", eventID, organizerID),
	).Where("verified_bookings.gate = 'VIP Gate'").Count(&vipGateCount)

	totalCheckedIn := mainGateCount + gate2Count + vipGateCount

	var unverifiedList []UnverifiedBooking
	config.DB.Session(&gorm.Session{SkipHooks: true}).Table("bookings").
		Select("bookings.booking_id, bookings.user_name, bookings.user_email, "+
			"COALESCE((SELECT bt.category FROM booking_tickets bt WHERE bt.booking_id = bookings.id LIMIT 1), 'General Admission') AS booking_category, "+
			"COALESCE((SELECT SUM(bt.quantity) FROM booking_tickets bt WHERE bt.booking_id = bookings.id), 1) AS ticket_count, "+
			"bookings.status").
		Where("bookings.event_id = ? AND bookings.organizer_id = ? AND bookings.status IN ?", eventID, organizerID, bookingstatus.PendingVerificationStatuses()).
		Where("NOT EXISTS (SELECT 1 FROM verified_bookings vb WHERE vb.booking_id = bookings.booking_id AND vb.status = 'checked_in')").
		Limit(100).
		Scan(&unverifiedList)

	totalPages := int(math.Ceil(float64(totalRecords) / float64(limit)))
	if totalPages == 0 {
		totalPages = 1
	}

	resp := &AttendeesResponse{
		TotalCheckedIn: totalCheckedIn,
		MainGateCount:  mainGateCount,
		Gate2Count:     gate2Count,
		VipGateCount:   vipGateCount,
		TotalRecords:   totalRecords,
		TotalPages:     totalPages,
		Page:           page,
		Limit:          limit,
		CheckedIn:      checkedInLogs,
		Unverified:     unverifiedList,
	}

	redisSet(cacheKey, resp, attendeesCacheTTL)

	return resp, nil
}

func VerifyAttendee(organizerID, bookingID, gateName, verifiedBy string) error {
	var booking models.Booking
	if err := config.DB.Session(&gorm.Session{SkipHooks: true}).
		Where("booking_id = ? AND organizer_id = ?", bookingID, organizerID).
		First(&booking).Error; err != nil {
		return fmt.Errorf("booking not found")
	}

	if booking.Status == "checked_in" {
		return fmt.Errorf("ticket is already checked-in")
	}
	if booking.Status == "checked_out" {
		return fmt.Errorf("ticket has already been checked out and cannot be used again")
	}
	if booking.Status == "cancelled" || booking.Status == "refunded" {
		return fmt.Errorf("cannot check-in: booking is cancelled or refunded")
	}

	booking.Status = "checked_in"
	if err := config.DB.Save(&booking).Error; err != nil {
		return err
	}

	var org models.Organizer
	_ = config.DB.Where("id = ?", organizerID).First(&org)

	location, _ := time.LoadLocation("Asia/Kolkata")
	now := time.Now().In(location)
	formattedTime := now.Format("03:04 PM")
	formattedDay := now.Format("Mon, Jan _2, 2006")

	var verifiedLog models.VerifiedBooking
	errLog := config.DB.Where("booking_id = ?", booking.BookingID).First(&verifiedLog).Error
	if errLog == nil {
		verifiedLog.Status = "checked_in"
		verifiedLog.CheckInTime = &now
		verifiedLog.CheckInTimeStr = formattedTime
		verifiedLog.VerifiedAt = now
		verifiedLog.VerifiedBy = verifiedBy
		verifiedLog.Gate = gateName
		verifiedLog.Day = formattedDay
		config.DB.Save(&verifiedLog)
	} else {
		verifiedLog = models.VerifiedBooking{
			BookingID:      booking.BookingID,
			EventID:        booking.EventID,
			EventName:      booking.EventName,
			OrganizerID:    booking.OrganizerID,
			OrganizerName:  org.Name,
			UserName:       booking.UserName,
			UserPhone:      booking.UserPhone,
			VerifiedBy:     verifiedBy,
			VerifiedAt:     now,
			Status:         "checked_in",
			CheckInTime:    &now,
			CheckInTimeStr: formattedTime,
			Gate:           gateName,
			Day:            formattedDay,
		}
		config.DB.Create(&verifiedLog)
	}

	// Create a GateControlLog entry for manual check-in from dashboard
	gateLogEntry := models.GateControlLog{
		ID:                 uuid.New().String(),
		OrganizerID:        organizerID,
		EventID:            booking.EventID,
		EventName:          booking.EventName,
		BookingID:          booking.BookingID,
		UserName:           booking.UserName,
		UserPhone:          booking.UserPhone,
		VerifierPhone:      verifiedBy,
		VerifierName:       verifiedBy,
		GateName:           gateName,
		Status:             "Verified",
		VerificationDetail: "Manual Verification",
		ScannedAt:          now,
	}
	if err := config.DB.Create(&gateLogEntry).Error; err != nil {
		fmt.Printf("Error creating gate control log on manual verify: %v\n", err)
	}

	InvalidateAttendeesCache(organizerID, booking.EventID)
	return nil
}
