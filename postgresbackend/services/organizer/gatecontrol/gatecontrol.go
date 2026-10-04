package gatecontrol

import (
	"crypto/md5"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"

	"golang.org/x/net/context"
	"gorm.io/gorm"
)

// ─────────────────────────────────────────────────────────────────────────────
// Response Types
// ─────────────────────────────────────────────────────────────────────────────

type GateLog struct {
	ID              string `json:"id"`
	Time            string `json:"time"`
	Subtext         string `json:"subtext"`
	User            string `json:"user"`
	UserID          string `json:"userId"`
	Event           string `json:"event"`
	Staff           string `json:"staff"`
	Gate            string `json:"gate"`
	Status          string `json:"status"`
	Detail          string `json:"detail"`
	ImageBg         string `json:"imageBg"`
	CheckInTimeStr  string `json:"check_in_time_str"`
	CheckOutTimeStr string `json:"check_out_time_str"`
	IsManual        bool   `json:"is_manual"`
}

type GateLogQueryResult struct {
	models.GateControlLog
	CheckInTimeStr  string
	CheckOutTimeStr string
	IsManual        bool
}

type FlowIssue struct {
	ID               string `json:"id"`
	User             string `json:"user"`
	Event            string `json:"event"`
	Reason           string `json:"reason"`
	AssignedVerifier string `json:"assignedVerifier"`
	Action           string `json:"action"`
	ImageBg          string `json:"imageBg"`
}

type GateControlResponse struct {
	TotalGates   int64       `json:"totalGates"`
	ActiveStaff  int64       `json:"activeStaff"`
	PeakVelocity string      `json:"peakVelocity"`
	TotalEntries int64       `json:"totalEntries"`
	IssuesCount  int64       `json:"issuesCount"`
	Logs         []GateLog   `json:"logs"`
	Issues       []FlowIssue `json:"issues"`
	TotalRecords int64       `json:"totalRecords"`
	TotalIssues  int64       `json:"totalIssues"`
}

// ─────────────────────────────────────────────────────────────────────────────
// Cache Helpers
// ─────────────────────────────────────────────────────────────────────────────

const gateCacheTTL = 10 * time.Second

func gateCacheKey(organizerID, eventID, query, gate, status string, page, limit int) string {
	raw := fmt.Sprintf("%s|%s|%s|%s|%s|%d|%d", organizerID, eventID, query, gate, status, page, limit)
	hash := md5.Sum([]byte(raw))
	return fmt.Sprintf("org:%s:event:%s:gatecontrol:%x", organizerID, eventID, hash[:6])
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

func InvalidateGateCache(organizerID, eventID string) {
	rc := cache.GetRedisClient()
	if rc == nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 500*time.Millisecond)
	defer cancel()
	pattern := fmt.Sprintf("org:%s:event:%s:gatecontrol:*", organizerID, eventID)
	var cursor uint64
	for {
		keys, nextCursor, err := rc.Scan(ctx, cursor, pattern, 50).Result()
		if err != nil {
			break
		}
		if len(keys) > 0 {
			rc.Del(ctx, keys...)
		}
		if nextCursor == 0 {
			break
		}
		cursor = nextCursor
	}
}

// ─────────────────────────────────────────────────────────────────────────────
// Core Service Logic
// ─────────────────────────────────────────────────────────────────────────────

