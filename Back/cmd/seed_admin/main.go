package main

import (
	"context"
	"fmt"
	"log"
	"os"
	"time"

	"ticpin-backend/config"
	"ticpin-backend/services/admin"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

func main() {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	config.ConnectDB()

	collection := config.GetDB().Collection("admins")
	_, err := collection.Indexes().CreateOne(ctx, mongo.IndexModel{
		Keys:    bson.M{"email": 1},
		Options: options.Index().SetUnique(true),
	})
	if err != nil {
		fmt.Printf("Index error (may already exist): %v\n", err)
	}

	var existing bson.M
	err = collection.FindOne(ctx, bson.M{"email": "23cs139@kpriet.ac.in"}).Decode(&existing)
	if err == nil {
		fmt.Println("Admin already exists")
		return
	}

	// Read credentials from environment variables for security
	adminEmail := os.Getenv("ADMIN_EMAIL")
	adminPassword := os.Getenv("ADMIN_PASSWORD")
	adminName := os.Getenv("ADMIN_NAME")
	adminPhone := os.Getenv("ADMIN_PHONE")

	// Fallback to defaults only in development
	if adminEmail == "" {
		if os.Getenv("ENV") == "production" {
			log.Fatal("FATAL: ADMIN_EMAIL environment variable must be set in production")
		}
		adminEmail = "23cs139@kpriet.ac.in"
		adminPassword = "ChangeMe123456789" // Force change in dev
		adminName = "Admin"
		adminPhone = "7845613278"
		fmt.Println("⚠️  WARNING: Using default admin credentials (development mode only)")
	}

	// Validate password strength
	if len(adminPassword) < 8 {
		log.Fatal("FATAL: Admin password must be at least 8 characters long")
	}

	_, err = admin.Create(adminEmail, adminPassword, adminName, adminPhone)
	if err != nil {
		fmt.Printf("Error creating admin: %v\n", err)
		os.Exit(1)
	}

	fmt.Println("✅ Admin created successfully!")
	fmt.Println("📧 Email:", adminEmail)
	fmt.Printf("🔐 Password: %s (should be changed immediately)\n", "***REDACTED***")
	fmt.Println("📱 Phone:", adminPhone)
	fmt.Println("\n⚠️  IMPORTANT: Store credentials securely. Change password after first login.")
}
