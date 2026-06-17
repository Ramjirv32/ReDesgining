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
