package payouts

import (
	"encoding/json"
	"fmt"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"

	"github.com/gofiber/fiber/v2"
	"gorm.io/gorm"
)

type TriggerPayoutRequest struct {
	BookingIDs []string `json:"booking_ids"`
}

func getOrgItems(organizerID string) ([]string, []string, []string) {
	var eventIDs, playIDs, diningIDs []string

	config.DB.Model(&models.Event{}).Where("organizer_id = ?", organizerID).Pluck("id", &eventIDs)
	config.DB.Model(&models.Play{}).Where("organizer_id = ?", organizerID).Pluck("id", &playIDs)
	config.DB.Model(&models.Dining{}).Where("organizer_id = ?", organizerID).Pluck("id", &diningIDs)

	return eventIDs, playIDs, diningIDs
}

func structToMap(val interface{}, category string) map[string]interface{} {
	data, _ := json.Marshal(val)
	var m map[string]interface{}
	_ = json.Unmarshal(data, &m)
	if m != nil {
		m["booking_category"] = category
	}
	return m
}

func GetPayoutsList(c *fiber.Ctx) error {
	authOrgID, ok := c.Locals("organizerId").(string)
	if !ok || authOrgID == "" {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized"})
	}

	filterType := c.Query("filter", "all")
	categoryFilter := c.Query("category", "all")
	itemID := c.Query("item_id", "")

	eventIDs, playIDs, diningIDs := getOrgItems(authOrgID)

	var dateFilterQuery string
	var dateFilterArgs []interface{}
	now := time.Now()
	todayStart := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())

	switch filterType {
	case "today":
		dateFilterQuery = "booked_at >= ?"
		dateFilterArgs = []interface{}{todayStart}
	case "yesterday":
		yesterdayStart := todayStart.AddDate(0, 0, -1)
		dateFilterQuery = "booked_at >= ? AND booked_at < ?"
		dateFilterArgs = []interface{}{yesterdayStart, todayStart}
	case "3days":
		dateFilterQuery = "booked_at >= ?"
		dateFilterArgs = []interface{}{todayStart.AddDate(0, 0, -3)}
	case "week":
		dateFilterQuery = "booked_at >= ?"
		dateFilterArgs = []interface{}{now.AddDate(0, 0, -7)}
	case "month":
		dateFilterQuery = "booked_at >= ?"
		dateFilterArgs = []interface{}{now.AddDate(0, -1, 0)}
	case "2month":
		dateFilterQuery = "booked_at >= ?"
		dateFilterArgs = []interface{}{now.AddDate(0, -2, 0)}
	case "3month":
		dateFilterQuery = "booked_at >= ?"
		dateFilterArgs = []interface{}{now.AddDate(0, -3, 0)}
	case "year":
		dateFilterQuery = "booked_at >= ?"
		dateFilterArgs = []interface{}{now.AddDate(-1, 0, 0)}
	case "custom":
		startDateStr := c.Query("start_date", "")
		endDateStr := c.Query("end_date", "")
		if startDateStr != "" && endDateStr != "" {
			startDate, _ := time.Parse("2006-01-02", startDateStr)
			endDate, _ := time.Parse("2006-01-02", endDateStr)
			endDate = endDate.Add(24 * time.Hour).Add(-time.Second)
			dateFilterQuery = "booked_at >= ? AND booked_at <= ?"
			dateFilterArgs = []interface{}{startDate, endDate}
		}
	}

	buildQuery := func(tx *gorm.DB, idField string, ids []string) *gorm.DB {
		matchIDs := ids
		if itemID != "" {
			belongs := false
			for _, id := range ids {
				if id == itemID {
					belongs = true
					break
				}
			}
			if belongs {
				matchIDs = []string{itemID}
			} else {
				matchIDs = []string{}
			}
		}

		q := tx.Where(idField+" IN ?", matchIDs).
			Where("status IN ?", []string{"booked", "confirmed", "cancelled"})

		if dateFilterQuery != "" {
			q = q.Where(dateFilterQuery, dateFilterArgs...)
		}
		return q
	}

	var allBookings []interface{}

	if (categoryFilter == "all" || categoryFilter == "event") && len(eventIDs) > 0 {
		var eb []models.Booking
		buildQuery(config.DB, "event_id", eventIDs).Find(&eb)
		for _, b := range eb {
			allBookings = append(allBookings, structToMap(b, "event"))
		}
	}

	if (categoryFilter == "all" || categoryFilter == "play") && len(playIDs) > 0 {
		var pb []models.PlayBooking
		buildQuery(config.DB, "play_id", playIDs).Find(&pb)
		for _, b := range pb {
			allBookings = append(allBookings, structToMap(b, "play"))
		}
	}

	if (categoryFilter == "all" || categoryFilter == "dining") && len(diningIDs) > 0 {
		var db []models.DiningBooking
		buildQuery(config.DB, "dining_id", diningIDs).Find(&db)
		for _, b := range db {
			allBookings = append(allBookings, structToMap(b, "dining"))
		}
	}

	return c.JSON(fiber.Map{
		"bookings": allBookings,
	})
}

