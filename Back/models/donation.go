package models

import (
	"time"

	"go.mongodb.org/mongo-driver/bson/primitive"
)

type Donation struct {
	ID        primitive.ObjectID `bson:"_id,omitempty" json:"id"`
	UserID    string             `bson:"userId" json:"userId"`
	UserName  string             `bson:"userName" json:"userName"`
	UserEmail string             `bson:"userEmail" json:"userEmail"`
	UserPhone string             `bson:"userPhone" json:"userPhone"`

	BookingID      string  `bson:"bookingId" json:"bookingId"`
	BookingType    string  `bson:"bookingType" json:"bookingType"` // "play", "dining", "event"
	Type           string  `bson:"type" json:"type"`               // alias for bookingType
	OrgID          string  `bson:"orgId,omitempty" json:"orgId,omitempty"`
	EventID        string  `bson:"eventId,omitempty" json:"eventId,omitempty"`
	EventName      string  `bson:"eventName,omitempty" json:"eventName,omitempty"`

	OriginalAmount float64 `bson:"originalAmount" json:"originalAmount"`
	DonationAmount float64 `bson:"donationAmount" json:"donationAmount"`
	RefundAmount   float64 `bson:"refundAmount" json:"refundAmount"`

	CancelReason string `bson:"cancelReason" json:"cancelReason"`

	CreatedAt time.Time `bson:"createdAt" json:"createdAt"`
}
