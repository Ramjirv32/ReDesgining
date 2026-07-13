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

	config.InitConfig()
	config.Cfg.PostgresDSN = dsn
	if err := config.ConnectDB(); err != nil {
		log.Fatalf("Database connection failed: %v", err)
	}

	orgID := "5371ed11-bbac-4a6c-98d7-94d4a4af3699"
	newEmail := "kpr2337@gmail.com"

	fmt.Printf("Updating email to: %s for Organizer ID: %s (DB-only update)...\n\n", newEmail, orgID)

	// 1. Update Organizer table email
	var org models.Organizer
	if err := config.DB.Where("id = ?", orgID).First(&org).Error; err != nil {
		log.Fatalf("Organizer not found: %v", err)
	}
	org.Email = newEmail
	if err := config.DB.Save(&org).Error; err != nil {
		log.Fatalf("Failed to update Organizer email: %v", err)
	}
	fmt.Println("✅ Updated Organizer email successfully.")

	// 2. Update OrganizerSetup table signatory_email
	var setup models.OrganizerSetup
	err := config.DB.Where("organizer_id = ? AND category = ?", orgID, "events").First(&setup).Error
	if err == nil {
		setup.SignatoryEmail = newEmail
		if err := config.DB.Save(&setup).Error; err != nil {
			log.Fatalf("Failed to update OrganizerSetup email: %v", err)
		}
		fmt.Println("✅ Updated OrganizerSetup signatory email successfully.")
	} else {
		fmt.Printf("⚠️ No OrganizerSetup record found: %v\n", err)
	}
}
