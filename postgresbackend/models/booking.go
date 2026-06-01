package models

import (
	"time"
)

type BookingTicket struct {
	Category string  `json:"category"`
	Price    float64 `json:"price"`
	Quantity int     `json:"quantity"`
}

type Booking struct {
	ID             string          `gorm:"primaryKey;type:varchar(36)" json:"id"`
	BookingID      string          `gorm:"uniqueIndex;type:varchar(50)" json:"booking_id"`
	UserEmail      string          `gorm:"type:varchar(255)" json:"user_email"`
	UserName       string          `gorm:"type:varchar(255)" json:"user_name"`
	UserPhone      string          `gorm:"type:varchar(20)" json:"user_phone"`
	UserID         string          `gorm:"index;type:varchar(36)" json:"user_id"`
	Address        string          `gorm:"type:text" json:"address,omitempty"`
	City           string          `gorm:"type:varchar(100)" json:"city,omitempty"`
	State          string          `gorm:"type:varchar(100)" json:"state,omitempty"`
	Pincode        string          `gorm:"type:varchar(20)" json:"pincode,omitempty"`
	Nationality    string          `gorm:"type:varchar(100)" json:"nationality,omitempty"`
	EventID        string          `gorm:"index;type:varchar(36)" json:"event_id"`
	OrganizerID    string          `gorm:"index;type:varchar(36)" json:"organizer_id"`
	EventName      string          `gorm:"type:varchar(255)" json:"event_name"`
	Tickets        []BookingTicket `gorm:"serializer:json;type:jsonb" json:"tickets"`
	OrderAmount    float64         `json:"order_amount"`
	BookingFee     float64         `json:"booking_fee"`
	DiscountAmount float64         `json:"discount_amount"`
	CouponCode     string          `gorm:"type:varchar(50)" json:"coupon_code"`
	OfferID        string          `gorm:"index;type:varchar(36)" json:"offer_id,omitempty"`
	OrderID        string          `gorm:"index;type:varchar(100)" json:"order_id,omitempty"`
	GrandTotal     float64         `json:"grand_total"`
	RefundAmount   float64         `json:"refund_amount,omitempty"`
	PaymentID      string          `gorm:"index;type:varchar(100)" json:"payment_id,omitempty"`
	PaymentGateway string          `gorm:"type:varchar(100)" json:"payment_gateway,omitempty"`
	Status         string          `gorm:"type:varchar(50)" json:"status"`
	BookedAt       time.Time       `json:"booked_at"`
	TicpassApplied bool            `json:"ticpass_applied,omitempty"`

	// Account & Tax fields
	TicketPrice    float64         `json:"ticket_price"`
	PlatformFee    float64         `json:"platform_fee"`
	CGST           float64         `json:"cgst"`
	SGST           float64         `json:"sgst"`
	IGST           float64         `json:"igst"`
	TotalGST       float64         `json:"total_gst"`
	TotalPayable   float64         `json:"total_payable"`
	OrganizerState string          `gorm:"type:varchar(100)" json:"organizer_state"`
	TransactionID  string          `gorm:"type:varchar(100)" json:"transaction_id,omitempty"`
	PaymentStatus             string          `gorm:"type:varchar(50)" json:"payment_status,omitempty"`
	ReceiptVerificationStatus string          `gorm:"type:varchar(50);default:'pending'" json:"receipt_verification_status"`

	// Cancellation details
	CancelledAt    *time.Time `json:"cancelled_at,omitempty"`
	RefundID       string     `gorm:"type:varchar(100)" json:"refund_id,omitempty"`
	DonationAmount float64    `json:"donation_amount,omitempty"`
	PenaltyAmount  float64    `json:"penalty_amount,omitempty"`
	RefundDate     *time.Time `json:"refund_date,omitempty"`
	CancelReason   string     `gorm:"type:text" json:"cancel_reason,omitempty"`

	// Payout details
	PayoutStatus      string     `gorm:"type:varchar(50);default:'none'" json:"payout_status,omitempty"`
	CommissionRate    float64    `json:"commission_rate,omitempty"`
	NetPayout         float64    `json:"net_payout,omitempty"`
	PayoutRequestedAt *time.Time `json:"payout_requested_at,omitempty"`
	PayoutReason      string     `gorm:"type:text" json:"payout_reason,omitempty"`
	PayoutProcessed   bool       `json:"payout_processed,omitempty"`
	PayoutDate        *time.Time `json:"payout_date,omitempty"`
	PayoutApprovedAt  *time.Time `json:"payout_approved_at,omitempty"`
	ManualPayout      bool       `json:"manual_payout,omitempty"`
}

