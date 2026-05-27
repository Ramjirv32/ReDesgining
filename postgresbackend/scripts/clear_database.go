// +build ignore

package main

import (
	"fmt"
	"log"
	"ticpin-backend/config"
	"time"

	"github.com/joho/godotenv"
)

func main() {
	godotenv.Load("../.env")
	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		log.Fatal("Failed to connect to database:", err)
	}

	fmt.Print("\n⚠️  WARNING: This will permanently delete ALL tables and data in the public schema!")
	fmt.Print("Type 'DELETE ALL' to confirm: ")
	var confirmation string
	fmt.Scanln(&confirmation)

	if confirmation != "DELETE ALL" {
		fmt.Println("Operation cancelled.")
		return
	}

	fmt.Println("\n🗑️  Wiping public schema tables...")
	startTime := time.Now()

	// Drop and recreate schema public in PostgreSQL is the fastest way to drop all tables, indexes, and views
	err := config.DB.Exec("DROP SCHEMA public CASCADE; CREATE SCHEMA public;").Error
	if err != nil {
		fmt.Printf("❌ FAILED: %v\n", err)
	} else {
		fmt.Println("✅ SUCCESS")
	}

	duration := time.Since(startTime)
	fmt.Printf("\n✅ Database wiped successfully in %v\n", duration)
	fmt.Println("Tables will be auto-created on next server startup via GORM AutoMigrate.")
}
