package models

import (
	"time"
)

type EventOffer struct {
	ID            string    `gorm:"primaryKey;type:varchar(36)" json:"id"`
	Title         string    `gorm:"type:varchar(255)" json:"title" validate:"required"`
	Description   string    `gorm:"type:text" json:"description" validate:"required"`
	Image         string    `gorm:"type:text" json:"image"`
	DiscountType  string    `gorm:"type:varchar(50)" json:"discount_type" validate:"required,oneof=percent flat"`
	DiscountValue float64   `json:"discount_value" validate:"required,gt=0"`
	AppliesTo     string    `gorm:"type:varchar(50)" json:"applies_to"`
	EntityIDs     []string  `gorm:"serializer:json;type:jsonb" json:"entity_ids"`
	ValidUntil    time.Time `json:"valid_until"`
	IsActive      bool      `json:"is_active"`
	CreatedAt     time.Time `json:"created_at"`
	UpdatedAt     time.Time `json:"updated_at"`
}
