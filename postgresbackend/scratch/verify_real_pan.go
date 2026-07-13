package main

import (
	"fmt"
	"log"
	"os"
	"ticpin-backend/config"
	"ticpin-backend/services/verification"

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

	pan := "ABAPI7394C"
	// We will send a dummy name first to see what Cashfree returns (it returns the registered name)
	name := "RAMJI"
	
	fmt.Printf("Searching Cashfree API for PAN: %s with name: %s\n\n", pan, name)

	res, err := verification.VerifyPANLegacy(pan, name)
	if err != nil {
		log.Fatalf("Verification failed: %v", err)
	}

	fmt.Printf("HTTP Status: SUCCESS\n")
	fmt.Printf("Registered Name on PAN: %s\n", res.RegisteredName)
	fmt.Printf("Name on PAN Card: %s\n", res.NamePanCard)
	fmt.Printf("Status: %s\n", res.Status)
	fmt.Printf("Message: %s\n", res.Message)
	fmt.Printf("Verification ID: %s\n", res.VerificationID)
	fmt.Printf("Reference ID: %d\n", res.ReferenceID)
}
