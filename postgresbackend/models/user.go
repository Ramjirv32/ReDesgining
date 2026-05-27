package models

import (
	"time"
)

type User struct {
	ID        string    `gorm:"primaryKey;type:varchar(36)" json:"id"`
	Name      string    `gorm:"type:varchar(255)" json:"name"`
	Phone     string    `gorm:"uniqueIndex;type:varchar(20)" json:"phone"`
	CreatedAt time.Time `json:"createdAt"`
}
