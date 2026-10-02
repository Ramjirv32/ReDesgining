package analytics

import (
	"fmt"
	"math"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"ticpin-backend/services/bookingstatus"
	"time"

	"github.com/gofiber/fiber/v2"
)

var istLoc = time.FixedZone("IST", 5*3600+1800)

type ChartPoint struct {
	Date      string  `json:"date"`
	Collected float64 `json:"collected"`
	Refunded  float64 `json:"refunded"`
}

// GetOrganizerAnalytics returns overview sales and payouts metrics for the organizer portal
func GetOrganizerAnalytics(c *fiber.Ctx) error {
	orgID, ok := c.Locals("organizerId").(string)
	if !ok || orgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "Unauthorized"})
	}

	filter := c.Query("filter", "all")
	var filterDate time.Time
	var endDate time.Time
	if filter == "custom" {
		var err error
		filterDate, err = time.ParseInLocation("2006-01-02", c.Query("start_date"), istLoc)
		if err != nil {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "valid start_date is required"})
		}
		endDate, err = time.ParseInLocation("2006-01-02", c.Query("end_date"), istLoc)
		if err != nil || endDate.Before(filterDate) {
			return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "valid end_date on or after start_date is required"})
		}
		endDate = time.Date(endDate.Year(), endDate.Month(), endDate.Day(), 23, 59, 59, 999999999, istLoc)
	}
	now := time.Now().In(istLoc)
	switch filter {
	case "week":
		filterDate = now.AddDate(0, 0, -7)
	case "month":
		filterDate = now.AddDate(0, -1, 0)
	}

	// 1. Query all active bookings for this organizer
	var eventBookings []models.Booking
	ebQuery := config.DB.Where("organizer_id = ? AND status IN ?", orgID, bookingstatus.SaleStatuses())
	if !filterDate.IsZero() {
		if filter == "custom" {
			ebQuery = ebQuery.Where("created_at >= ? AND created_at <= ?", filterDate, endDate)
		} else {
			ebQuery = ebQuery.Where("created_at >= ?", filterDate)
		}
	}
	if err := ebQuery.Find(&eventBookings).Error; err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	var playBookings []models.PlayBooking
	pbQuery := config.DB.Where("organizer_id = ? AND status IN ?", orgID, bookingstatus.SaleStatuses())
	if !filterDate.IsZero() {
		if filter == "custom" {
			pbQuery = pbQuery.Where("created_at >= ? AND created_at <= ?", filterDate, endDate)
		} else {
			pbQuery = pbQuery.Where("created_at >= ?", filterDate)
		}
	}
	if err := pbQuery.Find(&playBookings).Error; err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	var diningBookings []models.DiningBooking
	dbQuery := config.DB.Where("organizer_id = ? AND status IN ?", orgID, bookingstatus.SaleStatuses())
	if !filterDate.IsZero() {
		if filter == "custom" {
			dbQuery = dbQuery.Where("created_at >= ? AND created_at <= ?", filterDate, endDate)
		} else {
			dbQuery = dbQuery.Where("created_at >= ?", filterDate)
		}
	}
	if err := dbQuery.Find(&diningBookings).Error; err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	// 2. Compute collected, refunded, and net revenues
	var totalCollected, totalRefunded float64
	var totalBookings int

	for _, b := range eventBookings {
		totalCollected += b.GrandTotal
		totalRefunded += b.RefundAmount
		totalBookings++
	}
	for _, b := range playBookings {
		totalCollected += b.GrandTotal
		totalRefunded += b.RefundAmount
		totalBookings++
	}
	for _, b := range diningBookings {
		totalCollected += b.GrandTotal
		totalRefunded += b.RefundAmount
		totalBookings++
	}

	// 3. Construct timeline chart data based on filter
	numDays := 90
	switch filter {
	case "week":
		numDays = 7
	case "month":
		numDays = 30
	case "custom":
		numDays = int(endDate.Sub(filterDate).Hours()/24) + 1
		if numDays > 366 {
			numDays = 366
		}
	}

	chartMap := make(map[string]*ChartPoint)
	for i := numDays - 1; i >= 0; i-- {
		baseDate := now
		if filter == "custom" {
			baseDate = endDate
		}
		d := baseDate.AddDate(0, 0, -i).Format("2006-01-02")
		chartMap[d] = &ChartPoint{Date: d, Collected: 0, Refunded: 0}
	}

	for _, b := range eventBookings {
		dStr := b.BookedAt.In(istLoc).Format("2006-01-02")
		if pt, ok := chartMap[dStr]; ok {
			pt.Collected += b.GrandTotal
			pt.Refunded += b.RefundAmount
		}
	}
	for _, b := range playBookings {
		dStr := b.BookedAt.In(istLoc).Format("2006-01-02")
		if pt, ok := chartMap[dStr]; ok {
			pt.Collected += b.GrandTotal
			pt.Refunded += b.RefundAmount
		}
	}
	for _, b := range diningBookings {
		dStr := b.BookedAt.In(istLoc).Format("2006-01-02")
		if pt, ok := chartMap[dStr]; ok {
			pt.Collected += b.GrandTotal
			pt.Refunded += b.RefundAmount
		}
	}

	chartData := make([]ChartPoint, 0, numDays)
	for i := numDays - 1; i >= 0; i-- {
		d := now.AddDate(0, 0, -i).Format("2006-01-02")
		if pt, ok := chartMap[d]; ok {
			chartData = append(chartData, *pt)
		}
	}

	// 4. Query payout settlements metrics
	var payouts []models.PayoutSettlement
	if err := config.DB.Where("organizer_id = ?", orgID).Find(&payouts).Error; err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	var totalPayout, pendingPayout, approvedPayout, rejectedPayout float64
	for _, p := range payouts {
		totalPayout += p.Amount
		switch p.Status {
		case "pending":
			pendingPayout += p.Amount
		case "approved", "processed":
			approvedPayout += p.Amount
		case "rejected":
			rejectedPayout += p.Amount
		}
	}

	return c.JSON(fiber.Map{
		"totalCollectedAmount":   totalCollected,
		"totalRefundedAmount":    totalRefunded,
		"totalNetRevenue":        totalCollected - totalRefunded,
		"totalBookings":          totalBookings,
		"chartData":              chartData,
		"totalPayoutAmount":      totalPayout,
		"pendingPayoutAmount":    pendingPayout,
		"approvedPayoutAmount":   approvedPayout,
		"rejected_payout_amount": rejectedPayout,
	})
}

