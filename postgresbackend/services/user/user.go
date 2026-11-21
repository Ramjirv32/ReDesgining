package user

import (
	"errors"
	"time"

	"ticpin-backend/config"
	"ticpin-backend/models"
	otpservice "ticpin-backend/services/otp"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

func Create(user *models.User) error {
	phone := otpservice.NormalizeIndianPhone(user.Phone)
	if phone == "" {
		return errors.New("invalid Indian mobile number")
	}
	user.Phone = phone
	user.ID = uuid.New().String()
	user.CreatedAt = time.Now()
	return config.DB.Create(user).Error
}

func Login(phone string) (*models.User, error) {
	canonicalPhone := otpservice.NormalizeIndianPhone(phone)
	if canonicalPhone == "" {
		return nil, errors.New("invalid Indian mobile number")
	}

	var u models.User
	err := config.DB.Where("phone = ?", canonicalPhone).First(&u).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		// Read legacy rows written before canonical E.164 storage was introduced.
		legacyPhone := canonicalPhone[len("+91"):]
		err = config.DB.Where("phone = ?", legacyPhone).First(&u).Error
	}
	if err == nil {
		// Keep the session and API response canonical even when the legacy row
		// still contains the old ten-digit representation.
		u.Phone = canonicalPhone
		return &u, nil
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, err
	}

	u = models.User{
		ID:        uuid.New().String(),
		Phone:     canonicalPhone,
		CreatedAt: time.Now(),
	}

	err = config.DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Create(&u).Error; err != nil {
			return err
		}
		p := models.Profile{
			ID:        uuid.New().String(),
			UserID:    u.ID,
			Name:      "Member",
			CreatedAt: time.Now(),
			UpdatedAt: time.Now(),
		}
		if err := tx.Create(&p).Error; err != nil {
			return err
		}
		return nil
	})

	if err != nil {
		// Two first-time logins for the same phone can race. If the unique
		// constraint won the race for another request, return that user rather
		// than failing the second login.
		if config.IsDuplicateKeyError(err) {
			if lookupErr := config.DB.Where("phone = ?", canonicalPhone).First(&u).Error; lookupErr == nil {
				u.Phone = canonicalPhone
				return &u, nil
			}
		}
		return nil, err
	}
	return &u, nil
}

func GetByID(id string) (*models.User, error) {
	var u models.User
	err := config.DB.Where("id = ?", id).First(&u).Error
	if err == nil {
		if canonical := otpservice.NormalizeIndianPhone(u.Phone); canonical != "" {
			u.Phone = canonical
		}
		return &u, nil
	}

	err = config.DB.Where("phone = ?", id).First(&u).Error
	if err == nil {
		if canonical := otpservice.NormalizeIndianPhone(u.Phone); canonical != "" {
			u.Phone = canonical
		}
		return &u, nil
	}

	return nil, errors.New("user not found")
}
