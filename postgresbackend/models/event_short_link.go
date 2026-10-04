package models

import "time"

// EventShortLink is a branded, admin-managed redirect to an official Ticpin event.
type EventShortLink struct {
	ID             string    `gorm:"primaryKey;type:varchar(36)" json:"id"`
	EventID        string    `gorm:"not null;index;type:varchar(36)" json:"event_id"`
	EventSlug      string    `gorm:"not null;type:varchar(255)" json:"event_slug"`
	EventName      string    `gorm:"not null;type:varchar(255)" json:"event_name"`
	DestinationURL string    `gorm:"not null;type:text" json:"destination_url"`
	ShortCode      string    `gorm:"not null;uniqueIndex;type:varchar(16)" json:"short_code"`
	ShortURL       string    `gorm:"-" json:"short_url"`
	Status         string    `gorm:"not null;default:active;type:varchar(20);index" json:"status"`
	CreatedBy      string    `gorm:"not null;type:varchar(255)" json:"created_by"`
	ClickCount     int64     `gorm:"not null;default:0" json:"click_count"`
	CreatedAt      time.Time `gorm:"autoCreateTime" json:"created_at"`
	UpdatedAt      time.Time `gorm:"autoUpdateTime" json:"updated_at"`
}

func (EventShortLink) TableName() string { return "event_short_links" }
