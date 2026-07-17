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

	eventID := "6d216184-4bc5-4831-89bd-bc08bf9effbb"

	var event models.Event
	if err := config.DB.Preload("TicketCategories").First(&event, "id = ?", eventID).Error; err != nil {
		log.Fatalf("Event not found: %v", err)
	}

	fmt.Printf("Event ID: %s\n", event.ID)
	fmt.Printf("Event Name: %s\n", event.Name)
	fmt.Printf("Status: %s\n", event.Status)
	fmt.Printf("Date: %v\n", event.Date)
	if event.EventEndDate != nil {
		fmt.Printf("EventEndDate: %v\n", *event.EventEndDate)
	} else {
		fmt.Printf("EventEndDate: nil\n")
	}
	fmt.Printf("IsLayoutBased: %v\n", event.IsLayoutBased)
	fmt.Printf("LayoutJSON length: %d\n", len(event.LayoutJSON))
	fmt.Printf("TicketCategories count: %d\n", len(event.TicketCategories))
	for _, tc := range event.TicketCategories {
		fmt.Printf("- Name: %s, Price: %.2f, Capacity: %d\n", tc.Name, tc.Price, tc.Capacity)
	}
}
