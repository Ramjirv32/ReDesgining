package offer

import (
	"errors"
	"fmt"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

type ValidationResult struct {
	Offer          models.EventOffer
	DiscountAmount float64
}

func Create(o *models.EventOffer) error {
	o.ID = uuid.New().String()
	o.CreatedAt = time.Now()
	o.UpdatedAt = time.Now()
	return config.DB.Create(o).Error
}

func ValidateOffer(offerID string, entityID string, orderAmount float64) (*ValidationResult, error) {
	var offer models.EventOffer
	err := config.DB.Where("id = ?", offerID).First(&offer).Error
	if err != nil {
		return nil, errors.New("offer not found")
	}

	if !offer.IsActive {
		return nil, errors.New("offer is not active")
	}

	if time.Now().After(offer.ValidUntil) {
		return nil, errors.New("offer has expired")
	}

	applies := len(offer.EntityIDs) == 0
	if offer.EntityIDs != nil {
		for _, id := range offer.EntityIDs {
			if id == entityID {
				applies = true
				break
			}
		}
	}

	if !applies {
		return nil, errors.New("offer does not apply to this entity")
	}

	var discountAmount float64
	if offer.DiscountType == "percent" {
		discountAmount = orderAmount * (offer.DiscountValue / 100)
	} else {
		discountAmount = offer.DiscountValue
	}

	if discountAmount > orderAmount {
		discountAmount = orderAmount
	}

	return &ValidationResult{
		Offer:          offer,
		DiscountAmount: discountAmount,
	}, nil
}

func GetAll() ([]models.EventOffer, error) {
	var offers []models.EventOffer
	err := config.DB.Find(&offers).Error
	return offers, err
}

func GetForEntity(entityType string, entityID string) ([]models.EventOffer, error) {
	var offers []models.EventOffer
	now := time.Now()

	// Query JSONB containment: entity_ids contains entityID
	err := config.DB.Where(
		"applies_to = ? AND is_active = ? AND valid_until > ? AND (entity_ids IS NULL OR entity_ids::jsonb = '[]'::jsonb OR entity_ids::jsonb @> ?)",
		entityType, true, now, fmt.Sprintf("[%q]", entityID),
	).Find(&offers).Error
	if err != nil {
		return nil, err
	}

	return offers, nil
}

func GetByCategory(category string) ([]models.EventOffer, error) {
	var offers []models.EventOffer
	now := time.Now()
	err := config.DB.Where("applies_to = ? AND is_active = ? AND valid_until > ?",
		category, true, now).Find(&offers).Error
	return offers, err
}

func Update(id string, o *models.EventOffer) error {
	var original models.EventOffer
	if err := config.DB.Where("id = ?", id).First(&original).Error; err != nil {
		return err
	}

	original.Title = o.Title
	original.Description = o.Description
	original.DiscountType = o.DiscountType
	original.DiscountValue = o.DiscountValue
	original.AppliesTo = o.AppliesTo
	original.EntityIDs = o.EntityIDs
	original.ValidUntil = o.ValidUntil
	original.IsActive = o.IsActive
	if o.Image != "" {
		original.Image = o.Image
	}
	original.UpdatedAt = time.Now()

	return config.DB.Save(&original).Error
}

func Delete(id string) error {
	return config.DB.Where("id = ?", id).Delete(&models.EventOffer{}).Error
}

func ValidateOfferTx(tx *gorm.DB, offerID string, entityID string, orderAmount float64) (*ValidationResult, error) {
	var offer models.EventOffer
	err := tx.Where("id = ?", offerID).First(&offer).Error
	if err != nil {
		return nil, errors.New("offer not found")
	}

	if !offer.IsActive {
		return nil, errors.New("offer is not active")
	}

	if time.Now().After(offer.ValidUntil) {
		return nil, errors.New("offer has expired")
	}

	applies := len(offer.EntityIDs) == 0
	if offer.EntityIDs != nil {
		for _, id := range offer.EntityIDs {
			if id == entityID {
				applies = true
				break
			}
		}
	}

	if !applies {
		return nil, errors.New("offer does not apply to this entity")
	}

	var discountAmount float64
	if offer.DiscountType == "percent" {
		discountAmount = orderAmount * (offer.DiscountValue / 100)
	} else {
		discountAmount = offer.DiscountValue
	}

	if discountAmount > orderAmount {
		discountAmount = orderAmount
	}

	return &ValidationResult{
		Offer:          offer,
		DiscountAmount: discountAmount,
	}, nil
}
