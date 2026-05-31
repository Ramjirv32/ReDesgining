package models

import (
	"time"
)

type EventReservation struct {
	ID               string              `gorm:"primaryKey;type:varchar(36)" json:"id"`
	EventID          string              `gorm:"index;type:varchar(36)" json:"event_id"`
	UserID           string              `gorm:"index;type:varchar(36)" json:"user_id"`
	ExpiresAt        time.Time           `json:"expires_at"`
	CreatedAt        time.Time           `json:"created_at"`
	BookingID        string              `gorm:"index;type:varchar(36)" json:"booking_id,omitempty"`
	Tickets          []ReservationTicket `gorm:"foreignKey:ReservationID;constraint:OnDelete:CASCADE" json:"tickets"`
	Status           string              `gorm:"type:varchar(50);default:'PENDING'" json:"status"`
	PaymentStartedAt *time.Time          `json:"payment_started_at,omitempty"`
	PaymentExpiresAt *time.Time          `json:"payment_expires_at,omitempty"`
}

type ReservationTicket struct {
	ID            string `gorm:"primaryKey;type:varchar(36)" json:"id"`
	ReservationID string `gorm:"index;type:varchar(36)" json:"reservation_id"`
	Category      string `gorm:"type:varchar(100)" json:"category"`
	Quantity      int    `json:"quantity"`
}
