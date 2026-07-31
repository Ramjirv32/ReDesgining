package models

import (
	"time"

	"gorm.io/gorm"
)

// ManualBookingAdmin is an email-only admin that can create manual bookings for a specific event.
type ManualBookingAdmin struct {
	ID        string         `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	EventID   string         `gorm:"index;type:varchar(36);not null" json:"event_id"`
	Email     string         `gorm:"uniqueIndex;type:varchar(255);not null" json:"email"`
	Name      string         `gorm:"type:varchar(255)" json:"name"`
	IsActive  bool           `gorm:"type:boolean;default:true" json:"is_active"`
	OTP       string         `gorm:"type:varchar(10)" json:"-"`
	OTPExpiry time.Time      `json:"-"`
	CreatedAt time.Time      `gorm:"autoCreateTime" json:"created_at"`
	UpdatedAt time.Time      `gorm:"autoUpdateTime" json:"updated_at"`
	DeletedAt gorm.DeletedAt `gorm:"index" json:"-"`
}

// ManualBooking stores the manual-booking metadata and links to the regular Booking record.
type ManualBooking struct {
	ID              string                `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	BookingID       string                `gorm:"index;type:varchar(50)" json:"booking_id"`
	EventID         string                `gorm:"index;type:varchar(36);not null" json:"event_id"`
	AdminID         string                `gorm:"index;type:varchar(36);not null" json:"admin_id"`
	AdminEmail      string                `gorm:"type:varchar(255);not null" json:"admin_email"`
	CustomerName    string                `gorm:"type:varchar(255);not null" json:"customer_name"`
	CustomerPhone   string                `gorm:"type:varchar(20);not null" json:"customer_phone"`
	CustomerAddress string                `gorm:"type:text" json:"customer_address,omitempty"`
	UserID          string                `gorm:"index;type:varchar(36)" json:"user_id,omitempty"`
	PaymentLinkID   string                `gorm:"type:varchar(100)" json:"payment_link_id,omitempty"`
	PaymentLinkURL  string                `gorm:"type:text" json:"payment_link_url,omitempty"`
	QRCodeID        string                `gorm:"type:varchar(100)" json:"qr_code_id,omitempty"`
	QRImageURL      string                `gorm:"type:text" json:"qr_image_url,omitempty"`
	QRShortURL      string                `gorm:"type:text" json:"qr_short_url,omitempty"`
	QRCloudinaryURL string                `gorm:"type:text" json:"qr_cloudinary_url,omitempty"`
	PaymentID       string                `gorm:"type:varchar(100)" json:"payment_id,omitempty"`
	OrderID         string                `gorm:"type:varchar(100)" json:"order_id,omitempty"`
	OrderAmount     float64               `gorm:"type:numeric(10,2);not null" json:"order_amount"`
	BookingFee      float64               `gorm:"type:numeric(10,2);not null" json:"booking_fee"`
	GrandTotal      float64               `gorm:"type:numeric(10,2);not null" json:"grand_total"`
	Status          string                `gorm:"type:varchar(50);not null;default:'pending'" json:"status"`
	Tickets         []ManualBookingTicket `gorm:"foreignKey:ManualBookingID;constraint:OnDelete:CASCADE" json:"tickets,omitempty"`
	CreatedAt       time.Time             `gorm:"autoCreateTime" json:"created_at"`
	UpdatedAt       time.Time             `gorm:"autoUpdateTime" json:"updated_at"`
}

// ManualBookingTicket stores ticket line items for a manual booking request.
type ManualBookingTicket struct {
	ID              string  `gorm:"primaryKey;type:varchar(36);not null" json:"id"`
	ManualBookingID string  `gorm:"index;type:varchar(36);not null" json:"manual_booking_id"`
	Category        string  `gorm:"type:varchar(100);not null" json:"category"`
	Price           float64 `gorm:"type:numeric(10,2);not null" json:"price"`
	Quantity        int     `gorm:"type:integer;not null" json:"quantity"`
}
