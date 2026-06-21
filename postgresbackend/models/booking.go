package models

import (
	"time"

	"gorm.io/gorm"
)

type BookingTicket struct {
	ID        string  `gorm:"primaryKey;type:varchar(36);default:gen_random_uuid()" json:"-"`
	BookingID string  `gorm:"index;type:varchar(36);not null"                       json:"-"`
	Category  string  `gorm:"type:varchar(100);not null"                            json:"category"`
	Price     float64 `gorm:"type:numeric(10,2);not null"                           json:"price"`
	Quantity  int     `gorm:"type:integer;not null;check:quantity > 0"              json:"quantity"`
}

type PlayBookingTicket struct {
	ID            string  `gorm:"primaryKey;type:varchar(36);default:gen_random_uuid()" json:"-"`
	PlayBookingID string  `gorm:"index;type:varchar(36);not null"                       json:"-"`
	Category      string  `gorm:"type:varchar(100);not null"                            json:"category"`
	Price         float64 `gorm:"type:numeric(10,2);not null"                           json:"price"`
	Quantity      int     `gorm:"type:integer;not null;check:quantity > 0"              json:"quantity"`
}

type Booking struct {
	ID             string          `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	BookingID      string          `gorm:"uniqueIndex;type:varchar(50);not null" json:"booking_id"`
	UserEmail      string          `gorm:"type:varchar(255);not null" json:"user_email"`
	UserName       string          `gorm:"type:varchar(255);not null" json:"user_name"`
	UserPhone      string          `gorm:"type:varchar(20);not null" json:"user_phone"`
	UserID         string          `gorm:"index;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:RESTRICT" json:"user_id"`
	Address        string          `gorm:"type:text" json:"address,omitempty"`
	City           string          `gorm:"type:varchar(100)" json:"city,omitempty"`
	State          string          `gorm:"type:varchar(100)" json:"state,omitempty"`
	Pincode        string          `gorm:"type:varchar(20)" json:"pincode,omitempty"`
	Nationality    string          `gorm:"type:varchar(100)" json:"nationality,omitempty"`
	EventID        string          `gorm:"index;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:RESTRICT" json:"event_id"`
	OrganizerID    string          `gorm:"index;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:RESTRICT" json:"organizer_id"`
	EventName      string          `gorm:"type:varchar(255);not null" json:"event_name"`
	Tickets        []BookingTicket `gorm:"foreignKey:BookingID;constraint:OnDelete:CASCADE" json:"tickets"`
	OrderAmount    float64         `gorm:"type:numeric(10,2);not null" json:"order_amount"`
	BookingFee     float64         `gorm:"type:numeric(10,2);not null" json:"booking_fee"`
	DiscountAmount float64         `gorm:"type:numeric(10,2);not null" json:"discount_amount"`
	CouponCode     string          `gorm:"type:varchar(50)" json:"coupon_code"`
	OfferID        string          `gorm:"index;type:varchar(36)" json:"offer_id,omitempty"`
	OrderID        string          `gorm:"index;type:varchar(100)" json:"order_id,omitempty"`
	GrandTotal     float64         `gorm:"type:numeric(10,2);not null" json:"grand_total"`
	RefundAmount   float64         `gorm:"type:numeric(10,2)" json:"refund_amount,omitempty"`
	PaymentID      string          `gorm:"index;type:varchar(100)" json:"payment_id,omitempty"`
	PaymentGateway string          `gorm:"type:varchar(100)" json:"payment_gateway,omitempty"`
	Status         string          `gorm:"type:varchar(50);not null;default:'pending'" json:"status"`
	BookedAt       time.Time       `gorm:"autoCreateTime" json:"booked_at"`
	TicpassApplied bool            `json:"ticpass_applied,omitempty"`

	// Account & Tax fields
	TicketPrice               float64 `gorm:"type:numeric(10,2);not null" json:"ticket_price"`
	PlatformFee               float64 `gorm:"type:numeric(10,2);not null" json:"platform_fee"`
	CGST                      float64 `gorm:"type:numeric(10,2);not null" json:"cgst"`
	SGST                      float64 `gorm:"type:numeric(10,2);not null" json:"sgst"`
	IGST                      float64 `gorm:"type:numeric(10,2);not null" json:"igst"`
	TotalGST                  float64 `gorm:"type:numeric(10,2);not null" json:"total_gst"`
	TotalPayable              float64 `gorm:"type:numeric(10,2);not null" json:"total_payable"`
	OrganizerState            string  `gorm:"type:varchar(100);not null" json:"organizer_state"`
	TransactionID             string  `gorm:"type:varchar(100)" json:"transaction_id,omitempty"`
	PaymentStatus             string  `gorm:"type:varchar(50)" json:"payment_status,omitempty"`
	ReceiptVerificationStatus string  `gorm:"type:varchar(50);default:'pending';not null" json:"receipt_verification_status"`

	// Cancellation details
	CancelledAt    *time.Time `json:"cancelled_at,omitempty"`
	RefundID       string     `gorm:"type:varchar(100)" json:"refund_id,omitempty"`
	DonationAmount float64    `gorm:"type:numeric(10,2)" json:"donation_amount,omitempty"`
	PenaltyAmount  float64    `gorm:"type:numeric(10,2)" json:"penalty_amount,omitempty"`
	RefundDate     *time.Time `json:"refund_date,omitempty"`
	CancelReason   string     `gorm:"type:text" json:"cancel_reason,omitempty"`

	// Payout details
	PayoutStatus      string     `gorm:"type:varchar(50);default:'none';not null" json:"payout_status,omitempty"`
	CommissionRate    float64    `gorm:"type:numeric(10,2)" json:"commission_rate,omitempty"`
	NetPayout         float64    `gorm:"type:numeric(10,2)" json:"net_payout,omitempty"`
	PayoutRequestedAt *time.Time `json:"payout_requested_at,omitempty"`
	PayoutReason      string     `gorm:"type:text" json:"payout_reason,omitempty"`
	PayoutProcessed   bool       `json:"payout_processed,omitempty"`
	PayoutDate        *time.Time `json:"payout_date,omitempty"`
	PayoutApprovedAt  *time.Time `json:"payout_approved_at,omitempty"`
	ManualPayout      bool       `json:"manual_payout,omitempty"`
	SettlementID      string     `gorm:"type:varchar(50);index" json:"settlement_id,omitempty"`
	UTRNumber         string     `gorm:"-" json:"utr_number,omitempty"`

	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"`
}

