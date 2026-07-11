package main

import (
	"fmt"
	"log"
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/joho/godotenv"
)

type TempOrganizer struct {
	ID             string            `gorm:"primaryKey;column:id"`
	CategoryStatus map[string]string `gorm:"serializer:json;type:jsonb;column:category_status"`
	EventStatus    string            `gorm:"column:event_status"`
	PlayStatus     string            `gorm:"column:play_status"`
	DiningStatus   string            `gorm:"column:dining_status"`
}

func (TempOrganizer) TableName() string {
	return "public.organizers"
}

type TempVerification struct {
	ID                     string                  `gorm:"primaryKey;column:id"`
	Bank                   models.BankDetails      `gorm:"serializer:json;type:jsonb;column:bank"`
	Roles                  models.RoleVerifications `gorm:"serializer:json;type:jsonb;column:roles"`
	BankAccountName        string                  `gorm:"column:bank_account_name"`
	BankAccountNumber      string                  `gorm:"column:bank_account_number"`
	BankIFSC               string                  `gorm:"column:bank_ifsc"`
	BankFinancePOCName     string                  `gorm:"column:bank_finance_poc_name"`
	BankFinancePOCPhone    string                  `gorm:"column:bank_finance_poc_phone"`
	BankCity               string                  `gorm:"column:bank_city"`
	EventStatus            string                  `gorm:"column:event_status"`
	EventProfileCompleted  bool                    `gorm:"column:event_profile_completed"`
	PlayStatus             string                  `gorm:"column:play_status"`
	PlayProfileCompleted   bool                    `gorm:"column:play_profile_completed"`
	DiningStatus           string                  `gorm:"column:dining_status"`
	DiningProfileCompleted bool                    `gorm:"column:dining_profile_completed"`
}

func (TempVerification) TableName() string {
	return "public.organizer_verifications"
}

func main() {
	err := godotenv.Load(".env")
	if err != nil {
		log.Printf("Warning: .env file not found: %v", err)
	}
	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		log.Fatal("Failed to connect to database:", err)
	}

	if err := config.DB.Exec("SET search_path TO public;").Error; err != nil {
		log.Fatal("Failed to set search path:", err)
	}

	fmt.Println("Starting data backfill for organizers...")
	var orgs []TempOrganizer
	if err := config.DB.Find(&orgs).Error; err != nil {
		log.Fatalf("Failed to query organizers: %v", err)
	}

	for _, org := range orgs {
		if org.CategoryStatus != nil {
			org.EventStatus = org.CategoryStatus["events"]
			org.PlayStatus = org.CategoryStatus["play"]
			org.DiningStatus = org.CategoryStatus["dining"]
			if err := config.DB.Save(&org).Error; err != nil {
				log.Fatalf("Failed to save organizer %s: %v", org.ID, err)
			}
			fmt.Printf("✓ Backfilled statuses for organizer ID: %s (events: %s, play: %s, dining: %s)\n",
				org.ID, org.EventStatus, org.PlayStatus, org.DiningStatus)
		}
	}

	fmt.Println("\nStarting data backfill for organizer_verifications...")
	var vers []TempVerification
	if err := config.DB.Find(&vers).Error; err != nil {
		log.Fatalf("Failed to query verifications: %v", err)
	}

	for _, ver := range vers {
		// Map Bank details
		ver.BankAccountName = ver.Bank.AccountName
		ver.BankAccountNumber = ver.Bank.AccountNumber
		ver.BankIFSC = ver.Bank.IFSC
		ver.BankFinancePOCName = ver.Bank.FinancePOCName
		ver.BankFinancePOCPhone = ver.Bank.FinancePOCPhone
		ver.BankCity = ver.Bank.City

		// Map Roles
		ver.EventStatus = ver.Roles.Event.Status
		ver.EventProfileCompleted = ver.Roles.Event.ProfileCompleted
		ver.PlayStatus = ver.Roles.Play.Status
		ver.PlayProfileCompleted = ver.Roles.Play.ProfileCompleted
		ver.DiningStatus = ver.Roles.Dining.Status
		ver.DiningProfileCompleted = ver.Roles.Dining.ProfileCompleted

		if err := config.DB.Save(&ver).Error; err != nil {
			log.Fatalf("Failed to save verification %s: %v", ver.ID, err)
		}
		fmt.Printf("✓ Backfilled verification ID: %s (Bank: %s, Event: %s, Play: %s, Dining: %s)\n",
			ver.ID, ver.BankAccountName, ver.EventStatus, ver.PlayStatus, ver.DiningStatus)
	}

	fmt.Println("\n🎉 Database backfill completed successfully!")
}
