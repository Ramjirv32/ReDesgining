package myevents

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
	bookingsvc "ticpin-backend/services/booking"
	"ticpin-backend/services/bookingstatus"
	"time"

	"gorm.io/gorm"
)

var istLoc = time.FixedZone("IST", 5*3600+1800)

// ─────────────────────────────────────────────────────────────────────────────
// Response Types
// ─────────────────────────────────────────────────────────────────────────────

type TicketTier struct {
	Name          string  `json:"name"`
	Price         float64 `json:"price"`
	Capacity      int     `json:"capacity"`
	Sold          int     `json:"sold"`
	Remaining     int     `json:"remaining"`
	SalesProgress float64 `json:"salesProgress"`
	Status        string  `json:"status"` // 'Sold Out' | 'Low Stock' | 'Available'
}

type OrganizedEvent struct {
	ID               string       `json:"id"`
	Name             string       `json:"name"`
	Category         string       `json:"category"`
	CatType          string       `json:"catType"`
	DateTime         string       `json:"dateTime"`
	Year             string       `json:"year"`
	Status           string       `json:"status"`
	Capacity         int          `json:"capacity"`
	Sold             int          `json:"sold"`
	Remaining        int          `json:"remaining"`
	TiersCount       int          `json:"tiersCount"`
	Revenue          float64      `json:"revenue"`
	TotalUserPaid    float64      `json:"totalUserPaid"`
	BaseTicketSales  float64      `json:"baseTicketSales"`
	TicpinBookingFee float64      `json:"ticpinBookingFee"`
	ImageBg          string       `json:"imageBg"`
	Tiers            []TicketTier `json:"tiers"`
}
type BookingItem struct {
	ID              string  `json:"id"`
	Name            string  `json:"name"`
	Email           string  `json:"email"`
	Tier            string  `json:"tier"`
	Qty             int     `json:"qty"`
	Amount          float64 `json:"amount"`
	Date            string  `json:"date"`
	DateIso         string  `json:"dateIso"`
	Time            string  `json:"time"`
	Status          string  `json:"status"` // 'Paid' | 'Pending' | 'Refunded' | 'Cancelled' | 'Expired'
	ImageBg         string  `json:"imageBg"`
	CancelReason    string  `json:"cancelReason,omitempty"`
	RefundAmount    float64 `json:"refundAmount,omitempty"`
	RefundID        string  `json:"refundId,omitempty"`
	IsCheckedIn     bool    `json:"isCheckedIn"`
	PaymentMethod   string  `json:"paymentMethod"`
	TierDetails     string  `json:"tierDetails"`
	IsEmailSent     bool    `json:"isEmailSent"`
	OfferDiscount   float64 `json:"offerDiscount"`
	CouponDiscount  float64 `json:"couponDiscount"`
	TicpassDiscount float64 `json:"ticpassDiscount"`
	TotalDiscount   float64 `json:"totalDiscount"`
	OfferTitle      string  `json:"offerTitle,omitempty"`
	CouponCode      string  `json:"couponCode,omitempty"`
}

type MyEventsResponse struct {
	Events []OrganizedEvent `json:"events"`
}

type BookingsResponse struct {
	TotalRecords int           `json:"totalRecords"`
	TotalPages   int           `json:"totalPages"`
	Page         int           `json:"page"`
	Limit        int           `json:"limit"`
	TotalAmount  float64       `json:"totalAmount"`
	TotalQty     int           `json:"totalQty"`
	Bookings     []BookingItem `json:"bookings"`
}

// ─────────────────────────────────────────────────────────────────────────────
// Cache Helpers
// ─────────────────────────────────────────────────────────────────────────────

const (
	myEventsCacheTTL = 10 * time.Second
	bookingsCacheTTL = 10 * time.Second
)

func myEventsCacheKey(organizerID string) string {
	return fmt.Sprintf("org:%s:myevents", organizerID)
}

