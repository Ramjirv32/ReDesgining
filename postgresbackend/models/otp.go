package models

import (
	"time"
)

// OTPRecord is DEPRECATED - Kept for backwards compatibility only
// Current implementation uses Twilio Verify API for OTP generation and verification
// which maintains state in Twilio's systems, not in our database.
// 
// OTP state is managed in-memory via sync.Map in services/otp/otp.go:
// - otpAttemptsMap: tracks 3 attempts per 5-minute window (rate limiting)
// - otpSentStateMap: tracks 2-minute cooldown between OTP sends
//
// If you need to switch to database-backed OTP storage:
// 1. Uncomment this model in app.go's AutoMigrate list
// 2. Refactor services/otp/otp.go to use this table instead of sync.Map
// 3. Add cleanup job to delete expired OTP records
type OTPRecord struct {
	ID        uint      `gorm:"primaryKey" json:"id"`
	Email     string    `gorm:"index;type:varchar(255)" json:"email"` // Acts as identifier (Email or Phone)
	OTP       string    `gorm:"type:varchar(10)" json:"otp"`
	ExpiresAt time.Time `json:"expiresAt"`
	SentAt    time.Time `json:"sentAt"`
}
