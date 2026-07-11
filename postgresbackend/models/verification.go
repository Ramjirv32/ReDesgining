package models

import (
	"time"

	"gorm.io/gorm"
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

type OrganizerVerification struct {
	ID              string            `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	OrganizerID     string            `gorm:"uniqueIndex;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:RESTRICT" json:"organizer_id"`
	OrgType         string            `gorm:"type:varchar(255)" json:"org_type"`
	PanNumber       string            `gorm:"type:varchar(20)" json:"pan_number"`
	PanName         string            `gorm:"type:varchar(255)" json:"pan_name"`
	PanCardURL      string            `gorm:"type:text" json:"pan_card_url"`
	GSTAccounts     []GSTAccount      `gorm:"serializer:json;type:jsonb" json:"gst_accounts"`
	Bank            BankDetails       `gorm:"-" json:"bank_details"`
	BackupEmail     string            `gorm:"type:varchar(255)" json:"backup_email"`
	AgreementSigned bool              `gorm:"type:boolean;default:false" json:"agreement_signed"`
	Status          string            `gorm:"type:varchar(50);default:'pending'" json:"status"`
	PanVerified     bool              `gorm:"type:boolean;default:false" json:"pan_verified"`
	Roles           RoleVerifications `gorm:"-" json:"roles"`
	CreatedAt       time.Time         `json:"createdAt"`
	UpdatedAt       time.Time         `json:"updatedAt"`

	// Flat Bank columns
	BankAccountName     string `gorm:"type:varchar(255)" json:"-"`
	BankAccountNumber   string `gorm:"type:varchar(255)" json:"-"`
	BankIFSC            string `gorm:"type:varchar(50)" json:"-"`
	BankFinancePOCName  string `gorm:"type:varchar(255)" json:"-"`
	BankFinancePOCPhone string `gorm:"type:varchar(50)" json:"-"`
	BankCity            string `gorm:"type:varchar(255)" json:"-"`

	// Flat Roles columns
	EventStatus            string `gorm:"type:varchar(50);default:'not_applied'" json:"-"`
	EventProfileCompleted  bool   `gorm:"type:boolean;default:false" json:"-"`
	PlayStatus             string `gorm:"type:varchar(50);default:'not_applied'" json:"-"`
	PlayProfileCompleted   bool   `gorm:"type:boolean;default:false" json:"-"`
	DiningStatus           string `gorm:"type:varchar(50);default:'not_applied'" json:"-"`
	DiningProfileCompleted  bool   `gorm:"type:boolean;default:false" json:"-"`
}

func (v *OrganizerVerification) BeforeSave(tx *gorm.DB) error {
	// Map Bank
	v.BankAccountName = v.Bank.AccountName
	v.BankAccountNumber = v.Bank.AccountNumber
	v.BankIFSC = v.Bank.IFSC
	v.BankFinancePOCName = v.Bank.FinancePOCName
	v.BankFinancePOCPhone = v.Bank.FinancePOCPhone
	v.BankCity = v.Bank.City

	// Map Roles
	v.EventStatus = v.Roles.Event.Status
	v.EventProfileCompleted = v.Roles.Event.ProfileCompleted
	v.PlayStatus = v.Roles.Play.Status
	v.PlayProfileCompleted = v.Roles.Play.ProfileCompleted
	v.DiningStatus = v.Roles.Dining.Status
	v.DiningProfileCompleted = v.Roles.Dining.ProfileCompleted
	return nil
}

func (v *OrganizerVerification) AfterFind(tx *gorm.DB) error {
	// Map Bank
	v.Bank = BankDetails{
		AccountName:     v.BankAccountName,
		AccountNumber:   v.BankAccountNumber,
		IFSC:            v.BankIFSC,
		FinancePOCName:  v.BankFinancePOCName,
		FinancePOCPhone: v.BankFinancePOCPhone,
		City:            v.BankCity,
	}

	// Map Roles
	v.Roles = RoleVerifications{
		Event: RoleStatus{
			Status:           v.EventStatus,
			ProfileCompleted: v.EventProfileCompleted,
		},
		Play: RoleStatus{
			Status:           v.PlayStatus,
			ProfileCompleted: v.PlayProfileCompleted,
		},
		Dining: RoleStatus{
			Status:           v.DiningStatus,
			ProfileCompleted: v.DiningProfileCompleted,
		},
	}
	return nil
}

type PlayVerification = OrganizerVerification
type EventVerification = OrganizerVerification
type DiningVerification = OrganizerVerification
