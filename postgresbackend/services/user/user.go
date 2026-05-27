package user

import (
	"errors"
	"time"

	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/google/uuid"
)

func Create(user *models.User) error {
	user.ID = uuid.New().String()
	user.CreatedAt = time.Now()
	return config.DB.Create(user).Error
}

func Login(phone string) (*models.User, error) {
	var u models.User
	err := config.DB.Where("phone = ?", phone).First(&u).Error
	if err == nil {
		return &u, nil
	}

	u = models.User{
		ID:        uuid.New().String(),
		Phone:     phone,
		CreatedAt: time.Now(),
	}
	err = config.DB.Create(&u).Error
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
