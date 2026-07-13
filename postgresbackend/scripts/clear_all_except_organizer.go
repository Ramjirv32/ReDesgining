package main

import (
	"fmt"
	"os"
	"strings"
	"ticpin-backend/config"

	"github.com/joho/godotenv"
)

// Whitelist of allowed application tables
var allowedTables = map[string]bool{
	"bookings":                    true,
	"booking_tickets":            true,
	"play_bookings":              true,
	"play_booking_tickets":       true,
	"dining_bookings":            true,
	"dining_booking_tickets":     true,
	"events":                     true,
	"plays":                      true,
	"dinings":                    true,
	"users":                      true,
	"user_likes":                 true,
	"profiles":                   true,
	"ticpin_passes":              true,
	"pass_benefits":              true,
	"chat_sessions":              true,
	"chat_messages":              true,
	"chat_questions":             true,
	"notifications":              true,
	"user_notifications":         true,
	"audit_logs":                 true,
	"media_logs":                 true,
	"credential_logs":            true,
	"slot_locks":                 true,
	"gate_control_logs":          true,
	"gates":                      true,
	"event_reservations":         true,
	"reservation_tickets":        true,
	"verified_bookings":          true,
	"ticket_qr_tokens":           true,
	"coupons":                    true,
	"coupon_usages":              true,
	"event_offers":               true,
	"payout_settlements":         true,
}

// isValidTableName validates that the table name is in the allowed list
func isValidTableName(tableName string) bool {
	normalized := strings.ToLower(strings.TrimSpace(tableName))
	return allowedTables[normalized]
}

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

	wipedCount := 0
	keptCount := 0

	// Disable foreign key checks / truncate with cascade is the cleanest way in PostgreSQL
	for _, t := range tables {
		if exceptTables[t] {
			fmt.Printf("↷ Keeping table: %s\n", t)
			keptCount++
			continue
		}

		// Validate table name is in whitelist
		if !isValidTableName(t) {
			fmt.Printf("⚠️  SKIPPING unauthorized table: %s (not in whitelist)\n", t)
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
		wipedCount++
	}

	fmt.Println("\n==========================================")
	fmt.Printf("✅ All specified tables successfully wiped.\n")
	fmt.Printf("   Wiped: %d tables\n", wipedCount)
	fmt.Printf("   Kept: %d tables\n", keptCount)
	fmt.Println("==========================================")
}
