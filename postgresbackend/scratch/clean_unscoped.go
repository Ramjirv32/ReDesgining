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

	var validOrgIDs []string
	config.DB.Model(&models.Organizer{}).Pluck("id", &validOrgIDs)

	res := config.DB.Unscoped().Where("organizer_id NOT IN ?", validOrgIDs).Delete(&models.OrganizerProfile{})
	fmt.Printf("✓ Permanently purged %d orphan organizer profile records.\n", res.RowsAffected)
}
