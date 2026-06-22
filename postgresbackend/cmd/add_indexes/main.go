package main

import (
	"fmt"
	"os"
	"ticpin-backend/config"

	"github.com/joho/godotenv"
)

// Run once to add critical PostgreSQL indexes for performance.
func main() {
	_ = godotenv.Load()
	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		fmt.Printf("DB connection failed: %v\n", err)
		os.Exit(1)
	}

	db, err := config.DB.DB()
	if err != nil {
		fmt.Printf("Failed to get sql.DB: %v\n", err)
		os.Exit(1)
	}

	indexes := []struct {
		name  string
		query string
	}{
		{"idx_bookings_event_id", "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_bookings_event_id ON bookings(event_id)"},
		{"idx_bookings_organizer_id", "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_bookings_organizer_id ON bookings(organizer_id)"},
		{"idx_bookings_status", "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_bookings_status ON bookings(status)"},
		{"idx_bookings_booked_at", "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_bookings_booked_at ON bookings(booked_at DESC)"},
		{"idx_bookings_event_org_status", "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_bookings_event_org_status ON bookings(event_id, organizer_id, status)"},
		{"idx_bookings_org_events", "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_bookings_org_events ON bookings(organizer_id, event_id)"},
		{"idx_bookings_user_name", "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_bookings_user_name ON bookings USING gin(user_name gin_trgm_ops)"},
		{"idx_bookings_user_email", "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_bookings_user_email ON bookings USING gin(user_email gin_trgm_ops)"},
		{"idx_bookings_booking_id_text", "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_bookings_booking_id_text ON bookings(booking_id)"},
		{"idx_btickets_booking_id", "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_btickets_booking_id ON booking_tickets(booking_id)"},
		{"idx_btickets_category", "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_btickets_category ON booking_tickets(category)"},
		{"idx_btickets_booking_category", "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_btickets_booking_category ON booking_tickets(booking_id, category)"},
		{"idx_events_organizer_id", "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_events_organizer_id ON events(organizer_id)"},
		{"idx_events_organizer_deleted", "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_events_organizer_deleted ON events(organizer_id) WHERE deleted_at IS NULL"},
		{"idx_ticket_categories_event_id", "CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_ticket_categories_event_id ON ticket_categories(event_id)"},
	}

	_, trgmErr := db.Exec("CREATE EXTENSION IF NOT EXISTS pg_trgm")
	if trgmErr != nil {
		fmt.Printf("pg_trgm extension warning: %v\n", trgmErr)
	} else {
		fmt.Println("pg_trgm extension enabled")
	}

	successCount := 0
	for _, idx := range indexes {
		_, err := db.Exec(idx.query)
		if err != nil {
			fmt.Printf("[%s] warning: %v\n", idx.name, err)
		} else {
			fmt.Printf("[%s] created/verified\n", idx.name)
			successCount++
		}
	}

	fmt.Printf("\nDone: %d/%d indexes applied.\n", successCount, len(indexes))
}
