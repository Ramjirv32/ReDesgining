package models

import (
	"time"
)

type Donation struct {
	ID             string    `gorm:"primaryKey;type:varchar(36)" json:"id"`
	UserID         string    `gorm:"index;type:varchar(36)" json:"userId"`
	UserName       string    `gorm:"type:varchar(255)" json:"userName"`
	UserEmail      string    `gorm:"type:varchar(255)" json:"userEmail"`
	UserPhone      string    `gorm:"type:varchar(20)" json:"userPhone"`
	BookingID      string    `gorm:"index;type:varchar(50)" json:"bookingId"`
	BookingType    string    `gorm:"type:varchar(50)" json:"bookingType"` // "play", "dining", "event"
	Type           string    `gorm:"type:varchar(50)" json:"type"`        // alias for bookingType
	OrgID          string    `gorm:"index;type:varchar(36)" json:"orgId,omitempty"`
	EventID        string    `gorm:"index;type:varchar(36)" json:"eventId,omitempty"`
	EventName      string    `gorm:"type:varchar(255)" json:"eventName,omitempty"`
	OriginalAmount float64   `json:"originalAmount"`
	DonationAmount float64   `json:"donationAmount"`
	RefundAmount   float64   `json:"refundAmount"`
	CancelReason   string    `gorm:"type:text" json:"cancelReason"`
	CreatedAt      time.Time `json:"createdAt"`
}
