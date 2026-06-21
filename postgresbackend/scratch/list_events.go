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

	var events []models.Event
	if err := config.DB.Find(&events).Error; err != nil {
		log.Fatalf("Failed to fetch events: %v", err)
	}

	fmt.Printf("Found %d total events:\n", len(events))
	for _, e := range events {
		fmt.Printf("- Event ID: %s | Name: %s | PriceStartsFrom: %f | Status: %s\n", 
			e.ID, e.Name, e.PriceStartsFrom, e.Status)
	}
}
