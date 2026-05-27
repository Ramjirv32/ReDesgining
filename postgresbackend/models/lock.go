package models

import (
	"time"
)

type SlotLock struct {
	ID          string    `gorm:"primaryKey;type:varchar(36)" json:"id"`
	LockKey     string    `gorm:"index;type:varchar(100)" json:"lock_key"` // user browser session ID
	Type        string    `gorm:"type:varchar(50)" json:"type"`         // "play", "event", "dining"
	ReferenceID string    `gorm:"index;type:varchar(36)" json:"reference_id"`
	PlayID      string    `gorm:"index;type:varchar(36)" json:"play_id,omitempty"`
	Date        string    `gorm:"type:varchar(20)" json:"date"`
	Slot        string    `gorm:"type:varchar(50)" json:"slot"`
	CourtName   string    `gorm:"type:varchar(255)" json:"court_name,omitempty"`
	BookingID   string    `gorm:"index;type:varchar(36)" json:"booking_id,omitempty"`
	ExpiresAt   time.Time `json:"expires_at"`
	CreatedAt   time.Time `json:"created_at"`
}

type LockRequest struct {
	LockKey     string `json:"lock_key" validate:"required"`
	Type        string `json:"type" validate:"required"`
	ReferenceID string `json:"reference_id" validate:"required"`
	Date        string `json:"date" validate:"required"`
	Slot        string `json:"slot" validate:"required"`
	CourtName   string `json:"court_name" validate:"omitempty"`
}

type UnlockRequest struct {
	LockKey     string `json:"lock_key" validate:"required"`
	Type        string `json:"type" validate:"required"`
	ReferenceID string `json:"reference_id" validate:"required"`
	Date        string `json:"date" validate:"required"`
	Slot        string `json:"slot" validate:"required"`
	CourtName   string `json:"court_name" validate:"omitempty"`
}
