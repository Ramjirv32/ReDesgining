package main

import (
	"fmt"
	"log"
	"os"
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/joho/godotenv"
)

func main() {
	_ = godotenv.Load("../.env")
	_ = godotenv.Load(".env")
	
	dsn := os.Getenv("DATABASE_URL")
	config.InitConfig()
	config.Cfg.PostgresDSN = dsn
	if err := config.ConnectDB(); err != nil {
		log.Fatalf("ConnectDB failed: %v", err)
	}

	eventID := "95c4f2e0-a24e-41c7-8d9b-f196d6432161"

	// 1. Delete reservation tickets
	var reservationIDs []string
	if err := config.DB.Model(&models.EventReservation{}).Where("event_id = ?", eventID).Pluck("id", &reservationIDs).Error; err == nil && len(reservationIDs) > 0 {
		if err := config.DB.Unscoped().Where("reservation_id IN ?", reservationIDs).Delete(&models.ReservationTicket{}).Error; err != nil {
			fmt.Printf("Warning deleting reservation tickets: %v\n", err)
		} else {
			fmt.Printf("Deleted reservation tickets for %d reservations\n", len(reservationIDs))
		}
	}

	// 2. Delete event reservations
	if err := config.DB.Unscoped().Where("event_id = ?", eventID).Delete(&models.EventReservation{}).Error; err != nil {
		fmt.Printf("Warning deleting event reservations: %v\n", err)
	} else {
		fmt.Println("Deleted event reservations")
	}

	// 3. Delete booking tickets
	var bookingIDs []string
	if err := config.DB.Model(&models.Booking{}).Where("event_id = ?", eventID).Pluck("id", &bookingIDs).Error; err == nil && len(bookingIDs) > 0 {
		if err := config.DB.Unscoped().Where("booking_id IN ?", bookingIDs).Delete(&models.BookingTicket{}).Error; err != nil {
			fmt.Printf("Warning deleting booking tickets: %v\n", err)
		} else {
			fmt.Printf("Deleted booking tickets for %d bookings\n", len(bookingIDs))
		}
	}

	// 4. Delete bookings
	if err := config.DB.Unscoped().Where("event_id = ?", eventID).Delete(&models.Booking{}).Error; err != nil {
		fmt.Printf("Warning deleting bookings: %v\n", err)
	} else {
		fmt.Println("Deleted bookings")
	}

	// 5. Delete ticket categories
	if err := config.DB.Unscoped().Where("event_id = ?", eventID).Delete(&models.TicketCategory{}).Error; err != nil {
		fmt.Printf("Warning deleting ticket categories: %v\n", err)
	} else {
		fmt.Println("Deleted ticket categories")
	}

	fmt.Println("Database cleanup of testing data completed successfully!")
}
