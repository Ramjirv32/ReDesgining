package models

import (
	"time"

	"go.mongodb.org/mongo-driver/bson/primitive"
)

type Organizer struct {
	ID                primitive.ObjectID `bson:"_id,omitempty" json:"id"`
	Name              string             `bson:"name" json:"name"`
	Email             string             `bson:"email" json:"email"`
	Password          string             `bson:"password" json:"-"`
	Role              string             `bson:"role" json:"role"`
	OrganizerCategory []string           `bson:"organizerCategory" json:"organizerCategory"`
	CategoryStatus    map[string]string  `bson:"categoryStatus,omitempty" json:"categoryStatus"`
	OTP               string             `bson:"otp" json:"-"`
	OTPExpiry         time.Time          `bson:"otpExpiry" json:"-"`
	BackupOTP         string             `bson:"backupOTP" json:"-"`
	BackupOTPExpiry   time.Time          `bson:"backupOTPExpiry" json:"-"`
	IsVerified        bool               `bson:"isVerified" json:"isVerified"`
	PANCardPublicID   string             `bson:"pan_card_public_id" json:"pan_card_public_id"`
	PANCardUploadedAt *time.Time         `bson:"pan_card_uploaded_at" json:"pan_card_uploaded_at"`
	PANCardStatus     string             `bson:"pan_card_status" json:"pan_card_status"`
	CreatedAt         time.Time          `bson:"createdAt" json:"createdAt"`
	PANCardURL        string             `bson:"panCardUrl" json:"panCardUrl"`
}

type OrganizerSetup struct {
	ID            primitive.ObjectID `bson:"_id,omitempty" json:"id"`
	OrganizerID   primitive.ObjectID `bson:"organizerId" json:"organizerId"`
	Category      string             `bson:"category" json:"category"`
	OrgType       string             `bson:"orgType" json:"orgType"`
	Phone         string             `bson:"phone" json:"phone"`
	BankAccountNo string             `bson:"bankAccountNo" json:"bankAccountNo"`
	BankIfsc      string             `bson:"bankIfsc" json:"bankIfsc"`
	BankName      string             `bson:"bankName" json:"bankName"`
	AccountHolder string             `bson:"accountHolder" json:"accountHolder"`
	GSTNumber     string             `bson:"gstNumber" json:"gstNumber"`
	PAN           string             `bson:"pan" json:"pan"`
	PANName       string             `bson:"panName" json:"panName"`
	PANCardURL    string             `bson:"panCardUrl" json:"panCardUrl"`
	BackupEmail   string             `bson:"backupEmail" json:"backupEmail"`
	BackupPhone   string             `bson:"backupPhone" json:"backupPhone"`
	PANVerified   bool               `bson:"panVerified" json:"panVerified"`
	VerifiedName  string             `bson:"verifiedName" json:"verifiedName"`
	GSTList       []string           `bson:"gstList" json:"gstList"`
	GSTFetched    bool               `bson:"gstFetched" json:"gstFetched"`
	FetchedGSTs   []GSTAccount       `bson:"fetchedGsts" json:"fetchedGsts"`
	CreatedAt     time.Time          `bson:"createdAt" json:"createdAt"`
	UpdatedAt     time.Time          `bson:"updatedAt" json:"updatedAt"`
}

type OrganizerProfile struct {
	ID                      primitive.ObjectID      `bson:"_id,omitempty" json:"id"`
	OrganizerID             primitive.ObjectID      `bson:"organizerId" json:"organizerId"`
	Name                    string                  `bson:"name" json:"name"`
	Email                   string                  `bson:"email" json:"email"`
	Phone                   string                  `bson:"phone" json:"phone"`
	OrganizerCategory       []string                `bson:"organizerCategory" json:"organizerCategory"`
	Address                 string                  `bson:"address" json:"address"`
	Street                  string                  `bson:"street" json:"street"`
	City                    string                  `bson:"city" json:"city"`
	District                string                  `bson:"district" json:"district"`
	State                   string                  `bson:"state" json:"state"`
	Country                 string                  `bson:"country" json:"country"`
	GPS                     GPS                     `bson:"gps" json:"gps"`
	ProfilePhoto            string                  `bson:"profilePhoto" json:"profilePhoto"`
	DOB                     string                  `bson:"dob" json:"dob"`
	Gender                  string                  `bson:"gender" json:"gender"`
	NotificationPreferences NotificationPreferences `bson:"notificationPreferences" json:"notificationPreferences"`
	PreferredLanguage       string                  `bson:"preferredLanguage" json:"preferredLanguage"`
	CreatedAt               time.Time               `bson:"createdAt" json:"createdAt"`
	UpdatedAt               time.Time               `bson:"updatedAt" json:"updatedAt"`
}
