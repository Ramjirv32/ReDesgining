package models

import (
	"time"

	"gorm.io/gorm"
)

// Remindable is an interface for any booking type that can receive a reminder
type Remindable interface {
	GetUserID() string
	GetUserPhone() string
	GetUserEmail() string
	GetUserName() string
	GetItemName() string
	GetVenueName() string
	GetDate() string
	GetTime() string
	GetBookingID() string
	GetIsReminderSent() bool
	GetMediaURL() string
	GetReminderEmailSentAt() *time.Time
	GetReminderWhatsappSentAt() *time.Time
	SetChannelSent(channel string, sentAt *time.Time)
	SetReminderStatus(sent bool, status string, sentAt *time.Time)
	SetReminderAttempt(attemptedAt *time.Time, failureReason string)
}

type BookingTicket struct {
	ID             string  `gorm:"primaryKey;type:varchar(36);default:gen_random_uuid()" json:"id"`
	BookingID      string  `gorm:"index;type:varchar(36);not null;constraint:OnDelete:CASCADE" json:"booking_id"`
	Category       string  `gorm:"type:varchar(100);not null"                            json:"category"`
	Price          float64 `gorm:"type:numeric(10,2);not null"                           json:"price"`
	Quantity       int     `gorm:"type:integer;not null;check:quantity > 0"              json:"quantity"`
	CheckedInCount int     `gorm:"type:integer;not null;default:0"                       json:"checked_in_count"`
}

type PlayBookingTicket struct {
	ID            string  `gorm:"primaryKey;type:varchar(36);default:gen_random_uuid()" json:"-"`
	PlayBookingID string  `gorm:"index;type:varchar(36);not null"                       json:"-"`
	Category      string  `gorm:"type:varchar(100);not null"                            json:"category"`
	Price         float64 `gorm:"type:numeric(10,2);not null"                           json:"price"`
	Quantity      int     `gorm:"type:integer;not null;check:quantity > 0"              json:"quantity"`
}

