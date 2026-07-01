package models

import (
	"time"

	"gorm.io/gorm"
)

type CouponUsage struct {
	ID        uint      `gorm:"primaryKey" json:"-"`
	CouponID  string    `gorm:"type:varchar(36);index;not null" json:"-"`
	UserID    string    `gorm:"type:varchar(36);index;not null;constraint:OnUpdate:CASCADE,OnDelete:RESTRICT" json:"user_id"`
	UserEmail string    `gorm:"type:varchar(255)" json:"user_email"`
	UsedAt    time.Time `gorm:"autoCreateTime" json:"used_at"`
	BookingID string    `gorm:"type:varchar(36);index;not null" json:"booking_id"`
	Amount    float64   `gorm:"type:numeric(10,2);not null" json:"amount"`
}

type Coupon struct {
	ID            string         `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	Code          string         `gorm:"uniqueIndex;type:varchar(50);not null" json:"code" validate:"required"`
	Description   string         `gorm:"type:text" json:"description,omitempty"`
	Category      string         `gorm:"type:varchar(50);not null" json:"category" validate:"required,oneof=event play dining"`
	DiscountType  string         `gorm:"type:varchar(50);not null" json:"discount_type" validate:"required,oneof=percent flat"`
	DiscountValue float64        `gorm:"type:numeric(10,2);not null" json:"discount_value" validate:"required,gt=0"`
	UserIDs       []string       `gorm:"serializer:json;type:jsonb" json:"user_ids,omitempty"`
	EntityIDs     []string       `gorm:"serializer:json;type:jsonb" json:"entity_ids,omitempty"`
	IsPublic      bool           `gorm:"type:boolean;default:true" json:"is_public"`
	UsedByUsers   []CouponUsage  `gorm:"foreignKey:CouponID" json:"used_by_users,omitempty"`
	ValidFrom     time.Time      `json:"valid_from"`
	ValidUntil    time.Time      `json:"valid_until"`
	MaxUses       int            `gorm:"type:integer;default:0" json:"max_uses"`
	UsedCount     int            `gorm:"type:integer;default:0" json:"used_count"`
	IsActive      bool           `gorm:"type:boolean;default:true" json:"is_active"`
	CreatedAt     time.Time      `json:"created_at"`
	UpdatedAt     time.Time      `json:"updated_at"`
	DeletedAt     gorm.DeletedAt `gorm:"index" json:"-"`
}
