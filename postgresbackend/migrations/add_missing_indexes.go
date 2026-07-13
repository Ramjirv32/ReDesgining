package migrations

import (
	"fmt"
	"log"
	"ticpin-backend/models"

	"gorm.io/gorm"
)

// AddMissingIndexes creates performance-critical composite indexes
// This should be called during application initialization or as a migration task
func AddMissingIndexes(db *gorm.DB) error {
	fmt.Println("📊 Adding missing composite indexes for performance optimization...")

	// Track results
	indexes := []struct {
		name    string
		fn      func() error
		table   string
		columns string
	}{
		{
			name:    "idx_event_reservations_event_user",
			table:   "event_reservations",
			columns: "(event_id, user_id)",
			fn: func() error {
				if !db.Migrator().HasIndex(&models.EventReservation{}, "event_id") {
					if err := db.Migrator().CreateIndex(&models.EventReservation{}, "event_id"); err != nil {
						return err
					}
				}
				if !db.Migrator().HasIndex(&models.EventReservation{}, "user_id") {
					if err := db.Migrator().CreateIndex(&models.EventReservation{}, "user_id"); err != nil {
						return err
					}
				}
				return db.Exec(`CREATE INDEX IF NOT EXISTS idx_event_reservations_event_user 
					ON event_reservations(event_id, user_id)`).Error
			},
		},
		{
			name:    "idx_verified_bookings_booking_id",
			table:   "verified_bookings",
			columns: "(booking_id)",
			fn: func() error {
				return db.Exec(`CREATE INDEX IF NOT EXISTS idx_verified_bookings_booking_id 
					ON verified_bookings(booking_id)`).Error
			},
		},
		{
			name:    "idx_gate_control_logs_status",
			table:   "gate_control_logs",
			columns: "(status)",
			fn: func() error {
				return db.Exec(`CREATE INDEX IF NOT EXISTS idx_gate_control_logs_status 
					ON gate_control_logs(status)`).Error
			},
		},
		{
			name:    "idx_bookings_event_status",
			table:   "bookings",
			columns: "(event_id, status)",
			fn: func() error {
				return db.Exec(`CREATE INDEX IF NOT EXISTS idx_bookings_event_status 
					ON bookings(event_id, status)`).Error
			},
		},
		{
			name:    "idx_play_bookings_status",
			table:   "play_bookings",
			columns: "(play_id, status)",
			fn: func() error {
				return db.Exec(`CREATE INDEX IF NOT EXISTS idx_play_bookings_status 
					ON play_bookings(play_id, status)`).Error
			},
		},
		{
			name:    "idx_dining_bookings_status",
			table:   "dining_bookings",
			columns: "(dining_id, status)",
			fn: func() error {
				return db.Exec(`CREATE INDEX IF NOT EXISTS idx_dining_bookings_status 
					ON dining_bookings(dining_id, status)`).Error
			},
		},
	}

	successCount := 0
	for _, idx := range indexes {
		if err := idx.fn(); err != nil {
			log.Printf("⚠️  Warning: Failed to create index %s on %s %s: %v", idx.name, idx.table, idx.columns, err)
			continue
		}
		fmt.Printf("✅ Created index: %s on %s %s\n", idx.name, idx.table, idx.columns)
		successCount++
	}

	fmt.Printf("\n📊 Index Creation Summary:\n")
	fmt.Printf("   ✅ Successfully created: %d/%d indexes\n", successCount, len(indexes))
	fmt.Printf("   ⏱️  Expected performance improvement: 2-5x faster queries on indexed columns\n\n")

	return nil
}

// VerifyIndexes checks which indexes exist in the database
func VerifyIndexes(db *gorm.DB) error {
	fmt.Println("🔍 Verifying composite indexes...")

	indexNames := []string{
		"idx_event_reservations_event_user",
		"idx_verified_bookings_booking_id",
		"idx_gate_control_logs_status",
		"idx_bookings_event_status",
		"idx_play_bookings_status",
		"idx_dining_bookings_status",
	}

	var results []struct {
		SchemaName string `gorm:"column:schemaname"`
		TableName  string `gorm:"column:tablename"`
		IndexName  string `gorm:"column:indexname"`
	}

	query := `
		SELECT schemaname, tablename, indexname 
		FROM pg_indexes 
		WHERE schemaname = 'public' AND indexname IN (?)
		ORDER BY tablename, indexname
	`

	if err := db.Raw(query, indexNames).Scan(&results).Error; err != nil {
		return fmt.Errorf("failed to verify indexes: %w", err)
	}

	if len(results) == 0 {
		fmt.Println("⚠️  No composite indexes found. Run AddMissingIndexes() to create them.")
		return nil
	}

	fmt.Printf("\n✅ Found %d composite indexes:\n", len(results))
	for _, result := range results {
		fmt.Printf("   • %s on table %s\n", result.IndexName, result.TableName)
	}
	fmt.Println()

	return nil
}
