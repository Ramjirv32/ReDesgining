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
	fmt.Printf("DSN used: %s\n", dsn)

	config.InitConfig()
	config.Cfg.PostgresDSN = dsn
	if err := config.ConnectDB(); err != nil {
		log.Fatalf("ConnectDB failed: %v", err)
	}

	// 1. Find organizer by email
	email := "ramjib2311@gmail.com"
	var org models.Organizer
	err := config.DB.Where("email = ?", email).First(&org).Error
	if err != nil {
		fmt.Printf("Organizer with email %s not found: %v\n", email, err)
		return
	}
	fmt.Printf("\n=== ORGANIZER ===\n")
	fmt.Printf("ID: %s\nName: %s\nEmail: %s\nPhone: %s\nRole: %s\nIsVerified: %v\nCategoryStatus: %v\nOrganizerCategory: %v\n",
		org.ID, org.Name, org.Email, org.Phone, org.Role, org.IsVerified, org.CategoryStatus, org.OrganizerCategory)

	// 2. Find organizer setup
	var setups []models.OrganizerSetup
	err = config.DB.Where("organizer_id = ?", org.ID).Find(&setups).Error
	if err != nil {
		fmt.Printf("Failed to fetch setups: %v\n", err)
	} else {
		fmt.Printf("\n=== SETUPS (%d found) ===\n", len(setups))
		for i, setup := range setups {
			fmt.Printf("[%d] ID: %s | Category: %s | OrgType: %s | Phone: %s\n", i, setup.ID, setup.Category, setup.OrgType, setup.Phone)
			fmt.Printf("    Bank: Name=%s, Acc=%s, IFSC=%s, Holder=%s\n", setup.BankName, setup.BankAccountNo, setup.BankIfsc, setup.AccountHolder)
			fmt.Printf("    PAN: %s | PANName: %s | PANVerified: %v | VerifiedName: %s\n", setup.PAN, setup.PANName, setup.PANVerified, setup.VerifiedName)
			fmt.Printf("    GST: %s\n", setup.GSTNumber)
		}
	}

	// 3. Find organizer profile
	var prof models.OrganizerProfile
	err = config.DB.Where("organizer_id = ?", org.ID).First(&prof).Error
	if err != nil {
		fmt.Printf("\nProfile not found: %v\n", err)
	} else {
		fmt.Printf("\n=== PROFILE ===\n")
		fmt.Printf("ID: %s\nName: %s\nStreet: %s\nCity: %s\nState: %s\nCountry: %s\n",
			prof.ID, prof.Name, prof.Street, prof.City, prof.State, prof.Country)
	}
}
