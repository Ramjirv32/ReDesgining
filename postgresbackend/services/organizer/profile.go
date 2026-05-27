package organizer

import (
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"

	"github.com/google/uuid"
)

func CreateProfile(p *models.OrganizerProfile) error {
	p.ID = uuid.New().String()
	p.CreatedAt = time.Now()
	p.UpdatedAt = time.Now()
	return config.DB.Create(p).Error
}

func GetProfileByID(organizerID string) (*models.OrganizerProfile, error) {
	var p models.OrganizerProfile
	if err := config.DB.Where("organizer_id = ?", organizerID).First(&p).Error; err != nil {
		return nil, err
	}
	return &p, nil
}

func UpdateProfile(organizerID string, p *models.OrganizerProfile) error {
	var original models.OrganizerProfile
	if err := config.DB.Where("organizer_id = ?", organizerID).First(&original).Error; err != nil {
		// If it doesn't exist, create it
		p.OrganizerID = organizerID
		return CreateProfile(p)
	}

	p.ID = original.ID
	p.OrganizerID = organizerID
	p.UpdatedAt = time.Now()
	return config.DB.Save(p).Error
}
