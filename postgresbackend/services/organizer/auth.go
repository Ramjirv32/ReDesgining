package organizer

import (
	"errors"
	"os"
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/models"
	verifysvc "ticpin-backend/services/verification"
	"time"

	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"
)

func LoginOrCreate(email, password string) (*models.Organizer, bool, error) {
	var org models.Organizer
	err := config.DB.Where("email = ?", email).First(&org).Error
	if err != nil {
		var existingUser models.User
		err := config.DB.Where("email = ?", email).First(&existingUser).Error
		if err == nil {
			return nil, false, errors.New("email already registered as a user. please login or use a different email")
		}

		hashed, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
		if err != nil {
			return nil, false, err
		}
		org = models.Organizer{
			ID:                uuid.New().String(),
			Email:             email,
			Password:          string(hashed),
			OrganizerCategory: []string{},
			IsVerified:        false,
			CreatedAt:         time.Now(),
			UpdatedAt:         time.Now(),
		}
		if err := config.DB.Create(&org).Error; err != nil {
			return nil, false, err
		}
		_ = verifysvc.CreateOrganizerVerification(org.ID)
		return &org, true, nil
	}
	if err := bcrypt.CompareHashAndPassword([]byte(org.Password), []byte(password)); err != nil {
		return nil, false, errors.New("invalid password")
	}
	return &org, false, nil
}

func GetByIdentifier(identifier string) (*models.Organizer, error) {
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
	err := config.DB.Where(query, args...).First(&org).Error
	if err != nil {
		return nil, errors.New("organizer not found")
	}
	return &org, nil
}

func CreateByIdentifier(identifier string) (*models.Organizer, error) {
	isEmail := strings.Contains(identifier, "@")

	var existing models.Organizer
	var query string
	var args []interface{}
	if isEmail {
		query = "email = ? OR (backup_identifier = ? AND backup_type = 'email')"
		args = []interface{}{identifier, identifier}
	} else {
		query = "phone = ? OR (backup_identifier = ? AND backup_type = 'phone')"
		args = []interface{}{identifier, identifier}
	}
	if err := config.DB.Where(query, args...).First(&existing).Error; err == nil {
		return nil, errors.New("organizer already exists")
	}

	newOrg := models.Organizer{
		ID:                uuid.New().String(),
		OrganizerCategory: []string{},
		CategoryStatus:    map[string]string{},
		IsVerified:        false,
		CreatedAt:         time.Now(),
		UpdatedAt:         time.Now(),
	}
	if isEmail {
		newOrg.Email = identifier
	} else {
		newOrg.Phone = identifier
	}

	if err := config.DB.Create(&newOrg).Error; err != nil {
		return nil, err
	}
	_ = verifysvc.CreateOrganizerVerification(newOrg.ID)
	return &newOrg, nil
}

func GetOrCreateByIdentifier(identifier string) (*models.Organizer, error) {
	isEmail := strings.Contains(identifier, "@")
	var query string
	var args []interface{}
	if isEmail {
		query = "email = ? OR (backup_identifier = ? AND backup_type = 'email')"
		args = []interface{}{identifier, identifier}
	} else {
		query = "phone = ? OR (backup_identifier = ? AND backup_type = 'phone')"
		args = []interface{}{identifier, identifier}
	}

	var org models.Organizer
	if err := config.DB.Where(query, args...).First(&org).Error; err == nil {
		return &org, nil
	}

	newOrg := models.Organizer{
		ID:                uuid.New().String(),
		OrganizerCategory: []string{},
		CategoryStatus:    map[string]string{},
		IsVerified:        false,
		CreatedAt:         time.Now(),
		UpdatedAt:         time.Now(),
	}
	if isEmail {
		newOrg.Email = identifier
	} else {
		newOrg.Phone = identifier
	}

	if err := config.DB.Create(&newOrg).Error; err != nil {
		if config.IsDuplicateKeyError(err) {
			if errRefetch := config.DB.Where(query, args...).First(&org).Error; errRefetch == nil {
				return &org, nil
			}
		}
		return nil, err
	}
	_ = verifysvc.CreateOrganizerVerification(newOrg.ID)
	return &newOrg, nil
}