func TriggerPayout(c *fiber.Ctx) error {
	authOrgID, ok := c.Locals("organizerId").(string)
	if !ok || authOrgID == "" {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized"})
	}

	var req TriggerPayoutRequest
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request"})
	}

	if len(req.BookingIDs) == 0 {
		return c.Status(400).JSON(fiber.Map{"error": "no bookings selected"})
	}

	eventIDs, playIDs, diningIDs := getOrgItems(authOrgID)

	commissionRate := 0.05
	now := time.Now()

	var totalUpdated int64
	var totalAmount float64
	var netPayout float64

	err := config.DB.Transaction(func(tx *gorm.DB) error {
		totalUpdated = 0
		totalAmount = 0
		netPayout = 0

		if len(eventIDs) > 0 {
			var bookings []models.Booking
			q := tx.Where("id IN ?", req.BookingIDs).Where("event_id IN ?", eventIDs).
				Where("status IN ?", []string{"booked", "confirmed", "cancelled"}).
				Where("payout_processed = ? OR payout_processed IS NULL", false).
				Where("payout_status NOT IN ?", []string{"pending_approval", "approved"})

			if err := q.Find(&bookings).Error; err != nil {
				return err
			}

			for i := range bookings {
				gt := bookings[i].GrandTotal
				if gt <= 0 {
					continue
				}
				net := gt * (1 - commissionRate)
				totalAmount += gt
				netPayout += net
				totalUpdated++

				err := tx.Model(&bookings[i]).Updates(map[string]interface{}{
					"payout_status":       "pending_approval",
					"payout_requested_at": now,
					"commission_rate":     commissionRate,
					"net_payout":          net,
				}).Error
				if err != nil {
					return err
				}
			}
		}

		if len(playIDs) > 0 {
			var bookings []models.PlayBooking
			q := tx.Where("id IN ?", req.BookingIDs).Where("play_id IN ?", playIDs).
				Where("status IN ?", []string{"booked", "confirmed", "cancelled"}).
				Where("payout_processed = ? OR payout_processed IS NULL", false).
				Where("payout_status NOT IN ?", []string{"pending_approval", "approved"})

			if err := q.Find(&bookings).Error; err != nil {
				return err
			}

			for i := range bookings {
				gt := bookings[i].GrandTotal
				if gt <= 0 {
					continue
				}
				net := gt * (1 - commissionRate)
				totalAmount += gt
				netPayout += net
				totalUpdated++

				err := tx.Model(&bookings[i]).Updates(map[string]interface{}{
					"payout_status":       "pending_approval",
					"payout_requested_at": now,
					"commission_rate":     commissionRate,
					"net_payout":          net,
				}).Error
				if err != nil {
					return err
				}
			}
		}

		if len(diningIDs) > 0 {
			var bookings []models.DiningBooking
			q := tx.Where("id IN ?", req.BookingIDs).Where("dining_id IN ?", diningIDs).
				Where("status IN ?", []string{"booked", "confirmed", "cancelled"}).
				Where("payout_processed = ? OR payout_processed IS NULL", false).
				Where("payout_status NOT IN ?", []string{"pending_approval", "approved"})

			if err := q.Find(&bookings).Error; err != nil {
				return err
			}

			for i := range bookings {
				gt := bookings[i].GrandTotal
				if gt <= 0 {
					continue
				}
				net := gt * (1 - commissionRate)
				totalAmount += gt
				netPayout += net
				totalUpdated++

				err := tx.Model(&bookings[i]).Updates(map[string]interface{}{
					"payout_status":       "pending_approval",
					"payout_requested_at": now,
					"commission_rate":     commissionRate,
					"net_payout":          net,
				}).Error
				if err != nil {
					return err
				}
			}
		}

		return nil
	})

	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to process payout request"})
	}

	if totalUpdated == 0 {
		return c.Status(400).JSON(fiber.Map{"error": "no eligible bookings found for payout request"})
	}

	fmt.Printf("DEBUG: Payout requested by organizer %s. Gross: %.2f Net: %.2f Bookings flagged: %d\n", authOrgID, totalAmount, netPayout, totalUpdated)

	return c.JSON(fiber.Map{
		"message":        "payout request sent for admin approval",
		"updated_count":  totalUpdated,
		"gross_amount":   totalAmount,
		"net_payout_sum": netPayout,
	})
}