// GetGateControlData fetches gate logs and flow issues, calculating stats.
func GetGateControlData(organizerID, eventID, query, gate, status string, page, limit int) (*GateControlResponse, error) {
	db := config.DB
	cacheKey := gateCacheKey(organizerID, eventID, query, gate, status, page, limit)

	if cached, ok := redisGet(cacheKey); ok {
		var response GateControlResponse
		if err := json.Unmarshal(cached, &response); err == nil {
			return &response, nil
		}
	}

	// Base query for logs
	baseQuery := db.Model(&models.GateControlLog{}).Where("gate_control_logs.organizer_id = ? AND gate_control_logs.event_id = ?", organizerID, eventID)

	// Apply filters for the logs
	if query != "" {
		likeQuery := "%" + query + "%"
		baseQuery = baseQuery.Where("(gate_control_logs.user_name ILIKE ? OR gate_control_logs.booking_id ILIKE ? OR gate_control_logs.gate_name ILIKE ?)", likeQuery, likeQuery, likeQuery)
	}
	gateUpper := strings.ToUpper(strings.TrimSpace(gate))
	if gate != "" && gateUpper != "ALL" && gateUpper != "ALL GATES" && gateUpper != "ALL GATE" {
		baseQuery = baseQuery.Where("gate_control_logs.gate_name = ?", gate)
	}
	statusUpper := strings.ToUpper(strings.TrimSpace(status))
	if status != "" && statusUpper != "ALL" && statusUpper != "ALL STATUSES" && statusUpper != "ALL STATUS" {
		if statusUpper == "CHECKED IN" || statusUpper == "CHECK-IN" || statusUpper == "CHECKIN" || statusUpper == "VERIFIED" {
			baseQuery = baseQuery.Where("gate_control_logs.status = ?", "Verified")
		} else if statusUpper == "CHECKED OUT" || statusUpper == "CHECK-OUT" || statusUpper == "CHECKOUT" {
			baseQuery = baseQuery.Where("gate_control_logs.status = ?", "Checked Out")
		} else {
			baseQuery = baseQuery.Where("gate_control_logs.status = ?", status)
		}
	}

	var totalRecords int64
	if err := baseQuery.Session(&gorm.Session{}).Count(&totalRecords).Error; err != nil {
		return nil, err
	}

	offset := (page - 1) * limit
	var logsDB []GateLogQueryResult
	if err := baseQuery.Select("gate_control_logs.*, verified_bookings.check_in_time_str, verified_bookings.check_out_time_str, EXISTS(SELECT 1 FROM manual_bookings WHERE manual_bookings.booking_id = gate_control_logs.booking_id) AS is_manual").
		Joins("LEFT JOIN verified_bookings ON verified_bookings.booking_id = gate_control_logs.booking_id").
		Order("gate_control_logs.scanned_at DESC").Offset(offset).Limit(limit).Scan(&logsDB).Error; err != nil {
		return nil, err
	}

	// Fetch all flow issues for this event (where status != "Verified")
	// For simplicity, we can fetch all issues or paginate them. Let's fetch all issues for the event.
	var issuesDB []models.GateControlLog
	if err := db.Model(&models.GateControlLog{}).
		Where("organizer_id = ? AND event_id = ? AND status != 'Verified'", organizerID, eventID).
		Order("scanned_at DESC").
		Find(&issuesDB).Error; err != nil {
		return nil, err
	}

	// Calculate overall stats across ALL logs (no filters applied) for the stats cards
	var totalEntries, issuesCount, totalGates, activeStaff int64
	db.Model(&models.GateControlLog{}).Where("organizer_id = ? AND event_id = ?", organizerID, eventID).Count(&totalEntries)
	db.Model(&models.GateControlLog{}).Where("organizer_id = ? AND event_id = ? AND status != 'Verified'", organizerID, eventID).Count(&issuesCount)
	db.Model(&models.GateControlLog{}).Where("organizer_id = ? AND event_id = ?", organizerID, eventID).Distinct("gate_name").Count(&totalGates)
	
	var assignmentStaffCount int64
	db.Model(&models.VerifierEventAssignment{}).Where("organizer_id = ? AND event_id = ? AND is_active = ?", organizerID, eventID, true).Count(&assignmentStaffCount)
	if assignmentStaffCount > 0 {
		activeStaff = assignmentStaffCount
	} else {
		db.Model(&models.Verifier{}).Where("organizer_id = ? AND event_id = ?", organizerID, eventID).Count(&activeStaff)
	}

	location, _ := time.LoadLocation("Asia/Kolkata")

	// Map DB logs to Response logs
	gateLogs := make([]GateLog, 0, len(logsDB))
	imageBgs := []string{"bg-[#a78bfa]", "bg-[#f472b6]", "bg-[#fb7185]", "bg-[#60a5fa]"}
	for i, l := range logsDB {
		scannedAt := l.ScannedAt.In(location)
		// Use predictable bg based on ID or index
		bg := imageBgs[i%len(imageBgs)]
		gateLogs = append(gateLogs, GateLog{
			ID:              l.ID,
			Time:            scannedAt.Format("03:04:05 PM"),
			Subtext:         scannedAt.Format("Jan 02, 2006"),
			User:            l.UserName,
			UserID:          l.BookingID,
			Event:           l.EventName,
			Staff:           l.VerifierName,
			Gate:            l.GateName,
			Status:          l.Status,
			Detail:          l.VerificationDetail,
			ImageBg:         bg,
			CheckInTimeStr:  l.CheckInTimeStr,
			CheckOutTimeStr: l.CheckOutTimeStr,
			IsManual:        l.IsManual,
		})
	}

	// Map DB issues to FlowIssues
	flowIssues := make([]FlowIssue, 0, len(issuesDB))
	for i, issue := range issuesDB {
		bg := imageBgs[i%len(imageBgs)]
		action := "Recheck"
		if issue.Status == "Blocked: Duplicate" || issue.Status == "Blocked: Canceled" {
			action = "Admin"
		}
		flowIssues = append(flowIssues, FlowIssue{
			ID:               issue.ID,
			User:             issue.UserName,
			Event:            issue.EventName,
			Reason:           issue.Status,
			AssignedVerifier: issue.VerifierName,
			Action:           action,
			ImageBg:          bg,
		})
	}

	// Calculate dynamic peak velocity: max scans in any 1-hour window
	type HourlyCount struct {
		Hour  time.Time
		Count int64
	}
	var hourlyCounts []HourlyCount
	db.Model(&models.GateControlLog{}).
		Select("date_trunc('hour', scanned_at) as hour, count(*) as count").
		Where("organizer_id = ? AND event_id = ?", organizerID, eventID).
		Group("date_trunc('hour', scanned_at)").
		Find(&hourlyCounts)

	var maxCount int64 = 0
	for _, hc := range hourlyCounts {
		if hc.Count > maxCount {
			maxCount = hc.Count
		}
	}
	peakVelocity := fmt.Sprintf("%d/hr", maxCount)

	response := GateControlResponse{
		TotalGates:   totalGates,
		ActiveStaff:  activeStaff,
		PeakVelocity: peakVelocity,
		TotalEntries: totalEntries,
		IssuesCount:  issuesCount,
		Logs:         gateLogs,
		Issues:       flowIssues,
		TotalRecords: totalRecords,
		TotalIssues:  int64(len(flowIssues)),
	}

	redisSet(cacheKey, response, gateCacheTTL)
	return &response, nil
}

// EditGateLog updates the gate name of an existing log.
func EditGateLog(organizerID, eventID, logID, newGate string) error {
	db := config.DB
	res := db.Model(&models.GateControlLog{}).
		Where("id = ? AND organizer_id = ? AND event_id = ?", logID, organizerID, eventID).
		Update("gate_name", newGate)

	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return gorm.ErrRecordNotFound
	}

	InvalidateGateCache(organizerID, eventID)
	return nil
}

// DeleteGateLog removes a log entry.
func DeleteGateLog(organizerID, eventID, logID string) error {
	db := config.DB
	res := db.Where("id = ? AND organizer_id = ? AND event_id = ?", logID, organizerID, eventID).
		Delete(&models.GateControlLog{})

	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return gorm.ErrRecordNotFound
	}

	InvalidateGateCache(organizerID, eventID)
	return nil
}
