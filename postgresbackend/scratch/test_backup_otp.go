package main

import (
	"fmt"
	"log"
	"os"
	"ticpin-backend/config"
	organizersvc "ticpin-backend/services/organizer"

	"github.com/joho/godotenv"
)

func main() {
	_ = godotenv.Load("../.env")
	_ = godotenv.Load(".env")

	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		dsn = "host=localhost user=postgres password=postgres dbname=ticpin port=5432 sslmode=disable"
	}
	config.InitConfig()
	config.Cfg.PostgresDSN = dsn
	if err := config.ConnectDB(); err != nil {
		log.Fatalf("ConnectDB failed: %v", err)
	}

	orgID := "949c0083-c029-4b68-8211-c2a9839c68cb"
	testPhone := "6383667872"

	fmt.Printf("Attempting to send Twilio backup OTP to phone: %s for Organizer ID: %s\n", testPhone, orgID)
	err := organizersvc.SendBackupOTP(orgID, testPhone, "events")
	if err != nil {
		fmt.Printf("FAIL: SendBackupOTP failed with error: %v\n", err)
	} else {
		fmt.Println("SUCCESS: SendBackupOTP completed successfully!")
	}
}
