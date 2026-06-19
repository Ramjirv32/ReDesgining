package main

import (
	"fmt"
	"os"
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/joho/godotenv"
)

func main() {
	// 1. Load environment variables
	err := godotenv.Load("../.env")
	if err != nil {
		err = godotenv.Load(".env")
		if err != nil {
			fmt.Println("Warning: No .env file found. Proceeding with system environment variables.")
		}
	}

	// 2. Initialize App Config & Connect DB
	config.InitConfig()
	err = config.ConnectDB()
	if err != nil {
		fmt.Printf("Error connecting to database: %v\n", err)
		os.Exit(1)
	}
	defer func() {
		sqlDB, _ := config.DB.DB()
		if sqlDB != nil {
			sqlDB.Close()
		}
	}()

	organizerID := "b63751d7-3e05-4983-b6a3-4db56f27c4d2"
	category := "events"

	fmt.Printf("Updating organizer setup for ID: %s, Category: %s...\n", organizerID, category)

	var setup models.OrganizerSetup
	err = config.DB.Where("organizer_id = ? AND category = ?", organizerID, category).First(&setup).Error
	if err != nil {
		fmt.Printf("Error finding setup record: %v\n", err)
		os.Exit(1)
	}

	// Update bank account holder to match the PAN name, and assign a unique test account number
	setup.AccountHolder = "JAMES THANGADURAI  ISAAC IMMANUEL"
	setup.BankAccountNo = "50100742849988" // Distinct test account number
	setup.BankIfsc = "HDFC0005972"
	setup.BankName = "HDFC Bank"

	err = config.DB.Save(&setup).Error
	if err != nil {
		fmt.Printf("Error saving setup record: %v\n", err)
		os.Exit(1)
	}
	fmt.Println("✓ Organizer setup successfully updated in PostgreSQL database!")

	// 3. Update Organizer table record
	var organizer models.Organizer
	err = config.DB.Where("id = ?", organizerID).First(&organizer).Error
	if err == nil {
		organizer.Name = "JAMES THANGADURAI  ISAAC IMMANUEL"
		organizer.PANCardStatus = "approved"
		err = config.DB.Save(&organizer).Error
		if err != nil {
			fmt.Printf("Error saving organizer: %v\n", err)
		} else {
			fmt.Println("✓ Organizer record (Name & PAN status) successfully updated in database!")
		}
	} else {
		fmt.Printf("Warning: Organizer record not found: %v\n", err)
	}

	// 4. Update OrganizerVerification table record
	var verification models.OrganizerVerification
	err = config.DB.Where("organizer_id = ?", organizerID).First(&verification).Error
	if err == nil {
		verification.PanVerified = true
		err = config.DB.Save(&verification).Error
		if err != nil {
			fmt.Printf("Error saving organizer verification: %v\n", err)
		} else {
			fmt.Println("✓ OrganizerVerification record (PAN verified) successfully updated in database!")
		}
	} else {
		fmt.Printf("Warning: OrganizerVerification record not found: %v\n", err)
	}
}

