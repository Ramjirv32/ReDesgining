package booking

import (
	"errors"
	"time"

	"ticpin-backend/config"
	"ticpin-backend/models"
	organizersvc "ticpin-backend/services/organizers"

	"github.com/google/uuid"
)

func CreateDining(b *models.DiningBooking) error {
	if b.UserEmail == "" {
		return errors.New("user email is required")
	}
	if b.DiningID == "" {
		return errors.New("dining id is required")
	}

	var dining models.Dining
	errDining := config.DB.Where("id = ?", b.DiningID).First(&dining).Error
	if errDining == nil {
		b.OrganizerID = dining.OrganizerID
	}

	var existing models.DiningBooking
	err := config.DB.Where("dining_id = ? AND user_email = ? AND date = ? AND time_slot = ?", b.DiningID, b.UserEmail, b.Date, b.TimeSlot).First(&existing).Error
	if err == nil {
		var org models.Organizer
		errOrg := config.DB.Where("email = ?", b.UserEmail).First(&org).Error
		isAdmin := errOrg == nil && organizersvc.IsAdmin(org)

		if !isAdmin {
			return errors.New("you already have a booking for this slot")
		}
	}

	b.ID = uuid.New().String()
	b.BookingID = generateBookingID()
	// Default to pending if no status provided
	if b.Status == "" {
		b.Status = "pending"
	}
	b.BookedAt = time.Now()

	return config.DB.Create(b).Error
}
