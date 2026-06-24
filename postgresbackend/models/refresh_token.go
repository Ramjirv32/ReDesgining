package models

import "time"

type RefreshToken struct {
	ID        string     `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	SubjectID string     `gorm:"index;type:varchar(36);not null" json:"subjectId"`
	Subject   string     `gorm:"index;type:varchar(20);not null" json:"subject"`
	Role      string     `gorm:"type:varchar(50);not null" json:"role"`
	TokenHash string     `gorm:"uniqueIndex;type:varchar(64);not null" json:"-"`
	DeviceID  string     `gorm:"type:varchar(255)" json:"deviceId"`
	ExpiresAt time.Time  `gorm:"index;not null" json:"expiresAt"`
	RevokedAt *time.Time `gorm:"index" json:"revokedAt,omitempty"`
	CreatedAt time.Time  `gorm:"autoCreateTime" json:"createdAt"`
	UpdatedAt time.Time  `gorm:"autoUpdateTime" json:"updatedAt"`
}
