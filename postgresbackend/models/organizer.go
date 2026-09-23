package models

import (
	"time"

	"gorm.io/gorm"
)

type Organizer struct {
	ID                string               `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	Name              string               `gorm:"type:varchar(255);not null" json:"name"`
	Email             string               `gorm:"type:varchar(255);not null" json:"email"`
	Phone             string               `gorm:"type:varchar(20);not null" json:"phone"`
	Role              string               `gorm:"type:varchar(50);not null" json:"role"`
	OrganizerCategory []string             `gorm:"serializer:json;type:jsonb" json:"organizerCategory"`
	CategoryStatus    map[string]string    `gorm:"serializer:json;type:jsonb;default:'{}'" json:"categoryStatus"`
	EventStatus       string               `gorm:"type:varchar(50);default:'not_applied'" json:"-"`
	PlayStatus        string               `gorm:"type:varchar(50);default:'not_applied'" json:"-"`
	DiningStatus      string               `gorm:"type:varchar(50);default:'not_applied'" json:"-"`
	OTP               string               `gorm:"type:varchar(20)" json:"-"`
	OTPExpiry         time.Time            `json:"-"`
	OTPSentAt         time.Time            `json:"-"`
	OTPContext        map[string]string    `gorm:"serializer:json;type:jsonb" json:"-"`
	OTPExpiryContext  map[string]time.Time `gorm:"serializer:json;type:jsonb" json:"-"`
	OTPContextSentAt  map[string]time.Time `gorm:"serializer:json;type:jsonb" json:"-"`
	BackupOTP         string               `gorm:"type:varchar(20)" json:"-"`
	BackupOTPExpiry   time.Time            `json:"-"`
	BackupIdentifier  string               `gorm:"type:varchar(255)" json:"backupIdentifier"`
	BackupType        string               `gorm:"type:varchar(50)" json:"backupType"`
	IsVerified        bool                 `json:"isVerified"`
	PANCardPublicID   string               `gorm:"type:varchar(255)" json:"pan_card_public_id"`
	PANCardUploadedAt *time.Time           `json:"pan_card_uploaded_at"`
	PANCardStatus     string               `gorm:"type:varchar(50)" json:"pan_card_status"`
	CreatedAt         time.Time            `json:"createdAt"`
	UpdatedAt         time.Time            `json:"updatedAt"`
	PANCardURL        string               `gorm:"type:text" json:"panCardUrl"`
	DeletedAt         gorm.DeletedAt       `gorm:"index" json:"-"`
}

func (o *Organizer) BeforeSave(tx *gorm.DB) (err error) {
	if o.CategoryStatus == nil {
		o.CategoryStatus = make(map[string]string)
	}
	if st, ok := o.CategoryStatus["events"]; ok && st != "" {
		o.EventStatus = st
	} else if st, ok := o.CategoryStatus["event"]; ok && st != "" {
		o.EventStatus = st
		o.CategoryStatus["events"] = st
	}
	if st, ok := o.CategoryStatus["play"]; ok && st != "" {
		o.PlayStatus = st
	}
	if st, ok := o.CategoryStatus["dining"]; ok && st != "" {
		o.DiningStatus = st
	}
	// Reverse sync: if legacy columns are set but CategoryStatus is not
	if o.CategoryStatus["events"] == "" && o.EventStatus != "" {
		o.CategoryStatus["events"] = o.EventStatus
	}
	if o.CategoryStatus["play"] == "" && o.PlayStatus != "" {
		o.CategoryStatus["play"] = o.PlayStatus
	}
	if o.CategoryStatus["dining"] == "" && o.DiningStatus != "" {
		o.CategoryStatus["dining"] = o.DiningStatus
	}
	return nil
}

func (o *Organizer) AfterFind(tx *gorm.DB) (err error) {
	if o.CategoryStatus == nil {
		o.CategoryStatus = make(map[string]string)
	}
	if o.EventStatus != "" && o.CategoryStatus["events"] == "" {
		o.CategoryStatus["events"] = o.EventStatus
	}
	if o.PlayStatus != "" && o.CategoryStatus["play"] == "" {
		o.CategoryStatus["play"] = o.PlayStatus
	}
	if o.DiningStatus != "" && o.CategoryStatus["dining"] == "" {
		o.CategoryStatus["dining"] = o.DiningStatus
	}
	return nil
}

type OrganizerSetup struct {
	ID            string         `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	OrganizerID   string         `gorm:"index;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:RESTRICT" json:"organizerId"`
	Category      string         `gorm:"type:varchar(255)" json:"category"`
	OrgType       string         `gorm:"type:varchar(255)" json:"orgType"`
	Phone         string         `gorm:"type:varchar(20)" json:"phone"`
	BankAccountNo string         `gorm:"type:varchar(50)" json:"bankAccountNo"`
	BankIfsc      string         `gorm:"type:varchar(20)" json:"bankIfsc"`
	BankName      string         `gorm:"type:varchar(255)" json:"bankName"`
	AccountHolder string         `gorm:"type:varchar(255)" json:"accountHolder"`
	GSTNumber      string         `gorm:"type:varchar(50)" json:"gstNumber"`
	PAN            string         `gorm:"type:varchar(20)" json:"pan"`
	PANName        string         `gorm:"type:varchar(255)" json:"panName"`
	PANCardURL     string         `gorm:"type:text" json:"panCardUrl"`
	BackupEmail    string         `gorm:"type:varchar(255)" json:"backupEmail"`
	BackupPhone    string         `gorm:"type:varchar(20)" json:"backupPhone"`
	PANVerified    bool           `json:"panVerified"`
	VerifiedName   string         `gorm:"type:varchar(255)" json:"verifiedName"`
	GSTList        []string       `gorm:"serializer:json;type:jsonb" json:"gstList"`
	GSTFetched     bool           `json:"gstFetched"`
	FetchedGSTs    []GSTAccount   `gorm:"serializer:json;type:jsonb" json:"fetchedGsts"`
	NoGST          bool           `json:"noGst"`
	BackupVerified bool           `json:"backupVerified"`
	Signature      string         `gorm:"type:text" json:"signature"`
	SignatoryEmail   string         `gorm:"type:varchar(255)" json:"signatoryEmail"`
	SignedAt         string         `gorm:"type:varchar(255)" json:"signedAt"`
	SignedIP         string         `gorm:"type:varchar(255)" json:"signedIP"`
	AgreementPDFURL  string         `gorm:"type:text" json:"agreementPdfUrl"`
	CreatedAt        time.Time      `json:"createdAt"`
	UpdatedAt        time.Time      `json:"updatedAt"`
	DeletedAt        gorm.DeletedAt `gorm:"index" json:"-"`
}

