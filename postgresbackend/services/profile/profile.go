package profile

import (
	"context"
	"errors"
	"io"
	"time"

	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/cloudinary/cloudinary-go/v2/api/uploader"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

func Create(p *models.Profile) error {
	if p.UserID == "" {
		return errors.New("invalid user identifier")
	}

	if p.Email != "" {
		// Check Users
		var userCount int64
		config.DB.Model(&models.User{}).Where("phone = ?", p.Email).Count(&userCount)
		if userCount > 0 {
			return errors.New("email already registered as a user")
		}

		// Check Organizers
		var orgCount int64
		config.DB.Model(&models.Organizer{}).Where("email = ?", p.Email).Count(&orgCount)
		if orgCount > 0 {
			return errors.New("email already registered as an organizer")
		}

		// Check existing Profiles
		var profileCount int64
		config.DB.Model(&models.Profile{}).Where("email = ?", p.Email).Count(&profileCount)
		if profileCount > 0 {
			return errors.New("email already registered in another profile")
		}
	}

	p.ID = uuid.New().String()
	p.CreatedAt = time.Now()
	p.UpdatedAt = time.Now()

	err := config.DB.Create(p).Error
	if err != nil {
		// GORM handles duplicates, we can inspect error
		if gorm.ErrDuplicatedKey == err {
			return errors.New("a profile for this user already exists")
		}
		return err
	}
	return nil
}

func GetByUserID(userID string) (*models.Profile, error) {
	var p models.Profile
	err := config.DB.Where("user_id = ?", userID).First(&p).Error
	if err == nil {
		return &p, nil
	}

	phonesToTry := []string{userID}
	if len(userID) == 10 {
		phonesToTry = append(phonesToTry, "+91"+userID)
	} else if len(userID) == 13 && userID[:3] == "+91" {
		phonesToTry = append(phonesToTry, userID[3:])
	}

	for _, ph := range phonesToTry {
		err = config.DB.Where("phone = ?", ph).First(&p).Error
		if err == nil {
			return &p, nil
		}
	}

	return nil, errors.New("profile not found")
}

func Update(userID string, p *models.Profile) error {
	var current models.Profile
	err := config.DB.Where("user_id = ?", userID).First(&current).Error
	if err != nil {
		return err
	}

	if p.Email != "" && current.Email != p.Email {
		// Check Organizers
		var orgCount int64
		config.DB.Model(&models.Organizer{}).Where("email = ?", p.Email).Count(&orgCount)
		if orgCount > 0 {
			return errors.New("email already registered as an organizer")
		}

		// Check existing Profiles
		var profileCount int64
		config.DB.Model(&models.Profile{}).Where("email = ? AND user_id != ?", p.Email, userID).Count(&profileCount)
		if profileCount > 0 {
			return errors.New("email already registered in another profile")
		}
	}

	updateData := map[string]interface{}{
		"name":       p.Name,
		"email":      p.Email,
		"phone":      p.Phone,
		"state":      p.State,
		"updated_at": time.Now(),
	}

	if p.Address != "" {
		updateData["address"] = p.Address
	}
	if p.City != "" {
		updateData["city"] = p.City
	}
	if p.Gender != "" {
		updateData["gender"] = p.Gender
	}
	if p.Pincode != "" {
		updateData["pincode"] = p.Pincode
	}

	return config.DB.Model(&models.Profile{}).Where("user_id = ?", userID).Updates(updateData).Error
}

func UploadPhoto(file io.Reader, userID string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	result, err := config.GetCloudinary().Upload.Upload(ctx, file, uploader.UploadParams{
		Folder:   "ticpin/profiles",
		PublicID: userID,
	})
	if err != nil {
		return "", err
	}
	return result.SecureURL, nil
}

func UpdatePhoto(userID, photoURL string) error {
	return config.DB.Model(&models.Profile{}).Where("user_id = ?", userID).Updates(map[string]interface{}{
		"profile_photo": photoURL,
		"updated_at":    time.Now(),
	}).Error
}

func GetByEmail(email string) (*models.Profile, error) {
	var p models.Profile
	err := config.DB.Where("email = ?", email).First(&p).Error
	if err != nil {
		return nil, err
	}
	return &p, nil
}
