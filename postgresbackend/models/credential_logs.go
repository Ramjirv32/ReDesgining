package models

import (
	"time"
)

type OrganizerMobileChangeLog struct {
	ID          string    `gorm:"primaryKey;type:varchar(36)" json:"id"`
	OrganizerID string    `gorm:"index;type:varchar(36)" json:"organizer_id"`
	OldMobile   string    `gorm:"type:varchar(20)" json:"old_mobile"`
	NewMobile   string    `gorm:"type:varchar(20)" json:"new_mobile"`
	Status      string    `gorm:"type:varchar(50)" json:"status"`
	CreatedAt   time.Time `json:"created_at"`
}

type OrganizerEmailChangeLog struct {
	ID          string    `gorm:"primaryKey;type:varchar(36)" json:"id"`
	OrganizerID string    `gorm:"index;type:varchar(36)" json:"organizer_id"`
	OldEmail    string    `gorm:"type:varchar(255)" json:"old_email"`
	NewEmail    string    `gorm:"type:varchar(255)" json:"new_email"`
	Status      string    `gorm:"type:varchar(50)" json:"status"`
	CreatedAt   time.Time `json:"created_at"`
}

type MobileChangeVerification struct {
	OrganizerID string    `gorm:"primaryKey;type:varchar(36)" json:"organizer_id"`
	OTP         string    `gorm:"type:varchar(20)" json:"otp"`
	NewMobile   string    `gorm:"type:varchar(20)" json:"new_mobile"`
	Expiry      time.Time `json:"expiry"`
	CreatedAt   time.Time `json:"created_at"`
}
