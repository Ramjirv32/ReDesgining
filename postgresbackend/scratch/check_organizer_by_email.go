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
		log.Fatalf("Database connection failed: %v", err)
	}

	email := "kpr2337@gmail.com"

	var orgs []models.Organizer
	config.DB.Where("email = ?", email).Find(&orgs)

	fmt.Printf("Found %d organizer(s) with email: %s\n\n", len(orgs), email)
	for _, org := range orgs {
		fmt.Printf("ID:           %s\n", org.ID)
		fmt.Printf("Email:        %s\n", org.Email)
		fmt.Printf("IsVerified:   %v\n", org.IsVerified)
		fmt.Printf("EventStatus:  %s\n", org.EventStatus)
		fmt.Printf("OrgCategory:  %v\n", org.OrganizerCategory)
		fmt.Printf("CategoryStatus: %v\n", org.CategoryStatus)
		fmt.Printf("CreatedAt:    %v\n", org.CreatedAt)
		fmt.Println("---")
	}
}
