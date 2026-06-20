package models

import (
	"time"

	"gorm.io/gorm"
)

type Admin struct {
	ID        string         `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	Email     string         `gorm:"uniqueIndex;type:varchar(255);not null" json:"email"`
	Phone     string         `gorm:"uniqueIndex;type:varchar(20)" json:"phone"`
	Name      string         `gorm:"type:varchar(255);not null" json:"name"`
	IsSuper   bool           `gorm:"type:boolean;default:false;not null" json:"isSuper"`
	OTP       string         `gorm:"type:varchar(20)" json:"-"`
	OTPExpiry time.Time      `json:"-"`
	OTPSentAt time.Time      `json:"-"`
	CreatedAt time.Time      `gorm:"autoCreateTime" json:"createdAt"`
	UpdatedAt time.Time      `gorm:"autoUpdateTime" json:"updatedAt"`
	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"`
}
