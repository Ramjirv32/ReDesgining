package user

import (
	"errors"
	"strings"
	"time"

	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

func Create(user *models.User) error {
	user.ID = uuid.New().String()
	user.CreatedAt = time.Now()
	return config.DB.Create(user).Error
}

func Login(phone string) (*models.User, error) {
	var u models.User
	raw10 := strings.TrimPrefix(phone, "+91")
	with91 := "+91" + raw10
	err := config.DB.Where("phone = ? OR phone = ?", raw10, with91).First(&u).Error
	if err == nil {
		return &u, nil
	}

	u = models.User{
		ID:        uuid.New().String(),
		Phone:     phone,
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
		return nil, err
	}
	return &u, nil
}

func GetByID(id string) (*models.User, error) {
	var u models.User
	err := config.DB.Where("id = ?", id).First(&u).Error
	if err == nil {
		return &u, nil
	}

	err = config.DB.Where("phone = ?", id).First(&u).Error
	if err == nil {
		return &u, nil
	}

	return nil, errors.New("user not found")
}
