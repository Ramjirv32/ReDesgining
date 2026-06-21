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
	if dsn == "" {
		dsn = "host=localhost user=postgres password=postgres dbname=ticpin port=5432 sslmode=disable"
	}
	fmt.Printf("DSN used: %s\n", dsn)

	config.InitConfig()
	config.Cfg.PostgresDSN = dsn
	if err := config.ConnectDB(); err != nil {
		log.Fatalf("ConnectDB failed: %v", err)
	}

	var vbList []models.VerifiedBooking
	if err := config.DB.Find(&vbList).Error; err != nil {
		log.Fatalf("Failed to fetch verified bookings: %v", err)
	}
	fmt.Println("=== VERIFIED BOOKINGS ===")
	for _, vb := range vbList {
		fmt.Printf("ID: %d | BookingID: %s | EventID: %s | OrgID: %s | Status: %s | Gate: %s | VerifiedBy: %s\n",
			vb.ID, vb.BookingID, vb.EventID, vb.OrganizerID, vb.Status, vb.Gate, vb.VerifiedBy)
	}

	var bList []models.Booking
	if err := config.DB.Find(&bList).Error; err != nil {
		log.Fatalf("Failed to fetch bookings: %v", err)
	}
	fmt.Println("\n=== BOOKINGS ===")
	for _, b := range bList {
		fmt.Printf("ID: %s | BookingID: %s | EventID: %s | OrgID: %s | Status: %s\n",
			b.ID, b.BookingID, b.EventID, b.OrganizerID, b.Status)
	}

	var gclList []models.GateControlLog
	if err := config.DB.Find(&gclList).Error; err != nil {
		log.Fatalf("Failed to fetch gate control logs: %v", err)
	}
	fmt.Println("\n=== GATE CONTROL LOGS ===")
	for _, gcl := range gclList {
		fmt.Printf("ID: %s | BookingID: %s | EventID: %s | OrgID: %s | GateName: %s | Status: %s | VerifierName: %s\n",
			gcl.ID, gcl.BookingID, gcl.EventID, gcl.OrganizerID, gcl.GateName, gcl.Status, gcl.VerifierName)
	}
}
