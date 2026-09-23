package main

import (
	"fmt"
	"log"
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/joho/godotenv"
)

func main() {
	_ = godotenv.Load(".env")

	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		log.Fatalf("Database connection failed: %v", err)
	}

	var orgs []models.Organizer
	config.DB.Find(&orgs)

	for _, org := range orgs {
		if org.CategoryStatus != nil {
			if st, ok := org.CategoryStatus["events"]; ok && st == "pending" {
				config.DB.Model(&models.Organizer{}).Where("id = ?", org.ID).Updates(map[string]interface{}{
					"event_status": "pending",
				})
				fmt.Printf("✅ Synced organizer %s (%s) event_status to pending\n", org.ID, org.Email)
			}
		}
	}
}
