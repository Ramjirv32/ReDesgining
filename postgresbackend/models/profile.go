package models

import (
	"time"
)

type GPS struct {
	Lat float64 `json:"lat"`
	Lng float64 `json:"lng"`
}

type NotificationPreferences struct {
	Email bool `json:"email"`
	Push  bool `json:"push"`
	SMS   bool `json:"sms"`
}

type Profile struct {
	ID                      string                  `gorm:"primaryKey;type:varchar(36)" json:"id"`
	UserID                  string                  `gorm:"index;type:varchar(36)" json:"userId"`
	Phone                   string                  `gorm:"type:varchar(20)" json:"phone"`
	Name                    string                  `gorm:"type:varchar(255)" json:"name"`
	Email                   string                  `gorm:"uniqueIndex;type:varchar(255)" json:"email"`
	Address                 string                  `gorm:"type:text" json:"address"`
	Street                  string                  `gorm:"type:varchar(255)" json:"street"`
	City                    string                  `gorm:"type:varchar(255)" json:"city"`
	District                string                  `gorm:"type:varchar(255)" json:"district"`
	State                   string                  `gorm:"type:varchar(255)" json:"state"`
	Country                 string                  `gorm:"type:varchar(255)" json:"country"`
	Pincode                 string                  `gorm:"type:varchar(20)" json:"pincode"`
	GPS                     GPS                     `gorm:"serializer:json;type:jsonb" json:"gps"`
	ProfilePhoto            string                  `gorm:"type:text" json:"profilePhoto"`
	DOB                     string                  `gorm:"type:varchar(20)" json:"dob"`
	Gender                  string                  `gorm:"type:varchar(50)" json:"gender"`
	NotificationPreferences NotificationPreferences `gorm:"serializer:json;type:jsonb" json:"notificationPreferences"`
	PreferredLanguage       string                  `gorm:"type:varchar(50)" json:"preferredLanguage"`
	Deleted                 bool                    `gorm:"default:false" json:"deleted"`
	DeletedAt               *time.Time              `json:"deletedAt,omitempty"`
	ActivePass              string                  `gorm:"type:varchar(36)" json:"activePass,omitempty"`
	CreatedAt               time.Time               `json:"createdAt"`
	UpdatedAt               time.Time               `json:"updatedAt"`
}