type Booking struct {
	ID                  string          `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	BookingID           string          `gorm:"uniqueIndex;type:varchar(50);not null" json:"booking_id"`
	UserEmail           string          `gorm:"type:varchar(255);not null" json:"user_email"`
	UserName            string          `gorm:"type:varchar(255);not null" json:"user_name"`
	UserPhone           string          `gorm:"type:varchar(20);not null" json:"user_phone"`
	UserID              string          `gorm:"index;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:RESTRICT" json:"user_id"`
	Address             string          `gorm:"type:text" json:"address,omitempty"`
	City                string          `gorm:"type:varchar(100)" json:"city,omitempty"`
	State               string          `gorm:"type:varchar(100)" json:"state,omitempty"`
	Pincode             string          `gorm:"type:varchar(20)" json:"pincode,omitempty"`
	Nationality         string          `gorm:"type:varchar(100)" json:"nationality,omitempty"`
	EventID             string          `gorm:"index;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:RESTRICT" json:"event_id"`
	OrganizerID         string          `gorm:"index;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:RESTRICT" json:"organizer_id"`
	EventName           string          `gorm:"type:varchar(255);not null" json:"event_name"`
	Tickets             []BookingTicket `gorm:"foreignKey:BookingID;constraint:OnDelete:CASCADE" json:"tickets"`
	OrderAmount         float64         `gorm:"type:numeric(10,2);not null" json:"order_amount"`
	BookingFee          float64         `gorm:"type:numeric(10,2);not null" json:"booking_fee"`
	DiscountAmount      float64         `gorm:"type:numeric(10,2);not null" json:"discount_amount"`
	OfferDiscountAmount float64         `gorm:"type:numeric(10,2);default:0;not null" json:"offer_discount_amount"`
	CouponDiscountAmount float64        `gorm:"type:numeric(10,2);default:0;not null" json:"coupon_discount_amount"`
	TicpassDiscountAmount float64       `gorm:"type:numeric(10,2);default:0;not null" json:"ticpass_discount_amount"`
	CouponCode          string          `gorm:"type:varchar(50)" json:"coupon_code"`
	OfferID             string          `gorm:"index;type:varchar(36)" json:"offer_id,omitempty"`
	OfferTitle          string          `gorm:"type:varchar(255)" json:"offer_title,omitempty"`
	OfferDiscountType   string          `gorm:"type:varchar(20)" json:"offer_discount_type,omitempty"`
	OfferDiscountValue  float64         `gorm:"type:numeric(10,2);default:0" json:"offer_discount_value,omitempty"`
	OrderID             string          `gorm:"index;type:varchar(100)" json:"order_id,omitempty"`
	GrandTotal          float64         `gorm:"type:numeric(10,2);not null" json:"grand_total"`
	RefundAmount        float64         `gorm:"type:numeric(10,2)" json:"refund_amount,omitempty"`
	PaymentID           string          `gorm:"index;type:varchar(100)" json:"payment_id,omitempty"`
	PaymentGateway      string          `gorm:"type:varchar(100)" json:"payment_gateway,omitempty"`
	Status              string          `gorm:"type:varchar(50);not null;default:'pending'" json:"status"`
	BookedAt            time.Time       `gorm:"column:created_at;autoCreateTime" json:"booked_at"`
	PaidAt              *time.Time      `gorm:"column:paid_at" json:"paid_at,omitempty"`
	TicpassApplied      bool            `json:"ticpass_applied,omitempty"`
	IsEmailSent         bool            `gorm:"column:is_email_sent;type:boolean;default:false" json:"is_email_sent"`
	ConfirmationSentAt  *time.Time      `gorm:"column:confirmation_sent_at" json:"confirmation_sent_at,omitempty"`
	IsReminderSent      bool            `gorm:"column:is_reminder_sent;type:boolean;default:false" json:"is_reminder_sent"`
	ReminderSentAt      *time.Time      `gorm:"column:reminder_sent_at" json:"reminder_sent_at,omitempty"`
	ReminderEmailSentAt *time.Time      `gorm:"column:reminder_email_sent_at" json:"reminder_email_sent_at,omitempty"`
	ReminderWhatsappSentAt *time.Time   `gorm:"column:reminder_whatsapp_sent_at" json:"reminder_whatsapp_sent_at,omitempty"`
	ReminderAttemptedAt *time.Time      `gorm:"column:reminder_attempted_at" json:"reminder_attempted_at,omitempty"`
	ReminderAttemptCount int            `gorm:"column:reminder_attempt_count;default:0" json:"reminder_attempt_count"`
	ReminderNextRetryAt *time.Time      `gorm:"column:reminder_next_retry_at" json:"reminder_next_retry_at,omitempty"`
	ReminderStatus      string          `gorm:"column:reminder_status;type:varchar(50);default:'NOT DONE'" json:"reminder_status"`
	ReminderError       string          `gorm:"column:reminder_error;type:text" json:"reminder_error,omitempty"`
	IsManual            bool            `gorm:"-" json:"is_manual,omitempty"`

	CancelReason   string  `gorm:"type:text" json:"cancel_reason,omitempty"`
	RefundID       string  `gorm:"type:varchar(100)" json:"refund_id,omitempty"`
	PenaltyAmount  float64 `gorm:"type:numeric(10,2);default:0" json:"penalty_amount,omitempty"`
	CommissionRate float64 `gorm:"type:numeric(10,2);default:0" json:"commission_rate,omitempty"`

	// Payout & Tax fields (Added for compatibility with Payouts and NewAdmin controllers)
	NetPayout         float64    `gorm:"type:numeric(10,2);default:0" json:"net_payout,omitempty"`
	PayoutStatus      string     `gorm:"type:varchar(50);default:'none'" json:"payout_status,omitempty"`
	PayoutRequestedAt *time.Time `json:"payout_requested_at,omitempty"`
	PayoutReason      string     `gorm:"type:text" json:"payout_reason,omitempty"`
	PayoutProcessed   bool       `json:"payout_processed,omitempty"`
	PayoutDate        *time.Time `json:"payout_date,omitempty"`
	PayoutApprovedAt  *time.Time `json:"payout_approved_at,omitempty"`
	ManualPayout      bool       `json:"manual_payout,omitempty"`
	SettlementID      string     `gorm:"type:varchar(50);index" json:"settlement_id,omitempty"`
	UTRNumber         string     `gorm:"-" json:"utr_number,omitempty"`
	DonationAmount    float64    `gorm:"type:numeric(10,2);default:0" json:"donation_amount,omitempty"`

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
	CGST                      float64    `gorm:"type:numeric(10,2);not null" json:"cgst"`
	SGST                      float64    `gorm:"type:numeric(10,2);not null" json:"sgst"`
	IGST                      float64    `gorm:"type:numeric(10,2);not null" json:"igst"`
	TotalGST                  float64    `gorm:"type:numeric(10,2);not null" json:"total_gst"`
	TotalPayable              float64    `gorm:"type:numeric(10,2);not null" json:"total_payable"`
	OrganizerState            string     `gorm:"type:varchar(100);not null" json:"organizer_state"`
	ReceiptVerificationStatus string     `gorm:"type:varchar(50);default:'pending';not null" json:"receipt_verification_status"`
	IsEmailSent               bool       `gorm:"column:is_email_sent;type:boolean;default:false" json:"is_email_sent"`
	ConfirmationSentAt        *time.Time `gorm:"column:confirmation_sent_at" json:"confirmation_sent_at,omitempty"`
	IsReminderSent            bool       `gorm:"column:is_reminder_sent;type:boolean;default:false" json:"is_reminder_sent"`
	ReminderSentAt            *time.Time `gorm:"column:reminder_sent_at" json:"reminder_sent_at,omitempty"`
	ReminderEmailSentAt       *time.Time `gorm:"column:reminder_email_sent_at" json:"reminder_email_sent_at,omitempty"`
	ReminderWhatsappSentAt    *time.Time `gorm:"column:reminder_whatsapp_sent_at" json:"reminder_whatsapp_sent_at,omitempty"`
	ReminderAttemptedAt       *time.Time `gorm:"column:reminder_attempted_at" json:"reminder_attempted_at,omitempty"`
	ReminderAttemptCount      int        `gorm:"column:reminder_attempt_count;default:0" json:"reminder_attempt_count"`
	ReminderNextRetryAt       *time.Time `gorm:"column:reminder_next_retry_at" json:"reminder_next_retry_at,omitempty"`
	ReminderStatus            string     `gorm:"column:reminder_status;type:varchar(50);default:'NOT DONE'" json:"reminder_status"`
	ReminderError             string     `gorm:"column:reminder_error;type:text" json:"reminder_error,omitempty"`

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
}

func (pb *PlayBooking) AfterFind(tx *gorm.DB) (err error) {
	return tx.Model(pb).Association("Tickets").Find(&pb.Tickets)
}

type DiningBooking struct {
	ID                  string     `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	BookingID           string     `gorm:"uniqueIndex;type:varchar(50);not null" json:"booking_id"`
	UserEmail           string     `gorm:"type:varchar(255);not null" json:"user_email"`
	UserName            string     `gorm:"type:varchar(255);not null" json:"user_name"`
	UserPhone           string     `gorm:"type:varchar(20);not null" json:"user_phone"`
	UserID              string     `gorm:"index;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:RESTRICT" json:"user_id"`
	Address             string     `gorm:"type:text" json:"address,omitempty"`
	City                string     `gorm:"type:varchar(100)" json:"city,omitempty"`
	State               string     `gorm:"type:varchar(100)" json:"state,omitempty"`
	Pincode             string     `gorm:"type:varchar(20)" json:"pincode,omitempty"`
	Nationality         string     `gorm:"type:varchar(100)" json:"nationality,omitempty"`
	DiningID            string     `gorm:"index;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:RESTRICT" json:"dining_id"`
	OrganizerID         string     `gorm:"index;type:varchar(36);not null;constraint:OnUpdate:CASCADE,OnDelete:RESTRICT" json:"organizer_id"`
	VenueName           string     `gorm:"type:varchar(255);not null" json:"venue_name"`
	Date                string     `gorm:"type:varchar(20);not null" json:"date"`
	TimeSlot            string     `gorm:"type:varchar(50);not null" json:"time_slot"`
	Guests              int        `gorm:"type:integer;not null" json:"guests"`
	OrderAmount         float64    `gorm:"type:numeric(10,2);not null" json:"order_amount"`
	BookingFee          float64    `gorm:"type:numeric(10,2);not null" json:"booking_fee"`
	DiscountAmount      float64    `gorm:"type:numeric(10,2);not null" json:"discount_amount"`
	CouponCode          string     `gorm:"type:varchar(50)" json:"coupon_code"`
	OfferID             string     `gorm:"index;type:varchar(36)" json:"offer_id,omitempty"`
	OrderID             string     `gorm:"index;type:varchar(100)" json:"order_id,omitempty"`
	GrandTotal          float64    `gorm:"type:numeric(10,2);not null" json:"grand_total"`
	RefundAmount        float64    `gorm:"type:numeric(10,2)" json:"refund_amount,omitempty"`
	PaymentID           string     `gorm:"index;type:varchar(100)" json:"payment_id,omitempty"`
	PaymentGateway      string     `gorm:"type:varchar(100)" json:"payment_gateway,omitempty"`
	Status              string     `gorm:"type:varchar(50);not null;default:'pending'" json:"status"`
	BookedAt            time.Time  `gorm:"autoCreateTime" json:"booked_at"`
	TicpassApplied      bool       `json:"ticpass_applied,omitempty"`
	IsEmailSent         bool       `gorm:"column:is_email_sent;type:boolean;default:false" json:"is_email_sent"`
	ConfirmationSentAt  *time.Time `gorm:"column:confirmation_sent_at" json:"confirmation_sent_at,omitempty"`
	IsReminderSent      bool       `gorm:"column:is_reminder_sent;type:boolean;default:false" json:"is_reminder_sent"`
	ReminderSentAt      *time.Time `gorm:"column:reminder_sent_at" json:"reminder_sent_at,omitempty"`
	ReminderEmailSentAt *time.Time `gorm:"column:reminder_email_sent_at" json:"reminder_email_sent_at,omitempty"`
	ReminderWhatsappSentAt *time.Time `gorm:"column:reminder_whatsapp_sent_at" json:"reminder_whatsapp_sent_at,omitempty"`
	ReminderAttemptedAt *time.Time `gorm:"column:reminder_attempted_at" json:"reminder_attempted_at,omitempty"`
	ReminderAttemptCount int       `gorm:"column:reminder_attempt_count;default:0" json:"reminder_attempt_count"`
	ReminderNextRetryAt *time.Time `gorm:"column:reminder_next_retry_at" json:"reminder_next_retry_at,omitempty"`
	ReminderStatus      string     `gorm:"column:reminder_status;type:varchar(50);default:'NOT DONE'" json:"reminder_status"`
	ReminderError       string     `gorm:"column:reminder_error;type:text" json:"reminder_error,omitempty"`

	// Cancellation details
	CancelledAt    *time.Time `json:"cancelled_at,omitempty"`
	RefundID       string     `gorm:"type:varchar(100)" json:"refund_id,omitempty"`
	DonationAmount float64    `gorm:"type:numeric(10,2)" json:"donation_amount,omitempty"`
	PenaltyAmount  float64    `gorm:"type:numeric(10,2)" json:"penalty_amount,omitempty"`
	RefundDate     *time.Time `json:"refund_date,omitempty"`
	CancelReason   string     `gorm:"type:text" json:"cancel_reason,omitempty"`

	// Payout details
	PayoutStatus              string     `gorm:"type:varchar(50);default:'none';not null" json:"payout_status,omitempty"`
	CommissionRate            float64    `gorm:"type:numeric(10,2)" json:"commission_rate,omitempty"`
	NetPayout                 float64    `gorm:"type:numeric(10,2)" json:"net_payout,omitempty"`
	PayoutRequestedAt         *time.Time `json:"payout_requested_at,omitempty"`
	PayoutReason              string     `gorm:"type:text" json:"payout_reason,omitempty"`
	PayoutProcessed           bool       `json:"payout_processed,omitempty"`
	PayoutDate                *time.Time `json:"payout_date,omitempty"`
	PayoutApprovedAt          *time.Time `json:"payout_approved_at,omitempty"`
	ManualPayout              bool       `json:"manual_payout,omitempty"`
	SettlementID              string     `gorm:"type:varchar(50);index" json:"settlement_id,omitempty"`
	UTRNumber                 string     `gorm:"-" json:"utr_number,omitempty"`
	CGST                      float64    `gorm:"type:numeric(10,2);default:0" json:"cgst,omitempty"`
	SGST                      float64    `gorm:"type:numeric(10,2);default:0" json:"sgst,omitempty"`
	IGST                      float64    `gorm:"type:numeric(10,2);default:0" json:"igst,omitempty"`
	TotalGST                  float64    `gorm:"type:numeric(10,2);default:0" json:"total_gst,omitempty"`
	TotalPayable              float64    `gorm:"type:numeric(10,2);default:0" json:"total_payable,omitempty"`
	OrganizerState            string     `gorm:"type:varchar(100)" json:"organizer_state,omitempty"`
	ReceiptVerificationStatus string     `gorm:"type:varchar(50);default:'pending'" json:"receipt_verification_status,omitempty"`
}

