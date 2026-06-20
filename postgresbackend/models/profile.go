package models

import (
	"time"

	"gorm.io/gorm"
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
	ID                      string                  `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	UserID                  string                  `gorm:"uniqueIndex;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:RESTRICT" json:"userId"`
	Phone                   string                  `gorm:"-" json:"phone"`
	Email                   string                  `gorm:"-" json:"email"`
	Name                    string                  `gorm:"type:varchar(255)" json:"name"`
	Address                 string                  `gorm:"type:text" json:"address"`
	Street                  string                  `gorm:"type:varchar(255)" json:"street"`
	City                    string                  `gorm:"type:varchar(255)" json:"city"`
	District                string                  `gorm:"type:varchar(255)" json:"district"`
	State                   string                  `gorm:"type:varchar(255)" json:"state"`
	Country                 string                  `gorm:"type:varchar(255)" json:"country"`
	Pincode                 string                  `gorm:"type:varchar(20)" json:"pincode"`
	Lat                     float64                 `gorm:"type:numeric(10,8);index" json:"lat"`
	Lng                     float64                 `gorm:"type:numeric(11,8);index" json:"lng"`
	GPS                     GPS                     `gorm:"-" json:"gps"`
	ProfilePhoto            string                  `gorm:"type:text" json:"profilePhoto"`
	DOB                     string                  `gorm:"type:varchar(20)" json:"dob"`
	Gender                  string                  `gorm:"type:varchar(50)" json:"gender"`
	NotificationPreferences NotificationPreferences `gorm:"serializer:json;type:jsonb" json:"notificationPreferences"`
	PreferredLanguage       string                  `gorm:"type:varchar(50)" json:"preferredLanguage"`
	DeletedAt               gorm.DeletedAt          `gorm:"index" json:"-"`
	ActivePass              string                  `gorm:"type:varchar(36)" json:"activePass,omitempty"`
	CreatedAt               time.Time               `json:"createdAt"`
	UpdatedAt               time.Time               `json:"updatedAt"`
}

func (p *Profile) AfterFind(tx *gorm.DB) (err error) {
	p.GPS.Lat = p.Lat
	p.GPS.Lng = p.Lng

	var u User
	if err := tx.Table("users").Select("phone, name").Where("id = ?", p.UserID).First(&u).Error; err == nil {
		p.Phone = u.Phone
		p.Name = u.Name
	}
	return nil
}

func (p *Profile) BeforeSave(tx *gorm.DB) (err error) {
	p.Lat = p.GPS.Lat
	p.Lng = p.GPS.Lng
	return nil
}
