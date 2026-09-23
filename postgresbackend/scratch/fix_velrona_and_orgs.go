package main

import (
	"fmt"
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/google/uuid"
	"github.com/joho/godotenv"
)

func main() {
	_ = godotenv.Load()
	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		fmt.Printf("DB error: %v\n", err)
		return
	}

	fmt.Println("=== FIXING ORGANIZER DATA INCONSISTENCIES ===")

	// 1. Fix velronatechnologies@gmail.com
	var orgVelrona models.Organizer
	if err := config.DB.Where("email = ?", "velronatechnologies@gmail.com").First(&orgVelrona).Error; err == nil {
		orgVelrona.Name = "Velrona Technologies Private Limited"
		config.DB.Save(&orgVelrona)
		fmt.Printf("✓ Updated name for %s -> %s\n", orgVelrona.Email, orgVelrona.Name)

		// Check if setup exists
		var setup models.OrganizerSetup
		if err := config.DB.Where("organizer_id = ?", orgVelrona.ID).First(&setup).Error; err != nil {
			// Create setup with Velrona details
			newSetup := models.OrganizerSetup{
				ID:            uuid.New().String(),
				OrganizerID:   orgVelrona.ID,
				Category:      "events",
				OrgType:       "private_limited",
				AccountHolder: "Velrona Technologies Private Limited",
				BankName:      "IDFC FIRST Bank",
				BankAccountNo: "10244679748",
				BankIfsc:      "IDFB0080531",
				PAN:           "ABAPI7394C",
				PANName:       "Velrona Technologies Private Limited",
				GSTNumber:     "N/A",
				BackupEmail:   "velronatechnologies@gmail.com",
				BackupPhone:   "+917708850564",
			}
			config.DB.Create(&newSetup)
			fmt.Printf("✓ Created events setup record for %s\n", orgVelrona.Email)
		} else {
			setup.AccountHolder = "Velrona Technologies Private Limited"
			setup.PANName = "Velrona Technologies Private Limited"
			config.DB.Save(&setup)
			fmt.Printf("✓ Updated setup record for %s\n", orgVelrona.Email)
		}
	}

	// 2. Remove typo record velrontechnologies@gmail.com if it has 0 events
	var typoOrg models.Organizer
	if err := config.DB.Where("email = ?", "velrontechnologies@gmail.com").First(&typoOrg).Error; err == nil {
		var count int64
		config.DB.Model(&models.Event{}).Where("organizer_id = ?", typoOrg.ID).Count(&count)
		if count == 0 {
			config.DB.Unscoped().Delete(&typoOrg)
			fmt.Printf("✓ Removed duplicate/typo organizer record velrontechnologies@gmail.com\n")
		}
	}

	// 3. Fix ramjib2311@gmail.com
	var orgRamji models.Organizer
	if err := config.DB.Where("email = ?", "ramjib2311@gmail.com").First(&orgRamji).Error; err == nil {
		orgRamji.Name = "Ramji B"
		config.DB.Save(&orgRamji)
		fmt.Printf("✓ Updated name for %s -> %s\n", orgRamji.Email, orgRamji.Name)
	}

	fmt.Println("=== DATA FIX COMPLETE ===")
}
