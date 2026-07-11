package main

import (
	"fmt"
	"os"
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/joho/godotenv"
)

func main() {
	err := godotenv.Load("../.env")
	if err != nil {
		godotenv.Load(".env")
	}

	config.InitConfig()
	err = config.ConnectDB()
	if err != nil {
		fmt.Printf("DB connection failed: %v\n", err)
		os.Exit(1)
	}

	db := config.DB

	fmt.Println("=== Organizer Tables Inspection ===\n")

	// Inspect organizers table
	fmt.Println("1. Organizers Table Structure")
	fmt.Println("-------------------------------")
	var organizerColumns []struct {
		ColumnName string
		DataType   string
	}
	if err := db.Raw(`
		SELECT column_name, data_type 
		FROM information_schema.columns 
		WHERE table_name = 'organizers' 
		ORDER BY ordinal_position
	`).Scan(&organizerColumns).Error; err != nil {
		fmt.Printf("Error fetching organizers columns: %v\n", err)
	} else {
		for _, col := range organizerColumns {
			fmt.Printf("  - %s: %s\n", col.ColumnName, col.DataType)
		}
	}

	// Count organizers
	var organizerCount int64
	db.Model(&models.Organizer{}).Count(&organizerCount)
	fmt.Printf("\nTotal organizers: %d\n", organizerCount)

	// Sample organizer data
	var sampleOrganizers []models.Organizer
	db.Limit(3).Find(&sampleOrganizers)
	fmt.Println("\nSample organizer records:")
	for _, org := range sampleOrganizers {
		fmt.Printf("  ID: %s, Name: %s, Email: %s, Phone: %s\n", org.ID, org.Name, org.Email, org.Phone)
		fmt.Printf("    Categories: %v, CategoryStatus: %v\n", org.OrganizerCategory, org.CategoryStatus)
	}

	// Inspect organizer_profiles table
	fmt.Println("\n2. Organizer Profiles Table Structure")
	fmt.Println("--------------------------------------")
	var profileColumns []struct {
		ColumnName string
		DataType   string
	}
	if err := db.Raw(`
		SELECT column_name, data_type 
		FROM information_schema.columns 
		WHERE table_name = 'organizer_profiles' 
		ORDER BY ordinal_position
	`).Scan(&profileColumns).Error; err != nil {
		fmt.Printf("Error fetching organizer_profiles columns: %v\n", err)
	} else {
		for _, col := range profileColumns {
			fmt.Printf("  - %s: %s\n", col.ColumnName, col.DataType)
		}
	}

	// Count organizer profiles
	var profileCount int64
	db.Model(&models.OrganizerProfile{}).Count(&profileCount)
	fmt.Printf("\nTotal organizer profiles: %d\n", profileCount)

	// Sample profile data
	var sampleProfiles []models.OrganizerProfile
	db.Limit(3).Find(&sampleProfiles)
	fmt.Println("\nSample profile records:")
	for _, profile := range sampleProfiles {
		fmt.Printf("  ID: %s, OrganizerID: %s, Name: %s, City: %s\n",
			profile.ID, profile.OrganizerID, profile.Name, profile.City)
		fmt.Printf("    Email: %s, Phone: %s\n", profile.Email, profile.Phone)
	}

	// Inspect organizer_setups table
	fmt.Println("\n3. Organizer Setups Table Structure")
	fmt.Println("------------------------------------")
	var setupColumns []struct {
		ColumnName string
		DataType   string
	}
	if err := db.Raw(`
		SELECT column_name, data_type 
		FROM information_schema.columns 
		WHERE table_name = 'organizer_setups' 
		ORDER BY ordinal_position
	`).Scan(&setupColumns).Error; err != nil {
		fmt.Printf("Error fetching organizer_setups columns: %v\n", err)
	} else {
		for _, col := range setupColumns {
			fmt.Printf("  - %s: %s\n", col.ColumnName, col.DataType)
		}
	}

	// Count organizer setups
	var setupCount int64
	db.Model(&models.OrganizerSetup{}).Count(&setupCount)
	fmt.Printf("\nTotal organizer setups: %d\n", setupCount)

	// Sample setup data
	var sampleSetups []models.OrganizerSetup
	db.Limit(3).Find(&sampleSetups)
	fmt.Println("\nSample setup records:")
	for _, setup := range sampleSetups {
		fmt.Printf("  ID: %s, OrganizerID: %s, Category: %s, OrgType: %s\n",
			setup.ID, setup.OrganizerID, setup.Category, setup.OrgType)
		fmt.Printf("    Phone: %s, BackupEmail: %s, BackupPhone: %s\n",
			setup.Phone, setup.BackupEmail, setup.BackupPhone)
		fmt.Printf("    BankAccountNo: %s, BankIfsc: %s, BankName: %s\n",
			setup.BankAccountNo, setup.BankIfsc, setup.BankName)
		fmt.Printf("    AccountHolder: %s, PAN: %s, GSTNumber: %s\n",
			setup.AccountHolder, setup.PAN, setup.GSTNumber)
	}

	// Check for missing fields
	fmt.Println("\n4. Field Availability Check")
	fmt.Println("---------------------------")

	// Check if phone field exists in organizers
	var phoneExists bool
	db.Raw(`
		SELECT EXISTS (
			SELECT 1 FROM information_schema.columns 
			WHERE table_name = 'organizers' AND column_name = 'phone'
		)
	`).Scan(&phoneExists)
	fmt.Printf("  Phone field in organizers: %v\n", phoneExists)

	// Check if backup_email field exists in organizer_setups
	var backupEmailExists bool
	db.Raw(`
		SELECT EXISTS (
			SELECT 1 FROM information_schema.columns 
			WHERE table_name = 'organizer_setups' AND column_name = 'backup_email'
		)
	`).Scan(&backupEmailExists)
	fmt.Printf("  BackupEmail field in organizer_setups: %v\n", backupEmailExists)

	// Check if backup_phone field exists in organizer_setups
	var backupPhoneExists bool
	db.Raw(`
		SELECT EXISTS (
			SELECT 1 FROM information_schema.columns 
			WHERE table_name = 'organizer_setups' AND column_name = 'backup_phone'
		)
	`).Scan(&backupPhoneExists)
	fmt.Printf("  BackupPhone field in organizer_setups: %v\n", backupPhoneExists)

	fmt.Println("\n=== Inspection Complete ===")
}
