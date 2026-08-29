package models

import (
	"time"
)

type Verifier struct {
	Phone       string    `gorm:"primaryKey;type:varchar(20);not null" json:"phone"`
	OrganizerID string    `gorm:"type:varchar(36);index;not null;constraint:OnUpdate:CASCADE,OnDelete:CASCADE" json:"organizerId"`
	EventID     string    `gorm:"type:varchar(50);index" json:"eventId"` // Optional: to tie a verifier to a specific event
	Name        string    `gorm:"type:varchar(255)" json:"name"`
	Gate        string    `gorm:"type:varchar(100)" json:"gate"`
	Password    string    `gorm:"type:varchar(255);not null" json:"-"`
	CreatedAt   time.Time `gorm:"autoCreateTime" json:"createdAt"`
}

type VerifiedBooking struct {
	ID            uint       `gorm:"primaryKey;autoIncrement" json:"id"`
	BookingID     string     `gorm:"type:varchar(50);index;not null;constraint:OnUpdate:CASCADE,OnDelete:RESTRICT" json:"bookingId"`
	EventID       string     `gorm:"type:varchar(50)" json:"eventId"`
	EventName     string     `gorm:"type:varchar(255)" json:"eventName"`
	OrganizerID   string     `gorm:"type:varchar(50)" json:"organizerId"`
	OrganizerName string     `gorm:"type:varchar(255)" json:"organizerName"`
	UserName      string     `gorm:"type:varchar(255)" json:"userName"`
	UserPhone     string     `gorm:"type:varchar(20)" json:"userPhone"`
	VerifiedBy    string     `gorm:"type:varchar(255)" json:"verifiedBy"`
	VerifiedAt    time.Time  `json:"verifiedAt"`
	Status        string     `gorm:"type:varchar(50);default:'checked_in'" json:"status"` // "checked_in" or "checked_out"
	CheckInTime   *time.Time `json:"checkInTime"`
	CheckOutTime  *time.Time `json:"checkOutTime"`
	CheckInTimeStr  string    `gorm:"type:varchar(20)" json:"checkInTimeStr"`
	CheckOutTimeStr string    `gorm:"type:varchar(20)" json:"checkOutTimeStr"`
	Gate          string     `gorm:"type:varchar(100)" json:"gate"`
	Day           string     `gorm:"type:varchar(50)" json:"day"`
}
