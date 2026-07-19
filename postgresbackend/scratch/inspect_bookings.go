package main

import (
	"encoding/json"
	"fmt"
	"log"
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/models"
	bookingsvc "ticpin-backend/services/booking"
)

func mapBookingStatus(dbStatus string) string {
	normalized := strings.ToLower(strings.TrimSpace(dbStatus))
	switch normalized {
	case "booked", "confirmed", "completed", "checked_in", "checked_out":
		return "Successful"
	case "cancelled", "refunded", "pending_refund", "refund_failed":
		return "Cancelled"
	default:
		return "Failed"
	}
}

func main() {
	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		log.Fatalf("Failed to connect to DB: %v", err)
	}

	itemID := "a870eb01-8ab9-4a5d-abfa-3ce2a55e2ddb"

	var eventBookings []models.Booking
	db := config.DB.Preload("Tickets").Model(&models.Booking{}).Where("event_id = ?", itemID)

	if err := db.Order("created_at desc").Find(&eventBookings).Error; err != nil {
		log.Fatalf("Error: %v", err)
	}

	fmt.Printf("Fetched %d event bookings\n", len(eventBookings))

	for _, b := range eventBookings {
		bookingsvc.PopulateTaxesAndBranding(&b)
		mappedStatus := mapBookingStatus(b.Status)

		m := map[string]interface{}{
			"id":            b.ID,
			"bookingId":     b.BookingID,
			"itemId":        b.EventID,
			"userName":      b.UserName,
			"userEmail":     b.UserEmail,
			"grandTotal":    b.GrandTotal,
			"netPayout":     b.NetPayout,
			"payoutStatus":  b.PayoutStatus,
			"status":        mappedStatus,
			"bookedAt":      b.BookedAt,
			"date":          b.BookedAt.Format("2006-01-02 15:04"),
			"created_at":    b.BookedAt,
		}
		bytes, _ := json.MarshalIndent(m, "", "  ")
		fmt.Println(string(bytes))
	}
}
