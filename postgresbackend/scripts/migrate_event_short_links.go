package main

import (
	"fmt"
	"os"

	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/joho/godotenv"
)

func main() {
	_ = godotenv.Load()
	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		fmt.Printf("Database connection error: %v\n", err)
		os.Exit(1)
	}
	if err := config.DB.AutoMigrate(&models.EventShortLink{}); err != nil {
		fmt.Printf("Event short-links migration error: %v\n", err)
		os.Exit(1)
	}
	if !config.DB.Migrator().HasTable(&models.EventShortLink{}) {
		fmt.Println("Event short-links table verification failed")
		os.Exit(1)
	}
	fmt.Println("✓ event_short_links table migrated and verified")
}
