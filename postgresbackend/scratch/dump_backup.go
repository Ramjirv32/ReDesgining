package main

import (
	"encoding/json"
	"fmt"
	"log"
	"os"
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/joho/godotenv"
)

func main() {
	err := godotenv.Load(".env")
	if err != nil {
		log.Printf("Warning: .env file not found: %v", err)
	}
	config.InitConfig()
	fmt.Printf("DSN used: %s\n", config.Cfg.PostgresDSN)
	if err := config.ConnectDB(); err != nil {
		log.Fatal("Failed to connect to database:", err)
	}

	fmt.Println("Backing up organizers table...")
	var organizers []models.Organizer
	if err := config.DB.Table("public.organizers").Unscoped().Find(&organizers).Error; err != nil {
		log.Fatalf("Failed to fetch organizers: %v", err)
	}
	orgBytes, err := json.MarshalIndent(organizers, "", "  ")
	if err != nil {
		log.Fatalf("Failed to marshal organizers: %v", err)
	}
	if err := os.WriteFile("scratch/organizers_backup.json", orgBytes, 0644); err != nil {
		log.Fatalf("Failed to write organizers backup file: %v", err)
	}
	fmt.Printf("✓ Backed up %d organizers to scratch/organizers_backup.json\n", len(organizers))

	fmt.Println("Backing up organizer verifications table...")
	var verifications []models.OrganizerVerification
	if err := config.DB.Table("public.organizer_verifications").Unscoped().Find(&verifications).Error; err != nil {
		log.Fatalf("Failed to fetch verifications: %v", err)
	}
	verBytes, err := json.MarshalIndent(verifications, "", "  ")
	if err != nil {
		log.Fatalf("Failed to marshal verifications: %v", err)
	}
	if err := os.WriteFile("scratch/verifications_backup.json", verBytes, 0644); err != nil {
		log.Fatalf("Failed to write verifications backup file: %v", err)
	}
	fmt.Printf("✓ Backed up %d verifications to scratch/verifications_backup.json\n", len(verifications))

	fmt.Println("🎉 Backup completed successfully!")
}
