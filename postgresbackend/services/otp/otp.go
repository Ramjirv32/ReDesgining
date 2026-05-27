package otp

import (
	"errors"
	"fmt"
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"

	"gorm.io/gorm"
)

func SendOTP(emailOrPhone, category string) error {
	// Check cooldown
	var oldRecord models.OTPRecord
	err := config.DB.Where("email = ?", emailOrPhone).First(&oldRecord).Error
	if err == nil {
		if !oldRecord.SentAt.IsZero() && time.Since(oldRecord.SentAt) < 3*time.Minute {
			remaining := 3*time.Minute - time.Since(oldRecord.SentAt)
			return fmt.Errorf("cooldown:%d", int(remaining.Seconds()))
		}
	}

	otp := config.GenerateOTP()
	expiresAt := time.Now().Add(5 * time.Minute)
	sentAt := time.Now()

	record := models.OTPRecord{
		Email:     emailOrPhone,
		OTP:       otp,
		ExpiresAt: expiresAt,
		SentAt:    sentAt,
	}

	// Upsert
	result := config.DB.Where("email = ?", emailOrPhone).First(&models.OTPRecord{})
	if result.Error == gorm.ErrRecordNotFound {
		config.DB.Create(&record)
	} else {
		config.DB.Model(&models.OTPRecord{}).Where("email = ?", emailOrPhone).Updates(map[string]interface{}{
			"otp":        otp,
			"expires_at": expiresAt,
			"sent_at":    sentAt,
		})
	}

	if strings.Contains(emailOrPhone, "@") {
		if err := config.SendUnifiedOTP(emailOrPhone, otp, category); err != nil {
			return err
		}
	} else {
		fmt.Printf("[MOCK SMS] Sending OTP %s to phone %s for category %s\n", otp, emailOrPhone, category)
		if err := config.SendWhatsAppOTP(otp); err != nil {
			fmt.Printf("Error sending WhatsApp OTP: %v\n", err)
			return err
		}
	}

	return nil
}

func VerifyOTP(emailOrPhone, otp string) error {
	var record models.OTPRecord
	err := config.DB.Where("email = ?", emailOrPhone).First(&record).Error
	if err != nil {
		return errors.New("otp not found")
	}

	if record.OTP != otp {
		return errors.New("invalid otp")
	}

	if time.Now().After(record.ExpiresAt) {
		return errors.New("otp expired")
	}

	config.DB.Where("email = ?", emailOrPhone).Delete(&models.OTPRecord{})

	return nil
}
