// +build ignore

package main

import (
	"fmt"
	"log"
	"os"
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/joho/godotenv"
)

func main() {
	// Load environment variables from the parent directory
	err := godotenv.Load("../.env")
	if err != nil {
		log.Println("Warning: Could not load .env file, relying on environment variables")
	}

	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		log.Fatal("Failed to connect to database: ", err)
	}

	fmt.Println("⏳ Starting cleanup of verifiers and all related data...")

	// 1. Delete all verified bookings logs
	resVB := config.DB.Where("1 = 1").Delete(&models.VerifiedBooking{})
	if resVB.Error != nil {
		log.Fatalf("❌ Failed to delete verified bookings: %v", resVB.Error)
	}
	fmt.Printf("✅ Deleted %d verified booking logs\n", resVB.RowsAffected)

	// 2. Delete all verifiers accounts
	resV := config.DB.Where("1 = 1").Delete(&models.Verifier{})
	if resV.Error != nil {
		log.Fatalf("❌ Failed to delete verifiers: %v", resV.Error)
	}
	fmt.Printf("✅ Deleted %d verifier accounts\n", resV.RowsAffected)

	fmt.Println("🎉 Database cleanup completed successfully!")
	os.Exit(0)
}
