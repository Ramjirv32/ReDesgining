package models

import (
	"time"
)

type AuditLog struct {
	ID        string      `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	Timestamp time.Time   `gorm:"index;not null" json:"timestamp"`
	EventType string      `gorm:"type:varchar(100);index;not null" json:"event_type"`
	UserID    string      `gorm:"index;type:varchar(36)" json:"user_id,omitempty"`
	Email     string      `gorm:"type:varchar(255)" json:"email,omitempty"`
	IP        string      `gorm:"type:varchar(50)" json:"ip"`
	Method    string      `gorm:"type:varchar(20)" json:"method"`
	Path      string      `gorm:"type:varchar(255)" json:"path"`
	Status    int         `json:"status"`
	Error     string      `gorm:"type:text" json:"error,omitempty"`
	Details   interface{} `gorm:"serializer:json;type:jsonb" json:"details,omitempty"`
}

type MediaLog struct {
	ID          string    `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	OrganizerID string    `gorm:"index;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:CASCADE" json:"organizer_id"`
	URL         string    `gorm:"type:text;not null" json:"url"`
	Type        string    `gorm:"type:varchar(100)" json:"type"`
	Filename    string    `gorm:"type:varchar(255)" json:"filename"`
	MimeType    string    `gorm:"type:varchar(100)" json:"mime_type"`
	CreatedAt   time.Time `gorm:"autoCreateTime" json:"created_at"`
}
