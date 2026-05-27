package config

import (
	"fmt"
	"strings"
	"ticpin-backend/models"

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

	fmt.Println("Database connection established. Running migrations...")
	
	// Automatically migrate all model schemas
	err = DB.AutoMigrate(
		&models.Admin{},
		&models.User{},
		&models.Profile{},
		&models.Organizer{},
		&models.OrganizerSetup{},
		&models.OrganizerProfile{},
		&models.OrganizerVerification{},
		&models.PlayVerification{},
		&models.EventVerification{},
		&models.DiningVerification{},
		&models.Event{},
		&models.Play{},
		&models.Dining{},
		&models.Booking{},
		&models.PlayBooking{},
		&models.DiningBooking{},
		&models.SlotLock{},
		&models.TicpinPass{},
		&models.Coupon{},
		&models.EventOffer{},
		&models.Notification{},
		&models.Donation{},
		&models.ChatMessage{},
		&models.ChatSession{},
		&models.ChatQuestion{},
		&models.AuditLog{},
		&models.OTPRecord{},
		&models.EmailChangeVerification{},
		&models.OrganizerMobileChangeLog{},
		&models.OrganizerEmailChangeLog{},
		&models.MobileChangeVerification{},
	)
	if err != nil {
		return fmt.Errorf("failed to run GORM auto migrations: %w", err)
	}

	fmt.Println("✓ PostgreSQL database migrations completed successfully")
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
