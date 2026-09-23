package migrations

import (
	"fmt"
	"log"
	"strings"
	"ticpin-backend/models"
	"ticpin-backend/utils"

	"gorm.io/gorm"
)

// AddMissingIndexes creates performance-critical composite indexes
// This should be called during application initialization or as a migration task
func AddMissingIndexes(db *gorm.DB) error {
	fmt.Println("📊 Adding missing composite indexes for performance optimization...")

	// Ensure slug column exists in events table
	if !db.Migrator().HasColumn(&models.Event{}, "slug") {
		if err := db.Migrator().AddColumn(&models.Event{}, "slug"); err != nil {
			log.Printf("⚠️  Warning: Failed to add slug column to events table: %v", err)
		} else {
			fmt.Println("✅ Added slug column to events table")
		}
	}

	// Backfill any empty slugs
	var unpopulatedEvents []models.Event
	if err := db.Where("slug IS NULL OR slug = ''").Find(&unpopulatedEvents).Error; err == nil && len(unpopulatedEvents) > 0 {
		fmt.Printf("🔄 Backfilling %d empty slugs...\n", len(unpopulatedEvents))
		for _, ev := range unpopulatedEvents {
			slug := utils.Slugify(ev.Name)
			if slug == "" {
				slug = "event-" + strings.Split(ev.ID, "-")[0]
			}
			uniqueSlug := slug
			count := 0
			for {
				var exists int64
				db.Model(&models.Event{}).Where("slug = ? AND id != ?", uniqueSlug, ev.ID).Count(&exists)
				if exists == 0 {
					break
				}
				count++
				uniqueSlug = fmt.Sprintf("%s-%d", slug, count)
			}
			db.Model(&ev).Update("slug", uniqueSlug)
		}
	}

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
		{
			name:    "uq_bookings_booking_id",
			table:   "bookings",
			columns: "(booking_id)",
			fn: func() error {
				return db.Exec(`CREATE UNIQUE INDEX IF NOT EXISTS uq_bookings_booking_id 
					ON bookings(booking_id)`).Error
			},
		},
		{
			name:    "uq_play_bookings_booking_id",
			table:   "play_bookings",
			columns: "(booking_id)",
			fn: func() error {
				return db.Exec(`CREATE UNIQUE INDEX IF NOT EXISTS uq_play_bookings_booking_id 
					ON play_bookings(booking_id)`).Error
			},
		},
		{
			name:    "uq_dining_bookings_booking_id",
			table:   "dining_bookings",
			columns: "(booking_id)",
			fn: func() error {
				return db.Exec(`CREATE UNIQUE INDEX IF NOT EXISTS uq_dining_bookings_booking_id 
					ON dining_bookings(booking_id)`).Error
			},
		},
		{
			name:    "uq_ticket_qr_tokens_booking_id",
			table:   "ticket_qr_tokens",
			columns: "(booking_id)",
			fn: func() error {
				return db.Exec(`CREATE UNIQUE INDEX IF NOT EXISTS uq_ticket_qr_tokens_booking_id 
					ON ticket_qr_tokens(booking_id)`).Error
			},
		},
		{
			name:    "uq_events_slug",
			table:   "events",
			columns: "(slug)",
			fn: func() error {
				return db.Exec(`CREATE UNIQUE INDEX IF NOT EXISTS uq_events_slug 
					ON events(slug)`).Error
			},
		},
		{
			name:    "idx_bookings_organizer_created",
			table:   "bookings",
			columns: "(organizer_id, created_at DESC)",
			fn: func() error {
				return db.Exec(`CREATE INDEX IF NOT EXISTS idx_bookings_organizer_created
					ON bookings(organizer_id, created_at DESC)`).Error
			},
		},
		{
			name:    "idx_bookings_event_created",
			table:   "bookings",
			columns: "(event_id, created_at DESC)",
			fn: func() error {
				return db.Exec(`CREATE INDEX IF NOT EXISTS idx_bookings_event_created
					ON bookings(event_id, created_at DESC)`).Error
			},
		},
		{
			name:    "idx_bookings_status_created",
			table:   "bookings",
			columns: "(status, created_at DESC)",
			fn: func() error {
				return db.Exec(`CREATE INDEX IF NOT EXISTS idx_bookings_status_created
					ON bookings(status, created_at DESC)`).Error
			},
		},
		{
			name:    "idx_manual_bookings_event_created",
			table:   "manual_bookings",
			columns: "(event_id, created_at DESC)",
			fn: func() error {
				return db.Exec(`CREATE INDEX IF NOT EXISTS idx_manual_bookings_event_created
					ON manual_bookings(event_id, created_at DESC)`).Error
			},
		},
		{
			name:    "idx_events_organizer_status",
			table:   "events",
			columns: "(organizer_id, status)",
			fn: func() error {
				return db.Exec(`CREATE INDEX IF NOT EXISTS idx_events_organizer_status
					ON events(organizer_id, status)`).Error
			},
		},
		{
			name:    "idx_verified_bookings_event_verified_at",
			table:   "verified_bookings",
			columns: "(event_id, verified_at DESC)",
			fn: func() error {
				return db.Exec(`CREATE INDEX IF NOT EXISTS idx_verified_bookings_event_verified_at
					ON verified_bookings(event_id, verified_at DESC)`).Error
			},
		},
		{
			name:    "idx_organizers_role_verified",
			table:   "organizers",
			columns: "(role, is_verified)",
			fn: func() error {
				return db.Exec(`CREATE INDEX IF NOT EXISTS idx_organizers_role_verified
					ON organizers(role, is_verified)`).Error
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
		"uq_bookings_booking_id",
		"uq_play_bookings_booking_id",
		"uq_dining_bookings_booking_id",
		"uq_ticket_qr_tokens_booking_id",
		"uq_events_slug",
		"idx_bookings_organizer_created",
		"idx_bookings_event_created",
		"idx_bookings_status_created",
		"idx_manual_bookings_event_created",
		"idx_events_organizer_status",
		"idx_verified_bookings_event_verified_at",
		"idx_organizers_role_verified",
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