func bookingsCacheKey(organizerID, eventID, query, tier, status, emailStatus, datePeriod, fromDate, toDate string, page, limit int) string {
	raw := fmt.Sprintf("%s|%s|%s|%s|%s|%s|%s|%s|%s|%d|%d", organizerID, eventID, query, tier, status, emailStatus, datePeriod, fromDate, toDate, page, limit)
	hash := md5.Sum([]byte(raw))
	return fmt.Sprintf("org:%s:event:%s:bookings:%x", organizerID, eventID, hash[:6])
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

func InvalidateMyEvents(organizerID string) {
	rc := cache.GetRedisClient()
	if rc == nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 500*time.Millisecond)
	defer cancel()
	rc.Del(ctx, myEventsCacheKey(organizerID))

	pattern := fmt.Sprintf("org:%s:event:*:bookings:*", organizerID)
	var cursor uint64
	for {
		var keys []string
		var err error
		keys, cursor, err = rc.Scan(ctx, cursor, pattern, 50).Result()
		if err != nil {
			break
		}
		if len(keys) > 0 {
			rc.Del(ctx, keys...)
		}
		if cursor == 0 {
			break
		}
	}
}

func InvalidateEventBookings(organizerID, eventID string) {
	rc := cache.GetRedisClient()
	if rc == nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 500*time.Millisecond)
	defer cancel()
	pattern := fmt.Sprintf("org:%s:event:%s:bookings:*", organizerID, eventID)
	var cursor uint64
	for {
		var keys []string
		var err error
		keys, cursor, err = rc.Scan(ctx, cursor, pattern, 50).Result()
		if err != nil {
			break
		}
		if len(keys) > 0 {
			rc.Del(ctx, keys...)
		}
		if cursor == 0 {
			break
		}
	}
}

// ─────────────────────────────────────────────────────────────────────────────
// GetMyEvents — N+1 fixed: load all bookings in ONE query with SkipHooks
// ─────────────────────────────────────────────────────────────────────────────

