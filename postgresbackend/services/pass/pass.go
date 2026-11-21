package pass

import (
	"context"
	"errors"
	"fmt"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

const (
	PassPrice          = 1.0
	PassDurationMonths = 3
)

var defaultBenefits = models.PassBenefits{
	TurfBookings:         models.BenefitCounter{Total: 2, Used: 0, Remaining: 2},
	DiningVouchers:       models.DiningVoucherBenefit{Total: 2, Used: 0, Remaining: 2, ValueEach: 250},
	EventsDiscountActive: true,
}

func GetActiveByUserID(userID string) (*models.TicpinPass, error) {
	var p models.TicpinPass
	now := time.Now()

	// Try finding by user ID
	err := config.DB.Where("user_id = ? AND status = ? AND end_date > ?", userID, "active", now).First(&p).Error
	if err == nil {
		return &p, nil
	}

	// Fallback to phone numbers
	phonesToTry := []string{userID}
	if len(userID) == 10 {
		phonesToTry = append(phonesToTry, "+91"+userID)
	} else if len(userID) == 13 && userID[:3] == "+91" {
		phonesToTry = append(phonesToTry, userID[3:])
	}

	for _, ph := range phonesToTry {
		fmt.Printf("DEBUG: GetActiveByUserID fallback - trying phone: %s\n", ph)
		var user models.User
		if err = config.DB.Select("id").Where("phone = ?", ph).First(&user).Error; err == nil {
			err = config.DB.Where("user_id = ? AND status = ? AND end_date > ?", user.ID, "active", now).First(&p).Error
			if err == nil {
				return &p, nil
			}
		}
	}

	return nil, errors.New("active pass not found")
}

func GetLatestByUserID(userID string) (*models.TicpinPass, error) {
	var p models.TicpinPass

	// Try finding by user ID
	err := config.DB.Where("user_id = ?", userID).Order("end_date DESC").First(&p).Error
	if err == nil {
		return &p, nil
	}

	// Fallback to phone numbers
	phonesToTry := []string{userID}
	if len(userID) == 10 {
		phonesToTry = append(phonesToTry, "+91"+userID)
	} else if len(userID) == 13 && userID[:3] == "+91" {
		phonesToTry = append(phonesToTry, userID[3:])
	}

	for _, ph := range phonesToTry {
		var user models.User
		if err = config.DB.Select("id").Where("phone = ?", ph).First(&user).Error; err == nil {
			err = config.DB.Where("user_id = ?", user.ID).Order("end_date DESC").First(&p).Error
			if err == nil {
				return &p, nil
			}
		}
	}

	return nil, errors.New("no pass found for user")
}

func Apply(userID, paymentID, phone, orderID string, details models.TicpinPass) (*models.TicpinPass, error) {
	var existing models.TicpinPass
	now := time.Now()

	err := config.DB.Where("user_id = ? AND status = ? AND end_date > ?", userID, "active", now).First(&existing).Error
	if err == nil {
		return nil, errors.New("unexpired active pass already exists")
	}

	price := details.Price
	if price <= 0 {
		price = PassPrice
	}

	p := &models.TicpinPass{
		ID:        uuid.New().String(),
		UserID:    userID,
		Phone:     phone,
		PaymentID: paymentID,
		OrderID:   orderID,
		QRToken:   uuid.New().String(),
		Price:     price,
		Status:    "active",
		StartDate: now,
		EndDate:   now.AddDate(0, PassDurationMonths, 0),
		Benefits:  defaultBenefits,
		Renewals:  []models.RenewalRecord{},
		CreatedAt: now,
		UpdatedAt: now,
	}

	err = config.DB.Create(p).Error
	if err != nil {
		return nil, err
	}
	return p, nil
}

func Renew(passID, paymentID string) (*models.TicpinPass, error) {
	var p models.TicpinPass
	err := config.DB.Where("id = ?", passID).First(&p).Error
	if err != nil {
		return nil, errors.New("pass not found")
	}

	now := time.Now()
	newStart := p.EndDate
	if now.After(p.EndDate) {
		newStart = now
	}
	newEnd := newStart.AddDate(0, PassDurationMonths, 0)

	renewalRecord := models.RenewalRecord{
		RenewedAt: now,
		StartDate: newStart,
		EndDate:   newEnd,
		PaymentID: paymentID,
		Price:     PassPrice,
	}

	p.Status = "active"
	p.StartDate = newStart
	p.EndDate = newEnd
	p.Benefits = defaultBenefits
	p.PaymentID = paymentID
	p.Renewals = append(p.Renewals, renewalRecord)
	p.UpdatedAt = now

	err = config.DB.Save(&p).Error
	if err != nil {
		return nil, err
	}

	return &p, nil
}

func UseTurfBooking(passID string) (*models.TicpinPass, error) {
	return useBenefitWithTransaction(passID, "turf")
}

func UseDiningVoucher(passID string) (*models.TicpinPass, error) {
	return useBenefitWithTransaction(passID, "dining")
}

func useBenefitWithTransaction(passID, benefitType string) (*models.TicpinPass, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	tx := config.DB.WithContext(ctx).Begin()
	defer func() {
		if r := recover(); r != nil {
			tx.Rollback()
		}
	}()

	var p models.TicpinPass
	now := time.Now()
	err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ? AND status = ? AND end_date > ?", passID, "active", now).First(&p).Error
	if err != nil {
		tx.Rollback()
		return nil, errors.New("active, unexpired pass not found")
	}

	if benefitType == "turf" {
		if p.Benefits.TurfBookings.Remaining <= 0 {
			tx.Rollback()
			return nil, errors.New("no turf bookings remaining")
		}
		p.Benefits.TurfBookings.Used++
		p.Benefits.TurfBookings.Remaining--
	} else {
		if p.Benefits.DiningVouchers.Remaining <= 0 {
			tx.Rollback()
			return nil, errors.New("no dining vouchers remaining")
		}
		p.Benefits.DiningVouchers.Used++
		p.Benefits.DiningVouchers.Remaining--
	}

	p.UpdatedAt = time.Now()
	err = tx.Save(&p).Error
	if err != nil {
		tx.Rollback()
		return nil, err
	}

	// Check for timeout
	if ctx.Err() == context.DeadlineExceeded {
		tx.Rollback()
		return nil, errors.New("pass benefit transaction timeout")
	}

	err = tx.Commit().Error
	if err != nil {
		return nil, err
	}

	return &p, nil
}

func RefundTurfBooking(passID string) (*models.TicpinPass, error) {
	return refundBenefit(passID, "turf")
}

func RestoreTurfBooking(passID string) (*models.TicpinPass, error) {
	return restoreBenefit(passID, "turf")
}

func RefundDiningVoucher(passID string) (*models.TicpinPass, error) {
	return refundBenefit(passID, "dining")
}

func RestoreDiningVoucher(passID string) (*models.TicpinPass, error) {
	return restoreBenefit(passID, "dining")
}

func refundBenefit(passID, benefitType string) (*models.TicpinPass, error) {
	tx := config.DB.Begin()
	defer func() {
		if r := recover(); r != nil {
			tx.Rollback()
		}
	}()

	var p models.TicpinPass
	now := time.Now()
	err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ? AND status = ? AND end_date > ?", passID, "active", now).First(&p).Error
	if err != nil {
		tx.Rollback()
		return nil, errors.New("active, unexpired pass not found")
	}

	if benefitType == "turf" {
		if p.Benefits.TurfBookings.Used <= 0 {
			tx.Rollback()
			return &p, nil // Already at min, nothing to refund
		}
		p.Benefits.TurfBookings.Used--
		p.Benefits.TurfBookings.Remaining++
	} else {
		if p.Benefits.DiningVouchers.Used <= 0 {
			tx.Rollback()
			return &p, nil
		}
		p.Benefits.DiningVouchers.Used--
		p.Benefits.DiningVouchers.Remaining++
	}

	p.UpdatedAt = time.Now()
	err = tx.Save(&p).Error
	if err != nil {
		tx.Rollback()
		return nil, err
	}

	err = tx.Commit().Error
	if err != nil {
		return nil, err
	}

	return &p, nil
}

func restoreBenefit(passID, benefitType string) (*models.TicpinPass, error) {
	tx := config.DB.Begin()
	defer func() {
		if r := recover(); r != nil {
			tx.Rollback()
		}
	}()

	var p models.TicpinPass
	now := time.Now()
	err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ? AND status = ? AND end_date > ?", passID, "active", now).First(&p).Error
	if err != nil {
		tx.Rollback()
		return nil, errors.New("active, unexpired pass not found")
	}

	if benefitType == "turf" {
		if p.Benefits.TurfBookings.Remaining >= p.Benefits.TurfBookings.Total {
			tx.Rollback()
			return &p, nil // Already at max
		}
		if p.Benefits.TurfBookings.Used > 0 {
			p.Benefits.TurfBookings.Used--
			p.Benefits.TurfBookings.Remaining++
		}
	} else {
		if p.Benefits.DiningVouchers.Remaining >= p.Benefits.DiningVouchers.Total {
			tx.Rollback()
			return &p, nil // Already at max
		}
		if p.Benefits.DiningVouchers.Used > 0 {
			p.Benefits.DiningVouchers.Used--
			p.Benefits.DiningVouchers.Remaining++
		}
	}

	p.UpdatedAt = time.Now()
	err = tx.Save(&p).Error
	if err != nil {
		tx.Rollback()
		return nil, err
	}

	err = tx.Commit().Error
	if err != nil {
		return nil, err
	}

	return &p, nil
}

func ExpireOld() error {
	if config.DB == nil {
		return fmt.Errorf("database not initialized")
	}
	now := time.Now()
	return config.DB.Model(&models.TicpinPass{}).Where("status = ? AND end_date < ?", "active", now).Updates(map[string]interface{}{
		"status":     "expired",
		"updated_at": now,
	}).Error
}

func GetActiveByUserIDTx(tx *gorm.DB, userID string) (*models.TicpinPass, error) {
	var p models.TicpinPass
	now := time.Now()

	err := tx.Where("user_id = ? AND status = ? AND end_date > ?", userID, "active", now).First(&p).Error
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
		var user models.User
		if err = tx.Select("id").Where("phone = ?", ph).First(&user).Error; err == nil {
			err = tx.Where("user_id = ? AND status = ? AND end_date > ?", user.ID, "active", now).First(&p).Error
			if err == nil {
				return &p, nil
			}
		}
	}

	return nil, errors.New("active pass not found")
}

