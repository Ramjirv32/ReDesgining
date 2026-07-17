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
	if err := config.DB.Preload("Guide").Find(&events).Error; err != nil {
		log.Fatalf("Failed to fetch events: %v", err)
	}

	fmt.Printf("Total events: %d\n", len(events))
	for _, e := range events {
		fmt.Printf("Event: %s (ID: %s)\n", e.Name, e.ID)
		fmt.Printf("  Terms: %q\n", e.Terms)
		fmt.Printf("  Instructions: %q\n", e.EventInstructions)
		fmt.Printf("  Guide Languages: %v\n", e.Guide.Languages)
		fmt.Printf("  Guide Facilities: %v\n", e.Guide.Facilities)
		fmt.Printf("  Guide MinAge: %d\n", e.Guide.MinAge)
		fmt.Printf("  Guide TicketRequiredAboveAge: %d\n", e.Guide.TicketRequiredAboveAge)
	}
}
