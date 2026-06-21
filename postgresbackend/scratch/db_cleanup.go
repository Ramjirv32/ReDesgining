package main

import (
	"fmt"
	"log"
	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/joho/godotenv"
)

func main() {
	// 1. Load environment variables
	_ = godotenv.Load("../.env") // check both paths
	_ = godotenv.Load()

	// 2. Init App Config
	config.InitConfig()

	// 3. Connect to Database
	if err := config.ConnectDB(); err != nil {
		log.Fatalf("Database connection failed: %v", err)
	}

	// 4. Init Redis
	cache.InitRedis()

	eventID := "96daae23-86ca-4a48-a32a-28f8ee0113a9"
	fmt.Printf("Wiping duplicates for event ID: %s...\n", eventID)

	// 5. Hard delete all related entities for this event
	db := config.DB

	if err := db.Unscoped().Where("event_id = ?", eventID).Delete(&models.FAQ{}).Error; err != nil {
		fmt.Printf("Error deleting FAQs: %v\n", err)
	} else {
		fmt.Println("Deleted FAQs successfully.")
	}

	if err := db.Unscoped().Where("event_id = ?", eventID).Delete(&models.Artist{}).Error; err != nil {
		fmt.Printf("Error deleting Artists: %v\n", err)
	} else {
		fmt.Println("Deleted Artists successfully.")
	}

	if err := db.Unscoped().Where("event_id = ?", eventID).Delete(&models.TicketCategory{}).Error; err != nil {
		fmt.Printf("Error deleting Ticket Categories: %v\n", err)
	} else {
		fmt.Println("Deleted Ticket Categories successfully.")
	}

	if err := db.Unscoped().Where("event_id = ?", eventID).Delete(&models.ContactPerson{}).Error; err != nil {
		fmt.Printf("Error deleting Points of Contact: %v\n", err)
	} else {
		fmt.Println("Deleted Points of Contact successfully.")
	}

	if err := db.Unscoped().Where("event_id = ?", eventID).Delete(&models.SalesContact{}).Error; err != nil {
		fmt.Printf("Error deleting Sales Notifications: %v\n", err)
	} else {
		fmt.Println("Deleted Sales Notifications successfully.")
	}

	// 6. Invalidate Cache
	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("event")
	fmt.Println("Invalidated event cache successfully.")

	fmt.Println("Cleanup complete!")
}
