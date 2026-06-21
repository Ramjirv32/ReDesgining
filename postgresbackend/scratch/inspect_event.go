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

	eventID := "95c4f2e0-a24e-41c7-8d9b-f196d6432161"

	var event models.Event
	if err := config.DB.Preload("TicketCategories").First(&event, "id = ?", eventID).Error; err != nil {
		log.Fatalf("Event not found: %v", err)
	}

	fmt.Printf("Event Name: %s\n", event.Name)
	fmt.Printf("IsLayoutBased: %v\n", event.IsLayoutBased)
	fmt.Printf("LayoutJSON length: %d\n", len(event.LayoutJSON))
	fmt.Printf("TicketCategories count: %d\n", len(event.TicketCategories))
	for _, tc := range event.TicketCategories {
		fmt.Printf("- Name: %s, Price: %.2f, Capacity: %d\n", tc.Name, tc.Price, tc.Capacity)
	}
}