func GetMyEvents(organizerID string) (*MyEventsResponse, error) {
	cacheKey := myEventsCacheKey(organizerID)

	if cached, ok := redisGet(cacheKey); ok {
		var resp MyEventsResponse
		if err := json.Unmarshal(cached, &resp); err == nil {
			return &resp, nil
		}
	}

	var events []models.Event
	if err := config.DB.Preload("TicketCategories").
		Where("organizer_id = ?", organizerID).
		Order("created_at DESC").
		Find(&events).Error; err != nil {
		return nil, err
	}

	if len(events) == 0 {
		return &MyEventsResponse{Events: []OrganizedEvent{}}, nil
	}

	eventIDs := make([]string, len(events))
	for i, e := range events {
		eventIDs[i] = e.ID
	}

	// Fetch bookings using SkipHooks to bypass model-level AfterFind queries
	var allBookings []models.Booking
	if err := config.DB.Session(&gorm.Session{SkipHooks: true}).Preload("Tickets").
		Where("organizer_id = ? AND event_id IN ? AND status IN ?", organizerID, eventIDs, bookingstatus.SaleStatuses()).
		Find(&allBookings).Error; err != nil {
		return nil, err
	}

	type eventAgg struct {
		soldByCategory   map[string]int
		totalSold        int
		totalRevenue     float64
		totalUserPaid    float64
		baseTicketSales  float64
		ticpinBookingFee float64
	}
	aggMap := make(map[string]*eventAgg)
	for _, eid := range eventIDs {
		aggMap[eid] = &eventAgg{soldByCategory: make(map[string]int)}
	}

	for _, b := range allBookings {
		agg, ok := aggMap[b.EventID]
		if !ok {
			continue
		}
		for _, t := range b.Tickets {
			agg.soldByCategory[t.Category] += t.Quantity
			agg.totalSold += t.Quantity
		}
		if bookingstatus.IsSaleStatus(b.Status) {
			agg.totalRevenue += b.GrandTotal
			agg.totalUserPaid += b.GrandTotal
			agg.baseTicketSales += b.OrderAmount
			agg.ticpinBookingFee += b.BookingFee
		}
	}

	bgColors := []string{"bg-[#1e1b4b]", "bg-emerald-950", "bg-amber-950", "bg-teal-950"}
	organizedList := make([]OrganizedEvent, 0, len(events))

	for i, event := range events {
		agg := aggMap[event.ID]

		tiers := make([]TicketTier, 0, len(event.TicketCategories))
		overallCapacity := 0
		for _, cat := range event.TicketCategories {
			sold := agg.soldByCategory[cat.Name]
			overallCapacity += cat.Capacity
			remaining := cat.Capacity - sold
			if remaining < 0 {
				remaining = 0
			}

			progress := 0.0
			if cat.Capacity > 0 {
				progress = math.Round((float64(sold)/float64(cat.Capacity)*100)*10) / 10
				if progress > 100 {
					progress = 100
				}
			}

			tierStatus := "Available"
			if sold >= cat.Capacity {
				tierStatus = "Sold Out"
			} else if float64(sold)/float64(cat.Capacity) >= 0.8 {
				tierStatus = "Low Stock"
			}

			tiers = append(tiers, TicketTier{
				Name:          cat.Name,
				Price:         cat.Price,
				Capacity:      cat.Capacity,
				Sold:          sold,
				Remaining:     remaining,
				SalesProgress: progress,
				Status:        tierStatus,
			})
		}

		status := "Approved"
		now := time.Now().In(istLoc)
		eventStart := event.Date.In(istLoc)
		eventEnd := eventStart
		if event.EventEndDate != nil {
			eventEnd = event.EventEndDate.In(istLoc)
		} else {
			eventEnd = time.Date(eventStart.Year(), eventStart.Month(), eventStart.Day(), 23, 59, 59, 999999999, istLoc)
		}

		if event.IsCanceled {
			status = "Completed"
		} else if event.IsSalesPaused {
			status = "Sales Paused"
		} else if now.After(eventEnd) {
			status = "Completed"
		} else if event.Status != "" {
			status = event.Status
		}

		catLower := strings.ToLower(event.Category)
		catType := "Tech"
		if strings.Contains(catLower, "sport") || strings.Contains(catLower, "futsal") || strings.Contains(catLower, "cricket") || strings.Contains(catLower, "football") {
			catType = "Sports"
		} else if strings.Contains(catLower, "expo") || strings.Contains(catLower, "exhib") || strings.Contains(catLower, "workshop") {
			catType = "Expo"
		} else if strings.Contains(catLower, "concert") || strings.Contains(catLower, "music") || strings.Contains(catLower, "show") || strings.Contains(catLower, "live") {
			catType = "Concert"
		}

		overallRemaining := overallCapacity - agg.totalSold
		if overallRemaining < 0 {
			overallRemaining = 0
		}

		organizedList = append(organizedList, OrganizedEvent{
			ID:               event.ID,
			Name:             event.Name,
			Category:         event.Category,
			CatType:          catType,
			DateTime:         event.Date.In(istLoc).Format("02 Jan") + " - " + event.Time,
			Year:             event.Date.In(istLoc).Format("2006"),
			Status:           status,
			Capacity:         overallCapacity,
			Sold:             agg.totalSold,
			Remaining:        overallRemaining,
			TiersCount:       len(event.TicketCategories),
			Revenue:          agg.totalRevenue,
			TotalUserPaid:    agg.totalUserPaid,
			BaseTicketSales:  agg.baseTicketSales,
			TicpinBookingFee: agg.ticpinBookingFee,
			ImageBg:          bgColors[i%len(bgColors)],
			Tiers:            tiers,
		})
	}

	resp := &MyEventsResponse{Events: organizedList}
	redisSet(cacheKey, resp, myEventsCacheTTL)

	return resp, nil
}

// ─────────────────────────────────────────────────────────────────────────────
// GetEventBookings — DB-level pagination & aggregation with SkipHooks
// ─────────────────────────────────────────────────────────────────────────────