type PlayBooking struct {
	ID             string          `gorm:"primaryKey;type:varchar(36)" json:"id"`
	BookingID      string          `gorm:"uniqueIndex;type:varchar(50)" json:"booking_id"`
	UserEmail      string          `gorm:"type:varchar(255)" json:"user_email"`
	UserName       string          `gorm:"type:varchar(255)" json:"user_name"`
	UserPhone      string          `gorm:"type:varchar(20)" json:"user_phone"`
	UserID         string          `gorm:"index;type:varchar(36)" json:"user_id"`
	Address        string          `gorm:"type:text" json:"address,omitempty"`
	City           string          `gorm:"type:varchar(100)" json:"city,omitempty"`
	State          string          `gorm:"type:varchar(100)" json:"state,omitempty"`
	Pincode        string          `gorm:"type:varchar(20)" json:"pincode,omitempty"`
	Nationality    string          `gorm:"type:varchar(100)" json:"nationality,omitempty"`
	PlayID         string          `gorm:"index;type:varchar(36)" json:"play_id"`
	OrganizerID    string          `gorm:"index;type:varchar(36)" json:"organizer_id"`
	VenueName      string          `gorm:"type:varchar(255)" json:"venue_name"`
	Date           string          `gorm:"type:varchar(20)" json:"date"`
	Slot           string          `gorm:"type:varchar(50)" json:"slot"`
	Duration       int             `json:"duration"`
	Tickets        []BookingTicket `gorm:"serializer:json;type:jsonb" json:"tickets"`
	OrderAmount    float64         `json:"order_amount"`
	BookingFee     float64         `json:"booking_fee"`
	DiscountAmount float64         `json:"discount_amount"`
	CouponCode     string          `gorm:"type:varchar(50)" json:"coupon_code"`
	OfferID        string          `gorm:"index;type:varchar(36)" json:"offer_id,omitempty"`
	OrderID        string          `gorm:"index;type:varchar(100)" json:"order_id,omitempty"`
	GrandTotal     float64         `json:"grand_total"`
	RefundAmount   float64         `json:"refund_amount,omitempty"`
	PaymentID      string          `gorm:"index;type:varchar(100)" json:"payment_id,omitempty"`
	PaymentGateway string          `gorm:"type:varchar(100)" json:"payment_gateway,omitempty"`
	Status         string          `gorm:"type:varchar(50)" json:"status"`
	BookedAt       time.Time       `json:"booked_at"`
	TicpassApplied bool            `json:"ticpass_applied,omitempty"`
	LockKey        string          `gorm:"type:varchar(100)" json:"lock_key,omitempty"`

	// Account & Tax fields
	CGST                      float64 `json:"cgst"`
	SGST                      float64 `json:"sgst"`
	IGST                      float64 `json:"igst"`
	TotalGST                  float64 `json:"total_gst"`
	TotalPayable              float64 `json:"total_payable"`
	OrganizerState            string  `gorm:"type:varchar(100)" json:"organizer_state"`
	ReceiptVerificationStatus string  `gorm:"type:varchar(50);default:'pending'" json:"receipt_verification_status"`

	// Cancellation details
	CancelledAt    *time.Time `json:"cancelled_at,omitempty"`
	RefundID       string     `gorm:"type:varchar(100)" json:"refund_id,omitempty"`
	DonationAmount float64    `json:"donation_amount,omitempty"`
	PenaltyAmount  float64    `json:"penalty_amount,omitempty"`
	RefundDate     *time.Time `json:"refund_date,omitempty"`
	CancelReason   string     `gorm:"type:text" json:"cancel_reason,omitempty"`

	// Payout details
	PayoutStatus      string     `gorm:"type:varchar(50);default:'none'" json:"payout_status,omitempty"`
	CommissionRate    float64    `json:"commission_rate,omitempty"`
	NetPayout         float64    `json:"net_payout,omitempty"`
	PayoutRequestedAt *time.Time `json:"payout_requested_at,omitempty"`
	PayoutReason      string     `gorm:"type:text" json:"payout_reason,omitempty"`
	PayoutProcessed   bool       `json:"payout_processed,omitempty"`
	PayoutDate        *time.Time `json:"payout_date,omitempty"`
	PayoutApprovedAt  *time.Time `json:"payout_approved_at,omitempty"`
	ManualPayout      bool       `json:"manual_payout,omitempty"`
}

