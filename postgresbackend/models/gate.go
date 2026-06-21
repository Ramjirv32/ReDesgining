package models

import "time"

type Gate struct {
	ID          string    `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	OrganizerID string    `gorm:"type:varchar(36);index;not null;constraint:OnUpdate:CASCADE,OnDelete:CASCADE" json:"organizerId"`
	Name        string    `gorm:"type:varchar(100);not null" json:"name"`
	CreatedAt   time.Time `gorm:"autoCreateTime" json:"createdAt"`
}
