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

	var latestEvents []models.Event
	err = db.Where("deleted_at IS NULL").Order("created_at desc").Limit(5).Find(&latestEvents).Error
	if err != nil {
		fmt.Printf("Error searching latest events: %v\n", err)
		os.Exit(1)
	}

	fmt.Printf("Latest 5 events found:\n")
	for _, ev := range latestEvents {
		fmt.Printf("  - ID: %s | Title: %s | Status: %s | OrganizerID: %s | CreatedAt: %s\n",
			ev.ID, ev.Name, ev.Status, ev.OrganizerID, ev.CreatedAt.Format("2006-01-02 15:04:05"))
	}
}
