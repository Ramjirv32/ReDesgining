package main

import (
	"fmt"
	"log"

	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

func main() {
	// Connect to local PostgreSQL
	dsn := "postgresql://postgres.lhturytwhisvxekwbogt:Vikas%4023112005@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres?sslmode=require&prefer_simple_protocol=true"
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
