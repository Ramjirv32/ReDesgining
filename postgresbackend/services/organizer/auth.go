package organizer

import (
	"errors"
	"os"
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/models"
	otp "ticpin-backend/services/otp"
	verifysvc "ticpin-backend/services/verification"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

var staticAdminEmails = map[string]struct{}{
	"admin@ticpin.in":          {},
	"dharunbalaji@velrona.com": {},
}

func isStaticAdminEmail(email string) bool {
	_, ok := staticAdminEmails[strings.ToLower(strings.TrimSpace(email))]
	return ok
}

func GetByIdentifier(identifier string) (*models.Organizer, error) {
	var query string
	var args []interface{}
	isEmail := strings.Contains(identifier, "@")
	if isEmail {
		query = "email = ? OR (backup_identifier = ? AND backup_type = 'email')"
		args = []interface{}{identifier, identifier}
	} else {
		normalized := otp.NormalizePhone(identifier)
		query = "phone = ? OR (backup_identifier = ? AND backup_type = 'phone')"
		args = []interface{}{normalized, normalized}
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
	var normalized string
	if isEmail {
		query = "email = ? OR (backup_identifier = ? AND backup_type = 'email')"
		args = []interface{}{identifier, identifier}
	} else {
		normalized = otp.NormalizePhone(identifier)
		query = "phone = ? OR (backup_identifier = ? AND backup_type = 'phone')"
		args = []interface{}{normalized, normalized}
	}
	if err := config.DB.Where(query, args...).First(&existing).Error; err == nil {
		return nil, errors.New("organizer already exists")
	}
	if err := config.DB.Unscoped().Where(query, args...).First(&existing).Error; err == nil {
		existing.DeletedAt = gorm.DeletedAt{}
		existing.UpdatedAt = time.Now()
		if err := config.DB.Unscoped().Save(&existing).Error; err != nil {
			return nil, err
		}
		return &existing, nil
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
		newOrg.Phone = normalized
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
	var normalized string
	if isEmail {
		query = "email = ? OR (backup_identifier = ? AND backup_type = 'email')"
		args = []interface{}{identifier, identifier}
	} else {
		normalized = otp.NormalizePhone(identifier)
		query = "phone = ? OR (backup_identifier = ? AND backup_type = 'phone')"
		args = []interface{}{normalized, normalized}
	}

	var org models.Organizer
	if err := config.DB.Where(query, args...).First(&org).Error; err == nil {
		return &org, nil
	}

	if err := config.DB.Unscoped().Where(query, args...).First(&org).Error; err == nil {
		org.DeletedAt = gorm.DeletedAt{}
		org.UpdatedAt = time.Now()
		if err := config.DB.Unscoped().Save(&org).Error; err != nil {
			return nil, err
		}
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
		newOrg.Phone = normalized
	}

	if err := config.DB.Create(&newOrg).Error; err != nil {
		if config.IsDuplicateKeyError(err) {
			if errRefetch := config.DB.Unscoped().Where(query, args...).First(&org).Error; errRefetch == nil {
				org.DeletedAt = gorm.DeletedAt{}
				org.UpdatedAt = time.Now()
				_ = config.DB.Unscoped().Save(&org)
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
		if errUnscoped := config.DB.Unscoped().Where("email = ?", email).First(&org).Error; errUnscoped == nil {
			org.DeletedAt = gorm.DeletedAt{}
			org.UpdatedAt = time.Now()
			if errSave := config.DB.Unscoped().Save(&org).Error; errSave != nil {
				return nil, errSave
			}
		} else {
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
	if isStaticAdminEmail(organizer.Email) {
		return true
	}
	adminEmail := config.GetAdminEmail()
	if adminEmail != "" && organizer.Email == adminEmail {
		return true
	}
	adminAccEmail := os.Getenv("ADMIN_ACC_EMAIL")
	if adminAccEmail != "" && organizer.Email == adminAccEmail {
		return true
	}
	adminPhone := os.Getenv("ADMIN_PHONE")
	if adminPhone != "" && organizer.Phone == adminPhone {
		return true
	}

	// Query the admins table
	var adminRec models.Admin
	var query string
	var args []interface{}
	if organizer.Email != "" && organizer.Phone != "" {
		query = "email = ? OR phone = ?"
		args = []interface{}{organizer.Email, organizer.Phone}
	} else if organizer.Email != "" {
		query = "email = ?"
		args = []interface{}{organizer.Email}
	} else if organizer.Phone != "" {
		query = "phone = ?"
		args = []interface{}{organizer.Phone}
	} else {
		return false
	}
	if err := config.DB.Where(query, args...).First(&adminRec).Error; err == nil {
		return true
	}

	return false
}

func IsAdminByEmail(email string) bool {
	if isStaticAdminEmail(email) {
		return true
	}
	adminEmail := config.GetAdminEmail()
	if adminEmail != "" && email == adminEmail {
		return true
	}
	adminAccEmail := os.Getenv("ADMIN_ACC_EMAIL")
	if adminAccEmail != "" && email == adminAccEmail {
		return true
	}
	adminPhone := os.Getenv("ADMIN_PHONE")
	if adminPhone != "" && email == adminPhone {
		return true
	}
	var org models.Organizer
	if err := config.DB.Where("(email = ? OR phone = ?) AND role = 'admin'", email, email).First(&org).Error; err == nil {
		return true
	}
	var adminRec models.Admin
	if err := config.DB.Where("email = ? OR phone = ?", email, email).First(&adminRec).Error; err == nil {
		return true
	}
	return false
}
