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
	_ = godotenv.Load("../.env")
	_ = godotenv.Load(".env")

	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		dsn = "host=localhost user=postgres password=postgres dbname=ticpin port=5432 sslmode=disable"
	}
	fmt.Printf("DSN used: %s\n", dsn)

	config.InitConfig()
	config.Cfg.PostgresDSN = dsn
	if err := config.ConnectDB(); err != nil {
		log.Fatalf("ConnectDB failed: %v", err)
	}

	var setups []models.OrganizerSetup
	if err := config.DB.Find(&setups).Error; err != nil {
		log.Fatalf("Failed to fetch setups: %v", err)
	}
	fmt.Println("\n=== SETUPS DETAILED ===")
	for _, s := range setups {
		fmt.Printf("ID: %s\n  OrgID: %s\n  Category: %q\n  OrgType: %q\n  PAN: %q\n  PANName: %q\n  PANVerified: %v\n  VerifiedName: %q\n  PANCardURL: %q\n  BankAccount: %q\n  BackupPhone: %q\n  BackupEmail: %q\n  BackupVerified: %v\n\n",
			s.ID, s.OrganizerID, s.Category, s.OrgType, s.PAN, s.PANName, s.PANVerified, s.VerifiedName, s.PANCardURL, s.BankAccountNo, s.BackupPhone, s.BackupEmail, s.BackupVerified)
	}
}