func UseTurfBookingTx(tx *gorm.DB, passID string) (*models.TicpinPass, error) {
	return useBenefitTx(tx, passID, "turf")
}

func UseDiningVoucherTx(tx *gorm.DB, passID string) (*models.TicpinPass, error) {
	return useBenefitTx(tx, passID, "dining")
}

func useBenefitTx(tx *gorm.DB, passID, benefitType string) (*models.TicpinPass, error) {
	var p models.TicpinPass
	now := time.Now()
	err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ? AND status = ? AND end_date > ?", passID, "active", now).First(&p).Error
	if err != nil {
		return nil, errors.New("active, unexpired pass not found")
	}

	if benefitType == "turf" {
		if p.Benefits.TurfBookings.Remaining <= 0 {
			return nil, errors.New("no turf bookings remaining")
		}
		p.Benefits.TurfBookings.Used++
		p.Benefits.TurfBookings.Remaining--
	} else {
		if p.Benefits.DiningVouchers.Remaining <= 0 {
			return nil, errors.New("no dining vouchers remaining")
		}
		p.Benefits.DiningVouchers.Used++
		p.Benefits.DiningVouchers.Remaining--
	}

	p.UpdatedAt = time.Now()
	err = tx.Save(&p).Error
	if err != nil {
		return nil, err
	}

	return &p, nil
}

