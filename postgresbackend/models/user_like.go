package models

import "time"

type UserLike struct {
	ID        uint      `gorm:"primaryKey;autoIncrement" json:"id"`
	UserID    string    `gorm:"index;type:varchar(36);not null" json:"userId"`
	EventID   string    `gorm:"index;type:varchar(36);not null" json:"eventId"`
	CreatedAt time.Time `json:"createdAt"`
}
