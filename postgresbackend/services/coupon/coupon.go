package coupon

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

func Create(c *models.Coupon) error {
	c.ID = uuid.New().String()
	c.Code = strings.ToUpper(strings.TrimSpace(c.Code))
	if c.Code == "" {
		return errors.New("coupon code is required")
	}
	c.CreatedAt = time.Now()
	c.UsedCount = 0

	var count int64
	config.DB.Model(&models.Coupon{}).Where("code = ?", c.Code).Count(&count)
	if count > 0 {
		return errors.New("coupon code already exists")
	}

	return config.DB.Create(c).Error
}

func GetAll(limit int, after string) ([]models.Coupon, string, error) {
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	query := config.DB.Model(&models.Coupon{})
	if after != "" {
		query = query.Where("id > ?", after)
	}

	var coupons []models.Coupon
	err := query.Preload("UsedByUsers").Order("id ASC").Limit(limit).Find(&coupons).Error
	if err != nil {
		return nil, "", err
	}

	nextCursor := ""
	if len(coupons) > 0 {
		nextCursor = coupons[len(coupons)-1].ID
	}

	return coupons, nextCursor, nil
}

func GetByCategory(category string, userID string, entityID ...string) ([]models.Coupon, error) {
	now := time.Now()
	var coupons []models.Coupon
	err := config.DB.Preload("UsedByUsers").Where(
		"category = ? AND is_active = ? AND valid_from <= ? AND valid_until >= ?",
		category, true, now, now,
	).Where("max_uses = 0 OR used_count < max_uses").Find(&coupons).Error

	if err != nil {
		return nil, err
	}

	targetEntityID := ""
	if len(entityID) > 0 {
		targetEntityID = entityID[0]
	}

	var result []models.Coupon
	for _, c := range coupons {
		if targetEntityID != "" && !couponAppliesToEntity(c, targetEntityID) {
			continue
		}
		if c.IsPublic || len(c.UserIDs) == 0 {
			result = append(result, c)
		} else if userID != "" {
			for _, uid := range c.UserIDs {
				if uid == userID {
					result = append(result, c)
					break
				}
			}
		}
	}

	return result, nil
}

func couponAppliesToEntity(c models.Coupon, entityID string) bool {
	if len(c.EntityIDs) == 0 {
		return true
	}
	if entityID == "" {
		return false
	}
	for _, allowedID := range c.EntityIDs {
		if allowedID == entityID {
			return true
		}
	}
	return false
}

type ValidateResult struct {
	Coupon         *models.Coupon
	DiscountAmount float64
}

func Validate(code string, category string, orderAmount float64, userID string, userEmail string, entityID string) (*ValidateResult, error) {
	code = strings.ToUpper(strings.TrimSpace(code))
	if code == "" {
		return nil, errors.New("coupon code is required")
	}

	var c models.Coupon
	err := config.DB.Preload("UsedByUsers").Where("code = ?", code).First(&c).Error
	if err != nil {
		if err == gorm.ErrRecordNotFound {
			return nil, errors.New("invalid coupon code")
		}
		return nil, err
	}

	if category != "" && c.Category != category {
		return nil, fmt.Errorf("this coupon is only valid for %s bookings", c.Category)
	}

	if !c.IsActive {
		return nil, errors.New("coupon is not active")
	}
	now := time.Now()
	if now.Before(c.ValidFrom) {
		return nil, errors.New("coupon is not yet valid")
	}
	if now.After(c.ValidUntil) {
		return nil, errors.New("coupon has expired")
	}
	if c.MaxUses > 0 && c.UsedCount >= c.MaxUses {
		return nil, errors.New("coupon usage limit reached")
	}

	if !c.IsPublic && len(c.UserIDs) > 0 {
		if userID == "" {
			return nil, errors.New("this coupon is restricted and requires a logged-in user")
		}
		found := false
		for _, uid := range c.UserIDs {
			if uid == userID {
				found = true
				break
			}
		}
		if !found {
			return nil, errors.New("coupon is not valid for this user")
		}
	}

	if !couponAppliesToEntity(c, entityID) {
		return nil, errors.New("coupon is not valid for this listing")
	}

	var discount float64
	if c.DiscountType == "percent" {
		discount = orderAmount * c.DiscountValue / 100
	} else {
		discount = c.DiscountValue
		if discount > orderAmount {
			discount = orderAmount
		}
	}

	return &ValidateResult{Coupon: &c, DiscountAmount: discount}, nil
}

