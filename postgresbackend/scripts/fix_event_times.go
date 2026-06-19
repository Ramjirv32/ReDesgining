package main

import (
	"fmt"
	"os"
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/joho/godotenv"
)

func main() {
	err := godotenv.Load("../.env")
	if err != nil {
		godotenv.Load(".env")
	}

	config.InitConfig()
	err = config.ConnectDB()
	if err != nil {
		fmt.Printf("DB connection failed: %v\n", err)
		os.Exit(1)
	}

	// Find all events with empty time and print them
	var events []models.Event
	config.DB.Find(&events)

	fmt.Printf("Found %d events\n", len(events))
	for _, e := range events {
		fmt.Printf("ID: %s | Name: %s | Time: '%s'\n", e.ID, e.Name, e.Time)
		if e.Time == "" {
			// Set a default time so the card shows something
			result := config.DB.Model(&models.Event{}).Where("id = ?", e.ID).Update("time", "18:00")
			if result.Error != nil {
				fmt.Printf("  ❌ Failed to update time: %v\n", result.Error)
			} else {
				fmt.Printf("  ✅ Updated time to '18:00' (6:00 PM) for '%s'\n", e.Name)
			}
		}
	}
}
