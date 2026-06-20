package models

import "time"

type UserLike struct {
	ID        uint      `gorm:"primaryKey;autoIncrement" json:"id"`
	UserID    string    `gorm:"uniqueIndex:idx_user_event;uniqueIndex:idx_user_dining;uniqueIndex:idx_user_play;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:CASCADE" json:"userId"`
	EventID   string    `gorm:"uniqueIndex:idx_user_event;type:varchar(36);constraint:OnUpdate:CASCADE,OnDelete:CASCADE" json:"eventId,omitempty"`
	DiningID  string    `gorm:"uniqueIndex:idx_user_dining;type:varchar(36);constraint:OnUpdate:CASCADE,OnDelete:CASCADE" json:"diningId,omitempty"`
	PlayID    string    `gorm:"uniqueIndex:idx_user_play;type:varchar(36);constraint:OnUpdate:CASCADE,OnDelete:CASCADE" json:"playId,omitempty"`
	CreatedAt time.Time `gorm:"autoCreateTime" json:"createdAt"`
}
