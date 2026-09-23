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

	// Delete typo row sucesseventsalm@gmail.com (single 'c', 0 listings)
	var typoOrg models.Organizer
	if err := config.DB.Where("email = ?", "sucesseventsalm@gmail.com").First(&typoOrg).Error; err == nil {
		config.DB.Unscoped().Delete(&typoOrg)
		fmt.Printf("✓ Purged unconfigured typo organizer: sucesseventsalm@gmail.com (ID: %s)\n", typoOrg.ID)
	} else {
		fmt.Println("No typo record found for sucesseventsalm@gmail.com")
	}

	// Also check if any other unconfigured organizers with 0 listings exist and clean them if necessary
	var unconfigOrgs []models.Organizer
	config.DB.Where("(name IS NULL OR name = '' OR name = 'Not Configured')").Find(&unconfigOrgs)
	for _, o := range unconfigOrgs {
		var eventCount int64
		config.DB.Model(&models.Event{}).Where("organizer_id = ?", o.ID).Count(&eventCount)
		fmt.Printf("Unconfigured Org in DB: ID=%s Email=%q EventCount=%d CreatedAt=%s\n",
			o.ID, o.Email, eventCount, o.CreatedAt.Format("2006-01-02 15:04"))
	}
}
