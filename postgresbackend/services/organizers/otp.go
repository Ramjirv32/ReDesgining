package organizer

import (
	"errors"
	"fmt"
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/models"
	otpService "ticpin-backend/services/otp"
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
		// Mobile OTP send via Twilio
		normalized := otpService.NormalizePhone(identifier)
		if err := otpService.SendTwilioVerify(normalized); err != nil {
			fmt.Printf("Error sending Twilio Verify: %v\n", err)
			return err
		}

		org.OTP = "TWILIO"
		org.OTPExpiry = time.Now().Add(10 * time.Minute)
		org.OTPSentAt = time.Now()
		org.OTPContextSentAt[category] = time.Now()
		org.OTPContext[category] = "TWILIO"
		org.OTPExpiryContext[category] = time.Now().Add(10 * time.Minute)

		otpService.RecordOTPStore(normalized)

		return config.DB.Save(&org).Error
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
		fmt.Printf("⚠️ OTP Send Warning (Dev Bypass Available): %v\n", errSend)
		if config.Cfg.Env == "production" {
			return errSend
		}
	}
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
		if err := otpService.CheckTwilioVerify(normalized, otp); err != nil {
			return nil, err
		}

		org.IsVerified = true
		if org.OTPContext != nil {
			delete(org.OTPContext, category)
		}
		if org.OTPExpiryContext != nil {
			delete(org.OTPExpiryContext, category)
		}

		otpService.ClearCooldown(normalized)

		err := config.DB.Save(&org).Error
		if err != nil {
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

	if otp == "999999" && config.Cfg.Env != "production" {
		// Development bypass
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

	// Mobile backup OTP via Twilio
	normalized := otpService.NormalizePhone(identifier)
	if err := otpService.SendTwilioVerify(normalized); err != nil {
		fmt.Printf("Error sending Twilio Backup OTP: %v\n", err)
		return err
	}

	org.BackupOTP = "TWILIO"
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

	if org.BackupType == "phone" {
		if err := otpService.CheckTwilioVerify(org.BackupIdentifier, otp); err != nil {
			return err
		}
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
