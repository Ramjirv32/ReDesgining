package models

import (
	"time"
)

type GateControlLog struct {
	ID                 string    `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	OrganizerID        string    `gorm:"type:varchar(36);index;not null" json:"organizerId"`
	EventID            string    `gorm:"type:varchar(50);index;not null" json:"eventId"`
	EventName          string    `gorm:"type:varchar(255)" json:"eventName"`
	BookingID          string    `gorm:"type:varchar(50)" json:"bookingId"`
	UserName           string    `gorm:"type:varchar(255)" json:"userName"`
	UserPhone          string    `gorm:"type:varchar(20)" json:"userPhone"`
	VerifierPhone      string    `gorm:"type:varchar(255)" json:"verifierPhone"`
	VerifierName       string    `gorm:"type:varchar(255)" json:"verifierName"`
	GateName           string    `gorm:"type:varchar(100)" json:"gateName"`
	Status             string    `gorm:"type:varchar(50)" json:"status"`             // "Verified", "Blocked: Duplicate", "Blocked: Canceled", "Manual Verification"
	VerificationDetail string    `gorm:"type:varchar(255)" json:"verificationDetail"` // "OK", "Flagged", "Wrong Category", etc.
	ScannedAt          time.Time `json:"scannedAt"`
}
