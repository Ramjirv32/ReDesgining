// +build ignore

package main

import (
	"fmt"
	"log"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"

	"github.com/joho/godotenv"
)

func main() {
	godotenv.Load("../.env")
	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		log.Fatal(err)
	}

	cutoffTime := time.Now().Add(-7 * 24 * time.Hour)

	// Delete old messages
	res1 := config.DB.Where("created_at < ?", cutoffTime).Delete(&models.ChatMessage{})
	if res1.Error != nil {
		log.Printf("Error deleting old messages: %v", res1.Error)
	} else {
		log.Printf("Deleted %d old messages", res1.RowsAffected)
	}

	// Delete old sessions
	res2 := config.DB.Where("created_at < ?", cutoffTime).Delete(&models.ChatSession{})
	if res2.Error != nil {
		log.Printf("Error deleting old sessions: %v", res2.Error)
	} else {
		log.Printf("Deleted %d old sessions", res2.RowsAffected)
	}

	// End inactive/invalid sessions
	now := time.Now()
	res3 := config.DB.Model(&models.ChatSession{}).
		Where("status NOT IN ?", []string{"active", "ended"}).
		Updates(map[string]interface{}{
			"status":    "ended",
			"closed_at": &now,
		})
	if res3.Error != nil {
		log.Printf("Error updating invalid sessions: %v", res3.Error)
	} else {
		log.Printf("Updated %d sessions with invalid status", res3.RowsAffected)
	}

	log.Println("Chat cleanup completed successfully!")
}
