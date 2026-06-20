package main

import (
	"errors"
	"fmt"
	"log"
	"os"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"ticpin-backend/services/admin"

	"gorm.io/gorm"
)

func main() {
	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		log.Fatalf("Failed to connect to database: %v", err)
	}

	var existing models.Admin
	err := config.DB.Where("email = ?", "23cs139@kpriet.ac.in").First(&existing).Error
	if err == nil {
		fmt.Println("Admin already exists")
		return
	} else if !errors.Is(err, gorm.ErrRecordNotFound) {
		log.Fatalf("Database query error: %v", err)
	}

	// Read credentials from environment variables for security
	adminEmail := os.Getenv("ADMIN_EMAIL")
	adminName := os.Getenv("ADMIN_NAME")
	adminPhone := os.Getenv("ADMIN_PHONE")

	// Fallback to defaults only in development
	if adminEmail == "" {
		if os.Getenv("ENV") == "production" {
			log.Fatal("FATAL: ADMIN_EMAIL environment variable must be set in production")
		}
		adminEmail = "23cs139@kpriet.ac.in"
		adminName = "Admin"
		adminPhone = "7845613278"
		fmt.Println("⚠️  WARNING: Using default admin credentials (development mode only)")
	}

	_, err = admin.Create(adminEmail, adminName, adminPhone)
	if err != nil {
		fmt.Printf("Error creating admin: %v\n", err)
		os.Exit(1)
	}

	fmt.Println("✅ Admin created successfully!")
	fmt.Println("📧 Email:", adminEmail)
	fmt.Println("📱 Phone:", adminPhone)
	fmt.Println("\n⚠️  IMPORTANT: Admin account is OTP-enabled.")
}
