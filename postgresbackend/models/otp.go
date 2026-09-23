package models

import (
	"time"
)

// OTPRecord stores a hashed, short-lived OTP for durable verification across
// backend instances.
type OTPRecord struct {
	ID        uint      `gorm:"primaryKey" json:"id"`
	Email     string    `gorm:"index;type:varchar(255);not null" json:"-"`
	OTP       string    `gorm:"type:varchar(100);not null" json:"-"`
	ExpiresAt time.Time `json:"expiresAt"`
	SentAt    time.Time `json:"sentAt"`
}
