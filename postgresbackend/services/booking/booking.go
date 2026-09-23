package booking

import (
	"crypto/rand"
	"errors"
	"math/big"
	"strings"
	"time"

	"ticpin-backend/config"
	"ticpin-backend/models"
	"ticpin-backend/services/bookingstatus"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

func generateBookingID() string {
	const charset = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
	const length = 8

	b := make([]byte, length)
	for i := range b {
		n, _ := rand.Int(rand.Reader, big.NewInt(int64(len(charset))))
		b[i] = charset[n.Int64()]
	}
	return string(b)
}

func Create(b *models.Booking) error {
	return CreateTx(config.DB, b)
}

func CreateTx(tx *gorm.DB, b *models.Booking) error {
	if b.UserEmail == "" {
		return errors.New("user email is required")
	}
	if b.EventID == "" {
		return errors.New("event id is required")
	}
	if len(b.Tickets) == 0 {
		return errors.New("at least one ticket is required")
	}

	var event models.Event
	err := tx.Where("id = ?", b.EventID).First(&event).Error
	if err != nil {
		if err == gorm.ErrRecordNotFound {
			return errors.New("event not found")
		}
		return err
	}

	// Issue 30 Fix: Validate ticket sales window (bypassed for manual bookings)
	isManual := b.IsManual || b.PaymentGateway == "razorpay_link" || b.PaymentGateway == "cash" || b.PaymentGateway == "offline" || b.PaymentGateway == "manual" || b.PaymentGateway == "upi_direct" || b.PaymentGateway == "bank_transfer" || strings.HasPrefix(b.PaymentID, "OFFLINE-")
	if !isManual {
		now := time.Now()
		if event.TicketOpenDate != nil && now.Before(*event.TicketOpenDate) {
			return errors.New("ticket booking has not opened yet for this event")
		}
		if event.TicketCloseDate != nil && now.After(*event.TicketCloseDate) {
			return errors.New("ticket booking has already closed for this event")
		}
	}

	// Issue 33 Fix: Validate Organizer exists to avoid orphan reference
	var orgCount int64
	if err := tx.Table("organizers").Where("id = ?", event.OrganizerID).Count(&orgCount).Error; err != nil || orgCount == 0 {
		return errors.New("invalid organizer: organizer does not exist")
	}

	b.OrganizerID = event.OrganizerID
	b.ID = uuid.New().String()

	// Issue 28 Fix: Retry loop to guarantee unique BookingID
	uniqueBookingID := b.BookingID
	if uniqueBookingID != "" {
		var count, playCount, diningCount int64
		tx.Model(&models.Booking{}).Where("booking_id = ?", uniqueBookingID).Count(&count)
		tx.Model(&models.PlayBooking{}).Where("booking_id = ?", uniqueBookingID).Count(&playCount)
		tx.Model(&models.DiningBooking{}).Where("booking_id = ?", uniqueBookingID).Count(&diningCount)
		if count > 0 || playCount > 0 || diningCount > 0 {
			return errors.New("provided booking ID already exists")
		}
	} else {
		for i := 0; i < 10; i++ {
			candidate := generateBookingID()
			var count int64
			if err := tx.Model(&models.Booking{}).Where("booking_id = ?", candidate).Count(&count).Error; err == nil && count == 0 {
				var playCount, diningCount int64
				tx.Model(&models.PlayBooking{}).Where("booking_id = ?", candidate).Count(&playCount)
				tx.Model(&models.DiningBooking{}).Where("booking_id = ?", candidate).Count(&diningCount)
				if playCount == 0 && diningCount == 0 {
					uniqueBookingID = candidate
					break
				}
			}
		}
		if uniqueBookingID == "" {
			return errors.New("failed to generate a unique booking ID, please try again")
		}
	}
	b.BookingID = uniqueBookingID

	// Default to pending if no status provided
	if b.Status == "" {
		b.Status = "pending"
	}
	b.BookedAt = time.Now()

	return tx.Create(b).Error
}

func GetAvailability(eventID string) (map[string]int, error) {
	result := map[string]int{}

	type CatSum struct {
		Category string
		Total    int
	}
	var sums []CatSum
	err := config.DB.Table("booking_tickets").
		Select("booking_tickets.category, SUM(booking_tickets.quantity) as total").
		Joins("JOIN bookings ON bookings.id = booking_tickets.booking_id").
		Where("bookings.event_id = ? AND bookings.status IN ?", eventID, bookingstatus.SaleStatuses()).
		Group("booking_tickets.category").
		Scan(&sums).Error
	if err != nil {
		return nil, err
	}

	for _, sum := range sums {
		result[sum.Category] = sum.Total
	}

	// Fetch active unexpired locks (both PENDING and PENDING_PAYMENT)
	var activeReservations []models.EventReservation
	err = config.DB.Preload("Tickets").Where(
		"event_id = ? AND ((status = 'PENDING' AND expires_at > ?) OR (status = 'PENDING_PAYMENT' AND payment_expires_at > ?)) AND (booking_id IS NULL OR booking_id = '')",
		eventID, time.Now(), time.Now(),
	).Find(&activeReservations).Error
	if err == nil {
		for _, res := range activeReservations {
			for _, tk := range res.Tickets {
				result[tk.Category] += tk.Quantity
			}
		}
	}

	return result, nil
}
