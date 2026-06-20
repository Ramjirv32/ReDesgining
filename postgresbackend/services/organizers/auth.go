package organizer

import (
	"errors"
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/models"
	verifysvc "ticpin-backend/services/verification"
	"time"

	"github.com/google/uuid"
)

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
	adminEmail := config.GetAdminEmail()
	if adminEmail != "" && organizer.Email == adminEmail {
		return true
	}
	return false
}

func IsAdminByEmail(email string) bool {
	adminEmail := config.GetAdminEmail()
	if adminEmail != "" && email == adminEmail {
		return true
	}
	var org models.Organizer
	if err := config.DB.Where("email = ? AND role = 'admin'", email).First(&org).Error; err == nil {
		return true
	}
	return false
}
