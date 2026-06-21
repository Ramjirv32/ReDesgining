package models

import (
	"time"
)

type PayoutSettlement struct {
	ID           string    `gorm:"primaryKey;type:varchar(36);default:gen_random_uuid()" json:"id"`
	SettlementID string    `gorm:"uniqueIndex;type:varchar(50);not null" json:"settlement_id"`
	OrganizerID  string    `gorm:"index;type:varchar(36);not null" json:"organizer_id"`
	ItemID       string    `gorm:"index;type:varchar(36)" json:"item_id,omitempty"` // EventID, PlayID, or DiningID (null if 'All Activities')
	Category     string    `gorm:"type:varchar(20);not null" json:"category"`       // "event", "play", "dining", or "all"
	Amount       float64   `gorm:"type:numeric(10,2);not null" json:"amount"`
	UTRNumber    string    `gorm:"type:varchar(100);not null" json:"utr_number"`
	Status       string    `gorm:"type:varchar(20);default:'approved'" json:"status"`
	AdminNotes   string    `gorm:"type:text" json:"admin_notes,omitempty"`
	CreatedAt    time.Time `gorm:"autoCreateTime" json:"created_at"`
	UpdatedAt    time.Time `gorm:"autoUpdateTime" json:"updated_at"`
}
