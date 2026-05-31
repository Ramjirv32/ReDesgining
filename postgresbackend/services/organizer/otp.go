package organizer

import (
	"errors"
	"fmt"
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"
)

func SendOTP(identifier, category string) error {
	var query string
	var args []interface{}
	isEmail := strings.Contains(identifier, "@")
	if isEmail {
		query = "email = ? OR (backup_identifier = ? AND backup_type = 'email')"
		args = []interface{}{identifier, identifier}
	} else {
		query = "phone = ? OR (backup_identifier = ? AND backup_type = 'phone')"
		args = []interface{}{identifier, identifier}
	}

	var org models.Organizer
	hasOrg := true
	if err := config.DB.Where(query, args...).First(&org).Error; err != nil {
		hasOrg = false
	}

	if hasOrg {
		if org.Role == "admin" {
			category = "admin"
		}
	}

	otp := config.GenerateOTP()
	expiry := time.Now().Add(10 * time.Minute)
	sentAt := time.Now()

	if !hasOrg {
		// If organizer doesn't exist, we don't have a record to update yet in standard SendOTP
		// But in GetOrCreateByIdentifier, we create it before sending OTP.
		// So we can return an error or handle it. Actually, GetOrCreateByIdentifier ensures it exists.
		return errors.New("organizer not found")
	}

	// Initialize maps if nil
	if org.OTPContextSentAt == nil {
		org.OTPContextSentAt = make(map[string]time.Time)
	}
	if org.OTPContext == nil {
		org.OTPContext = make(map[string]string)
	}
	if org.OTPExpiryContext == nil {
		org.OTPExpiryContext = make(map[string]time.Time)
	}

	org.OTP = otp
	org.OTPExpiry = expiry
	org.OTPSentAt = sentAt
	org.OTPContextSentAt[category] = sentAt
	org.OTPContext[category] = otp
	org.OTPExpiryContext[category] = expiry

	err := config.DB.Save(&org).Error
	if err != nil {
		return err
	}

	if !isEmail {
		fmt.Printf("MOCK SMS: Sending OTP %s to %s for category %s\n", otp, identifier, category)
		if err := config.SendWhatsAppOTP(identifier, otp); err != nil {
			fmt.Printf("Error sending WhatsApp OTP: %v\n", err)
			return err
		}
		return nil
	}

	switch category {
	case "events":
		return config.SendEventsOTP(identifier, otp)
	case "dining":
		return config.SendDiningOTP(identifier, otp)
	case "admin":
		return config.SendAdminOTP(identifier, otp)
	default:
		return config.SendPlayOTP(identifier, otp)
	}
}

func VerifyOTP(identifier, otp, category string) (*models.Organizer, error) {
	var query string
	var args []interface{}
	if strings.Contains(identifier, "@") {
		query = "email = ? OR (backup_identifier = ? AND backup_type = 'email')"
		args = []interface{}{identifier, identifier}
	} else {
		query = "phone = ? OR (backup_identifier = ? AND backup_type = 'phone')"
		args = []interface{}{identifier, identifier}
	}

	var org models.Organizer
	if err := config.DB.Where(query, args...).First(&org).Error; err != nil {
		return nil, errors.New("organizer not found")
	}

	if !config.Cfg.UseFirebase {
		org.IsVerified = true
		if category != "" {
			if org.OTPContext != nil {
				delete(org.OTPContext, category)
			}
			if org.OTPExpiryContext != nil {
				delete(org.OTPExpiryContext, category)
			}
		} else {
			org.OTP = ""
			org.OTPExpiry = time.Time{}
		}
		err := config.DB.Save(&org).Error
		if err != nil {
			return nil, err
		}
		return &org, nil
	}

	targetOTP := org.OTP
	targetExpiry := org.OTPExpiry

	if category != "" && org.OTPContext != nil {
		if catOTP, ok := org.OTPContext[category]; ok {
			targetOTP = catOTP
			if catExpiry, ok := org.OTPExpiryContext[category]; ok {
				targetExpiry = catExpiry
			}
		}
	}

	if targetOTP != otp {
		return nil, errors.New("invalid otp")
	}
	if !targetExpiry.IsZero() && time.Now().After(targetExpiry) {
		return nil, errors.New("otp expired")
	}

	org.IsVerified = true
	if category != "" {
		if org.OTPContext != nil {
			delete(org.OTPContext, category)
		}
		if org.OTPExpiryContext != nil {
			delete(org.OTPExpiryContext, category)
		}
	} else {
		org.OTP = ""
		org.OTPExpiry = time.Time{}
	}

	err := config.DB.Save(&org).Error
	if err != nil {
		return nil, err
	}
	return &org, nil
}

func SendBackupOTP(organizerID, identifier, category string) error {
	var org models.Organizer
	if err := config.DB.Where("id = ?", organizerID).First(&org).Error; err != nil {
		return err
	}

	isEmail := strings.Contains(identifier, "@")
	backupType := "phone"
	if isEmail {
		backupType = "email"
	}

	// Uniqueness Check — ensure not used as primary OR backup by anyone else
	var existing models.Organizer
	query := "(phone = ? OR backup_identifier = ?) AND id != ?"
	if isEmail {
		query = "(email = ? OR backup_identifier = ?) AND id != ?"
	}

	if err := config.DB.Where(query, identifier, identifier, organizerID).First(&existing).Error; err == nil {
		return fmt.Errorf("%s_already_in_use", backupType)
	}

	otp := config.GenerateOTP()
	expiry := time.Now().Add(10 * time.Minute)

	org.BackupOTP = otp
	org.BackupOTPExpiry = expiry
	org.BackupIdentifier = identifier
	org.BackupType = backupType

	err := config.DB.Save(&org).Error
	if err != nil {
		return err
	}

	if isEmail {
		switch category {
		case "events":
			return config.SendEventsOTP(identifier, otp)
		case "dining":
			return config.SendDiningOTP(identifier, otp)
		case "admin":
			return config.SendAdminOTP(identifier, otp)
		default:
			return config.SendPlayOTP(identifier, otp)
		}
	}

	fmt.Printf("[WhatsApp OTP] Backup OTP %s sent to %s\n", otp, identifier)
	if err := config.SendWhatsAppOTP(identifier, otp); err != nil {
		fmt.Printf("Error sending WhatsApp Backup OTP: %v\n", err)
		return err
	}
	return nil
}

func VerifyBackupOTP(organizerID, otp string) error {
	var org models.Organizer
	if err := config.DB.Where("id = ?", organizerID).First(&org).Error; err != nil {
		return errors.New("organizer not found")
	}

	if !config.Cfg.UseFirebase {
		org.BackupOTP = ""
		org.BackupOTPExpiry = time.Time{}
		org.UpdatedAt = time.Now()
		return config.DB.Save(&org).Error
	}

	if org.BackupOTP != otp {
		return errors.New("invalid otp")
	}
	if time.Now().After(org.BackupOTPExpiry) {
		return errors.New("otp expired")
	}

	org.BackupOTP = ""
	org.BackupOTPExpiry = time.Time{}
	org.UpdatedAt = time.Now()

	return config.DB.Save(&org).Error
}
