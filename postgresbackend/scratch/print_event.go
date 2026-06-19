package main

import (
	"encoding/json"
	"fmt"
	"os"
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/joho/godotenv"
)

func main() {
	_ = godotenv.Load("../.env")
	_ = godotenv.Load(".env")

	config.InitConfig()
	err := config.ConnectDB()
	if err != nil {
		fmt.Printf("DB connection failed: %v\n", err)
		os.Exit(1)
	}

	var event models.Event
	err = config.DB.First(&event).Error
	if err != nil {
		fmt.Printf("Failed to fetch event: %v\n", err)
		os.Exit(1)
	}

	bytes, _ := json.MarshalIndent(event, "", "  ")
	fmt.Println(string(bytes))
}
