package models

import (
	"time"
)

type Admin struct {
	ID        string    `gorm:"primaryKey;type:varchar(36)" json:"id"`
	Email     string    `gorm:"uniqueIndex;type:varchar(255)" json:"email"`
	Password  string    `gorm:"type:varchar(255)" json:"-"`
	Phone     string    `gorm:"type:varchar(20)" json:"phone"`
	Name      string    `gorm:"type:varchar(255)" json:"name"`
	IsSuper   bool      `json:"isSuper"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}
