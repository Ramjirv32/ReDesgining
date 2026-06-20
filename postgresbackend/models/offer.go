package models

import (
	"time"

	"gorm.io/gorm"
)

type EventOffer struct {
	ID            string         `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	Title         string         `gorm:"type:varchar(255);not null" json:"title" validate:"required"`
	Description   string         `gorm:"type:text;not null" json:"description" validate:"required"`
	Image         string         `gorm:"type:text" json:"image"`
	DiscountType  string         `gorm:"type:varchar(50);not null" json:"discount_type" validate:"required,oneof=percent flat"`
	DiscountValue float64        `gorm:"type:numeric(10,2);not null" json:"discount_value" validate:"required,gt=0"`
	AppliesTo     string         `gorm:"type:varchar(50);not null" json:"applies_to"`
	EntityIDs     []string       `gorm:"serializer:json;type:jsonb" json:"entity_ids"`
	ValidUntil    time.Time      `json:"valid_until"`
	IsActive      bool           `gorm:"type:boolean;default:true" json:"is_active"`
	CreatedAt     time.Time      `json:"created_at"`
	UpdatedAt     time.Time      `json:"updated_at"`
	DeletedAt     gorm.DeletedAt `gorm:"index" json:"-"`
}
