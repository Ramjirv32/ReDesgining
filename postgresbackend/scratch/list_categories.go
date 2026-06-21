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

	var categories []models.TicketCategory
	if err := config.DB.Find(&categories).Error; err != nil {
		log.Fatalf("Failed to fetch ticket categories: %v", err)
	}

	fmt.Printf("Found %d total ticket categories:\n", len(categories))
	for _, tc := range categories {
		var event models.Event
		config.DB.Select("name").Where("id = ?", tc.EventID).First(&event)
		fmt.Printf("- Event ID: %s (%s) | Category: %s | Price: %f | Capacity: %d\n", 
			tc.EventID, event.Name, tc.Name, tc.Price, tc.Capacity)
	}
}
