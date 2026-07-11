package main

import (
	"encoding/json"
	"fmt"
	"log"
	"os"
	"github.com/joho/godotenv"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

func main() {
	// Load .env file
	err := godotenv.Load(".env")
	if err != nil {
		// Try loading from parent or relative path
		godotenv.Load("../.env")
	}

	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		dsn = "host=localhost user=postgres password=postgres dbname=ticpin port=5432 sslmode=disable"
	}

	db, err := gorm.Open(postgres.Open(dsn), &gorm.Config{})
	if err != nil {
		log.Fatalf("failed to connect database: %v", err)
	}

	var results []map[string]interface{}
	
	// Query bookings
	db.Table("bookings").Where("booking_id = ?", "ABNJON4K").Find(&results)
	if len(results) > 0 {
		fmt.Println("=== BOOKING ===")
		printJSON(results[0])
		return
	}

	// Query play_bookings
	db.Table("play_bookings").Where("booking_id = ?", "ABNJON4K").Find(&results)
	if len(results) > 0 {
		fmt.Println("=== PLAY BOOKING ===")
		printJSON(results[0])
		return
	}

	// Query dining_bookings
	db.Table("dining_bookings").Where("booking_id = ?", "ABNJON4K").Find(&results)
	if len(results) > 0 {
		fmt.Println("=== DINING BOOKING ===")
		printJSON(results[0])
		return
	}

	fmt.Println("Booking ABNJON4K not found in database.")
}

func printJSON(v interface{}) {
	b, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		fmt.Println("error:", err)
		return
	}
	fmt.Println(string(b))
}
