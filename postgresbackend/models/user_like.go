package models

import "time"

type UserLike struct {
	ID        uint      `gorm:"primaryKey;autoIncrement" json:"id"`
	UserID    string    `gorm:"index;type:varchar(36);not null" json:"userId"`
	EventID   string    `gorm:"index;type:varchar(36)" json:"eventId,omitempty"`
	DiningID  string    `gorm:"index;type:varchar(36)" json:"diningId,omitempty"`
	PlayID    string    `gorm:"index;type:varchar(36)" json:"playId,omitempty"`
	CreatedAt time.Time `json:"createdAt"`
}
