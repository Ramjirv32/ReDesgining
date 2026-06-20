package models

import (
	"time"

	"gorm.io/gorm"
)

type BenefitCounter struct {
	Total     int `json:"total"`
	Used      int `json:"used"`
	Remaining int `json:"remaining"`
}

type DiningVoucherBenefit struct {
	Total     int     `json:"total"`
	Used      int     `json:"used"`
	Remaining int     `json:"remaining"`
	ValueEach float64 `json:"value_each"`
}

type PassBenefits struct {
	TurfBookings         BenefitCounter       `json:"turf_bookings"`
	DiningVouchers       DiningVoucherBenefit `json:"dining_vouchers"`
	EventsDiscountActive bool                 `json:"events_discount_active"`
}

type RenewalRecord struct {
	RenewedAt time.Time `json:"renewed_at"`
	StartDate time.Time `json:"start_date"`
	EndDate   time.Time `json:"end_date"`
	PaymentID string    `json:"payment_id"`
	Price     float64   `json:"price"`
}

type PassBenefit struct {
	ID           uint   `gorm:"primaryKey" json:"-"`
	TicpinPassID string `gorm:"type:varchar(36);index;not null;constraint:OnUpdate:CASCADE,OnDelete:CASCADE" json:"pass_id"`
	BenefitType  string `gorm:"type:varchar(50);not null" json:"benefit_type"` // e.g., "turf", "dining", "events"
	Total        int    `gorm:"type:integer;not null" json:"total"`
	Used         int    `gorm:"type:integer;not null;default:0" json:"used"`
}

type TicpinPass struct {
	ID        string          `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	UserID    string          `gorm:"index;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:RESTRICT" json:"user_id"`
	PaymentID string          `gorm:"type:varchar(100)" json:"payment_id"`
	OrderID   string          `gorm:"type:varchar(100)" json:"order_id"`
	QRToken   string          `gorm:"uniqueIndex;type:varchar(255);not null" json:"qr_token"`
	Price     float64         `gorm:"type:numeric(10,2);not null" json:"price"`
	Status    string          `gorm:"type:varchar(50);not null;default:'active'" json:"status"`
	StartDate time.Time       `json:"start_date"`
	EndDate   time.Time       `json:"end_date"`
	Renewals  []RenewalRecord `gorm:"serializer:json;type:jsonb" json:"renewals"`
	CreatedAt time.Time       `json:"createdAt"`
	UpdatedAt time.Time       `json:"updatedAt"`
	DeletedAt gorm.DeletedAt  `gorm:"index" json:"-"`

	// Keep for JSON compatibility with client APIs & services
	Phone    string       `gorm:"-" json:"phone"`
	Benefits PassBenefits `gorm:"-" json:"benefits"`
}

func (tp *TicpinPass) AfterFind(tx *gorm.DB) (err error) {
	// 1. Fetch user phone from database to populate virtual Phone field
	var user User
	if err := tx.Select("phone").Where("id = ?", tp.UserID).First(&user).Error; err == nil {
		tp.Phone = user.Phone
	}

	// 2. Fetch relational benefits
	var list []PassBenefit
	if err := tx.Where("ticpin_pass_id = ?", tp.ID).Find(&list).Error; err == nil {
		// Populate virtual Benefits struct
		for _, b := range list {
			switch b.BenefitType {
			case "turf":
				tp.Benefits.TurfBookings = BenefitCounter{
					Total:     b.Total,
					Used:      b.Used,
					Remaining: b.Total - b.Used,
				}
			case "dining":
				tp.Benefits.DiningVouchers = DiningVoucherBenefit{
					Total:     b.Total,
					Used:      b.Used,
					Remaining: b.Total - b.Used,
					ValueEach: 250.0, // Default value each
				}
			case "events":
				tp.Benefits.EventsDiscountActive = b.Used == 0
			}
		}
	}
	return nil
}

func (tp *TicpinPass) AfterSave(tx *gorm.DB) (err error) {
	// Upsert benefits list into the relational PassBenefit table
	benefitsList := []PassBenefit{
		{
			TicpinPassID: tp.ID,
			BenefitType:  "turf",
			Total:        tp.Benefits.TurfBookings.Total,
			Used:         tp.Benefits.TurfBookings.Used,
		},
		{
			TicpinPassID: tp.ID,
			BenefitType:  "dining",
			Total:        tp.Benefits.DiningVouchers.Total,
			Used:         tp.Benefits.DiningVouchers.Used,
		},
		{
			TicpinPassID: tp.ID,
			BenefitType:  "events",
			Total:        1,
			Used:         func() int { if tp.Benefits.EventsDiscountActive { return 0 }; return 1 }(),
		},
	}

	for _, b := range benefitsList {
		var existing PassBenefit
		if err := tx.Where("ticpin_pass_id = ? AND benefit_type = ?", tp.ID, b.BenefitType).First(&existing).Error; err == nil {
			existing.Total = b.Total
			existing.Used = b.Used
			if err := tx.Save(&existing).Error; err != nil {
				return err
			}
		} else {
			if err := tx.Create(&b).Error; err != nil {
				return err
			}
		}
	}
	return nil
}