// Implementation of Remindable interface for all booking types

func (db *DiningBooking) AfterFind(tx *gorm.DB) (err error) {
	// Tickets association doesn't exist for DiningBooking
	// This is a placeholder for future expansion
	return nil
}

var istLoc = time.FixedZone("IST", 5*3600+1800)

// Implementation of Remindable interface for all booking types
func (b *Booking) GetUserID() string       { return b.UserID }
func (b *Booking) GetUserPhone() string    { return b.UserPhone }
func (b *Booking) GetUserEmail() string    { return b.UserEmail }
func (b *Booking) GetUserName() string     { return b.UserName }
func (b *Booking) GetItemName() string     { return b.EventName }
func (b *Booking) GetVenueName() string    { return "Venue" }
func (b *Booking) GetDate() string         { return b.BookedAt.In(istLoc).Format("02 January 2006") }
func (b *Booking) GetTime() string         { return "TBD" }
func (b *Booking) GetBookingID() string    { return b.BookingID }
func (b *Booking) GetIsReminderSent() bool { return b.IsReminderSent }
func (b *Booking) GetMediaURL() string     { return "" }
func (b *Booking) GetReminderEmailSentAt() *time.Time { return b.ReminderEmailSentAt }
func (b *Booking) GetReminderWhatsappSentAt() *time.Time { return b.ReminderWhatsappSentAt }
func (b *Booking) SetChannelSent(channel string, sentAt *time.Time) {
	if channel == "whatsapp" {
		b.ReminderWhatsappSentAt = sentAt
	} else if channel == "email" {
		b.ReminderEmailSentAt = sentAt
	}
}
func (b *Booking) SetReminderStatus(sent bool, status string, sentAt *time.Time) {
	b.IsReminderSent = sent
	b.ReminderStatus = status
	b.ReminderSentAt = sentAt
}
func (b *Booking) SetReminderAttempt(attemptedAt *time.Time, failureReason string) {
	b.ReminderAttemptedAt = attemptedAt
	b.ReminderError = failureReason
	b.ReminderAttemptCount++
}