func IncrementUsage(couponID string, maxUses int, userID string, userEmail string, bookingID string, amount float64) error {
	// Use transaction timeout to prevent indefinite hangs
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	tx := config.DB.WithContext(ctx).Begin()
	defer func() {
		if r := recover(); r != nil {
			tx.Rollback()
		}
	}()

	var c models.Coupon
	if err := tx.Set("gorm:query_option", "FOR UPDATE").Where("id = ?", couponID).First(&c).Error; err != nil {
		tx.Rollback()
		return err
	}

	if maxUses > 0 && c.UsedCount >= maxUses {
		tx.Rollback()
		return errors.New("coupon limit reached or invalid coupon")
	}

	c.UsedCount++
	if err := tx.Save(&c).Error; err != nil {
		tx.Rollback()
		return err
	}

	usage := models.CouponUsage{
		CouponID:  couponID,
		UserID:    userID,
		UserEmail: userEmail,
		UsedAt:    time.Now(),
		BookingID: bookingID,
		Amount:    amount,
	}
	if err := tx.Create(&usage).Error; err != nil {
		tx.Rollback()
		return err
	}

	// Check for timeout
	if ctx.Err() == context.DeadlineExceeded {
		tx.Rollback()
		return errors.New("coupon usage transaction timeout")
	}

	return tx.Commit().Error
}

func Update(id string, c *models.Coupon) error {
	c.Code = strings.ToUpper(strings.TrimSpace(c.Code))
	if c.Code == "" {
		return errors.New("coupon code is required")
	}

	var count int64
	config.DB.Model(&models.Coupon{}).Where("code = ? AND id != ?", c.Code, id).Count(&count)
	if count > 0 {
		return errors.New("coupon code already exists")
	}

	return config.DB.Model(&models.Coupon{}).Where("id = ?", id).Updates(map[string]interface{}{
		"code":           c.Code,
		"description":    c.Description,
		"category":       c.Category,
		"discount_type":  c.DiscountType,
		"discount_value": c.DiscountValue,
		"user_ids":       c.UserIDs,
		"entity_ids":     c.EntityIDs,
		"is_public":      c.IsPublic,
		"valid_from":     c.ValidFrom,
		"valid_until":    c.ValidUntil,
		"max_uses":       c.MaxUses,
		"is_active":      c.IsActive,
	}).Error
}

func Delete(id string) error {
	return config.DB.Where("id = ?", id).Delete(&models.Coupon{}).Error
}

func ValidateTx(tx *gorm.DB, code string, category string, orderAmount float64, userID string, userEmail string, entityID string) (*ValidateResult, error) {
	code = strings.ToUpper(strings.TrimSpace(code))
	if code == "" {
		return nil, errors.New("coupon code is required")
	}

	var c models.Coupon
	err := tx.Preload("UsedByUsers").Where("code = ?", code).First(&c).Error
	if err != nil {
		if err == gorm.ErrRecordNotFound {
			return nil, errors.New("invalid coupon code")
		}
		return nil, err
	}

	if category != "" && c.Category != category {
		return nil, fmt.Errorf("this coupon is only valid for %s bookings", c.Category)
	}

	if !c.IsActive {
		return nil, errors.New("coupon is not active")
	}
	now := time.Now()
	if now.Before(c.ValidFrom) {
		return nil, errors.New("coupon is not yet valid")
	}
	if now.After(c.ValidUntil) {
		return nil, errors.New("coupon has expired")
	}
	if c.MaxUses > 0 && c.UsedCount >= c.MaxUses {
		return nil, errors.New("coupon usage limit reached")
	}

	if !c.IsPublic && len(c.UserIDs) > 0 {
		if userID == "" {
			return nil, errors.New("this coupon is restricted and requires a logged-in user")
		}
		found := false
		for _, uid := range c.UserIDs {
			if uid == userID {
				found = true
				break
			}
		}
		if !found {
			return nil, errors.New("coupon is not valid for this user")
		}
	}

	if !couponAppliesToEntity(c, entityID) {
		return nil, errors.New("coupon is not valid for this listing")
	}

	var discount float64
	if c.DiscountType == "percent" {
		discount = orderAmount * c.DiscountValue / 100
	} else {
		discount = c.DiscountValue
		if discount > orderAmount {
			discount = orderAmount
		}
	}

	return &ValidateResult{Coupon: &c, DiscountAmount: discount}, nil
}

func IncrementUsageTx(tx *gorm.DB, couponID string, maxUses int, userID string, userEmail string, bookingID string, amount float64) error {
	var c models.Coupon
	if err := tx.Set("gorm:query_option", "FOR UPDATE").Where("id = ?", couponID).First(&c).Error; err != nil {
		return err
	}

	if maxUses > 0 && c.UsedCount >= maxUses {
		return errors.New("coupon limit reached or invalid coupon")
	}

	c.UsedCount++
	if err := tx.Save(&c).Error; err != nil {
		return err
	}

	usage := models.CouponUsage{
		CouponID:  couponID,
		UserID:    userID,
		UserEmail: userEmail,
		UsedAt:    time.Now(),
		BookingID: bookingID,
		Amount:    amount,
	}
	return tx.Create(&usage).Error
}
