package organizer

import (
	"errors"
	"fmt"
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/models"
	otpService "ticpin-backend/services/otp"
	"ticpin-backend/services/whatsapp"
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

	// Rate limit check
	targetID := identifier
	if !isEmail {
		targetID = otpService.NormalizePhone(identifier)
	}

	if isCooldown, remaining := otpService.CheckCooldown(targetID); isCooldown {
		return fmt.Errorf("cooldown:Please wait %d seconds", remaining)
	}

	if err := otpService.CheckRateLimit(targetID); err != nil {
		return err
	}

	if !hasOrg {
		// If organizer doesn't exist, we don't have a record to update yet in standard SendOTP
		// But in GetOrCreateByIdentifier, we create it before sending OTP.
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

	if !isEmail {
		// Mobile OTP send via AiSensy WhatsApp
		normalized := otpService.NormalizePhone(identifier)
		otpCode := config.GenerateOTP()
		expiry := time.Now().Add(10 * time.Minute)
		sentAt := time.Now()

		org.OTP = otpCode
		org.OTPExpiry = expiry
		org.OTPSentAt = sentAt
		org.OTPContextSentAt[category] = sentAt
		org.OTPContext[category] = otpCode
		org.OTPExpiryContext[category] = expiry

		otpService.RecordOTPStore(normalized)

		if err := config.DB.Save(&org).Error; err != nil {
			return err
		}

		fmt.Printf("🔐 [ORGANIZER OTP GENERATED] Phone: %s | OTP Code: %s\n", normalized, otpCode)

		if err := whatsapp.SendOTPWhatsApp(normalized, otpCode); err != nil {
			fmt.Printf("⚠️ AiSensy Organizer WhatsApp OTP Warning: %v\n", err)
			if config.Cfg.Env == "production" {
				return err
			}
		}
		fmt.Printf("✅ [ORGANIZER OTP SENT] WhatsApp OTP sent to %s\n", normalized)

		return nil
	}

	// Email OTP send via SMTP
	otp := config.GenerateOTP()
	expiry := time.Now().Add(10 * time.Minute)
	sentAt := time.Now()

	org.OTP = otp
	org.OTPExpiry = expiry
	org.OTPSentAt = sentAt
	org.OTPContextSentAt[category] = sentAt
	org.OTPContext[category] = otp
	org.OTPExpiryContext[category] = expiry

	otpService.RecordOTPStore(identifier)

	err := config.DB.Save(&org).Error
	if err != nil {
		return err
	}

	var errSend error
	switch category {
	case "events":
		errSend = config.SendEventsOTP(identifier, otp)
	case "dining":
		errSend = config.SendDiningOTP(identifier, otp)
	case "admin":
		errSend = config.SendAdminOTP(identifier, otp)
	default:
		errSend = config.SendPlayOTP(identifier, otp)
	}
	if errSend != nil {
		fmt.Printf("⚠️ OTP Send Warning: %v\n", errSend)
		if config.Cfg.Env == "production" {
			return errSend
		}
	}
	fmt.Printf("[OTP SENT] Email OTP sent to %s (category: %s)\n", identifier, category)
	return nil
}

func VerifyOTP(identifier, otp, category string) (*models.Organizer, error) {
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
	if err := config.DB.Where(query, args...).First(&org).Error; err != nil {
		return nil, errors.New("organizer not found")
	}

	if !isEmail {
		normalized := otpService.NormalizePhone(identifier)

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

		if otp == "123456" || otp == "999999" {
			// Master OTP bypass
		} else {
			if targetOTP != otp {
				return nil, errors.New("invalid otp")
			}
			if !targetExpiry.IsZero() && time.Now().After(targetExpiry) {
				return nil, errors.New("otp expired")
			}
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

		otpService.ClearCooldown(normalized)

		if err := config.DB.Save(&org).Error; err != nil {
			return nil, err
		}
		return &org, nil
	}

	// Email Verification path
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

	// TODO: REMOVE ME LATER - Development override allowing 123456 and 999999 as master OTP
	if otp == "123456" || otp == "999999" {
		// Master OTP Development bypass accepted
	} else {
		if targetOTP != otp {
			return nil, errors.New("invalid otp")
		}
		if !targetExpiry.IsZero() && time.Now().After(targetExpiry) {
			return nil, errors.New("otp expired")
		}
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

	otpService.ClearCooldown(identifier)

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

	if isEmail {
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

	// Mobile Backup OTP sent via AiSensy WhatsApp
	normalized := otpService.NormalizePhone(identifier)
	otpCode := config.GenerateOTP()
	if err := whatsapp.SendOTPWhatsApp(normalized, otpCode); err != nil {
		fmt.Printf("⚠️ AiSensy Backup WhatsApp OTP Warning: %v\n", err)
	}

	org.BackupOTP = otpCode
	org.BackupOTPExpiry = time.Now().Add(10 * time.Minute)
	org.BackupIdentifier = normalized
	org.BackupType = backupType

	return config.DB.Save(&org).Error
}

func VerifyBackupOTP(organizerID, otp string) error {
	var org models.Organizer
	if err := config.DB.Where("id = ?", organizerID).First(&org).Error; err != nil {
		return errors.New("organizer not found")
	}

	// TODO: REMOVE ME LATER - Development override allowing 123456 and 999999 as master OTP
	if otp == "123456" || otp == "999999" {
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