func (pb *PlayBooking) GetUserID() string       { return pb.UserID }
func (pb *PlayBooking) GetUserPhone() string    { return pb.UserPhone }
func (pb *PlayBooking) GetUserEmail() string    { return pb.UserEmail }
func (pb *PlayBooking) GetUserName() string     { return pb.UserName }
func (pb *PlayBooking) GetItemName() string     { return pb.VenueName }
func (pb *PlayBooking) GetVenueName() string    { return pb.VenueName }
func (pb *PlayBooking) GetDate() string         { return pb.Date }
func (pb *PlayBooking) GetTime() string         { return pb.Slot }
func (pb *PlayBooking) GetBookingID() string    { return pb.BookingID }
func (pb *PlayBooking) GetIsReminderSent() bool { return pb.IsReminderSent }
func (pb *PlayBooking) GetMediaURL() string     { return "" }
func (pb *PlayBooking) GetReminderEmailSentAt() *time.Time { return pb.ReminderEmailSentAt }
func (pb *PlayBooking) GetReminderWhatsappSentAt() *time.Time { return pb.ReminderWhatsappSentAt }
func (pb *PlayBooking) SetChannelSent(channel string, sentAt *time.Time) {
	if channel == "whatsapp" {
		pb.ReminderWhatsappSentAt = sentAt
	} else if channel == "email" {
		pb.ReminderEmailSentAt = sentAt
	}
}
func (pb *PlayBooking) SetReminderStatus(sent bool, status string, sentAt *time.Time) {
	pb.IsReminderSent = sent
	pb.ReminderStatus = status
	pb.ReminderSentAt = sentAt
}
func (pb *PlayBooking) SetReminderAttempt(attemptedAt *time.Time, failureReason string) {
	pb.ReminderAttemptedAt = attemptedAt
	pb.ReminderError = failureReason
	pb.ReminderAttemptCount++
}

