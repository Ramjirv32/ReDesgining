package bookingctrl

import (
	"errors"
	"fmt"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

// Check if user has an active, unexpired reservation for this event
func GetActiveReservation(c *fiber.Ctx) error {
	c.Set("Cache-Control", "no-store, max-age=0")

	eventID := c.Query("event_id")
	userID := c.Query("user_id")

	if eventID == "" || userID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "event_id and user_id are required"})
	}

	var res models.EventReservation
	err := config.DB.Preload("Tickets").Where(
		"event_id = ? AND user_id = ? AND expires_at > ? AND (booking_id IS NULL OR booking_id = '')",
		eventID, userID, time.Now(),
	).First(&res).Error

	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return c.JSON(fiber.Map{"active": false})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "database error", "details": err.Error()})
	}

	return c.JSON(fiber.Map{
		"active":         true,
		"reservation_id": res.ID,
		"event_id":       res.EventID,
		"user_id":        res.UserID,
		"expires_at":     res.ExpiresAt,
		"tickets":        res.Tickets,
	})
}

// Create a temporary reservation lock (10 minutes)
func CreateReservation(c *fiber.Ctx) error {
	c.Set("Cache-Control", "no-store, max-age=0")

	var req struct {
		EventID string                     `json:"event_id"`
		UserID  string                     `json:"user_id"`
		Tickets []models.ReservationTicket `json:"tickets"`
	}

	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "invalid request body", "details": err.Error()})
	}

	if req.EventID == "" || req.UserID == "" || len(req.Tickets) == 0 {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "event_id, user_id, and tickets are required"})
	}

	var reservation models.EventReservation
	txErr := config.DB.Transaction(func(tx *gorm.DB) error {
		// 1. Advisory Lock to prevent concurrency issues/race conditions
		lockKeyStr := fmt.Sprintf("event_booking:%s", req.EventID)
		if err := tx.Exec("SELECT pg_advisory_xact_lock(hashtext(?))", lockKeyStr).Error; err != nil {
			return err
		}

		// 2. Fetch Event and capacities
		var event models.Event
		if err := tx.Where("id = ?", req.EventID).First(&event).Error; err != nil {
			return errors.New("event not found")
		}

		// 3. Clear any existing uncompleted reservations for this user and event
		tx.Where("event_id = ? AND user_id = ? AND (booking_id IS NULL OR booking_id = '')", req.EventID, req.UserID).Delete(&models.EventReservation{})

		// 4. Calculate total booked + active locked tickets per category
		// Confirm Booked:
		var confirmedBookings []models.Booking
		if err := tx.Where("event_id = ? AND status IN ?", req.EventID, []string{"booked", "confirmed"}).Find(&confirmedBookings).Error; err != nil {
			return err
		}

		// Active Locks of OTHER users (excludes this user because we deleted their active reservation above):
		var activeReservations []models.EventReservation
		if err := tx.Preload("Tickets").Where(
			"event_id = ? AND expires_at > ? AND (booking_id IS NULL OR booking_id = '')",
			req.EventID, time.Now(),
		).Find(&activeReservations).Error; err != nil {
			return err
		}

		// Sum them up
		bookedQty := make(map[string]int)
		for _, b := range confirmedBookings {
			for _, t := range b.Tickets {
				bookedQty[t.Category] += t.Quantity
			}
		}
		for _, r := range activeReservations {
			for _, t := range r.Tickets {
				bookedQty[t.Category] += t.Quantity
			}
		}

		// 5. Verify availability for each ticket category being requested
		for _, reqTicket := range req.Tickets {
			var categoryCapacity int
			foundCategory := false

			for _, tc := range event.TicketCategories {
				if tc.Name == reqTicket.Category {
					categoryCapacity = tc.Capacity
					foundCategory = true
					break
				}
			}

			if !foundCategory {
				return fmt.Errorf("invalid ticket category: %s", reqTicket.Category)
			}

			currentReserved := bookedQty[reqTicket.Category]
			if currentReserved+reqTicket.Quantity > categoryCapacity {
				available := categoryCapacity - currentReserved
				if available < 0 {
					available = 0
				}
				return fmt.Errorf("Only %d tickets available for %s category (currently locked/booked by others)", available, reqTicket.Category)
			}
		}

		// 6. Create the Reservation
		reservation = models.EventReservation{
			ID:        uuid.New().String(),
			EventID:   req.EventID,
			UserID:    req.UserID,
			CreatedAt: time.Now(),
			ExpiresAt: time.Now().Add(10 * time.Minute),
		}

		if err := tx.Create(&reservation).Error; err != nil {
			return err
		}

		for idx := range req.Tickets {
			req.Tickets[idx].ID = uuid.New().String()
			req.Tickets[idx].ReservationID = reservation.ID
			if err := tx.Create(&req.Tickets[idx]).Error; err != nil {
				return err
			}
		}

		// Preload tickets for returning response
		return tx.Preload("Tickets").First(&reservation, "id = ?", reservation.ID).Error
	})

	if txErr != nil {
		return c.Status(fiber.StatusConflict).JSON(fiber.Map{"error": txErr.Error()})
	}

	return c.Status(fiber.StatusCreated).JSON(fiber.Map{
		"success":        true,
		"reservation_id": reservation.ID,
		"expires_at":     reservation.ExpiresAt,
		"event_id":       reservation.EventID,
		"user_id":        reservation.UserID,
		"tickets":        reservation.Tickets,
	})
}

// Manually release/unlock a reservation
func UnlockReservation(c *fiber.Ctx) error {
	c.Set("Cache-Control", "no-store, max-age=0")

	var req struct {
		ReservationID string `json:"reservation_id"`
	}

	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "invalid request body"})
	}

	if req.ReservationID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "reservation_id is required"})
	}

	if err := config.DB.Where("id = ? AND (booking_id IS NULL OR booking_id = '')", req.ReservationID).Delete(&models.EventReservation{}).Error; err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "failed to delete reservation"})
	}

	return c.JSON(fiber.Map{"success": true})
}
