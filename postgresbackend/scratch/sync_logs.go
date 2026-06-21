package main

import (
	"fmt"
	"log"
	"os"
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/google/uuid"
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

	// Alter column size to accommodate email addresses
	if err := config.DB.Exec("ALTER TABLE gate_control_logs ALTER COLUMN verifier_phone TYPE varchar(255);").Error; err != nil {
		fmt.Printf("Alter column warning/error: %v\n", err)
	}

	var vbList []models.VerifiedBooking
	if err := config.DB.Find(&vbList).Error; err != nil {
		log.Fatalf("Failed to fetch verified bookings: %v", err)
	}

	for _, vb := range vbList {
		var count int64
		config.DB.Model(&models.GateControlLog{}).
			Where("booking_id = ? AND status IN ('Verified', 'Checked Out')", vb.BookingID).
			Count(&count)

		if count == 0 {
			// Find verifier name
			verifierName := "Verifier"
			if vb.VerifiedBy != "" {
				var verifier models.Verifier
				if err := config.DB.Where("phone = ?", vb.VerifiedBy).First(&verifier).Error; err == nil {
					verifierName = verifier.Name
				} else {
					verifierName = vb.VerifiedBy
				}
			}

			// Map status
			status := "Verified"
			if vb.Status == "checked_out" {
				status = "Checked Out"
			}

			gcl := models.GateControlLog{
				ID:                 uuid.New().String(),
				OrganizerID:        vb.OrganizerID,
				EventID:            vb.EventID,
				EventName:          vb.EventName,
				BookingID:          vb.BookingID,
				UserName:           vb.UserName,
				UserPhone:          vb.UserPhone,
				VerifierPhone:      vb.VerifiedBy,
				VerifierName:       verifierName,
				GateName:           vb.Gate,
				Status:             status,
				VerificationDetail: "OK",
				ScannedAt:          vb.VerifiedAt,
			}
			if err := config.DB.Create(&gcl).Error; err != nil {
				fmt.Printf("Failed to create GateControlLog for Booking %s: %v\n", vb.BookingID, err)
			} else {
				fmt.Printf("Synced GateControlLog for Booking %s (Gate: %s, Status: %s)\n", vb.BookingID, vb.Gate, status)
			}
		}
	}
	fmt.Println("Sync completed.")
}
