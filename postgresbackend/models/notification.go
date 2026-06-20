package models

import (
	"time"
)

type Notification struct {
	ID               string                   `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	Title            string                   `gorm:"type:varchar(255);not null" json:"title"`
	Description      string                   `gorm:"type:text" json:"description"`
	ImageURL         string                   `gorm:"type:text" json:"image_url"`
	TargetType       string                   `gorm:"type:varchar(100)" json:"target_type"`
	RecipientIDs     []string                 `gorm:"serializer:json;type:jsonb" json:"recipient_ids,omitempty"`
	RecipientDetails []map[string]interface{} `gorm:"serializer:json;type:jsonb" json:"recipient_details,omitempty"`
	CreatedAt        time.Time                `gorm:"autoCreateTime" json:"created_at"`
}

type UserNotification struct {
	ID             uint       `gorm:"primaryKey" json:"id"`
	UserID         string     `gorm:"index;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:CASCADE" json:"user_id"`
	NotificationID string     `gorm:"index;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:CASCADE" json:"notification_id"`
	IsRead         bool       `gorm:"default:false;index" json:"is_read"`
	ReadAt         *time.Time `json:"read_at,omitempty"`
	CreatedAt      time.Time  `gorm:"autoCreateTime" json:"created_at"`
}
