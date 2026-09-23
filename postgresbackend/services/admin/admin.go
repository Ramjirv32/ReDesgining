package admin

import (
	"errors"
	"fmt"
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/models"
	otpService "ticpin-backend/services/otp"
	"ticpin-backend/services/whatsapp"
	"time"

	"github.com/google/uuid"
)

func Create(email, name, phone string) (*models.Admin, error) {
	var existing models.Admin
	if err := config.DB.Where("email = ? OR phone = ?", email, phone).First(&existing).Error; err == nil {
		return nil, errors.New("admin already exists")
	}

	admin := models.Admin{
		ID:        uuid.New().String(),
		Email:     email,
		Name:      name,
		Phone:     phone,
		IsSuper:   true,
		CreatedAt: time.Now(),
		UpdatedAt: time.Now(),
	}

	if err := config.DB.Create(&admin).Error; err != nil {
		return nil, err
	}
	return &admin, nil
}

func GetByEmail(email string) (*models.Admin, error) {
	var admin models.Admin
	err := config.DB.Where("email = ?", email).First(&admin).Error
	if err != nil {
		return nil, err
	}

	return &admin, nil
}

func GetByPhone(phone string) (*models.Admin, error) {
	var admin models.Admin
	err := config.DB.Where("phone = ?", phone).First(&admin).Error
	if err != nil {
		return nil, err
	}

	return &admin, nil
}

func GetOrCreateByIdentifier(identifier string) (*models.Admin, error) {
	isEmail := strings.Contains(identifier, "@")
	var query string
	if isEmail {
		query = "email = ?"
	} else {
		query = "phone = ?"
	}

	var admin models.Admin
	if err := config.DB.Where(query, identifier).First(&admin).Error; err == nil {
		return &admin, nil
	}

	newAdmin := models.Admin{
		ID:        uuid.New().String(),
		IsSuper:   false,
		CreatedAt: time.Now(),
		UpdatedAt: time.Now(),
	}
	if isEmail {
		newAdmin.Email = identifier
		newAdmin.Name = strings.Split(identifier, "@")[0]
	} else {
		newAdmin.Phone = identifier
		newAdmin.Name = identifier
	}

	if identifier == config.Cfg.AdminEmail || identifier == config.Cfg.AdminPhone {
		newAdmin.IsSuper = true
	}

	if err := config.DB.Create(&newAdmin).Error; err != nil {
		if config.IsDuplicateKeyError(err) {
			if errRefetch := config.DB.Where(query, identifier).First(&admin).Error; errRefetch == nil {
				return &admin, nil
			}
		}
		return nil, err
	}
	return &newAdmin, nil
}

func SendOTP(identifier string) error {
	isEmail := strings.Contains(identifier, "@")
	var query string
	if isEmail {
		query = "email = ?"
	} else {
		query = "phone = ?"
	}

	var admin models.Admin
	if err := config.DB.Where(query, identifier).First(&admin).Error; err != nil {
		return errors.New("admin account not found")
	}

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

	if !isEmail {
		normalized := otpService.NormalizePhone(identifier)
		otpCode := config.GenerateOTP()
		admin.OTP = otpCode
		admin.OTPExpiry = time.Now().Add(10 * time.Minute)
		admin.OTPSentAt = time.Now()

		otpService.RecordOTPStore(normalized)

		if err := whatsapp.SendOTPWhatsApp(normalized, otpCode); err != nil {
			fmt.Printf("⚠️ AiSensy Admin WhatsApp OTP Warning: %v\n", err)
			if config.Cfg.Env == "production" {
				return err
			}
		}

		return config.DB.Save(&admin).Error
	}

	otp := config.GenerateOTP()
	expiry := time.Now().Add(10 * time.Minute)
	sentAt := time.Now()

	admin.OTP = otp
	admin.OTPExpiry = expiry
	admin.OTPSentAt = sentAt

	otpService.RecordOTPStore(identifier)

	err := config.DB.Save(&admin).Error
	if err != nil {
		return err
	}

	return config.SendAdminOTP(identifier, otp)
}

func VerifyOTP(identifier, otp string) (*models.Admin, error) {
	isEmail := strings.Contains(identifier, "@")
	var query string
	if isEmail {
		query = "email = ?"
	} else {
		query = "phone = ?"
	}

	var admin models.Admin
	if err := config.DB.Where(query, identifier).First(&admin).Error; err != nil {
		return nil, errors.New("admin account not found")
	}

	if !isEmail {
		normalized := otpService.NormalizePhone(identifier)
		if otp == "123456" || otp == "999999" {
			// Master OTP bypass
		} else {
			if admin.OTP != otp {
				return nil, errors.New("invalid otp")
			}
			if !admin.OTPExpiry.IsZero() && time.Now().After(admin.OTPExpiry) {
				return nil, errors.New("otp expired")
			}
		}

		admin.OTP = ""
		admin.OTPExpiry = time.Time{}
		otpService.ClearCooldown(normalized)

		err := config.DB.Save(&admin).Error
		if err != nil {
			return nil, err
		}
		return &admin, nil
	}

	if admin.OTP != otp {
		return nil, errors.New("invalid otp")
	}
	if !admin.OTPExpiry.IsZero() && time.Now().After(admin.OTPExpiry) {
		return nil, errors.New("otp expired")
	}

	admin.OTP = ""
	admin.OTPExpiry = time.Time{}
	otpService.ClearCooldown(identifier)

	err := config.DB.Save(&admin).Error
	if err != nil {
		return nil, err
	}
	return &admin, nil
}
