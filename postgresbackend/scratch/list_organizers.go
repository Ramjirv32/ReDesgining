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
	if dsn == "" {
		dsn = "host=localhost user=postgres password=postgres dbname=ticpin port=5432 sslmode=disable"
	}
	config.InitConfig()
	config.Cfg.PostgresDSN = dsn
	if err := config.ConnectDB(); err != nil {
		log.Fatalf("ConnectDB failed: %v", err)
	}

	var orgs []models.Organizer
	if err := config.DB.Find(&orgs).Error; err != nil {
		log.Fatalf("Find failed: %v", err)
	}

	fmt.Println("=== ALL ORGANIZERS ===")
	for _, o := range orgs {
		fmt.Printf("ID: %s | Email: %s | Phone: %s | Role: %s | BackupIdentifier: %s | BackupType: %s\n",
			o.ID, o.Email, o.Phone, o.Role, o.BackupIdentifier, o.BackupType)
	}
}
