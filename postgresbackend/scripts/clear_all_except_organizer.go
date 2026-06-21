package main

import (
	"fmt"
	"os"
	"ticpin-backend/config"

	"github.com/joho/godotenv"
)

func main() {
	_ = godotenv.Load("/home/ramji/Desktop/FinalTickpinDesgin/postgresbackend/.env")
	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		fmt.Printf("Connection error: %v\n", err)
		os.Exit(1)
	}

	var tables []string
	query := `
		SELECT table_name 
		FROM information_schema.tables 
		WHERE table_schema = 'public' 
		AND table_type = 'BASE TABLE'
	`
	if err := config.DB.Raw(query).Scan(&tables).Error; err != nil {
		fmt.Printf("Failed to get table names: %v\n", err)
		os.Exit(1)
	}

	exceptTables := map[string]bool{
		"organizers":              true,
		"organizer_setups":        true,
		"organizer_verifications": true,
	}

	fmt.Println("Wiping all tables except organizers, organizer_setups, and organizer_verifications...")

	// Disable foreign key checks / truncate with cascade is the cleanest way in PostgreSQL
	for _, t := range tables {
		if exceptTables[t] {
			fmt.Printf("Keeping table: %s\n", t)
			continue
		}

		fmt.Printf("Wiping table: %s...\n", t)
		// Truncate table CASCADE to handle any foreign key constraints
		err := config.DB.Exec(fmt.Sprintf("TRUNCATE TABLE %q CASCADE", t)).Error
		if err != nil {
			// Fallback to simple DELETE if TRUNCATE fails
			err = config.DB.Exec(fmt.Sprintf("DELETE FROM %q", t)).Error
			if err != nil {
				fmt.Printf("  ❌ Error wiping table %s: %v\n", t, err)
				continue
			}
		}
		fmt.Printf("  ✅ Wiped %s\n", t)
	}

	fmt.Println("All specified tables successfully wiped.")
}
