package models

import (
	"time"
)

type SlotLock struct {
	ID          string    `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	LockKey     string    `gorm:"index;type:varchar(100);not null" json:"lock_key"`
	Type        string    `gorm:"uniqueIndex:idx_slot_lock;type:varchar(50);not null" json:"type"`
	ReferenceID string    `gorm:"uniqueIndex:idx_slot_lock;type:varchar(36);not null" json:"reference_id"`

	PlayID      string    `gorm:"type:varchar(36)" json:"play_id,omitempty"`
	Date        string    `gorm:"uniqueIndex:idx_slot_lock;type:varchar(20);not null" json:"date"`
	Slot        string    `gorm:"uniqueIndex:idx_slot_lock;type:varchar(50);not null" json:"slot"`
	CourtName   string    `gorm:"uniqueIndex:idx_slot_lock;type:varchar(255)" json:"court_name,omitempty"`

	BookingID   string    `gorm:"index;type:varchar(36)" json:"booking_id,omitempty"`
	ExpiresAt   time.Time `gorm:"index;not null" json:"expires_at"`
	CreatedAt   time.Time `gorm:"autoCreateTime" json:"created_at"`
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
