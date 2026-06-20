package models

import (
	"time"
)

type ChatMessage struct {
	ID        string    `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	SessionID string    `gorm:"index;type:varchar(100);not null" json:"sessionId"`
	UserID    string    `gorm:"index;type:varchar(36)" json:"userId,omitempty"`
	UserEmail string    `gorm:"type:varchar(255)" json:"userEmail,omitempty"`
	UserType  string    `gorm:"type:varchar(50)" json:"userType"`
	Category  string    `gorm:"type:varchar(100)" json:"category"`
	Message   string    `gorm:"type:text" json:"message"`
	Sender    string    `gorm:"type:varchar(100)" json:"sender"`
	FileUrl   string    `gorm:"type:text" json:"fileUrl,omitempty"`
	FileType  string    `gorm:"type:varchar(100)" json:"fileType,omitempty"`
	IsRead    bool      `gorm:"default:false" json:"isRead"`
	CreatedAt time.Time `gorm:"autoCreateTime;index" json:"createdAt"`
}

type ChatSession struct {
	ID          string     `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	SessionID   string     `gorm:"uniqueIndex;type:varchar(100);not null" json:"sessionId"`
	UserID      string     `gorm:"index;type:varchar(36)" json:"userId,omitempty"`
	UserEmail   string     `gorm:"type:varchar(255)" json:"userEmail"`
	UserName    string     `gorm:"type:varchar(255)" json:"userName,omitempty"`
	UserType    string     `gorm:"type:varchar(50)" json:"userType"`
	Category    string     `gorm:"type:varchar(100)" json:"category"`
	Status      string     `gorm:"type:varchar(50);default:'OPEN';index" json:"status"`
	LastMessage string     `gorm:"type:text" json:"lastMessage"`
	CreatedAt   time.Time  `gorm:"autoCreateTime" json:"createdAt"`
	UpdatedAt   time.Time  `gorm:"autoUpdateTime" json:"updatedAt"`
	ClosedAt    *time.Time `json:"closedAt,omitempty"`
}

type ChatQuestion struct {
	ID       string `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	Category string `gorm:"type:varchar(100)" json:"category"`
	Question string `gorm:"type:text" json:"question"`
	Answer   string `gorm:"type:text" json:"answer"`
	Order    int    `json:"order"`
}