func (b *Booking) AfterFind(tx *gorm.DB) (err error) {
	return tx.Model(b).Association("Tickets").Find(&b.Tickets)
}

type PlayBooking struct {
	ID             string              `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	BookingID      string              `gorm:"uniqueIndex;type:varchar(50);not null" json:"booking_id"`
	UserEmail      string              `gorm:"type:varchar(255);not null" json:"user_email"`
	UserName       string              `gorm:"type:varchar(255);not null" json:"user_name"`
	UserPhone      string              `gorm:"type:varchar(20);not null" json:"user_phone"`
	UserID         string              `gorm:"index;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:RESTRICT" json:"user_id"`
	Address        string              `gorm:"type:text" json:"address,omitempty"`
	City           string              `gorm:"type:varchar(100)" json:"city,omitempty"`
	State          string              `gorm:"type:varchar(100)" json:"state,omitempty"`
	Pincode        string              `gorm:"type:varchar(20)" json:"pincode,omitempty"`
	Nationality    string              `gorm:"type:varchar(100)" json:"nationality,omitempty"`
	PlayID         string              `gorm:"index;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:RESTRICT" json:"play_id"`
	OrganizerID    string              `gorm:"index;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:RESTRICT" json:"organizer_id"`
	VenueName      string              `gorm:"type:varchar(255);not null" json:"venue_name"`
	Date           string              `gorm:"type:varchar(20);not null" json:"date"`
	Slot           string              `gorm:"type:varchar(50);not null" json:"slot"`
	Duration       int                 `gorm:"type:integer;not null" json:"duration"`
	Tickets        []PlayBookingTicket `gorm:"foreignKey:PlayBookingID;constraint:OnDelete:CASCADE" json:"tickets"`
	OrderAmount    float64             `gorm:"type:numeric(10,2);not null" json:"order_amount"`
	BookingFee     float64             `gorm:"type:numeric(10,2);not null" json:"booking_fee"`
	DiscountAmount float64             `gorm:"type:numeric(10,2);not null" json:"discount_amount"`
	CouponCode     string              `gorm:"type:varchar(50)" json:"coupon_code"`
	OfferID        string              `gorm:"index;type:varchar(36)" json:"offer_id,omitempty"`
	OrderID        string              `gorm:"index;type:varchar(100)" json:"order_id,omitempty"`
	GrandTotal     float64             `gorm:"type:numeric(10,2);not null" json:"grand_total"`
	RefundAmount   float64             `gorm:"type:numeric(10,2)" json:"refund_amount,omitempty"`
	PaymentID      string              `gorm:"index;type:varchar(100)" json:"payment_id,omitempty"`
	PaymentGateway string              `gorm:"type:varchar(100)" json:"payment_gateway,omitempty"`
	Status         string              `gorm:"type:varchar(50);not null;default:'pending'" json:"status"`
	BookedAt       time.Time           `gorm:"autoCreateTime" json:"booked_at"`
	TicpassApplied bool                `json:"ticpass_applied,omitempty"`
	LockKey        string              `gorm:"type:varchar(100)" json:"lock_key,omitempty"`

	// Account & Tax fields
	CGST                      float64 `gorm:"type:numeric(10,2);not null" json:"cgst"`
	SGST                      float64 `gorm:"type:numeric(10,2);not null" json:"sgst"`
	IGST                      float64 `gorm:"type:numeric(10,2);not null" json:"igst"`
	TotalGST                  float64 `gorm:"type:numeric(10,2);not null" json:"total_gst"`
	TotalPayable              float64 `gorm:"type:numeric(10,2);not null" json:"total_payable"`
	OrganizerState            string  `gorm:"type:varchar(100);not null" json:"organizer_state"`
	ReceiptVerificationStatus string  `gorm:"type:varchar(50);default:'pending';not null" json:"receipt_verification_status"`

	// Cancellation details
	CancelledAt    *time.Time `json:"cancelled_at,omitempty"`
	RefundID       string     `gorm:"type:varchar(100)" json:"refund_id,omitempty"`
	DonationAmount float64    `gorm:"type:numeric(10,2)" json:"donation_amount,omitempty"`
	PenaltyAmount  float64    `gorm:"type:numeric(10,2)" json:"penalty_amount,omitempty"`
	RefundDate     *time.Time `json:"refund_date,omitempty"`
	CancelReason   string     `gorm:"type:text" json:"cancel_reason,omitempty"`

	// Payout details
	PayoutStatus      string     `gorm:"type:varchar(50);default:'none';not null" json:"payout_status,omitempty"`
	CommissionRate    float64    `gorm:"type:numeric(10,2)" json:"commission_rate,omitempty"`
	NetPayout         float64    `gorm:"type:numeric(10,2)" json:"net_payout,omitempty"`
	PayoutRequestedAt *time.Time `json:"payout_requested_at,omitempty"`
	PayoutReason      string     `gorm:"type:text" json:"payout_reason,omitempty"`
	PayoutProcessed   bool       `json:"payout_processed,omitempty"`
	PayoutDate        *time.Time `json:"payout_date,omitempty"`
	PayoutApprovedAt  *time.Time `json:"payout_approved_at,omitempty"`
	ManualPayout      bool       `json:"manual_payout,omitempty"`
	SettlementID      string     `gorm:"type:varchar(50);index" json:"settlement_id,omitempty"`
	UTRNumber         string     `gorm:"-" json:"utr_number,omitempty"`

	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"`
}

