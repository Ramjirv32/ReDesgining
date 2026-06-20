package models

import (
	"time"

	"gorm.io/gorm"
)

type User struct {
	ID        string         `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	Name      string         `gorm:"type:varchar(255);not null"            json:"name"`
	Phone     string         `gorm:"uniqueIndex;type:varchar(20);not null" json:"phone"`
	CreatedAt time.Time      `gorm:"autoCreateTime"                        json:"createdAt"`
	UpdatedAt time.Time      `gorm:"autoUpdateTime"                        json:"updatedAt"`
	DeletedAt gorm.DeletedAt `gorm:"index"                                 json:"-"` // soft-delete, hidden from API responses
}
