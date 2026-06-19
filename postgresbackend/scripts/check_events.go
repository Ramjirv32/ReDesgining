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

	var events []models.Event
	err = config.DB.Find(&events).Error
	if err != nil {
		fmt.Printf("Failed to fetch events: %v\n", err)
		os.Exit(1)
	}

	fmt.Printf("Fetched %d events from database:\n", len(events))
	for _, e := range events {
		fmt.Printf("ID: %s | Name: %s | Date: %s | Time: '%s' | Status: %s\n", e.ID, e.Name, e.Date, e.Time, e.Status)
	}
}