func Login(email, password string) (*models.Organizer, error) {
	adminEmail := config.GetAdminEmail()
	adminPass := os.Getenv("ADMIN_PASSWORD")
	if adminEmail != "" && adminPass != "" && email == adminEmail && password == adminPass {
		var org models.Organizer
		err := config.DB.Where("email = ?", email).First(&org).Error
		if err == nil {
			return &org, nil
		}
		hashed, _ := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
		org = models.Organizer{
			ID:             uuid.New().String(),
			Email:          email,
			Password:       string(hashed),
			Role:           "admin",
			IsVerified:     true,
			CategoryStatus: map[string]string{},
			CreatedAt:      time.Now(),
			UpdatedAt:      time.Now(),
		}
		config.DB.Create(&org)
		return &org, nil
	}

	var org models.Organizer
	if err := config.DB.Where("email = ?", email).First(&org).Error; err != nil {
		return nil, errors.New("user_not_found")
	}
	if err := bcrypt.CompareHashAndPassword([]byte(org.Password), []byte(password)); err != nil {
		return nil, errors.New("invalid_password")
	}
	return &org, nil
}

func Create(email, password string) (*models.Organizer, error) {
	var existing models.Organizer
	if err := config.DB.Where("email = ?", email).First(&existing).Error; err == nil {
		return nil, errors.New("email_exists")
	}

	var existingUser models.User
	err := config.DB.Where("email = ?", email).First(&existingUser).Error
	if err == nil {
		return nil, errors.New("email already registered as a user. please login or use a different email")
	}

	hashed, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return nil, err
	}
	org := models.Organizer{
		ID:                uuid.New().String(),
		Email:             email,
		Password:          string(hashed),
		OrganizerCategory: []string{},
		CategoryStatus:    map[string]string{},
		IsVerified:        false,
		CreatedAt:         time.Now(),
		UpdatedAt:         time.Now(),
	}
	if err := config.DB.Create(&org).Error; err != nil {
		return nil, err
	}
	_ = verifysvc.CreateOrganizerVerification(org.ID)
	return &org, nil
}

func GoogleAuth(email string) (*models.Organizer, error) {
	var existingUser models.User
	err := config.DB.Where("email = ?", email).First(&existingUser).Error
	if err == nil {
		return nil, errors.New("email already registered as a user. please login or use a different email")
	}

	var org models.Organizer
	err = config.DB.Where("email = ?", email).First(&org).Error
	if err != nil {
		org = models.Organizer{
			ID:                uuid.New().String(),
			Email:             email,
			OrganizerCategory: []string{},
			CategoryStatus:    map[string]string{},
			IsVerified:        true,
			CreatedAt:         time.Now(),
			UpdatedAt:         time.Now(),
		}
		if err := config.DB.Create(&org).Error; err != nil {
			return nil, err
		}
		_ = verifysvc.CreateOrganizerVerification(org.ID)
		return &org, nil
	}

	if !org.IsVerified {
		config.DB.Model(&org).Updates(map[string]interface{}{"is_verified": true, "updated_at": time.Now()})
		org.IsVerified = true
	}

	return &org, nil
}

func IsAdmin(organizer models.Organizer) bool {
	if organizer.Role == "admin" {
		return true
	}
	if organizer.Email == "ticpin.inc@gmail.com" || organizer.Email == "23cs139@kpriet.ac.in" || organizer.Email == "ramjib929@gmail.com" || organizer.Email == "ramjib929@gmai..com" {
		return true
	}
	return false
}

func IsAdminByEmail(email string) bool {
	if email == "ticpin.inc@gmail.com" || email == "23cs139@kpriet.ac.in" || email == "ramjib929@gmail.com" || email == "ramjib929@gmai..com" {
		return true
	}
	adminEmail := config.GetAdminEmail()
	return email == adminEmail
}
