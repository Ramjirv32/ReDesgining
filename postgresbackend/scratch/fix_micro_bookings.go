package main

import (
	"fmt"
	"log"
	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	cachesvc "ticpin-backend/services/cache"
)

func main() {
	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		log.Fatalf("Failed to connect to DB: %v", err)
	}

	var bookings []models.Booking
	if err := config.DB.Where("grand_total > 0 AND grand_total < 1.0").Find(&bookings).Error; err != nil {
		log.Fatalf("Failed to fetch bookings: %v", err)
	}

	fmt.Printf("Found %d bookings with grand_total < 1.0:\n", len(bookings))
	for _, b := range bookings {
		fmt.Printf("Updating BookingID: %s, EventID: %s, Old GrandTotal: %.2f -> New: 1.00\n", b.BookingID, b.EventID, b.GrandTotal)
		
		config.DB.Model(&models.Booking{}).Where("id = ?", b.ID).Updates(map[string]interface{}{
			"grand_total":     1.00,
			"total_payable":   1.00,
			"discount_amount": 0.00,
		})

		// Also update manual booking if exists
		config.DB.Model(&models.ManualBooking{}).Where("booking_id = ?", b.BookingID).Updates(map[string]interface{}{
			"grand_total": 1.00,
		})

		cachesvc.InvalidateOrganizerCache(b.OrganizerID)
		cachesvc.InvalidateEventCache(b.EventID)
	}

	// Invalidate global event caches
	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("event")

	fmt.Println("Successfully updated bookings and flushed cache!")
}
