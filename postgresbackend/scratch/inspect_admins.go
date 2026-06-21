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
	_ = godotenv.Load("../.env") // Load parent .env
	_ = godotenv.Load(".env")   // Load current .env
	
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		dsn = "host=localhost user=postgres password=postgres dbname=ticpin port=5432 sslmode=disable"
	}

	config.InitConfig()
	config.Cfg.PostgresDSN = dsn
	if err := config.ConnectDB(); err != nil {
		log.Fatalf("ConnectDB failed: %v", err)
	}

	var organizers []models.Organizer
	err := config.DB.Find(&organizers).Error
	if err != nil {
		log.Fatalf("Failed to fetch organizers: %v", err)
	}

	fmt.Println("=== Organizers ===")
	for _, org := range organizers {
		fmt.Printf("ID: %s | Email: %s | Phone: %s | Role: %s | IsVerified: %t\n", org.ID, org.Email, org.Phone, org.Role, org.IsVerified)
	}
}
