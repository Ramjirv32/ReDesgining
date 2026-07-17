package main

import (
	"fmt"
	"os"
	"ticpin-backend/cache"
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

	var pendingEvents []models.Event
	err = db.Where("status = ? AND deleted_at IS NULL", "pending").Find(&pendingEvents).Error
	if err != nil {
		fmt.Printf("Error searching pending events: %v\n", err)
		os.Exit(1)
	}

	if len(pendingEvents) == 0 {
		fmt.Println("No pending events found to approve.")
		return
	}

	for _, ev := range pendingEvents {
		ev.Status = "approved"
		if err := db.Save(&ev).Error; err != nil {
			fmt.Printf("Failed to approve event %s: %v\n", ev.Name, err)
		} else {
			fmt.Printf("Successfully approved event: %s (ID: %s)\n", ev.Name, ev.ID)
		}
	}

	// Invalidate cache
	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("event")
	fmt.Println("Event cache invalidated successfully.")
}
