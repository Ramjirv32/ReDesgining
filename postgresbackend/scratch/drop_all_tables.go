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
	godotenv.Load(".env")
	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		log.Fatal("Failed to connect to database:", err)
	}

	fmt.Println("\n🗑️  Wiping public schema tables...")
	startTime := time.Now()

	err := config.DB.Exec("DROP SCHEMA public CASCADE; CREATE SCHEMA public;").Error
	if err != nil {
		fmt.Printf("❌ FAILED: %v\n", err)
	} else {
		fmt.Println("✅ SUCCESS")
	}

	duration := time.Since(startTime)
	fmt.Printf("\n✅ Database wiped successfully in %v\n", duration)
}
