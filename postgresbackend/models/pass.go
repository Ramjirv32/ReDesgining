package models

import (
	"time"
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

type TicpinPass struct {
	ID        string          `gorm:"primaryKey;type:varchar(36)" json:"id"`
	UserID    string          `gorm:"index;type:varchar(36)" json:"user_id"`
	Phone     string          `gorm:"type:varchar(20)" json:"phone"`
	PaymentID string          `gorm:"type:varchar(100)" json:"payment_id"`
	OrderID   string          `gorm:"type:varchar(100)" json:"order_id"`
	QRToken   string          `gorm:"uniqueIndex;type:varchar(255)" json:"qr_token"`
	Price     float64         `json:"price"`
	Status    string          `gorm:"type:varchar(50)" json:"status"`
	StartDate time.Time       `json:"start_date"`
	EndDate   time.Time       `json:"end_date"`
	Benefits  PassBenefits    `gorm:"serializer:json;type:jsonb" json:"benefits"`
	Renewals  []RenewalRecord `gorm:"serializer:json;type:jsonb" json:"renewals"`
	CreatedAt time.Time       `json:"createdAt"`
	UpdatedAt time.Time       `json:"updatedAt"`
}