type InventoryRow struct {
	Category       string  `json:"category"`
	PercentageSold float64 `json:"percentage_sold"`
	Sold           int     `json:"sold"`
	Capacity       int     `json:"capacity"`
}

type VelocityRow struct {
	Category string `json:"category"`
	Velocity string `json:"velocity"`
	Rate     string `json:"rate"`
}

type RevenueTierRow struct {
	Category            string  `json:"category"`
	Price               float64 `json:"price"`
	Sold                int     `json:"sold"`
	RevenueContribution float64 `json:"revenue_contribution"`
	Revenue             float64 `json:"revenue"`
}

// GetOrganizerTicketsOverview compiles ticket statistics for the organizer's active event
func GetOrganizerTicketsOverview(c *fiber.Ctx) error {
	orgID, ok := c.Locals("organizerId").(string)
	if !ok || orgID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "Unauthorized"})
	}

	now := time.Now()

	// 1. Fetch the organizer's soonest upcoming approved event (by event date),
	//    falling back to most-recently-created if no future events exist.
	var latestEvent models.Event
	err := config.DB.Preload("TicketCategories").
		Where("organizer_id = ? AND status = ? AND date >= ?", orgID, "approved", now.Format("2006-01-02")).
		Order("date ASC").First(&latestEvent).Error
	if err != nil {
		// No upcoming event — fall back to most recent approved
		err = config.DB.Preload("TicketCategories").
			Where("organizer_id = ? AND status = ?", orgID, "approved").
			Order("created_at DESC").First(&latestEvent).Error
	}
	if err != nil {
		// No approved event at all — try any event
		err = config.DB.Preload("TicketCategories").
			Where("organizer_id = ?", orgID).
			Order("created_at DESC").First(&latestEvent).Error
	}

	if err != nil {
		// Fallback empty response
		return c.JSON(fiber.Map{
			"total_tickets_sold":   0,
			"total_revenue":        0,
			"overall_capacity":     0,
			"capacity_sold":        0,
			"total_capacity_limit": 0,
			"inventory_status":     []interface{}{},
			"sales_velocity":       []interface{}{},
			"revenue_by_tier":      []interface{}{},
			"active_event_name":    "No Events Found",
		})
	}

	// 2. Query event's bookings — AfterFind already loads Tickets via Association,
	//    so we do NOT Preload to avoid the double query.
	var bookings []models.Booking
	if err := config.DB.
		Where("event_id = ? AND status IN ?", latestEvent.ID, bookingstatus.SaleStatuses()).
		Find(&bookings).Error; err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	// 3. Compile stats per category
	categorySoldMap := make(map[string]int)
	categoryRevenueMap := make(map[string]float64)
	var totalTicketsSold int
	var totalRevenue float64

	for _, b := range bookings {
		totalRevenue += b.GrandTotal
		for _, t := range b.Tickets {
			categorySoldMap[t.Category] += t.Quantity
			categoryRevenueMap[t.Category] += float64(t.Quantity) * t.Price
			totalTicketsSold += t.Quantity
		}
	}

	var totalCapacityLimit int
	for _, cat := range latestEvent.TicketCategories {
		totalCapacityLimit += cat.Capacity
	}

	overallCapacity := 0.0
	if totalCapacityLimit > 0 {
		overallCapacity = (float64(totalTicketsSold) / float64(totalCapacityLimit)) * 100
		overallCapacity = math.Round(overallCapacity*10) / 10
	}

	inventoryStatusList := []InventoryRow{}
	salesVelocityList := []VelocityRow{}
	revenueByTierList := []RevenueTierRow{}

	daysSinceCreation := time.Since(latestEvent.CreatedAt).Hours() / 24.0
	if daysSinceCreation < 1.0 {
		daysSinceCreation = 1.0
	}

	for _, cat := range latestEvent.TicketCategories {
		sold := categorySoldMap[cat.Name]
		rev := categoryRevenueMap[cat.Name]

		// Inventory Row
		pctSold := 0.0
		if cat.Capacity > 0 {
			pctSold = (float64(sold) / float64(cat.Capacity)) * 100
			pctSold = math.Round(pctSold*10) / 10
		}
		inventoryStatusList = append(inventoryStatusList, InventoryRow{
			Category:       cat.Name,
			PercentageSold: pctSold,
			Sold:           sold,
			Capacity:       cat.Capacity,
		})

		// Velocity Row
		dailyRate := float64(sold) / daysSinceCreation
		velocity := "Low"
		if dailyRate > 10.0 {
			velocity = "High"
		} else if dailyRate > 3.0 {
			velocity = "Medium"
		}
		salesVelocityList = append(salesVelocityList, VelocityRow{
			Category: cat.Name,
			Velocity: velocity,
			Rate:     fmt.Sprintf("%.1f tickets/day", dailyRate),
		})

		// Revenue By Tier
		revContrib := 0.0
		if totalRevenue > 0 {
			revContrib = (rev / totalRevenue) * 100
			revContrib = math.Round(revContrib*10) / 10
		}
		revenueByTierList = append(revenueByTierList, RevenueTierRow{
			Category:            cat.Name,
			Price:               cat.Price,
			Sold:                sold,
			RevenueContribution: revContrib,
			Revenue:             rev,
		})
	}

	return c.JSON(fiber.Map{
		"total_tickets_sold":   totalTicketsSold,
		"total_revenue":        totalRevenue,
		"overall_capacity":     overallCapacity,
		"capacity_sold":        totalTicketsSold,
		"total_capacity_limit": totalCapacityLimit,
		"inventory_status":     inventoryStatusList,
		"sales_velocity":       salesVelocityList,
		"revenue_by_tier":      revenueByTierList,
		"active_event_name":    latestEvent.Name,
	})
}
