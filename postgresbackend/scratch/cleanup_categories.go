package main

import (
	"fmt"
	"log"
	"os"

	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

func main() {
	// Connect to local PostgreSQL
	dsn := os.Getenv("DATABASE_URL") // Set DATABASE_URL env var before running this script
	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{})
	if err != nil {
		log.Fatal("Failed to connect to DB:", err)
	}

	eventID := "96daae23-86ca-4a48-a32a-28f8ee0113a9"

	// Delete all ticket categories for this event EXCEPT the one with the smallest ID
	query := `
		DELETE FROM ticket_categories 
		WHERE event_id = ? 
		AND id NOT IN (
			SELECT MIN(id) 
			FROM ticket_categories 
			WHERE event_id = ?
		)
	`
	
	result := db.Exec(query, eventID, eventID)
	if result.Error != nil {
		log.Fatal("Failed to delete duplicates:", result.Error)
	}

	fmt.Printf("Successfully removed %d duplicate ticket categories.\n", result.RowsAffected)
}
