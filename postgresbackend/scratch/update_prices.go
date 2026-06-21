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

	// Update General Admission to 1.00
	err := config.DB.Model(&models.TicketCategory{}).
		Where("event_id = ? AND name = ?", "95c4f2e0-a24e-41c7-8d9b-f196d6432161", "General Admission").
		Update("price", 1.00).Error
	if err != nil {
		log.Fatalf("Failed to update General Admission: %v", err)
	}
	fmt.Println("Updated General Admission price to 1.00")

	// Update VIP Pass to 2.00
	err = config.DB.Model(&models.TicketCategory{}).
		Where("event_id = ? AND name = ?", "95c4f2e0-a24e-41c7-8d9b-f196d6432161", "VIP Pass").
		Update("price", 2.00).Error
	if err != nil {
		log.Fatalf("Failed to update VIP Pass: %v", err)
	}
	fmt.Println("Updated VIP Pass price to 2.00")
}
