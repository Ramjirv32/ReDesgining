package models

import (
	"time"
)

type CouponUsage struct {
	UserID    string    `json:"user_id"`
	UserEmail string    `json:"user_email"`
	UsedAt    time.Time `json:"used_at"`
	BookingID string    `json:"booking_id"`
	Amount    float64   `json:"amount"`
}

type Coupon struct {
	ID            string        `gorm:"primaryKey;type:varchar(36)" json:"id"`
	Code          string        `gorm:"uniqueIndex;type:varchar(50)" json:"code" validate:"required"`
	Description   string        `gorm:"type:text" json:"description,omitempty"`
	Category      string        `gorm:"type:varchar(50)" json:"category" validate:"required,oneof=event play dining"`
	DiscountType  string        `gorm:"type:varchar(50)" json:"discount_type" validate:"required,oneof=percent flat"`
	DiscountValue float64       `json:"discount_value" validate:"required,gt=0"`
	UserIDs       []string      `gorm:"serializer:json;type:jsonb" json:"user_ids,omitempty"`
	IsPublic      bool          `json:"is_public"`
	UsedByUsers   []CouponUsage `gorm:"serializer:json;type:jsonb" json:"used_by_users,omitempty"`
	ValidFrom     time.Time     `json:"valid_from"`
	ValidUntil    time.Time     `json:"valid_until"`
	MaxUses       int           `json:"max_uses"`
	UsedCount     int           `json:"used_count"`
	IsActive      bool          `json:"is_active"`
	CreatedAt     time.Time     `json:"created_at"`
}