type DiningBooking struct {
	ID             string    `gorm:"primaryKey;type:varchar(36)" json:"id"`
	BookingID      string    `gorm:"uniqueIndex;type:varchar(50)" json:"booking_id"`
	UserEmail      string    `gorm:"type:varchar(255)" json:"user_email"`
	UserName       string    `gorm:"type:varchar(255)" json:"user_name"`
	UserPhone      string    `gorm:"type:varchar(20)" json:"user_phone"`
	UserID         string    `gorm:"index;type:varchar(36)" json:"user_id"`
	Address        string    `gorm:"type:text" json:"address,omitempty"`
	City           string    `gorm:"type:varchar(100)" json:"city,omitempty"`
	State          string    `gorm:"type:varchar(100)" json:"state,omitempty"`
	Pincode        string    `gorm:"type:varchar(20)" json:"pincode,omitempty"`
	Nationality    string    `gorm:"type:varchar(100)" json:"nationality,omitempty"`
	DiningID       string    `gorm:"index;type:varchar(36)" json:"dining_id"`
	OrganizerID    string    `gorm:"index;type:varchar(36)" json:"organizer_id"`
	VenueName      string    `gorm:"type:varchar(255)" json:"venue_name"`
	Date           string    `gorm:"type:varchar(20)" json:"date"`
	TimeSlot       string    `gorm:"type:varchar(50)" json:"time_slot"`
	Guests         int       `json:"guests"`
	OrderAmount    float64   `json:"order_amount"`
	BookingFee     float64   `json:"booking_fee"`
	DiscountAmount float64   `json:"discount_amount"`
	CouponCode     string    `gorm:"type:varchar(50)" json:"coupon_code"`
	OfferID        string    `gorm:"index;type:varchar(36)" json:"offer_id,omitempty"`
	OrderID        string    `gorm:"index;type:varchar(100)" json:"order_id,omitempty"`
	GrandTotal     float64   `json:"grand_total"`
	RefundAmount   float64   `json:"refund_amount,omitempty"`
	PaymentID      string    `gorm:"index;type:varchar(100)" json:"payment_id,omitempty"`
	PaymentGateway string    `gorm:"type:varchar(100)" json:"payment_gateway,omitempty"`
	Status         string    `gorm:"type:varchar(50)" json:"status"`
	BookedAt       time.Time `json:"booked_at"`
	TicpassApplied bool      `json:"ticpass_applied,omitempty"`

	// Account & Tax fields
	CGST                      float64 `json:"cgst"`
	SGST                      float64 `json:"sgst"`
	IGST                      float64 `json:"igst"`
	TotalGST                  float64 `json:"total_gst"`
	TotalPayable              float64 `json:"total_payable"`
	OrganizerState            string  `gorm:"type:varchar(100)" json:"organizer_state"`
	ReceiptVerificationStatus string  `gorm:"type:varchar(50);default:'pending'" json:"receipt_verification_status"`

	// Cancellation details
	CancelledAt    *time.Time `json:"cancelled_at,omitempty"`
	RefundID       string     `gorm:"type:varchar(100)" json:"refund_id,omitempty"`
	DonationAmount float64    `json:"donation_amount,omitempty"`
	PenaltyAmount  float64    `json:"penalty_amount,omitempty"`
	RefundDate     *time.Time `json:"refund_date,omitempty"`
	CancelReason   string     `gorm:"type:text" json:"cancel_reason,omitempty"`

	// Payout details
	PayoutStatus      string     `gorm:"type:varchar(50);default:'none'" json:"payout_status,omitempty"`
	CommissionRate    float64    `json:"commission_rate,omitempty"`
	NetPayout         float64    `json:"net_payout,omitempty"`
	PayoutRequestedAt *time.Time `json:"payout_requested_at,omitempty"`
	PayoutReason      string     `gorm:"type:text" json:"payout_reason,omitempty"`
	PayoutProcessed   bool       `json:"payout_processed,omitempty"`
	PayoutDate        *time.Time `json:"payout_date,omitempty"`
	PayoutApprovedAt  *time.Time `json:"payout_approved_at,omitempty"`
	ManualPayout      bool       `json:"manual_payout,omitempty"`
}
