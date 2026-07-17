package main

import (
	"fmt"
	"log"
	"os"
	"strings"

	"github.com/joho/godotenv"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

type EventGuide struct {
	ID         uint     `gorm:"primaryKey"`
	EventID    string   `gorm:"column:event_id"`
	Facilities []string `gorm:"serializer:json;type:jsonb"`
}

type Event struct {
	ID   string     `gorm:"primaryKey;column:id"`
	Name string     `gorm:"column:name"`
	Guide EventGuide `gorm:"foreignKey:EventID"`
}

func main() {
	// Load .env file from the current directory or parent directory
	err := godotenv.Load(".env")
	if err != nil {
		godotenv.Load("../.env")
	}

	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		log.Fatalf("DATABASE_URL env variable not set")
	}

	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{})
	if err != nil {
		log.Fatalf("failed to connect database: %v", err)
	}

	var events []Event
	err = db.Model(&Event{}).Preload("Guide").Find(&events).Error
	if err != nil {
		log.Fatalf("failed to query events and guides: %v", err)
	}

	fmt.Printf("\n%-36s | %-45s | %s\n", "Event ID", "Event Name", "Facilities (Amenities)")
	fmt.Println(strings.Repeat("-", 120))

	for _, e := range events {
		facList := "No Guide / No Facilities"
		if len(e.Guide.Facilities) > 0 {
			facList = strings.Join(e.Guide.Facilities, ", ")
		}
		fmt.Printf("%-36s | %-45s | %s\n", e.ID, truncateString(e.Name, 45), facList)
	}
	fmt.Println()
}

func truncateString(s string, l int) string {
	if len(s) > l {
		return s[:l-3] + "..."
	}
	return s
}
