package models

import (
	"time"
)

type OTPRecord struct {
	ID        uint      `gorm:"primaryKey" json:"id"`
	Email     string    `gorm:"uniqueIndex;type:varchar(255)" json:"email"` // Acts as identifier (Email or Phone)
	OTP       string    `gorm:"type:varchar(10)" json:"otp"`
	ExpiresAt time.Time `json:"expiresAt"`
	SentAt    time.Time `json:"sentAt"`
}
