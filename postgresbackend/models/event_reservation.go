package models

import (
	"time"
)

type EventReservation struct {
	ID               string              `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	EventID          string              `gorm:"index;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:RESTRICT" json:"event_id"`
	UserID           string              `gorm:"index;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:RESTRICT" json:"user_id"`
	ExpiresAt        time.Time           `gorm:"index;not null" json:"expires_at"`
	CreatedAt        time.Time           `gorm:"autoCreateTime" json:"created_at"`
	BookingID        string              `gorm:"index;type:varchar(36)" json:"booking_id,omitempty"`
	Tickets          []ReservationTicket `gorm:"foreignKey:ReservationID;constraint:OnDelete:CASCADE" json:"tickets"`
	Status           string              `gorm:"type:varchar(50);default:'PENDING';index;not null" json:"status"`
	PaymentStartedAt *time.Time          `json:"payment_started_at,omitempty"`
	PaymentExpiresAt *time.Time          `json:"payment_expires_at,omitempty"`
}

type ReservationTicket struct {
	ID            string `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	ReservationID string `gorm:"index;type:varchar(36);not null" json:"reservation_id"`
	Category      string `gorm:"type:varchar(100);not null" json:"category"`
	Quantity      int    `gorm:"type:integer;not null;check:quantity > 0" json:"quantity"`
}
