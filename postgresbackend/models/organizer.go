package models

import (
	"time"
)

type Organizer struct {
	ID                string               `gorm:"primaryKey;type:varchar(36)" json:"id"`
	Name              string               `gorm:"type:varchar(255)" json:"name"`
	Email             string               `gorm:"uniqueIndex;type:varchar(255)" json:"email"`
	Phone             string               `gorm:"uniqueIndex;type:varchar(20)" json:"phone"`
	Password          string               `gorm:"type:varchar(255)" json:"-"`
	Role              string               `gorm:"type:varchar(50)" json:"role"`
	OrganizerCategory []string             `gorm:"serializer:json;type:jsonb" json:"organizerCategory"`
	CategoryStatus    map[string]string    `gorm:"serializer:json;type:jsonb" json:"categoryStatus"`
	OTP               string               `gorm:"type:varchar(20)" json:"-"`
	OTPExpiry         time.Time            `json:"-"`
	OTPSentAt         time.Time            `json:"-"`
	OTPContext        map[string]string    `gorm:"serializer:json;type:jsonb" json:"-"`
	OTPExpiryContext  map[string]time.Time `gorm:"serializer:json;type:jsonb" json:"-"`
	OTPContextSentAt  map[string]time.Time `gorm:"serializer:json;type:jsonb" json:"-"`
	BackupOTP         string               `gorm:"type:varchar(20)" json:"-"`
	BackupOTPExpiry   time.Time            `json:"-"`
	BackupIdentifier  string               `gorm:"type:varchar(255)" json:"-"`
	BackupType        string               `gorm:"type:varchar(50)" json:"-"`
	IsVerified        bool                 `json:"isVerified"`
	PANCardPublicID   string               `gorm:"type:varchar(255)" json:"pan_card_public_id"`
	PANCardUploadedAt *time.Time           `json:"pan_card_uploaded_at"`
	PANCardStatus     string               `gorm:"type:varchar(50)" json:"pan_card_status"`
	CreatedAt         time.Time            `json:"createdAt"`
	UpdatedAt         time.Time            `json:"updatedAt"`
	PANCardURL        string               `gorm:"type:text" json:"panCardUrl"`
}

type OrganizerSetup struct {
	ID            string       `gorm:"primaryKey;type:varchar(36)" json:"id"`
	OrganizerID   string       `gorm:"index;type:varchar(36)" json:"organizerId"`
	Category      string       `gorm:"type:varchar(255)" json:"category"`
	OrgType       string       `gorm:"type:varchar(255)" json:"orgType"`
	Phone         string       `gorm:"type:varchar(20)" json:"phone"`
	BankAccountNo string       `gorm:"type:varchar(50)" json:"bankAccountNo"`
	BankIfsc      string       `gorm:"type:varchar(20)" json:"bankIfsc"`
	BankName      string       `gorm:"type:varchar(255)" json:"bankName"`
	AccountHolder string       `gorm:"type:varchar(255)" json:"accountHolder"`
	GSTNumber     string       `gorm:"type:varchar(50)" json:"gstNumber"`
	PAN           string       `gorm:"type:varchar(20)" json:"pan"`
	PANName       string       `gorm:"type:varchar(255)" json:"panName"`
	PANCardURL    string       `gorm:"type:text" json:"panCardUrl"`
	BackupEmail   string       `gorm:"type:varchar(255)" json:"backupEmail"`
	BackupPhone   string       `gorm:"type:varchar(20)" json:"backupPhone"`
	PANVerified   bool         `json:"panVerified"`
	VerifiedName  string       `gorm:"type:varchar(255)" json:"verifiedName"`
	GSTList        []string     `gorm:"serializer:json;type:jsonb" json:"gstList"`
	GSTFetched     bool         `json:"gstFetched"`
	FetchedGSTs    []GSTAccount `gorm:"serializer:json;type:jsonb" json:"fetchedGsts"`
	Signature        string       `gorm:"type:text" json:"signature"`
	SignatoryEmail   string       `gorm:"type:varchar(255)" json:"signatoryEmail"`
	SignedAt         string       `gorm:"type:varchar(255)" json:"signedAt"`
	SignedIP         string       `gorm:"type:varchar(255)" json:"signedIP"`
	AgreementPDFURL  string       `gorm:"type:text" json:"agreementPdfUrl"`
	CreatedAt        time.Time    `json:"createdAt"`
	UpdatedAt        time.Time    `json:"updatedAt"`
}

type OrganizerProfile struct {
	ID                      string                  `gorm:"primaryKey;type:varchar(36)" json:"id"`
	OrganizerID             string                  `gorm:"index;type:varchar(36)" json:"organizerId"`
	Name                    string                  `gorm:"type:varchar(255)" json:"name"`
	Email                   string                  `gorm:"uniqueIndex;type:varchar(255)" json:"email"`
	Phone                   string                  `gorm:"type:varchar(20)" json:"phone"`
	OrganizerCategory       []string                `gorm:"serializer:json;type:jsonb" json:"organizerCategory"`
	Address                 string                  `gorm:"type:text" json:"address"`
	Street                  string                  `gorm:"type:varchar(255)" json:"street"`
	City                    string                  `gorm:"type:varchar(255)" json:"city"`
	District                string                  `gorm:"type:varchar(255)" json:"district"`
	State                   string                  `gorm:"type:varchar(255)" json:"state"`
	Country                 string                  `gorm:"type:varchar(255)" json:"country"`
	GPS                     GPS                     `gorm:"serializer:json;type:jsonb" json:"gps"`
	ProfilePhoto            string                  `gorm:"type:text" json:"profilePhoto"`
	DOB                     string                  `gorm:"type:varchar(20)" json:"dob"`
	Gender                  string                  `gorm:"type:varchar(50)" json:"gender"`
	NotificationPreferences NotificationPreferences `gorm:"serializer:json;type:jsonb" json:"notificationPreferences"`
	PreferredLanguage       string                  `gorm:"type:varchar(50)" json:"preferredLanguage"`
	CreatedAt               time.Time               `json:"createdAt"`
	UpdatedAt               time.Time               `json:"updatedAt"`
}