func RefundTurfBookingTx(tx *gorm.DB, passID string) (*models.TicpinPass, error) {
	return refundBenefitTx(tx, passID, "turf")
}

func RefundDiningVoucherTx(tx *gorm.DB, passID string) (*models.TicpinPass, error) {
	return refundBenefitTx(tx, passID, "dining")
}

func refundBenefitTx(tx *gorm.DB, passID, benefitType string) (*models.TicpinPass, error) {
	var p models.TicpinPass
	now := time.Now()
	err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ? AND status = ? AND end_date > ?", passID, "active", now).First(&p).Error
	if err != nil {
		return nil, errors.New("active, unexpired pass not found")
	}

	if benefitType == "turf" {
		if p.Benefits.TurfBookings.Used <= 0 {
			return &p, nil // Already at min, nothing to refund
		}
		p.Benefits.TurfBookings.Used--
		p.Benefits.TurfBookings.Remaining++
	} else {
		if p.Benefits.DiningVouchers.Used <= 0 {
			return &p, nil
		}
		p.Benefits.DiningVouchers.Used--
		p.Benefits.DiningVouchers.Remaining++
	}

	p.UpdatedAt = time.Now()
	err = tx.Save(&p).Error
	if err != nil {
		return nil, err
	}

	return &p, nil
}
