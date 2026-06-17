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
	defer func() {
		sqlDB, _ := config.DB.DB()
		if sqlDB != nil {
			sqlDB.Close()
		}
	}()

	fmt.Println("Running AutoMigrate for models.OrganizerSetup...")
	if err := config.DB.AutoMigrate(&models.OrganizerSetup{}); err != nil {
		fmt.Printf("AutoMigrate error: %v\n", err)
		os.Exit(1)
	}

	fmt.Println("✓ OrganizerSetup schema migrated successfully with new signature fields!")
}
