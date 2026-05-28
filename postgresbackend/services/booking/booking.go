package booking

import (
	"crypto/rand"
	"errors"
	"math/big"
	"strconv"
	"time"

	"ticpin-backend/config"
	"ticpin-backend/models"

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

	b.OrganizerID = event.OrganizerID
	b.ID = uuid.New().String()
	b.BookingID = generateBookingID()

	// Default to pending if no status provided
	if b.Status == "" {
		b.Status = "pending"
	}
	b.BookedAt = time.Now()

	capacityMap := map[string]int{}
	if event.TicketCategories != nil {
		for _, cat := range event.TicketCategories {
			if cat.Capacity > 0 {
				capacityMap[cat.Name] = cat.Capacity
			}
		}
	}

	if len(capacityMap) > 0 && b.Tickets != nil {
		// Load all booked/confirmed bookings for capacity calculation
		var bookings []models.Booking
		err = tx.Where("event_id = ? AND status IN ?", b.EventID, []string{"booked", "confirmed"}).Find(&bookings).Error
		if err != nil {
			return err
		}

		for _, t := range b.Tickets {
			if t.Category == "" {
				continue
			}
			capLimit, hasCap := capacityMap[t.Category]
			if !hasCap {
				continue
			}

			alreadyBooked := 0
			for _, bk := range bookings {
				for _, tk := range bk.Tickets {
					if tk.Category == t.Category {
						alreadyBooked += tk.Quantity
					}
				}
			}

			if alreadyBooked+t.Quantity > capLimit {
				available := capLimit - alreadyBooked
				if available <= 0 {
					return errors.New("seats full for category: " + t.Category)
				}
				return errors.New("only " + strconv.Itoa(available) + " seats available for: " + t.Category)
			}
		}
	}

	return tx.Create(b).Error
}

func GetAvailability(eventID string) (map[string]int, error) {
	var bookings []models.Booking
	err := config.DB.Where("event_id = ? AND status IN ?", eventID, []string{"booked", "confirmed"}).Find(&bookings).Error
	if err != nil {
		return nil, err
	}

	result := map[string]int{}
	for _, bk := range bookings {
		for _, tk := range bk.Tickets {
			result[tk.Category] += tk.Quantity
		}
	}

	// Fetch active unexpired locks
	var activeReservations []models.EventReservation
	err = config.DB.Preload("Tickets").Where(
		"event_id = ? AND expires_at > ? AND (booking_id IS NULL OR booking_id = '')",
		eventID, time.Now(),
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
