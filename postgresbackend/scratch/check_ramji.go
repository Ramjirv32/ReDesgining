package main

import (
	"fmt"
	"log"
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/joho/godotenv"
)

func main() {
	_ = godotenv.Load(".env")

	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		log.Fatalf("Database connection failed: %v", err)
	}

	email := "ramjib2311@gmail.com"

	var orgs []models.Organizer
	config.DB.Unscoped().Where("email ILIKE ?", "%"+email+"%").Find(&orgs)

	fmt.Printf("Found %d organizer(s) for email %s:\n", len(orgs), email)
	for _, org := range orgs {
		fmt.Printf("ID:             %s\n", org.ID)
		fmt.Printf("Name:           %s\n", org.Name)
		fmt.Printf("Email:          %s\n", org.Email)
		fmt.Printf("CategoryStatus: %#v\n", org.CategoryStatus)
		fmt.Printf("EventStatus:    %s\n", org.EventStatus)
		fmt.Printf("PlayStatus:     %s\n", org.PlayStatus)
		fmt.Printf("DiningStatus:   %s\n", org.DiningStatus)
		fmt.Printf("DeletedAt:      %v\n", org.DeletedAt)

		var setups []models.OrganizerSetup
		config.DB.Where("organizer_id = ?", org.ID).Find(&setups)
		fmt.Printf("Setups Count:   %d\n", len(setups))
		for _, s := range setups {
			fmt.Printf("  - Setup ID: %s | Category: %s | PAN: %s | SignedAt: %s\n", s.ID, s.Category, s.PAN, s.SignedAt)
		}
		fmt.Println("----------------------------------------")
	}
}
