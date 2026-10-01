package payouts

import (
	"fmt"
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"ticpin-backend/services/bookingstatus"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

type PayoutRequest struct {
	OrganizerID    string    `json:"organizer_id"`
	OrganizerName  string    `json:"organizer_name"`
	OrganizerEmail string    `json:"organizer_email"`
	TotalAmount    float64   `json:"totalAmount"`
	NetPayout      float64   `json:"netPayout"`
	BookingCount   int       `json:"booking_count"`
	Status         string    `json:"status"`
	RequestedAt    time.Time `json:"requested_at"`
}

func applyDateFilter(query *gorm.DB, timeCol string, dateFilter string, startDateStr string, endDateStr string) *gorm.DB {
	if dateFilter != "all" {
		now := time.Now()
		var start time.Time
		switch dateFilter {
		case "today":
			start = time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
		case "week":
			start = now.AddDate(0, 0, -7)
		case "month":
			start = now.AddDate(0, -1, 0)
		case "custom":
			if startDateStr != "" && endDateStr != "" {
				s, _ := time.Parse("2006-01-02", startDateStr)
				e, _ := time.Parse("2006-01-02", endDateStr)
				query = query.Where(timeCol+" >= ? AND "+timeCol+" <= ?", s, e.Add(24*time.Hour))
			}
		}
		if dateFilter != "custom" && !start.IsZero() {
			query = query.Where(timeCol+" >= ?", start)
		}
	}
	return query
}

// GetPayoutRequests returns aggregated payout requests grouped by organizer
func GetPayoutRequests(c *fiber.Ctx) error {
	category := c.Query("category", "")
	if category == "" {
		category = c.Query("vertical", "")
	}
	organizerID := c.Query("organizer_id", "")
	itemID := c.Query("item_id", "")
	dateFilter := c.Query("date_filter", "all")
	startDateStr := c.Query("start_date", "")
	endDateStr := c.Query("end_date", "")

	merged := make(map[string]*PayoutRequest)

	addBooking := func(orgID string, grandTotal float64, orderAmount float64, netPayout float64, status string, requestedAt *time.Time) {
		reqAt := time.Time{}
		if requestedAt != nil {
			reqAt = *requestedAt
		}
		if netPayout == 0 {
			if orderAmount > 0 {
				netPayout = orderAmount // Base ticket sales
			} else {
				netPayout = grandTotal * 0.94
			}
		}
		if existing, ok := merged[orgID]; ok {
			existing.TotalAmount += grandTotal
			existing.NetPayout += netPayout
			existing.BookingCount++
			if reqAt.After(existing.RequestedAt) {
				existing.RequestedAt = reqAt
			}
		} else {
			merged[orgID] = &PayoutRequest{
				OrganizerID:    orgID,
				OrganizerName:  orgID,
				OrganizerEmail: "",
				TotalAmount:    grandTotal,
				NetPayout:      netPayout,
				BookingCount:   1,
				Status:         status,
				RequestedAt:    reqAt,
			}
		}
	}

	if category == "event" || category == "" {
		var bookings []models.Booking
		query := config.DB.Where("status IN ? OR payout_status IN ?", bookingstatus.PayoutEligibleStatuses(), []string{"pending_approval", "approved", "rejected"})
		if organizerID != "" {
			query = query.Where("organizer_id = ?", organizerID)
		}
		if itemID != "" {
			query = query.Where("event_id = ?", itemID)
		}
		query = applyDateFilter(query, "created_at", dateFilter, startDateStr, endDateStr)
		if err := query.Find(&bookings).Error; err == nil {
			for _, b := range bookings {
				addBooking(b.OrganizerID, b.GrandTotal, b.OrderAmount, b.NetPayout, b.PayoutStatus, b.PayoutRequestedAt)
			}
		}
	}

	if category == "play" || category == "" {
		var bookings []models.PlayBooking
		query := config.DB.Where("status IN ? OR payout_status IN ?", bookingstatus.PayoutEligibleStatuses(), []string{"pending_approval", "approved", "rejected"})
		if organizerID != "" {
			query = query.Where("organizer_id = ?", organizerID)
		}
		if itemID != "" {
			query = query.Where("play_id = ?", itemID)
		}
		query = applyDateFilter(query, "booked_at", dateFilter, startDateStr, endDateStr)
		if err := query.Find(&bookings).Error; err == nil {
			for _, b := range bookings {
				addBooking(b.OrganizerID, b.GrandTotal, b.OrderAmount, b.NetPayout, b.PayoutStatus, b.PayoutRequestedAt)
			}
		}
	}

	if category == "dining" || category == "" {
		var bookings []models.DiningBooking
		query := config.DB.Where("status IN ? OR payout_status IN ?", bookingstatus.PayoutEligibleStatuses(), []string{"pending_approval", "approved", "rejected"})
		if organizerID != "" {
			query = query.Where("organizer_id = ?", organizerID)
		}
		if itemID != "" {
			query = query.Where("dining_id = ?", itemID)
		}
		query = applyDateFilter(query, "booked_at", dateFilter, startDateStr, endDateStr)
		if err := query.Find(&bookings).Error; err == nil {
			for _, b := range bookings {
				addBooking(b.OrganizerID, b.GrandTotal, b.OrderAmount, b.NetPayout, b.PayoutStatus, b.PayoutRequestedAt)
			}
		}
	}

	if category == "dining" || category == "" {
		var bookings []models.DiningBooking
		query := config.DB.Where("status IN ? OR payout_status IN ?", bookingstatus.PayoutEligibleStatuses(), []string{"pending_approval", "approved", "rejected"})
		if organizerID != "" {
			query = query.Where("organizer_id = ?", organizerID)
		}
		if itemID != "" {
			query = query.Where("dining_id = ?", itemID)
		}
		query = applyDateFilter(query, "booked_at", dateFilter, startDateStr, endDateStr)
		if err := query.Find(&bookings).Error; err == nil {
			for _, b := range bookings {
				addBooking(b.OrganizerID, b.GrandTotal, b.OrderAmount, b.NetPayout, b.PayoutStatus, b.PayoutRequestedAt)
			}
		}
	}

	if len(merged) > 0 {
		orgIDs := make([]string, 0, len(merged))
		for oid := range merged {
			orgIDs = append(orgIDs, oid)
		}
		var orgs []models.Organizer
		config.DB.Select("id, name, email").Where("id IN ?", orgIDs).Find(&orgs)
		for _, org := range orgs {
			if req, ok := merged[org.ID]; ok {
				req.OrganizerName = org.Name
				req.OrganizerEmail = org.Email
			}
		}
	}

	finalList := []*PayoutRequest{}
	for _, v := range merged {
		finalList = append(finalList, v)
	}

	return c.JSON(fiber.Map{
		"payouts": finalList,
		"total":   len(finalList),
	})
}

// ProcessPayoutRequest approves or rejects a payout for an organizer
func ProcessPayoutRequest(c *fiber.Ctx) error {
	var req struct {
		OrganizerID        string   `json:"organizer_id"`
		ItemID             string   `json:"item_id"`
		Category           string   `json:"category"`
		SelectedBookingIDs []string `json:"selected_booking_ids"`
		Action             string   `json:"action"` // approve, reject
		Reason             string   `json:"reason"`
		UTRNumber          string   `json:"utr_number"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request"})
	}

	if req.OrganizerID == "" || req.Action == "" {
		return c.Status(400).JSON(fiber.Map{"error": "organizer_id and action are required"})
	}

	if req.Action == "reject" {
		updateFields := map[string]interface{}{
			"payout_status": "rejected",
			"payout_reason": req.Reason,
		}
		if req.Category == "event" || req.Category == "all" || req.Category == "" {
			q := config.DB.Model(&models.Booking{}).Where("organizer_id = ? AND status IN ?", req.OrganizerID, bookingstatus.PayoutEligibleStatuses())
			if req.ItemID != "" {
				q = q.Where("event_id = ?", req.ItemID)
			}
			if len(req.SelectedBookingIDs) > 0 {
				q = q.Where("id IN ?", req.SelectedBookingIDs)
			} else {
				q = q.Where("payout_status = ?", "pending_approval")
			}
			q.Updates(updateFields)
		}
		if req.Category == "play" || req.Category == "all" || req.Category == "" {
			q := config.DB.Model(&models.PlayBooking{}).Where("organizer_id = ? AND status IN ?", req.OrganizerID, bookingstatus.PayoutEligibleStatuses())
			if req.ItemID != "" {
				q = q.Where("play_id = ?", req.ItemID)
			}
			if len(req.SelectedBookingIDs) > 0 {
				q = q.Where("id IN ?", req.SelectedBookingIDs)
			} else {
				q = q.Where("payout_status = ?", "pending_approval")
			}
			q.Updates(updateFields)
		}
		if req.Category == "dining" || req.Category == "all" || req.Category == "" {
			q := config.DB.Model(&models.DiningBooking{}).Where("organizer_id = ? AND status IN ?", req.OrganizerID, bookingstatus.PayoutEligibleStatuses())
			if req.ItemID != "" {
				q = q.Where("dining_id = ?", req.ItemID)
			}
			if len(req.SelectedBookingIDs) > 0 {
				q = q.Where("id IN ?", req.SelectedBookingIDs)
			} else {
				q = q.Where("payout_status = ?", "pending_approval")
			}
			q.Updates(updateFields)
		}
		return c.JSON(fiber.Map{"message": "payout rejected"})
	}

	if req.Action == "approve" {
		if req.UTRNumber == "" {
			req.UTRNumber = "UTR-AUTO-" + time.Now().Format("20060102150405") + "-" + strings.ToUpper(uuid.NewString()[:4])
		}

		// BUG #5 FIX: Check if this UTR number already exists (idempotency)
		var existingSettlement models.PayoutSettlement
		if err := config.DB.Where("utr_number = ?", req.UTRNumber).First(&existingSettlement).Error; err == nil {
			return c.Status(400).JSON(fiber.Map{"error": "payout with this UTR number already processed", "settlement_id": existingSettlement.SettlementID})
		}

		// BUG #5 FIX: Check if this organizer's payout is already approved for the same bookings
		if len(req.SelectedBookingIDs) > 0 {
			var approvedCount int64
			if req.Category == "event" || req.Category == "all" || req.Category == "" {
				config.DB.Model(&models.Booking{}).Where("organizer_id = ? AND payout_status = ? AND id IN ?", req.OrganizerID, "approved", req.SelectedBookingIDs).Count(&approvedCount)
			}
			if approvedCount > 0 {
				return c.Status(400).JSON(fiber.Map{"error": "some bookings in this payout are already approved"})
			}
		}

		settlementID := "SETL-" + strings.ToUpper(uuid.NewString()[:8])
		var netPayoutSum float64

		if req.Category == "event" || req.Category == "all" || req.Category == "" {
			var bE []models.Booking
			q := config.DB.Where("organizer_id = ? AND status IN ?", req.OrganizerID, bookingstatus.PayoutEligibleStatuses())
			if req.ItemID != "" {
				q = q.Where("event_id = ?", req.ItemID)
			}
			if len(req.SelectedBookingIDs) > 0 {
				q = q.Where("id IN ?", req.SelectedBookingIDs)
			} else {
				q = q.Where("payout_status = ?", "pending_approval")
			}
			q.Find(&bE)
			for _, b := range bE {
				netPayout := b.NetPayout
				if netPayout == 0 {
					if b.OrderAmount > 0 {
						netPayout = b.OrderAmount
					} else if b.GrandTotal > 0 {
						netPayout = b.GrandTotal / 1.06
					}
				}
				netPayoutSum += netPayout
			}
		}

		if req.Category == "play" || req.Category == "all" || req.Category == "" {
			var bP []models.PlayBooking
			q := config.DB.Where("organizer_id = ? AND status IN ?", req.OrganizerID, bookingstatus.PayoutEligibleStatuses())
			if req.ItemID != "" {
				q = q.Where("play_id = ?", req.ItemID)
			}
			if len(req.SelectedBookingIDs) > 0 {
				q = q.Where("id IN ?", req.SelectedBookingIDs)
			} else {
				q = q.Where("payout_status = ?", "pending_approval")
			}
			q.Find(&bP)
			for _, b := range bP {
				netPayout := b.NetPayout
				if netPayout == 0 {
					if b.OrderAmount > 0 {
						netPayout = b.OrderAmount
					} else if b.GrandTotal > 0 {
						netPayout = b.GrandTotal / 1.06
					}
				}
				netPayoutSum += netPayout
			}
		}

		if req.Category == "dining" || req.Category == "all" || req.Category == "" {
			var bD []models.DiningBooking
			q := config.DB.Where("organizer_id = ? AND status IN ?", req.OrganizerID, bookingstatus.PayoutEligibleStatuses())
			if req.ItemID != "" {
				q = q.Where("dining_id = ?", req.ItemID)
			}
			if len(req.SelectedBookingIDs) > 0 {
				q = q.Where("id IN ?", req.SelectedBookingIDs)
			} else {
				q = q.Where("payout_status = ?", "pending_approval")
			}
			q.Find(&bD)
			for _, b := range bD {
				netPayout := b.NetPayout
				if netPayout == 0 {
					if b.OrderAmount > 0 {
						netPayout = b.OrderAmount
					} else if b.GrandTotal > 0 {
						netPayout = b.GrandTotal / 1.06
					}
				}
				netPayoutSum += netPayout
			}
		}

		// Create PayoutSettlement record
		settlement := models.PayoutSettlement{
			SettlementID: settlementID,
			OrganizerID:  req.OrganizerID,
			ItemID:       req.ItemID,
			Category:     req.Category,
			Amount:       netPayoutSum,
			UTRNumber:    req.UTRNumber,
			Status:       "approved",
		}
		if req.Category == "" {
			settlement.Category = "all"
		}
		if err := config.DB.Create(&settlement).Error; err != nil {
			return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
		}

		updateFields := map[string]interface{}{
			"payout_status":      "approved",
			"payout_processed":   true,
			"payout_date":        time.Now(),
			"payout_approved_at": time.Now(),
			"manual_payout":      true,
			"settlement_id":      settlementID,
		}

		if req.Category == "event" || req.Category == "all" || req.Category == "" {
			q := config.DB.Model(&models.Booking{}).Where("organizer_id = ? AND status IN ?", req.OrganizerID, bookingstatus.PayoutEligibleStatuses())
			if req.ItemID != "" {
				q = q.Where("event_id = ?", req.ItemID)
			}
			if len(req.SelectedBookingIDs) > 0 {
				q = q.Where("id IN ?", req.SelectedBookingIDs)
			} else {
				q = q.Where("payout_status = ?", "pending_approval")
			}
			if err := q.Updates(updateFields).Error; err != nil {
				return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
			}
		}
		if req.Category == "play" || req.Category == "all" || req.Category == "" {
			q := config.DB.Model(&models.PlayBooking{}).Where("organizer_id = ? AND status IN ?", req.OrganizerID, bookingstatus.PayoutEligibleStatuses())
			if req.ItemID != "" {
				q = q.Where("play_id = ?", req.ItemID)
			}
			if len(req.SelectedBookingIDs) > 0 {
				q = q.Where("id IN ?", req.SelectedBookingIDs)
			} else {
				q = q.Where("payout_status = ?", "pending_approval")
			}
			if err := q.Updates(updateFields).Error; err != nil {
				return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
			}
		}
		if req.Category == "dining" || req.Category == "all" || req.Category == "" {
			q := config.DB.Model(&models.DiningBooking{}).Where("organizer_id = ? AND status IN ?", req.OrganizerID, bookingstatus.PayoutEligibleStatuses())
			if req.ItemID != "" {
				q = q.Where("dining_id = ?", req.ItemID)
			}
			if len(req.SelectedBookingIDs) > 0 {
				q = q.Where("id IN ?", req.SelectedBookingIDs)
			} else {
				q = q.Where("payout_status = ?", "pending_approval")
			}
			if err := q.Updates(updateFields).Error; err != nil {
				return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
			}
		}

		return c.JSON(fiber.Map{
			"message":       "payout approved",
			"amount":        netPayoutSum,
			"settlement_id": settlementID,
			"utr_number":    req.UTRNumber,
		})
	}

	return c.Status(400).JSON(fiber.Map{"error": "invalid action"})
}

// GetPayoutBreakdown returns all bookings for an organizer that are part of a payout request
func GetPayoutBreakdown(c *fiber.Ctx) error {
	orgID := c.Query("organizer_id", "")
	itemID := c.Query("item_id", "")
	dateFilter := c.Query("date_filter", "all")
	startDateStr := c.Query("start_date", "")
	endDateStr := c.Query("end_date", "")

	if orgID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "organizer_id required"})
	}

	var results []fiber.Map

	// 1. Event Bookings
	var bE []models.Booking
	queryE := config.DB.Where("organizer_id = ? AND (status IN ? OR payout_status IN ?)", orgID, bookingstatus.PayoutEligibleStatuses(), []string{"pending_approval", "approved", "rejected"})
	if itemID != "" {
		queryE = queryE.Where("event_id = ?", itemID)
	}
	queryE = applyDateFilter(queryE, "created_at", dateFilter, startDateStr, endDateStr)
	if err := queryE.Find(&bE).Error; err == nil {
		for _, b := range bE {
			netPayout := b.NetPayout
			if netPayout == 0 {
				if b.OrderAmount > 0 {
					netPayout = b.OrderAmount
				} else if b.GrandTotal > 0 {
					netPayout = b.GrandTotal / 1.06
				}
			}
			results = append(results, fiber.Map{
				"id":               b.ID,
				"booking_id":       b.BookingID,
				"booking_category": "event",
				"grand_total":      b.GrandTotal,
				"net_payout":       netPayout,
				"status":           b.Status,
				"payout_status":    b.PayoutStatus,
				"booked_at":        b.BookedAt,
				"user_name":        b.UserName,
				"user_email":       b.UserEmail,
				"user_phone":       b.UserPhone,
			})
		}
	}

	// 2. Play Bookings
	var bP []models.PlayBooking
	queryP := config.DB.Where("organizer_id = ? AND (status IN ? OR payout_status IN ?)", orgID, bookingstatus.PayoutEligibleStatuses(), []string{"pending_approval", "approved", "rejected"})
	if itemID != "" {
		queryP = queryP.Where("play_id = ?", itemID)
	}
	queryP = applyDateFilter(queryP, "booked_at", dateFilter, startDateStr, endDateStr)
	if err := queryP.Find(&bP).Error; err == nil {
		for _, b := range bP {
			netPayout := b.NetPayout
			if netPayout == 0 {
				if b.OrderAmount > 0 {
					netPayout = b.OrderAmount
				} else if b.GrandTotal > 0 {
					netPayout = b.GrandTotal / 1.06
				}
			}
			results = append(results, fiber.Map{
				"id":               b.ID,
				"booking_id":       b.BookingID,
				"booking_category": "play",
				"grand_total":      b.GrandTotal,
				"net_payout":       netPayout,
				"status":           b.Status,
				"payout_status":    b.PayoutStatus,
				"booked_at":        b.BookedAt,
				"user_name":        b.UserName,
				"user_email":       b.UserEmail,
				"user_phone":       b.UserPhone,
			})
		}
	}

	// 3. Dining Bookings
	var bD []models.DiningBooking
	queryD := config.DB.Where("organizer_id = ? AND (status IN ? OR payout_status IN ?)", orgID, bookingstatus.PayoutEligibleStatuses(), []string{"pending_approval", "approved", "rejected"})
	if itemID != "" {
		queryD = queryD.Where("dining_id = ?", itemID)
	}
	queryD = applyDateFilter(queryD, "booked_at", dateFilter, startDateStr, endDateStr)
	if err := queryD.Find(&bD).Error; err == nil {
		for _, b := range bD {
			netPayout := b.NetPayout
			if netPayout == 0 {
				if b.OrderAmount > 0 {
					netPayout = b.OrderAmount
				} else if b.GrandTotal > 0 {
					netPayout = b.GrandTotal / 1.06
				}
			}
			results = append(results, fiber.Map{
				"id":               b.ID,
				"booking_id":       b.BookingID,
				"booking_category": "dining",
				"grand_total":      b.GrandTotal,
				"net_payout":       netPayout,
				"status":           b.Status,
				"payout_status":    b.PayoutStatus,
				"booked_at":        b.BookedAt,
				"user_name":        b.UserName,
				"user_email":       b.UserEmail,
				"user_phone":       b.UserPhone,
			})
		}
	}

	return c.JSON(fiber.Map{
		"bookings": results,
	})
}

// GetOrganizersList returns list of organizers for filter dropdown
func GetOrganizersList(c *fiber.Ctx) error {
	vertical := c.Query("vertical", "")
	if vertical == "" {
		vertical = c.Query("category", "")
	}

	var orgs []models.Organizer
	query := config.DB.Model(&models.Organizer{})
	if vertical != "" {
		plural := vertical + "s"
		var statusCol string
		switch vertical {
		case "event", "events":
			statusCol = "event_status"
		case "play", "plays":
			statusCol = "play_status"
		case "dining", "dinings":
			statusCol = "dining_status"
		}

		if statusCol != "" {
			query = query.Where(
				"(organizer_category @> ? OR "+statusCol+" = 'approved') OR (organizer_category @> ? OR "+statusCol+" = 'approved')",
				fmt.Sprintf(`["%s"]`, vertical),
				fmt.Sprintf(`["%s"]`, plural),
			)
		} else {
			query = query.Where(
				"organizer_category @> ? OR organizer_category @> ?",
				fmt.Sprintf(`["%s"]`, vertical),
				fmt.Sprintf(`["%s"]`, plural),
			)
		}
	}

	if err := query.Find(&orgs).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to fetch organizers"})
	}

	result := []fiber.Map{}
	for _, org := range orgs {
		result = append(result, fiber.Map{
			"id":    org.ID,
			"name":  org.Name,
			"email": org.Email,
		})
	}

	return c.JSON(fiber.Map{
		"organizers": result,
	})
}

// GetOrganizerItems returns items (events, plays, or dining) for a specific organizer
func GetOrganizerItems(c *fiber.Ctx) error {
	orgID := c.Query("organizer_id", "")
	category := c.Query("category", "")
	if orgID == "" || category == "" {
		return c.Status(400).JSON(fiber.Map{"error": "organizer_id and category are required"})
	}

	var finalItems []fiber.Map
	if category == "play" {
		var plays []models.Play
		if err := config.DB.Where("organizer_id = ?", orgID).Find(&plays).Error; err == nil {
			for _, item := range plays {
				finalItems = append(finalItems, fiber.Map{
					"id":   item.ID,
					"name": item.Name,
				})
			}
		}
	} else if category == "dining" {
		var dinings []models.Dining
		if err := config.DB.Where("organizer_id = ?", orgID).Find(&dinings).Error; err == nil {
			for _, item := range dinings {
				finalItems = append(finalItems, fiber.Map{
					"id":   item.ID,
					"name": item.Name,
				})
			}
		}
	} else {
		var events []models.Event
		if err := config.DB.Where("organizer_id = ?", orgID).Find(&events).Error; err == nil {
			for _, item := range events {
				finalItems = append(finalItems, fiber.Map{
					"id":   item.ID,
					"name": item.Name,
				})
			}
		}
	}

	return c.JSON(fiber.Map{"items": finalItems})
}
