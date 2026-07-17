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
		var userCount int64
		config.DB.Model(&models.User{}).Where("email = ?", p.Email).Count(&userCount)
		if userCount > 0 {
			return errors.New("email already registered as a user")
		}

		var orgCount int64
		config.DB.Model(&models.Organizer{}).Where("email = ?", p.Email).Count(&orgCount)
		if orgCount > 0 {
			return errors.New("email already registered as an organizer")
		}
	}

	p.ID = uuid.New().String()
	p.CreatedAt = time.Now()
	p.UpdatedAt = time.Now()

	err := config.DB.Create(p).Error
	if err != nil {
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

	// Self-healing: if the user exists but has no profile record, create one on-the-fly!
	var u models.User
	if errUser := config.DB.Where("id = ?", userID).First(&u).Error; errUser == nil {
		p = models.Profile{
			ID:        uuid.New().String(),
			UserID:    u.ID,
			Name:      "Member",
			CreatedAt: time.Now(),
			UpdatedAt: time.Now(),
		}
		if errCreate := config.DB.Create(&p).Error; errCreate == nil {
			return &p, nil
		}
	}

	phonesToTry := []string{userID}
	if len(userID) == 10 {
		phonesToTry = append(phonesToTry, "+91"+userID)
	} else if len(userID) == 13 && userID[:3] == "+91" {
		phonesToTry = append(phonesToTry, userID[3:])
	}

	for _, ph := range phonesToTry {
		var u models.User
		if err := config.DB.Where("phone = ?", ph).First(&u).Error; err == nil {
			err = config.DB.Where("user_id = ?", u.ID).First(&p).Error
			if err == nil {
				return &p, nil
			}
			// Self-healing: if user exists by phone but profile does not, create one on-the-fly!
			p = models.Profile{
				ID:        uuid.New().String(),
				UserID:    u.ID,
				Name:      "Member",
				CreatedAt: time.Now(),
				UpdatedAt: time.Now(),
			}
			if errCreate := config.DB.Create(&p).Error; errCreate == nil {
				return &p, nil
			}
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

	userUpdates := make(map[string]interface{})
	if p.Name != "" {
		userUpdates["name"] = p.Name
	}
	if p.Email != "" {
		var orgCount int64
		config.DB.Model(&models.Organizer{}).Where("email = ?", p.Email).Count(&orgCount)
		if orgCount > 0 {
			return errors.New("email already registered as an organizer")
		}
		userUpdates["email"] = p.Email
	}
	if p.Phone != "" {
		userUpdates["phone"] = p.Phone
	}

	if len(userUpdates) > 0 {
		if err := config.DB.Model(&models.User{}).Where("id = ?", userID).Updates(userUpdates).Error; err != nil {
			return err
		}
	}

	updateData := map[string]interface{}{
		"name":       p.Name,
		"state":      p.State,
		"lat":        p.Lat,
		"lng":        p.Lng,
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
	var u models.User
	if err := config.DB.Where("email = ?", email).First(&u).Error; err == nil {
		var p models.Profile
		err = config.DB.Where("user_id = ?", u.ID).First(&p).Error
		if err == nil {
			return &p, nil
		}
	}
	return nil, errors.New("profile not found")
}
