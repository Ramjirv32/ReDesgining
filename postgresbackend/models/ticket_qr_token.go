package models

import "time"

type TicketQRToken struct {
	Token     string     `gorm:"primaryKey;type:varchar(64);not null"`
	BookingID string     `gorm:"uniqueIndex:uq_ticket_qr_tokens_booking_id;type:varchar(50);not null;constraint:OnUpdate:CASCADE,OnDelete:CASCADE"`
	EventID   string     `gorm:"index;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:CASCADE"`
	UsedAt    *time.Time `gorm:"index" json:"used_at,omitempty"`
	CreatedAt time.Time  `gorm:"autoCreateTime" json:"created_at"`
	ExpiresAt *time.Time `gorm:"index" json:"expires_at,omitempty"`
}
