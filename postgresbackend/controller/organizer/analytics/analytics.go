package analytics

import (
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"

	"github.com/gofiber/fiber/v2"
	"gorm.io/gorm"
)

type AnalyticsResponse struct {
	TotalCollectedAmount float64           `json:"total_collected_amount"`
	TotalRefundedAmount  float64           `json:"total_refunded_amount"`
	TotalNetRevenue      float64           `json:"total_net_revenue"`
	TotalPayoutAmount    float64           `json:"total_payout_amount"`
	TotalBookings        int               `json:"total_bookings"`
	ChartData            []DailyChartData  `json:"chart_data"`
}

type DailyChartData struct {
	Date      string  `json:"date"`
	Collected float64 `json:"collected"`
	Refunded  float64 `json:"refunded"`
	Payout    float64 `json:"payout"`
}

func getOrgItems(organizerID string) ([]string, []string, []string) {
	var eventIDs, playIDs, diningIDs []string

	config.DB.Model(&models.Event{}).Where("organizer_id = ?", organizerID).Pluck("id", &eventIDs)
	config.DB.Model(&models.Play{}).Where("organizer_id = ?", organizerID).Pluck("id", &playIDs)
	config.DB.Model(&models.Dining{}).Where("organizer_id = ?", organizerID).Pluck("id", &diningIDs)

	return eventIDs, playIDs, diningIDs
}

func GetOrganizerAnalytics(c *fiber.Ctx) error {
	authOrgID, ok := c.Locals("organizerId").(string)
	if !ok || authOrgID == "" {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized"})
	}

	filterType := c.Query("filter", "all")

	eventIDs, playIDs, diningIDs := getOrgItems(authOrgID)

	var dateFilterQuery string
	var dateFilterArgs []interface{}
	now := time.Now()
	if filterType == "week" {
		dateFilterQuery = "booked_at >= ?"
		dateFilterArgs = []interface{}{now.AddDate(0, 0, -7)}
	} else if filterType == "month" {
		dateFilterQuery = "booked_at >= ?"
		dateFilterArgs = []interface{}{now.AddDate(0, -1, 0)}
	}

	buildQuery := func(tx *gorm.DB, idField string, ids []string) *gorm.DB {
		q := tx.Where(idField+" IN ?", ids).
			Where("status IN ?", []string{"booked", "confirmed", "cancelled"})
		if dateFilterQuery != "" {
			q = q.Where(dateFilterQuery, dateFilterArgs...)
		}
		return q
	}

	var allEventBookings []models.Booking
	if len(eventIDs) > 0 {
		buildQuery(config.DB, "event_id", eventIDs).Find(&allEventBookings)
	}

	var allPlayBookings []models.PlayBooking
	if len(playIDs) > 0 {
		buildQuery(config.DB, "play_id", playIDs).Find(&allPlayBookings)
	}

	var allDiningBookings []models.DiningBooking
	if len(diningIDs) > 0 {
		buildQuery(config.DB, "dining_id", diningIDs).Find(&allDiningBookings)
	}

	var resp AnalyticsResponse
	resp.TotalBookings = len(allEventBookings) + len(allPlayBookings) + len(allDiningBookings)

	dailyAgg := make(map[string]*DailyChartData)

	processBooking := func(bookedAt time.Time, grandTotal, refundAmount, netPayout float64, payoutProcessed bool) {
		resp.TotalCollectedAmount += grandTotal
		resp.TotalRefundedAmount += refundAmount

		payoutAmount := 0.0
		if payoutProcessed {
			if netPayout > 0 {
				payoutAmount = netPayout
			} else {
				payoutAmount = grandTotal * 0.95
			}
			resp.TotalPayoutAmount += payoutAmount
		}

		dateStr := bookedAt.Format("2006-01-02")
		if _, exists := dailyAgg[dateStr]; !exists {
			dailyAgg[dateStr] = &DailyChartData{Date: dateStr}
		}
		dailyAgg[dateStr].Collected += grandTotal
		dailyAgg[dateStr].Refunded += refundAmount
		dailyAgg[dateStr].Payout += payoutAmount
	}

	for _, b := range allEventBookings {
		processBooking(b.BookedAt, b.GrandTotal, b.RefundAmount, b.NetPayout, b.PayoutProcessed)
	}

	for _, b := range allPlayBookings {
		processBooking(b.BookedAt, b.GrandTotal, b.RefundAmount, b.NetPayout, b.PayoutProcessed)
	}

	for _, b := range allDiningBookings {
		processBooking(b.BookedAt, b.GrandTotal, b.RefundAmount, b.NetPayout, b.PayoutProcessed)
	}

	resp.TotalNetRevenue = resp.TotalCollectedAmount - resp.TotalRefundedAmount
	resp.ChartData = []DailyChartData{}

	for _, v := range dailyAgg {
		resp.ChartData = append(resp.ChartData, *v)
	}

	return c.JSON(resp)
}
