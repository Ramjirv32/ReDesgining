package main

import (
	"fmt"
	"log"
	"os"
	"strings"
	"ticpin-backend/config"

	"github.com/joho/godotenv"
)

// Whitelist of system tables that should never be truncated
var systemTables = map[string]bool{
	"spatial_ref_sys":   true,
	"schema_migrations": true,
}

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
	_ = godotenv.Load("../.env")
	_ = godotenv.Load(".env")

	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		dsn = "postgresql://postgres.lhturytwhisvxekwbogt:Vikas%4023112005@aws-1-ap-southeast-1.pooler.supabase.com:6543/postgres?sslmode=require&prefer_simple_protocol=true"
	}
	config.InitConfig()
	config.Cfg.PostgresDSN = dsn
	if err := config.ConnectDB(); err != nil {
		log.Fatalf("ConnectDB failed: %v", err)
	}

	var tables []string
	err := config.DB.Raw("SELECT tablename FROM pg_tables WHERE schemaname = 'public'").Scan(&tables).Error
	if err != nil {
		log.Fatalf("Failed to fetch tables: %v", err)
	}

	fmt.Printf("Found %d tables in 'public' schema. Starting truncate...\n", len(tables))

	truncatedCount := 0
	skippedCount := 0

	// Truncate all public tables
	for _, table := range tables {
		// Skip system tables
		if systemTables[table] {
			fmt.Printf("⊘ Skipping system table: %s\n", table)
			skippedCount++
			continue
		}

		// Validate table name is in whitelist
		if !isValidTableName(table) {
			fmt.Printf("⚠️  SKIPPING unauthorized table: %s (not in whitelist)\n", table)
			skippedCount++
			continue
		}

		fmt.Printf("Truncating table: %s...\n", table)
		query := fmt.Sprintf("TRUNCATE TABLE %q CASCADE;", table)
		if err := config.DB.Exec(query).Error; err != nil {
			fmt.Printf("❌ Failed to truncate table %s: %v\n", table, err)
		} else {
			fmt.Printf("✅ Successfully truncated table %s\n", table)
			truncatedCount++
		}
	}

	fmt.Println("\n==========================================")
	fmt.Printf("✅ Database flush completed!\n")
	fmt.Printf("   Truncated: %d tables\n", truncatedCount)
	fmt.Printf("   Skipped: %d tables\n", skippedCount)
	fmt.Println("==========================================")
}

