package payouts

import (
	"fmt"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"

	"github.com/gofiber/fiber/v2"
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

func applyDateFilter(query *gorm.DB, dateFilter string, startDateStr string, endDateStr string) *gorm.DB {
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
				query = query.Where("booked_at >= ? AND booked_at <= ?", s, e.Add(24*time.Hour))
			}
		}
		if dateFilter != "custom" && !start.IsZero() {
			query = query.Where("booked_at >= ?", start)
		}
	}
	return query
}

// GetPayoutRequests returns aggregated payout requests grouped by organizer
func GetPayoutRequests(c *fiber.Ctx) error {
	category := c.Query("category", "")
	organizerID := c.Query("organizer_id", "")
	itemID := c.Query("item_id", "")
	dateFilter := c.Query("date_filter", "all")
	startDateStr := c.Query("start_date", "")
	endDateStr := c.Query("end_date", "")

	merged := make(map[string]*PayoutRequest)

	addBooking := func(orgID string, grandTotal float64, netPayout float64, status string, requestedAt *time.Time) {
		reqAt := time.Time{}
		if requestedAt != nil {
			reqAt = *requestedAt
		}
		if existing, ok := merged[orgID]; ok {
			existing.TotalAmount += grandTotal
			existing.NetPayout += netPayout
			existing.BookingCount++
			if reqAt.After(existing.RequestedAt) {
				existing.RequestedAt = reqAt
			}
		} else {
			var org models.Organizer
			config.DB.Where("id = ?", orgID).First(&org)

			merged[orgID] = &PayoutRequest{
				OrganizerID:    orgID,
				OrganizerName:  org.Name,
				OrganizerEmail: org.Email,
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
		query := config.DB.Where("payout_status IN ?", []string{"pending_approval", "approved", "rejected"})
		if organizerID != "" {
			query = query.Where("organizer_id = ?", organizerID)
		}
		if itemID != "" {
			query = query.Where("event_id = ?", itemID)
		}
		query = applyDateFilter(query, dateFilter, startDateStr, endDateStr)
		if err := query.Find(&bookings).Error; err == nil {
			for _, b := range bookings {
				addBooking(b.OrganizerID, b.GrandTotal, b.NetPayout, b.PayoutStatus, b.PayoutRequestedAt)
			}
		}
	}

	if category == "play" || category == "" {
		var bookings []models.PlayBooking
		query := config.DB.Where("payout_status IN ?", []string{"pending_approval", "approved", "rejected"})
		if organizerID != "" {
			query = query.Where("organizer_id = ?", organizerID)
		}
		if itemID != "" {
			query = query.Where("play_id = ?", itemID)
		}
		query = applyDateFilter(query, dateFilter, startDateStr, endDateStr)
		if err := query.Find(&bookings).Error; err == nil {
			for _, b := range bookings {
				addBooking(b.OrganizerID, b.GrandTotal, b.NetPayout, b.PayoutStatus, b.PayoutRequestedAt)
			}
		}
	}

	if category == "dining" || category == "" {
		var bookings []models.DiningBooking
		query := config.DB.Where("payout_status IN ?", []string{"pending_approval", "approved", "rejected"})
		if organizerID != "" {
			query = query.Where("organizer_id = ?", organizerID)
		}
		if itemID != "" {
			query = query.Where("dining_id = ?", itemID)
		}
		query = applyDateFilter(query, dateFilter, startDateStr, endDateStr)
		if err := query.Find(&bookings).Error; err == nil {
			for _, b := range bookings {
				addBooking(b.OrganizerID, b.GrandTotal, b.NetPayout, b.PayoutStatus, b.PayoutRequestedAt)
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
		OrganizerID string `json:"organizer_id"`
		Action      string `json:"action"` // approve, reject
		Reason      string `json:"reason"`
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
		config.DB.Model(&models.Booking{}).Where("organizer_id = ? AND payout_status = ?", req.OrganizerID, "pending_approval").Updates(updateFields)
		config.DB.Model(&models.PlayBooking{}).Where("organizer_id = ? AND payout_status = ?", req.OrganizerID, "pending_approval").Updates(updateFields)
		config.DB.Model(&models.DiningBooking{}).Where("organizer_id = ? AND payout_status = ?", req.OrganizerID, "pending_approval").Updates(updateFields)
		return c.JSON(fiber.Map{"message": "payout rejected"})
	}

	if req.Action == "approve" {
		var netPayoutSum float64

		var bE []models.Booking
		config.DB.Where("organizer_id = ? AND payout_status = ?", req.OrganizerID, "pending_approval").Find(&bE)
		for _, b := range bE {
			netPayoutSum += b.NetPayout
		}

		var bP []models.PlayBooking
		config.DB.Where("organizer_id = ? AND payout_status = ?", req.OrganizerID, "pending_approval").Find(&bP)
		for _, b := range bP {
			netPayoutSum += b.NetPayout
		}

		var bD []models.DiningBooking
		config.DB.Where("organizer_id = ? AND payout_status = ?", req.OrganizerID, "pending_approval").Find(&bD)
		for _, b := range bD {
			netPayoutSum += b.NetPayout
		}

		updateFields := map[string]interface{}{
			"payout_status":      "approved",
			"payout_processed":   true,
			"payout_date":        time.Now(),
			"payout_approved_at": time.Now(),
			"manual_payout":      true,
		}

		config.DB.Model(&models.Booking{}).Where("organizer_id = ? AND payout_status = ?", req.OrganizerID, "pending_approval").Updates(updateFields)
		config.DB.Model(&models.PlayBooking{}).Where("organizer_id = ? AND payout_status = ?", req.OrganizerID, "pending_approval").Updates(updateFields)
		config.DB.Model(&models.DiningBooking{}).Where("organizer_id = ? AND payout_status = ?", req.OrganizerID, "pending_approval").Updates(updateFields)

		return c.JSON(fiber.Map{
			"message": "payout approved (mark for manual settlement)",
			"amount":  netPayoutSum,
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
	queryE := config.DB.Where("organizer_id = ? AND payout_status IN ?", orgID, []string{"pending_approval", "approved"})
	if itemID != "" {
		queryE = queryE.Where("event_id = ?", itemID)
	}
	queryE = applyDateFilter(queryE, dateFilter, startDateStr, endDateStr)
	if err := queryE.Find(&bE).Error; err == nil {
		for _, b := range bE {
			results = append(results, fiber.Map{
				"id":               b.ID,
				"booking_id":       b.BookingID,
				"booking_category": "event",
				"grand_total":      b.GrandTotal,
				"net_payout":        b.NetPayout,
				"status":           b.Status,
				"booked_at":        b.BookedAt,
				"user_name":        b.UserName,
				"user_email":       b.UserEmail,
				"user_phone":       b.UserPhone,
			})
		}
	}

	// 2. Play Bookings
	var bP []models.PlayBooking
	queryP := config.DB.Where("organizer_id = ? AND payout_status IN ?", orgID, []string{"pending_approval", "approved"})
	if itemID != "" {
		queryP = queryP.Where("play_id = ?", itemID)
	}
	queryP = applyDateFilter(queryP, dateFilter, startDateStr, endDateStr)
	if err := queryP.Find(&bP).Error; err == nil {
		for _, b := range bP {
			results = append(results, fiber.Map{
				"id":               b.ID,
				"booking_id":       b.BookingID,
				"booking_category": "play",
				"grand_total":      b.GrandTotal,
				"net_payout":        b.NetPayout,
				"status":           b.Status,
				"booked_at":        b.BookedAt,
				"user_name":        b.UserName,
				"user_email":       b.UserEmail,
				"user_phone":       b.UserPhone,
			})
		}
	}

	// 3. Dining Bookings
	var bD []models.DiningBooking
	queryD := config.DB.Where("organizer_id = ? AND payout_status IN ?", orgID, []string{"pending_approval", "approved"})
	if itemID != "" {
		queryD = queryD.Where("dining_id = ?", itemID)
	}
	queryD = applyDateFilter(queryD, dateFilter, startDateStr, endDateStr)
	if err := queryD.Find(&bD).Error; err == nil {
		for _, b := range bD {
			results = append(results, fiber.Map{
				"id":               b.ID,
				"booking_id":       b.BookingID,
				"booking_category": "dining",
				"grand_total":      b.GrandTotal,
				"net_payout":        b.NetPayout,
				"status":           b.Status,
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

	var orgs []models.Organizer
	query := config.DB.Model(&models.Organizer{})
	if vertical != "" {
		query = query.Where(
			"organizer_category @> ? OR category_status ->> ? = ?",
			fmt.Sprintf(`["%s"]`, vertical), vertical, "approved",
		)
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
