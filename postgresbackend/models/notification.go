package models

import (
	"time"
)

type Notification struct {
	ID               string                   `gorm:"primaryKey;type:varchar(36)" json:"id"`
	Title            string                   `gorm:"type:varchar(255)" json:"title"`
	Description      string                   `gorm:"type:text" json:"description"`
	ImageURL         string                   `gorm:"type:text" json:"image_url"`
	TargetType       string                   `gorm:"type:varchar(100)" json:"target_type"`
	RecipientIDs     []string                 `gorm:"serializer:json;type:jsonb" json:"recipient_ids,omitempty"`
	RecipientDetails []map[string]interface{} `gorm:"serializer:json;type:jsonb" json:"recipient_details,omitempty"`
	CreatedAt        time.Time                `json:"created_at"`
}