type OrganizerProfile struct {
	ID                      string                  `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	OrganizerID             string                  `gorm:"index;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:RESTRICT" json:"organizerId"`
	Name                    string                  `gorm:"type:varchar(255);not null" json:"name"`
	OrganizerCategory       []string                `gorm:"serializer:json;type:jsonb" json:"organizerCategory"`
	Address                 string                  `gorm:"type:text" json:"address"`
	Street                  string                  `gorm:"type:varchar(255)" json:"street"`
	City                    string                  `gorm:"type:varchar(255)" json:"city"`
	District                string                  `gorm:"type:varchar(255)" json:"district"`
	State                   string                  `gorm:"type:varchar(255)" json:"state"`
	Country                 string                  `gorm:"type:varchar(255)" json:"country"`
	Latitude                float64                 `gorm:"index;type:numeric(10,8)" json:"latitude"`
	Longitude               float64                 `gorm:"index;type:numeric(11,8)" json:"longitude"`
	ProfilePhoto            string                  `gorm:"type:text" json:"profilePhoto"`
	DOB                     string                  `gorm:"type:varchar(20)" json:"dob"`
	Gender                  string                  `gorm:"type:varchar(50)" json:"gender"`
	NotificationPreferences NotificationPreferences `gorm:"serializer:json;type:jsonb" json:"notificationPreferences"`
	PreferredLanguage       string                  `gorm:"type:varchar(50)" json:"preferredLanguage"`
	CreatedAt               time.Time               `json:"createdAt"`
	UpdatedAt               time.Time               `json:"updatedAt"`
	DeletedAt               gorm.DeletedAt          `gorm:"index" json:"-"`

	// Keep for JSON compatibility with client APIs
	Email string `gorm:"-" json:"email"`
	Phone string `gorm:"-" json:"phone"`
	GPS   GPS    `gorm:"-" json:"gps"`
}

func (op *OrganizerProfile) BeforeSave(tx *gorm.DB) (err error) {
	if op.GPS.Lat != 0 {
		op.Latitude = op.GPS.Lat
	}
	if op.GPS.Lng != 0 {
		op.Longitude = op.GPS.Lng
	}
	return nil
}

func (op *OrganizerProfile) AfterFind(tx *gorm.DB) (err error) {
	op.GPS = GPS{
		Lat: op.Latitude,
		Lng: op.Longitude,
	}
	var parent Organizer
	if err := tx.Select("email", "phone").Where("id = ?", op.OrganizerID).First(&parent).Error; err == nil {
		op.Email = parent.Email
		op.Phone = parent.Phone
	}
	return nil
}

// CategoryStatus is now persisted directly to database as JSONB
// No need for BeforeSave/AfterFind hooks anymore
