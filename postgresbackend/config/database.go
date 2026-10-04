package config

import (
	"fmt"
	"log"
	"strings"
	"time"

	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

var DB *gorm.DB

func ConnectDB() error {
	dsn := Cfg.PostgresDSN
	if dsn == "" {
		dsn = "host=localhost user=postgres password=postgres dbname=ticpin port=5432 sslmode=disable"
	}

	db, err := gorm.Open(postgres.New(postgres.Config{
		DSN:                  dsn,
		PreferSimpleProtocol: true,
	}), &gorm.Config{})
	if err != nil {
		return fmt.Errorf("failed to connect to PostgreSQL: %w", err)
	}

	DB = db

	// Configure connection pool for high concurrency
	sqlDB, err := db.DB()
	if err != nil {
		log.Fatalf("❌ Database connection failed: %v", err)
	}

	err = sqlDB.Ping()
	if err != nil {
		log.Fatalf("❌ Database connection failed: %v", err)
	}

	log.Println("✅ Database connected successfully")

	// Reminder state is stored per booking in every booking table.
	for _, table := range []string{"bookings", "play_bookings", "dining_bookings"} {
		for _, column := range []string{
			"ADD COLUMN IF NOT EXISTS is_reminder_sent BOOLEAN DEFAULT false",
			"ADD COLUMN IF NOT EXISTS reminder_sent_at TIMESTAMPTZ",
			"ADD COLUMN IF NOT EXISTS reminder_attempted_at TIMESTAMPTZ",
			"ADD COLUMN IF NOT EXISTS reminder_status VARCHAR(50) DEFAULT 'NOT DONE'",
			"ADD COLUMN IF NOT EXISTS reminder_error TEXT",
		} {
			if err := DB.Exec("ALTER TABLE " + table + " " + column).Error; err != nil {
				log.Printf("⚠️ Failed to ensure reminder column on %s: %v", table, err)
			}
		}
	}
	_ = DB.Exec("ALTER TABLE bookings ADD COLUMN IF NOT EXISTS is_email_sent BOOLEAN DEFAULT false")
	_ = DB.Exec("ALTER TABLE bookings ADD COLUMN IF NOT EXISTS confirmation_sent_at TIMESTAMPTZ")
	_ = DB.Exec("ALTER TABLE play_bookings ADD COLUMN IF NOT EXISTS confirmation_sent_at TIMESTAMPTZ")
	_ = DB.Exec("ALTER TABLE dining_bookings ADD COLUMN IF NOT EXISTS confirmation_sent_at TIMESTAMPTZ")

	sqlDB.SetMaxIdleConns(25)
	sqlDB.SetMaxOpenConns(80)
	sqlDB.SetConnMaxLifetime(5 * time.Minute)

	return nil
}

func IsDuplicateKeyError(err error) bool {
	if err == nil {
		return false
	}
	// PostgreSQL unique constraint error message typically contains "duplicate key" or code "23505"
	errStr := strings.ToLower(err.Error())
	return strings.Contains(errStr, "duplicate key") || strings.Contains(errStr, "23505") || strings.Contains(errStr, "unique constraint")
}
