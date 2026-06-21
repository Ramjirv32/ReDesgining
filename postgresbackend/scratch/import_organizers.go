package main

import (
	"encoding/json"
	"fmt"
	"io/ioutil"
	"log"
	"os"
	"path/filepath"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"

	"github.com/joho/godotenv"
)

type TempOrganizer struct {
	ID                string               `json:"id"`
	Name              string               `json:"name"`
	Email             string               `json:"email"`
	Phone             string               `json:"phone"`
	Role              string               `json:"role"`
	OrganizerCategory []string             `json:"organizer_category"`
	CategoryStatus    map[string]string    `json:"category_status"`
	OTP               string               `json:"otp"`
	OTPExpiry         time.Time            `json:"otp_expiry"`
	OTPSentAt         time.Time            `json:"otp_sent_at"`
	OTPContext        map[string]string    `json:"otp_context"`
	OTPExpiryContext  map[string]time.Time `json:"otp_expiry_context"`
	OTPContextSentAt  map[string]time.Time `json:"otp_context_sent_at"`
	BackupOTP         string               `json:"backup_otp"`
	BackupOTPExpiry   time.Time            `json:"backup_otp_expiry"`
	BackupIdentifier  string               `json:"backup_identifier"`
	BackupType        string               `json:"backup_type"`
	IsVerified        bool                 `json:"is_verified"`
	PANCardPublicID   string               `json:"pan_card_public_id"`
	PANCardUploadedAt *time.Time           `json:"pan_card_uploaded_at"`
	PANCardStatus     string               `json:"pan_card_status"`
	CreatedAt         time.Time            `json:"created_at"`
	UpdatedAt         time.Time            `json:"updated_at"`
	PANCardURL        string               `json:"pan_card_url"`
}

type TempOrganizerSetup struct {
	ID              string               `json:"id"`
	OrganizerID     string               `json:"organizer_id"`
	Category        string               `json:"category"`
	OrgType         string               `json:"org_type"`
	Phone           string               `json:"phone"`
	BankAccountNo   string               `json:"bank_account_no"`
	BankIfsc        string               `json:"bank_ifsc"`
	BankName        string               `json:"bank_name"`
	AccountHolder   string               `json:"account_holder"`
	GSTNumber       string               `json:"gst_number"`
	PAN             string               `json:"pan"`
	PANName         string               `json:"pan_name"`
	PANCardURL      string               `json:"pan_card_url"`
	BackupEmail     string               `json:"backup_email"`
	BackupPhone     string               `json:"backup_phone"`
	PANVerified     bool                 `json:"pan_verified"`
	VerifiedName    string               `json:"verified_name"`
	GSTList         []string             `json:"gst_list"`
	GSTFetched      bool                 `json:"gst_fetched"`
	FetchedGSTs     []models.GSTAccount  `json:"fetched_gs_ts"`
	Signature       string               `json:"signature"`
	SignatoryEmail  string               `json:"signatory_email"`
	SignedAt        string               `json:"signed_at"`
	SignedIP        string               `json:"signed_ip"`
	AgreementPDFURL string               `json:"agreement_pdf_url"`
	CreatedAt       time.Time            `json:"created_at"`
	UpdatedAt       time.Time            `json:"updated_at"`
}

type TempOrganizerVerification struct {
	ID              string                   `json:"id"`
	OrganizerID     string                   `json:"organizer_id"`
	OrgType         string                   `json:"org_type"`
	PanNumber       string                   `json:"pan_number"`
	PanName         string                   `json:"pan_name"`
	PanCardURL      string                   `json:"pan_card_url"`
	GSTAccounts     []models.GSTAccount      `json:"gst_accounts"`
	Bank            models.BankDetails       `json:"bank_details"`
	BackupEmail     string                   `json:"backup_email"`
	AgreementSigned bool                     `json:"agreement_signed"`
	Status          string                   `json:"status"`
	PanVerified     bool                     `json:"pan_verified"`
	Roles           models.RoleVerifications `json:"roles"`
	CreatedAt       time.Time                `json:"created_at"`
	UpdatedAt       time.Time                `json:"updated_at"`
}

