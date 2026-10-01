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

func ValidateOffer(offerID string, entityType string, entityID string, orderAmount float64) (*ValidationResult, error) {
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

	if entityType == "" || offer.AppliesTo != entityType {
		return nil, errors.New("offer does not apply to this entity type")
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

	if orderAmount < 0 {
		return nil, errors.New("order amount cannot be negative")
	}
	if offer.DiscountValue < 0 || (offer.DiscountType == "percent" && offer.DiscountValue > 100) {
		return nil, errors.New("offer discount is invalid")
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
	err := config.DB.Where(
		"applies_to = ? AND is_active = ? AND valid_until > ? AND (entity_ids IS NULL OR entity_ids::jsonb = '[]'::jsonb)",
		category, true, now).Find(&offers).Error
	return offers, err
}

func Update(id string, o *models.EventOffer) error {
	var original models.EventOffer
	if err := config.DB.Where("id = ?", id).First(&original).Error; err != nil {
		return err
	}

	if o.Title != "" {
		original.Title = o.Title
	}
	if o.Description != "" {
		original.Description = o.Description
	}
	if o.DiscountType != "" {
		original.DiscountType = o.DiscountType
	}
	if o.DiscountValue > 0 {
		original.DiscountValue = o.DiscountValue
	}
	if o.AppliesTo != "" {
		original.AppliesTo = o.AppliesTo
	}
	if len(o.EntityIDs) > 0 {
		original.EntityIDs = o.EntityIDs
	}
	if !o.ValidUntil.IsZero() {
		original.ValidUntil = o.ValidUntil
	}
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

func ValidateOfferTx(tx *gorm.DB, offerID string, entityType string, entityID string, orderAmount float64) (*ValidationResult, error) {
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

	if entityType == "" || offer.AppliesTo != entityType {
		return nil, errors.New("offer does not apply to this entity type")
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

	if orderAmount < 0 {
		return nil, errors.New("order amount cannot be negative")
	}
	if offer.DiscountValue < 0 || (offer.DiscountType == "percent" && offer.DiscountValue > 100) {
		return nil, errors.New("offer discount is invalid")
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

func GetBestOfferForEntity(entityType string, entityID string, orderAmount float64) (*ValidationResult, error) {
	return GetBestOfferForEntityTx(config.DB, entityType, entityID, orderAmount)
}

func GetBestOfferForEntityTx(tx *gorm.DB, entityType string, entityID string, orderAmount float64) (*ValidationResult, error) {
	if orderAmount <= 0 {
		return nil, nil
	}

	var offers []models.EventOffer
	now := time.Now()

	err := tx.Where(
		"applies_to = ? AND is_active = ? AND valid_until > ? AND (entity_ids IS NULL OR entity_ids::jsonb = '[]'::jsonb OR entity_ids::jsonb @> ?)",
		entityType, true, now, fmt.Sprintf("[%q]", entityID),
	).Find(&offers).Error
	if err != nil {
		return nil, err
	}

	if len(offers) == 0 {
		return nil, nil
	}

	var bestOffer *models.EventOffer
	var maxDiscount float64

	for i := range offers {
		o := &offers[i]
		var d float64
		if o.DiscountType == "percent" {
			d = orderAmount * (o.DiscountValue / 100.0)
		} else {
			d = o.DiscountValue
		}
		if d > orderAmount {
			d = orderAmount
		}

		if bestOffer == nil {
			bestOffer = o
			maxDiscount = d
			continue
		}

		// Comparison: higher discount wins
		if d > maxDiscount {
			bestOffer = o
			maxDiscount = d
		} else if d == maxDiscount {
			// Deterministic tie-breaker:
			// 1. prefer specific entity_ids over category-wide (len(entity_ids) > 0)
			// 2. then higher discount_value
			// 3. then ID lexicographical order
			bestIsSpecific := len(bestOffer.EntityIDs) > 0
			currIsSpecific := len(o.EntityIDs) > 0

			if currIsSpecific && !bestIsSpecific {
				bestOffer = o
				maxDiscount = d
			} else if currIsSpecific == bestIsSpecific {
				if o.DiscountValue > bestOffer.DiscountValue {
					bestOffer = o
					maxDiscount = d
				} else if o.DiscountValue == bestOffer.DiscountValue && o.ID < bestOffer.ID {
					bestOffer = o
					maxDiscount = d
				}
			}
		}
	}

	if bestOffer == nil || maxDiscount <= 0 {
		return nil, nil
	}

	return &ValidationResult{
		Offer:          *bestOffer,
		DiscountAmount: maxDiscount,
	}, nil
}