func (db *DiningBooking) GetUserID() string       { return db.UserID }
func (db *DiningBooking) GetUserPhone() string    { return db.UserPhone }
func (db *DiningBooking) GetUserEmail() string    { return db.UserEmail }
func (db *DiningBooking) GetUserName() string     { return db.UserName }
func (db *DiningBooking) GetItemName() string     { return db.VenueName }
func (db *DiningBooking) GetVenueName() string    { return db.VenueName }
func (db *DiningBooking) GetDate() string         { return db.Date }
func (db *DiningBooking) GetTime() string         { return db.TimeSlot }
func (db *DiningBooking) GetBookingID() string    { return db.BookingID }
func (db *DiningBooking) GetIsReminderSent() bool { return db.IsReminderSent }
func (db *DiningBooking) GetMediaURL() string     { return "" }
func (db *DiningBooking) GetReminderEmailSentAt() *time.Time { return db.ReminderEmailSentAt }
func (db *DiningBooking) GetReminderWhatsappSentAt() *time.Time { return db.ReminderWhatsappSentAt }
func (db *DiningBooking) SetChannelSent(channel string, sentAt *time.Time) {
	if channel == "whatsapp" {
		db.ReminderWhatsappSentAt = sentAt
	} else if channel == "email" {
		db.ReminderEmailSentAt = sentAt
	}
}
func (db *DiningBooking) SetReminderStatus(sent bool, status string, sentAt *time.Time) {
	db.IsReminderSent = sent
	db.ReminderStatus = status
	db.ReminderSentAt = sentAt
}
func (db *DiningBooking) SetReminderAttempt(attemptedAt *time.Time, failureReason string) {
	db.ReminderAttemptedAt = attemptedAt
	db.ReminderError = failureReason
	db.ReminderAttemptCount++
}
