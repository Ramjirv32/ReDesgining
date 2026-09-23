package main

import (
	"fmt"
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/joho/godotenv"
)

func main() {
	_ = godotenv.Load()
	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		fmt.Printf("DB error: %v\n", err)
		return
	}

	fmt.Println("=== MIGRATING VERIFIERS SCHEMA & RESTORING DATA ===")
	if err := config.DB.AutoMigrate(&models.Verifier{}); err != nil {
		fmt.Printf("AutoMigrate error: %v\n", err)
		return
	}
	_ = config.DB.Exec("ALTER TABLE verifiers ADD COLUMN IF NOT EXISTS event_id VARCHAR(50);").Error

	verifiersToRestore := []models.Verifier{
		{
			Phone:       "+918438823763",
			OrganizerID: "5371ed11-bbac-4a6c-98d7-94d4a4af3699",
			EventID:     "06224d1b-a7e9-4399-b005-956b4b47d9ab",
			Name:        "Gate-1 Verifier A",
			Gate:        "GATE-1",
			Password:    "123456",
		},
		{
			Phone:       "+919944442467",
			OrganizerID: "5371ed11-bbac-4a6c-98d7-94d4a4af3699",
			EventID:     "06224d1b-a7e9-4399-b005-956b4b47d9ab",
			Name:        "Gate-2 Verifier A",
			Gate:        "GATE-2",
			Password:    "123456",
		},
		{
			Phone:       "+917904040739",
			OrganizerID: "5371ed11-bbac-4a6c-98d7-94d4a4af3699",
			EventID:     "06224d1b-a7e9-4399-b005-956b4b47d9ab",
			Name:        "Gate-2 Verifier B",
			Gate:        "GATE-2",
			Password:    "123456",
		},
		{
			Phone:       "+918608041441",
			OrganizerID: "5371ed11-bbac-4a6c-98d7-94d4a4af3699",
			EventID:     "06224d1b-a7e9-4399-b005-956b4b47d9ab",
			Name:        "Gate-3 Verifier A",
			Gate:        "GATE-3",
			Password:    "123456",
		},
		{
			Phone:       "+917708850564",
			OrganizerID: "5371ed11-bbac-4a6c-98d7-94d4a4af3699",
			EventID:     "06224d1b-a7e9-4399-b005-956b4b47d9ab",
			Name:        "Main Gate Verifier",
			Gate:        "Main Gate",
			Password:    "123456",
		},
	}

	for _, v := range verifiersToRestore {
		var count int64
		config.DB.Model(&models.Verifier{}).Where("phone = ?", v.Phone).Count(&count)
		if count == 0 {
			if err := config.DB.Create(&v).Error; err != nil {
				fmt.Printf("Error creating %s: %v\n", v.Phone, err)
			} else {
				fmt.Printf("✓ Restored verifier: %s (%s) for Gate: %s\n", v.Name, v.Phone, v.Gate)
			}
		} else {
			config.DB.Model(&models.Verifier{}).Where("phone = ?", v.Phone).Updates(map[string]interface{}{
				"organizer_id": v.OrganizerID,
				"event_id":     v.EventID,
				"name":         v.Name,
				"gate":         v.Gate,
			})
			fmt.Printf("✓ Updated verifier: %s (%s) for Gate: %s\n", v.Name, v.Phone, v.Gate)
		}
	}

	fmt.Println("=== RESTORATION COMPLETE ===")
}
