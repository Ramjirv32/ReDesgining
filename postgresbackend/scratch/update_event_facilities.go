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

	// Update all event guides to have some facilities
	var guides []models.EventGuide
	if err := config.DB.Find(&guides).Error; err != nil {
		log.Fatalf("Failed to fetch guides: %v", err)
	}

	testFacilities := []string{
		"Parking Available",
		"Washrooms",
		"Food Stalls",
		"First Aid",
		"Drinking Water",
	}

	for _, g := range guides {
		g.Facilities = testFacilities
		if err := config.DB.Save(&g).Error; err != nil {
			log.Fatalf("Failed to update guide: %v", err)
		}
		fmt.Printf("Updated Guide for EventID: %s with facilities %v\n", g.EventID, g.Facilities)
	}
	fmt.Println("All event guides updated successfully!")
}