func main() {
	godotenv.Load("../.env")
	godotenv.Load(".env")
	config.InitConfig()
	if err := config.ConnectDB(); err != nil {
		log.Fatal("Failed to connect to database:", err)
	}

	db := config.DB

	// Ensure organizer-related tables exist in the database
	fmt.Println("Migrating organizer tables if needed...")
	if err := db.AutoMigrate(&models.Organizer{}, &models.OrganizerSetup{}, &models.OrganizerVerification{}); err != nil {
		log.Fatalf("Failed to migrate organizer tables: %v", err)
	}

	// Drop and recreate idx_organizers_phone as a partial index to allow multiple empty strings
	fmt.Println("Re-creating phone unique index as a partial index...")
	if err := db.Exec("DROP INDEX IF EXISTS idx_organizers_phone").Error; err != nil {
		log.Fatalf("Failed to drop idx_organizers_phone: %v", err)
	}
	if err := db.Exec("CREATE UNIQUE INDEX idx_organizers_phone ON organizers (phone) WHERE phone != ''").Error; err != nil {
		log.Fatalf("Failed to create partial unique index idx_organizers_phone: %v", err)
	}

	// Drop and recreate idx_organizers_email as a partial index to allow multiple empty strings
	fmt.Println("Re-creating email unique index as a partial index...")
	if err := db.Exec("DROP INDEX IF EXISTS idx_organizers_email").Error; err != nil {
		log.Fatalf("Failed to drop idx_organizers_email: %v", err)
	}
	if err := db.Exec("CREATE UNIQUE INDEX idx_organizers_email ON organizers (email) WHERE email != ''").Error; err != nil {
		log.Fatalf("Failed to create partial unique index idx_organizers_email: %v", err)
	}

	// Get base directory for JSON dumps (scripts/db_dumps)
	dumpDir := "scripts/db_dumps"
	if _, err := os.Stat(dumpDir); os.IsNotExist(err) {
		dumpDir = "../scripts/db_dumps"
	}

	fmt.Printf("Using dump directory: %s\n", dumpDir)

	// 1. Import Organizers
	orgPath := filepath.Join(dumpDir, "organizers.json")
	orgBytes, err := ioutil.ReadFile(orgPath)
	if err != nil {
		log.Fatalf("Error reading organizers.json: %v", err)
	}

	var tempOrgs []TempOrganizer
	if err := json.Unmarshal(orgBytes, &tempOrgs); err != nil {
		log.Fatalf("Error unmarshaling organizers: %v", err)
	}

	fmt.Printf("Parsed %d organizers. Inserting...\n", len(tempOrgs))
	for _, to := range tempOrgs {
		org := models.Organizer{
			ID:                to.ID,
			Name:              to.Name,
			Email:             to.Email,
			Phone:             to.Phone,
			Role:              to.Role,
			OrganizerCategory: to.OrganizerCategory,
			CategoryStatus:    to.CategoryStatus,
			OTP:               to.OTP,
			OTPExpiry:         to.OTPExpiry,
			OTPSentAt:         to.OTPSentAt,
			OTPContext:        to.OTPContext,
			OTPExpiryContext:  to.OTPExpiryContext,
			OTPContextSentAt:  to.OTPContextSentAt,
			BackupOTP:         to.BackupOTP,
			BackupOTPExpiry:   to.BackupOTPExpiry,
			BackupIdentifier:  to.BackupIdentifier,
			BackupType:        to.BackupType,
			IsVerified:        to.IsVerified,
			PANCardPublicID:   to.PANCardPublicID,
			PANCardUploadedAt: to.PANCardUploadedAt,
			PANCardStatus:     to.PANCardStatus,
			CreatedAt:         to.CreatedAt,
			UpdatedAt:         to.UpdatedAt,
			PANCardURL:        to.PANCardURL,
		}
		if err := db.Save(&org).Error; err != nil {
			log.Fatalf("Failed to save organizer %s: %v", org.ID, err)
		}
	}
	fmt.Println("✓ Organizers imported successfully")

	// 2. Import Organizer Setups
	setupPath := filepath.Join(dumpDir, "organizer_setups.json")
	setupBytes, err := ioutil.ReadFile(setupPath)
	if err != nil {
		log.Fatalf("Error reading organizer_setups.json: %v", err)
	}

	var tempSetups []TempOrganizerSetup
	if err := json.Unmarshal(setupBytes, &tempSetups); err != nil {
		log.Fatalf("Error unmarshaling organizer setups: %v", err)
	}

	fmt.Printf("Parsed %d organizer setups. Inserting...\n", len(tempSetups))
	for _, ts := range tempSetups {
		setup := models.OrganizerSetup{
			ID:              ts.ID,
			OrganizerID:     ts.OrganizerID,
			Category:        ts.Category,
			OrgType:         ts.OrgType,
			Phone:           ts.Phone,
			BankAccountNo:   ts.BankAccountNo,
			BankIfsc:        ts.BankIfsc,
			BankName:        ts.BankName,
			AccountHolder:   ts.AccountHolder,
			GSTNumber:       ts.GSTNumber,
			PAN:             ts.PAN,
			PANName:         ts.PANName,
			PANCardURL:      ts.PANCardURL,
			BackupEmail:     ts.BackupEmail,
			BackupPhone:     ts.BackupPhone,
			PANVerified:     ts.PANVerified,
			VerifiedName:    ts.VerifiedName,
			GSTList:         ts.GSTList,
			GSTFetched:      ts.GSTFetched,
			FetchedGSTs:     ts.FetchedGSTs,
			Signature:       ts.Signature,
			SignatoryEmail:  ts.SignatoryEmail,
			SignedAt:        ts.SignedAt,
			SignedIP:        ts.SignedIP,
			AgreementPDFURL: ts.AgreementPDFURL,
			CreatedAt:       ts.CreatedAt,
			UpdatedAt:       ts.UpdatedAt,
		}
		if err := db.Save(&setup).Error; err != nil {
			log.Fatalf("Failed to save organizer setup %s: %v", setup.ID, err)
		}
	}
	fmt.Println("✓ Organizer setups imported successfully")

	// 3. Import Organizer Verifications
	verPath := filepath.Join(dumpDir, "organizer_verifications.json")
	verBytes, err := ioutil.ReadFile(verPath)
	if err != nil {
		log.Fatalf("Error reading organizer_verifications.json: %v", err)
	}

	var tempVers []TempOrganizerVerification
	if err := json.Unmarshal(verBytes, &tempVers); err != nil {
		log.Fatalf("Error unmarshaling organizer verifications: %v", err)
	}

	fmt.Printf("Parsed %d organizer verifications. Inserting...\n", len(tempVers))
	for _, tv := range tempVers {
		ver := models.OrganizerVerification{
			ID:              tv.ID,
			OrganizerID:     tv.OrganizerID,
			OrgType:         tv.OrgType,
			PanNumber:       tv.PanNumber,
			PanName:         tv.PanName,
			PanCardURL:      tv.PanCardURL,
			GSTAccounts:     tv.GSTAccounts,
			Bank:            tv.Bank,
			BackupEmail:     tv.BackupEmail,
			AgreementSigned: tv.AgreementSigned,
			Status:          tv.Status,
			PanVerified:     tv.PanVerified,
			Roles:           tv.Roles,
			CreatedAt:       tv.CreatedAt,
			UpdatedAt:       tv.UpdatedAt,
		}
		if err := db.Save(&ver).Error; err != nil {
			log.Fatalf("Failed to save organizer verification %s: %v", ver.ID, err)
		}
	}
	fmt.Println("✓ Organizer verifications imported successfully")

	fmt.Println("🎉 Organizer data push completed successfully!")
}
