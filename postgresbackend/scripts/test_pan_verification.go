package main

import (
	"fmt"
	"os"
	"ticpin-backend/services/verification"

	"github.com/joho/godotenv"
)

func main() {
	// Load environment variables from the root .env
	err := godotenv.Load("../.env")
	if err != nil {
		err = godotenv.Load(".env")
		if err != nil {
			fmt.Println("Warning: No .env file found. Proceeding with system environment variables.")
		}
	}

	pan := "DNKPR0517M"
	// Testing with the actual name as it appears on the PAN card / registry
	name := "JAMES ISAAC IMMANUEL"
	testID := "test_verify_pan_123"

	fmt.Printf("Starting Cashfree PAN verification test with matching name...\n")
	fmt.Printf("PAN: %s\n", pan)
	fmt.Printf("Name: %s\n\n", name)

	res, err := verification.VerifyPAN(pan, name, testID)
	if err != nil {
		fmt.Printf("Verification FAILED!\n")
		fmt.Printf("Error: %v\n", err)
		if res != nil {
			fmt.Printf("Response Details: %+v\n", res)
		}
		os.Exit(1)
	}

	fmt.Printf("Verification SUCCESSFUL!\n")
	fmt.Printf("Status: %s\n", res.Status)
	fmt.Printf("Message: %s\n", res.Message)
	fmt.Printf("Registered Name: %s\n", res.Name)
	fmt.Printf("Verification ID: %s\n", res.VerificationID)
	fmt.Printf("Reference ID: %d\n", res.ReferenceID)
}