func GetEventBookings(organizerID string, eventID string, query string, tier string, status string, emailStatus string, datePeriod string, fromDate string, toDate string, page int, limit int) (*BookingsResponse, error) {
	if page < 1 {
		page = 1
	}
	if limit < 1 || limit > 100 {
		limit = 10
	}

	cacheKey := bookingsCacheKey(organizerID, eventID, query, tier, status, emailStatus, datePeriod, fromDate, toDate, page, limit)

	if cached, ok := redisGet(cacheKey); ok {
		var resp BookingsResponse
		if err := json.Unmarshal(cached, &resp); err == nil {
			return &resp, nil
		}
	}

	// 1. Build base query with SkipHooks to prevent N+1 triggers on models
	queryTx := config.DB.Session(&gorm.Session{SkipHooks: true}).Model(&models.Booking{}).
		Where("event_id = ? AND organizer_id = ?", eventID, organizerID)

	if query != "" {
		queryTx = queryTx.Where("user_name ILIKE ? OR user_email ILIKE ? OR booking_id ILIKE ?",
			"%"+query+"%", "%"+query+"%", "%"+query+"%")
	}

	if tier != "" && tier != "All" {
		queryTx = queryTx.Where("EXISTS (SELECT 1 FROM booking_tickets WHERE booking_tickets.booking_id = bookings.id AND booking_tickets.category = ?)", tier)
	}

	if status != "" && status != "All" && status != "All Statuses" {
		statusLower := strings.ToLower(status)
		if statusLower == "confirmed" || statusLower == "paid" {
			queryTx = queryTx.Where("status IN ?", bookingstatus.SaleStatuses())
		} else if statusLower == "refunded" || statusLower == "refund" {
			queryTx = queryTx.Where("status IN ?", []string{"pending_refund", "refund_failed", "refunded"})
		} else {
			queryTx = queryTx.Where("status = ?", statusLower)
		}
	}

	if emailStatus != "" && emailStatus != "All" {
		if strings.EqualFold(emailStatus, "Sent") {
			queryTx = queryTx.Where("is_email_sent = ?", true)
		} else if strings.EqualFold(emailStatus, "Not Sent") {
			queryTx = queryTx.Where("is_email_sent = ?", false)
		}
	}

	now := time.Now().In(istLoc)
	if datePeriod != "" && datePeriod != "All" {
		switch datePeriod {
		case "Yesterday":
			yesterday := now.AddDate(0, 0, -1)
			start := time.Date(yesterday.Year(), yesterday.Month(), yesterday.Day(), 0, 0, 0, 0, istLoc)
			end := time.Date(yesterday.Year(), yesterday.Month(), yesterday.Day(), 23, 59, 59, 999999999, istLoc)
			queryTx = queryTx.Where("created_at >= ? AND created_at <= ?", start, end)
		case "Prev3Days":
			queryTx = queryTx.Where("created_at >= ?", now.AddDate(0, 0, -3))
		case "LastWeek":
			queryTx = queryTx.Where("created_at >= ?", now.AddDate(0, 0, -7))
		case "Custom":
			if fromDate != "" && toDate != "" {
				tFrom, errFrom := time.ParseInLocation("2006-01-02", fromDate, istLoc)
				tTo, errTo := time.ParseInLocation("2006-01-02", toDate, istLoc)
				if errFrom == nil && errTo == nil {
					end := time.Date(tTo.Year(), tTo.Month(), tTo.Day(), 23, 59, 59, 999999999, istLoc)
					queryTx = queryTx.Where("created_at >= ? AND created_at <= ?", tFrom, end)
				}
			}
		}
	}

	// 2. Count total records
	var totalRecords int64
	if err := queryTx.Session(&gorm.Session{SkipHooks: true}).Count(&totalRecords).Error; err != nil {
		return nil, err
	}

	// 3. Aggregate total amount using SQL
	type aggResult struct {
		TotalAmount float64
	}
	var agg aggResult
	saleTx := queryTx.Session(&gorm.Session{SkipHooks: true})
	if status == "" || status == "All" || status == "All Statuses" {
		saleTx = saleTx.Where("status IN ?", bookingstatus.SaleStatuses())
	}
	saleTx.Select("COALESCE(SUM(grand_total), 0) AS total_amount").Scan(&agg)

	// 4. Aggregate total tickets quantity using SQL with matching filters
	type qtyResult struct {
		TotalQty int
	}
	var qtyAgg qtyResult
	qtyQuery := config.DB.Model(&models.BookingTicket{}).
		Select("COALESCE(SUM(booking_tickets.quantity), 0) AS total_qty").
		Joins("JOIN bookings ON bookings.id = booking_tickets.booking_id").
		Where("bookings.event_id = ? AND bookings.organizer_id = ?", eventID, organizerID)

	if query != "" {
		qtyQuery = qtyQuery.Where("bookings.user_name ILIKE ? OR bookings.user_email ILIKE ? OR bookings.booking_id ILIKE ?",
			"%"+query+"%", "%"+query+"%", "%"+query+"%")
	}
	if tier != "" && tier != "All" {
		qtyQuery = qtyQuery.Where("booking_tickets.category = ?", tier)
	}
	if status != "" && status != "All" && status != "All Statuses" {
		statusLower := strings.ToLower(status)
		if statusLower == "confirmed" || statusLower == "paid" {
			qtyQuery = qtyQuery.Where("bookings.status IN ?", bookingstatus.SaleStatuses())
		} else if statusLower == "refunded" || statusLower == "refund" {
			qtyQuery = qtyQuery.Where("bookings.status IN ?", []string{"pending_refund", "refund_failed", "refunded"})
		} else {
			qtyQuery = qtyQuery.Where("bookings.status = ?", statusLower)
		}
	} else {
		qtyQuery = qtyQuery.Where("bookings.status IN ?", bookingstatus.SaleStatuses())
	}
	if datePeriod != "" && datePeriod != "All" {
		switch datePeriod {
		case "Yesterday":
			yesterday := now.AddDate(0, 0, -1)
			start := time.Date(yesterday.Year(), yesterday.Month(), yesterday.Day(), 0, 0, 0, 0, istLoc)
			end := time.Date(yesterday.Year(), yesterday.Month(), yesterday.Day(), 23, 59, 59, 999999999, istLoc)
			qtyQuery = qtyQuery.Where("bookings.created_at >= ? AND bookings.created_at <= ?", start, end)
		case "Prev3Days":
			qtyQuery = qtyQuery.Where("bookings.created_at >= ?", now.AddDate(0, 0, -3))
		case "LastWeek":
			qtyQuery = qtyQuery.Where("bookings.created_at >= ?", now.AddDate(0, 0, -7))
		case "Custom":
			if fromDate != "" && toDate != "" {
				tFrom, errFrom := time.ParseInLocation("2006-01-02", fromDate, istLoc)
				tTo, errTo := time.ParseInLocation("2006-01-02", toDate, istLoc)
				if errFrom == nil && errTo == nil {
					end := time.Date(tTo.Year(), tTo.Month(), tTo.Day(), 23, 59, 59, 999999999, istLoc)
					qtyQuery = qtyQuery.Where("bookings.created_at >= ? AND bookings.created_at <= ?", tFrom, end)
				}
			}
		}
	}
	qtyQuery.Scan(&qtyAgg)

	// 5. Paginated fetch with SkipHooks and Preload
	var bookings []models.Booking
	offset := (page - 1) * limit
	if err := queryTx.Session(&gorm.Session{SkipHooks: true}).Preload("Tickets").
		Order("created_at DESC").
		Limit(limit).
		Offset(offset).
		Find(&bookings).Error; err != nil {
		return nil, err
	}

	totalPages := int(math.Ceil(float64(totalRecords) / float64(limit)))
	if totalPages == 0 {
		totalPages = 1
	}

	bgColors := []string{"bg-[#a78bfa]", "bg-[#f472b6]", "bg-[#60a5fa]", "bg-[#fb7185]", "bg-emerald-400", "bg-amber-400", "bg-teal-400"}
	bookingItems := make([]BookingItem, 0, len(bookings))

	var verifiedIDs []string
	config.DB.Model(&models.VerifiedBooking{}).
		Where("event_id = ? AND status = ?", eventID, "checked_in").
		Pluck("booking_id", &verifiedIDs)

	checkedInMap := make(map[string]bool)
	for _, vid := range verifiedIDs {
		checkedInMap[vid] = true
	}

	for i, b := range bookings {
		tierName := ""
		qty := 0
		tierCounts := make(map[string]int)
		for _, t := range b.Tickets {
			if tierName == "" {
				tierName = t.Category
			}
			qty += t.Quantity
			if t.Category != "" {
				tierCounts[t.Category] += t.Quantity
			}
		}

		var tierDetailParts []string
		for cat, count := range tierCounts {
			tierDetailParts = append(tierDetailParts, fmt.Sprintf("%s (%dx)", cat, count))
		}
		tierDetailsStr := strings.Join(tierDetailParts, ", ")
		if tierDetailsStr == "" {
			tierDetailsStr = tierName
		}

		displayStatus := "Expired"
		statusLower := strings.ToLower(b.Status)
		switch statusLower {
		case "completed", "confirmed", "booked", "checked_in", "checked_out":
			displayStatus = "Confirmed"
		case "cancelled":
			displayStatus = "Cancelled"
		case "pending_refund":
			displayStatus = "Pending Refund"
		case "refund_failed":
			displayStatus = "Refund Failed"
		case "refunded":
			displayStatus = "Refunded"
		case "pending":
			displayStatus = "Pending"
		case "expired":
			displayStatus = "Expired"
		}

		isCheckedIn := checkedInMap[b.BookingID] || statusLower == "checked_in"

		offerDisc := b.OfferDiscountAmount
		couponDisc := b.CouponDiscountAmount
		ticpassDisc := b.TicpassDiscountAmount
		totalDisc := b.DiscountAmount
		if offerDisc == 0 && couponDisc == 0 && ticpassDisc == 0 && totalDisc > 0 {
			if b.OfferID != "" {
				offerDisc = totalDisc
			} else if b.CouponCode != "" {
				couponDisc = totalDisc
			} else if b.TicpassApplied {
				ticpassDisc = totalDisc
			}
		}

		bookingItems = append(bookingItems, BookingItem{
			ID:              b.BookingID,
			Name:            b.UserName,
			Email:           b.UserEmail,
			Tier:            tierName,
			Qty:             qty,
			Amount:          b.GrandTotal,
			Date:            b.BookedAt.In(istLoc).Format("Jan 02, 2006"),
			DateIso:         b.BookedAt.In(istLoc).Format("2006-01-02"),
			Time:            b.BookedAt.In(istLoc).Format("03:04 PM"),
			Status:          displayStatus,
			ImageBg:         bgColors[i%len(bgColors)],
			CancelReason:    b.CancelReason,
			RefundAmount:    b.RefundAmount,
			RefundID:        b.RefundID,
			IsCheckedIn:     isCheckedIn,
			PaymentMethod:   "Online / UPI",
			TierDetails:     tierDetailsStr,
			IsEmailSent:     b.IsEmailSent,
			OfferDiscount:   offerDisc,
			CouponDiscount:  couponDisc,
			TicpassDiscount: ticpassDisc,
			TotalDiscount:   totalDisc,
			OfferTitle:      b.OfferTitle,
			CouponCode:      b.CouponCode,
		})
	}

	resp := &BookingsResponse{
		TotalRecords: int(totalRecords),
		TotalPages:   totalPages,
		Page:         page,
		Limit:        limit,
		TotalAmount:  agg.TotalAmount,
		TotalQty:     qtyAgg.TotalQty,
		Bookings:     bookingItems,
	}

	redisSet(cacheKey, resp, bookingsCacheTTL)

	return resp, nil
}

func ResendConfirmationEmail(organizerID, bookingID string) error {
	organizerID = strings.TrimSpace(organizerID)
	bookingID = strings.TrimSpace(bookingID)
	if organizerID == "" {
		return fmt.Errorf("organizerID is required")
	}
	if bookingID == "" {
		return fmt.Errorf("bookingID is required")
	}

	var b models.Booking
	if err := config.DB.Where("(booking_id = ? OR id = ?) AND organizer_id = ?", bookingID, bookingID, organizerID).First(&b).Error; err != nil {
		return fmt.Errorf("booking not found")
	}

	if err := bookingsvc.SendConfirmationEmail(b.ID, "events", true); err != nil {
		return fmt.Errorf("failed to send confirmation email: %w", err)
	}

	config.DB.Model(&models.Booking{}).Where("id = ?", b.ID).Update("is_email_sent", true)
	InvalidateMyEvents(organizerID)
	return nil
}
