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

	cat := models.TicketCategory{
		EventID:  eventID,
		Name:     "General Admission",
		Price:    1.00,
		Capacity: 3000,
	}

	if err := config.DB.Create(&cat).Error; err != nil {
		log.Fatalf("Failed to create ticket category: %v", err)
	}

	fmt.Println("Successfully created ticket category 'General Admission' with price 1.00!")
}