func (pb *PlayBooking) AfterFind(tx *gorm.DB) (err error) {
	return tx.Model(pb).Association("Tickets").Find(&pb.Tickets)
}

type DiningBooking struct {
	ID             string    `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	BookingID      string    `gorm:"uniqueIndex;type:varchar(50);not null" json:"booking_id"`
	UserEmail      string    `gorm:"type:varchar(255);not null" json:"user_email"`
	UserName       string    `gorm:"type:varchar(255);not null" json:"user_name"`
	UserPhone      string    `gorm:"type:varchar(20);not null" json:"user_phone"`
	UserID         string    `gorm:"index;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:RESTRICT" json:"user_id"`
	Address        string    `gorm:"type:text" json:"address,omitempty"`
	City           string    `gorm:"type:varchar(100)" json:"city,omitempty"`
	State          string    `gorm:"type:varchar(100)" json:"state,omitempty"`
	Pincode        string    `gorm:"type:varchar(20)" json:"pincode,omitempty"`
	Nationality    string    `gorm:"type:varchar(100)" json:"nationality,omitempty"`
	DiningID       string    `gorm:"index;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:RESTRICT" json:"dining_id"`
	OrganizerID    string    `gorm:"index;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:RESTRICT" json:"organizer_id"`
	VenueName      string    `gorm:"type:varchar(255);not null" json:"venue_name"`
	Date           string    `gorm:"type:varchar(20);not null" json:"date"`
	TimeSlot       string    `gorm:"type:varchar(50);not null" json:"time_slot"`
	Guests         int       `gorm:"type:integer;not null" json:"guests"`
	OrderAmount    float64   `gorm:"type:numeric(10,2);not null" json:"order_amount"`
	BookingFee     float64   `gorm:"type:numeric(10,2);not null" json:"booking_fee"`
	DiscountAmount float64   `gorm:"type:numeric(10,2);not null" json:"discount_amount"`
	CouponCode     string    `gorm:"type:varchar(50)" json:"coupon_code"`
	OfferID        string    `gorm:"index;type:varchar(36)" json:"offer_id,omitempty"`
	OrderID        string    `gorm:"index;type:varchar(100)" json:"order_id,omitempty"`
	GrandTotal     float64   `gorm:"type:numeric(10,2);not null" json:"grand_total"`
	RefundAmount   float64   `gorm:"type:numeric(10,2)" json:"refund_amount,omitempty"`
	PaymentID      string    `gorm:"index;type:varchar(100)" json:"payment_id,omitempty"`
	PaymentGateway string    `gorm:"type:varchar(100)" json:"payment_gateway,omitempty"`
	Status         string    `gorm:"type:varchar(50);not null;default:'pending'" json:"status"`
	BookedAt       time.Time `gorm:"autoCreateTime" json:"booked_at"`
	TicpassApplied bool      `json:"ticpass_applied,omitempty"`

	// Account & Tax fields
	CGST                      float64 `gorm:"type:numeric(10,2);not null" json:"cgst"`
	SGST                      float64 `gorm:"type:numeric(10,2);not null" json:"sgst"`
	IGST                      float64 `gorm:"type:numeric(10,2);not null" json:"igst"`
	TotalGST                  float64 `gorm:"type:numeric(10,2);not null" json:"total_gst"`
	TotalPayable              float64 `gorm:"type:numeric(10,2);not null" json:"total_payable"`
	OrganizerState            string  `gorm:"type:varchar(100);not null" json:"organizer_state"`
	ReceiptVerificationStatus string  `gorm:"type:varchar(50);default:'pending';not null" json:"receipt_verification_status"`

	// Cancellation details
	CancelledAt    *time.Time `json:"cancelled_at,omitempty"`
	RefundID       string     `gorm:"type:varchar(100)" json:"refund_id,omitempty"`
	DonationAmount float64    `gorm:"type:numeric(10,2)" json:"donation_amount,omitempty"`
	PenaltyAmount  float64    `gorm:"type:numeric(10,2)" json:"penalty_amount,omitempty"`
	RefundDate     *time.Time `json:"refund_date,omitempty"`
	CancelReason   string     `gorm:"type:text" json:"cancel_reason,omitempty"`

	// Payout details
	PayoutStatus      string     `gorm:"type:varchar(50);default:'none';not null" json:"payout_status,omitempty"`
	CommissionRate    float64    `gorm:"type:numeric(10,2)" json:"commission_rate,omitempty"`
	NetPayout         float64    `gorm:"type:numeric(10,2)" json:"net_payout,omitempty"`
	PayoutRequestedAt *time.Time `json:"payout_requested_at,omitempty"`
	PayoutReason      string     `gorm:"type:text" json:"payout_reason,omitempty"`
	PayoutProcessed   bool       `json:"payout_processed,omitempty"`
	PayoutDate        *time.Time `json:"payout_date,omitempty"`
	PayoutApprovedAt  *time.Time `json:"payout_approved_at,omitempty"`
	ManualPayout      bool       `json:"manual_payout,omitempty"`
	SettlementID      string     `gorm:"type:varchar(50);index" json:"settlement_id,omitempty"`
	UTRNumber         string     `gorm:"-" json:"utr_number,omitempty"`

	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"`
}
