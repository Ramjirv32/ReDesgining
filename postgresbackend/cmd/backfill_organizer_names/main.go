package main

import (
	"fmt"
	"log"

	"ticpin-backend/config"
	"ticpin-backend/migrations"
)

func main() {
	// Initialize database
	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		log.Fatalf("Failed to initialize database: %v", err)
	}
	if config.DB == nil {
		log.Fatal("Failed to initialize database")
	}

	fmt.Println("🔄 Running migration: Backfill organizer names from PAN card data...")

	if err := migrations.BackfillOrganizerNamesFromPAN(config.DB); err != nil {
		log.Fatalf("❌ Migration failed: %v\n", err)
	}

	fmt.Println("✅ Migration completed successfully!")
}
