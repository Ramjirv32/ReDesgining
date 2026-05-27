package models

import (
	"time"
)

type EmailChangeVerification struct {
	OrganizerID string    `gorm:"primaryKey;type:varchar(36)" json:"organizer_id"`
	OTP         string    `gorm:"type:varchar(20)" json:"otp"`
	Expiry      time.Time `json:"expiry"`
	CreatedAt   time.Time `json:"created_at"`
}


type RoleStatus struct {
	Status           string `json:"status"`
	ProfileCompleted bool   `json:"profile_completed"`
}

type RoleVerifications struct {
	Event  RoleStatus `json:"event"`
	Play   RoleStatus `json:"play"`
	Dining RoleStatus `json:"dining"`
}

type OrganizerVerification struct {
	ID          string            `gorm:"primaryKey;type:varchar(36)" json:"id"`
	OrganizerID string            `gorm:"uniqueIndex;type:varchar(36)" json:"organizer_id"`
	PanVerified bool              `json:"pan_verified"`
	Roles       RoleVerifications `gorm:"serializer:json;type:jsonb" json:"roles"`
	CreatedAt   time.Time         `json:"createdAt"`
	UpdatedAt   time.Time         `json:"updatedAt"`
}

type GSTAccount struct {
	BrandName    string `json:"brand_name"`
	Address      string `json:"address"`
	GSTIN        string `json:"gstin"`
	TaxpayerType string `json:"taxpayer_type"`
	GSTStatus    string `json:"gst_status"`
	State        string `json:"state"`
	Status       string `json:"status"`
}

type BankDetails struct {
	AccountName     string `json:"account_name"`
	AccountNumber   string `json:"account_number"`
	IFSC            string `json:"ifsc"`
	FinancePOCName  string `json:"finance_poc_name"`
	FinancePOCPhone string `json:"finance_poc_phone"`
	City            string `json:"city"`
}

type PlayVerification struct {
	ID              string       `gorm:"primaryKey;type:varchar(36)" json:"id"`
	OrganizerID     string       `gorm:"index;type:varchar(36)" json:"organizer_id"`
	OrgType         string       `gorm:"type:varchar(255)" json:"org_type"`
	PanNumber       string       `gorm:"type:varchar(20)" json:"pan_number"`
	PanName         string       `gorm:"type:varchar(255)" json:"pan_name"`
	PanCardURL      string       `gorm:"type:text" json:"pan_card_url"`
	GSTAccounts     []GSTAccount `gorm:"serializer:json;type:jsonb" json:"gst_accounts"`
	Bank            BankDetails  `gorm:"serializer:json;type:jsonb" json:"bank_details"`
	BackupEmail     string       `gorm:"type:varchar(255)" json:"backup_email"`
	AgreementSigned bool         `json:"agreement_signed"`
	Status          string       `gorm:"type:varchar(50)" json:"status"`
	CreatedAt       time.Time    `json:"createdAt"`
	UpdatedAt       time.Time    `json:"updatedAt"`
}

type EventVerification struct {
	ID              string       `gorm:"primaryKey;type:varchar(36)" json:"id"`
	OrganizerID     string       `gorm:"index;type:varchar(36)" json:"organizer_id"`
	OrgType         string       `gorm:"type:varchar(255)" json:"org_type"`
	PanNumber       string       `gorm:"type:varchar(20)" json:"pan_number"`
	PanName         string       `gorm:"type:varchar(255)" json:"pan_name"`
	PanCardURL      string       `gorm:"type:text" json:"pan_card_url"`
	GSTAccounts     []GSTAccount `gorm:"serializer:json;type:jsonb" json:"gst_accounts"`
	Bank            BankDetails  `gorm:"serializer:json;type:jsonb" json:"bank_details"`
	BackupEmail     string       `gorm:"type:varchar(255)" json:"backup_email"`
	AgreementSigned bool         `json:"agreement_signed"`
	Status          string       `gorm:"type:varchar(50)" json:"status"`
	CreatedAt       time.Time    `json:"createdAt"`
	UpdatedAt       time.Time    `json:"updatedAt"`
}

type DiningVerification struct {
	ID              string       `gorm:"primaryKey;type:varchar(36)" json:"id"`
	OrganizerID     string       `gorm:"index;type:varchar(36)" json:"organizer_id"`
	OrgType         string       `gorm:"type:varchar(255)" json:"org_type"`
	PanNumber       string       `gorm:"type:varchar(20)" json:"pan_number"`
	PanName         string       `gorm:"type:varchar(255)" json:"pan_name"`
	PanCardURL      string       `gorm:"type:text" json:"pan_card_url"`
	GSTAccounts     []GSTAccount `gorm:"serializer:json;type:jsonb" json:"gst_accounts"`
	Bank            BankDetails  `gorm:"serializer:json;type:jsonb" json:"bank_details"`
	BackupEmail     string       `gorm:"type:varchar(255)" json:"backup_email"`
	AgreementSigned bool         `json:"agreement_signed"`
	Status          string       `gorm:"type:varchar(50)" json:"status"`
	CreatedAt       time.Time    `json:"createdAt"`
	UpdatedAt       time.Time    `json:"updatedAt"`
}
