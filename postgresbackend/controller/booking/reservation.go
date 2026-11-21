package bookingctrl

import (
	"encoding/json"
	"errors"
	"fmt"
	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"ticpin-backend/services/bookingstatus"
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
	reservationID := c.Query("reservation_id")
	authUserID, _ := c.Locals("userId").(string)

	if eventID == "" || userID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "event_id and user_id are required"})
	}
	if authUserID == "" || userID != authUserID {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": "forbidden: reservation does not belong to this user"})
	}

	var res models.EventReservation
	dbQuery := config.DB.Preload("Tickets").Where("event_id = ? AND user_id = ?", eventID, authUserID)
	if reservationID != "" {
		dbQuery = dbQuery.Where("id = ?", reservationID)
	}

	err := dbQuery.Where(
		"((status = 'PENDING' AND expires_at > ?) OR (status = 'PENDING_PAYMENT' AND payment_expires_at > ?)) AND (booking_id IS NULL OR booking_id = '')",
		time.Now(), time.Now(),
	).First(&res).Error

	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return c.JSON(fiber.Map{"active": false})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "database error", "details": "Internal error details suppressed"})
	}

	timerTarget := res.ExpiresAt
	if res.Status == "PENDING_PAYMENT" && res.PaymentExpiresAt != nil {
		timerTarget = *res.PaymentExpiresAt
	}

	return c.JSON(fiber.Map{
		"active":         true,
		"reservation_id": res.ID,
		"event_id":       res.EventID,
		"user_id":        res.UserID,
		"expires_at":     timerTarget,
		"tickets":        res.Tickets,
		"status":         res.Status,
	})
}

// Create a temporary reservation lock (10 minutes)
func CreateReservation(c *fiber.Ctx) error {
	c.Set("Cache-Control", "no-store, max-age=0")

	var req struct {
		EventID               string                     `json:"event_id"`
		UserID                string                     `json:"user_id"`
		PreviousReservationID string                     `json:"previous_reservation_id,omitempty"`
		Tickets               []models.ReservationTicket `json:"tickets"`
	}

	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "invalid request body", "details": "Internal request error"})
	}

	authUserID, _ := c.Locals("userId").(string)
	if req.UserID == "" {
		req.UserID = authUserID
	}
	if authUserID == "" || req.UserID != authUserID {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": "forbidden: cannot create reservation for another user"})
	}

	if req.EventID == "" || req.UserID == "" || len(req.Tickets) == 0 {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "event_id, user_id, and tickets are required"})
	}

	if config.DB == nil {
		return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"error": "database unavailable"})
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
		if err := tx.Preload("TicketCategories").Where("id = ?", req.EventID).First(&event).Error; err != nil {
			return errors.New("event not found")
		}

		if event.Status != "approved" {
			return errors.New("cannot create reservation for unapproved or pending event")
		}

		// Validate if event is canceled
		if event.IsCanceled {
			return errors.New("booking is disabled because this event has been canceled by the organizer")
		}

		// Validate if ticket sales are paused
		if event.IsSalesPaused {
			return errors.New("booking is temporarily paused for this event")
		}

		// 1. If TicketCloseDate is present, it is the primary controller of sales closing.
		if event.TicketCloseDate != nil {
			if time.Now().After(*event.TicketCloseDate) {
				return errors.New("ticket bookings have closed for this event")
			}
		} else if event.EventEndDate != nil && time.Now().After(*event.EventEndDate) {
			// 2. If TicketCloseDate is not set, fall back to checking EventEndDate.
			return errors.New("booking is disabled because this event has already ended")
		}

		// Validate Ticket Open Date
		if event.TicketOpenDate != nil && time.Now().Before(*event.TicketOpenDate) {
			return fmt.Errorf("ticket booking opens on %s", event.TicketOpenDate.In(istLoc).Format("02 Jan 2006 at 03:04 PM"))
		}

		// 3. Clear previous reservation if provided (for atomic quantity updates within the same tab session)
		var originalExpiresAt time.Time
		hasPrevious := false

		// Reuse/replace only an active reservation for the same event and user.
		var activeUserRes models.EventReservation
		if err := tx.Where("user_id = ? AND event_id = ? AND ((status = 'PENDING' AND expires_at > ?) OR (status = 'PENDING_PAYMENT' AND payment_expires_at > ?)) AND (booking_id IS NULL OR booking_id = '')", req.UserID, req.EventID, time.Now(), time.Now()).Order("created_at desc").First(&activeUserRes).Error; err == nil {
			originalExpiresAt = activeUserRes.ExpiresAt
			hasPrevious = true

			// Delete the previous reservation so that its locked slots are released
			if err := tx.Where("reservation_id = ?", activeUserRes.ID).Delete(&models.ReservationTicket{}).Error; err != nil {
				return err
			}
			if err := tx.Where("id = ?", activeUserRes.ID).Delete(&models.EventReservation{}).Error; err != nil {
				return err
			}
		}

		// Also clear the requested previous reservation ID if it was different
		if req.PreviousReservationID != "" && (activeUserRes.ID == "" || req.PreviousReservationID != activeUserRes.ID) {
			var previous models.EventReservation
			err := tx.Where(
				"id = ? AND user_id = ? AND event_id = ? AND (booking_id IS NULL OR booking_id = '')",
				req.PreviousReservationID, req.UserID, req.EventID,
			).First(&previous).Error
			if err == nil {
				if err := tx.Where("reservation_id = ?", previous.ID).Delete(&models.ReservationTicket{}).Error; err != nil {
					return err
				}
				if err := tx.Delete(&previous).Error; err != nil {
					return err
				}
			} else if !errors.Is(err, gorm.ErrRecordNotFound) {
				return err
			}
		}

		// 4. Calculate total booked + active locked tickets per category
		// Confirm Booked:
		var confirmedBookings []models.Booking
		if err := tx.Preload("Tickets").Where("event_id = ? AND status IN ?", req.EventID, bookingstatus.SaleStatuses()).Find(&confirmedBookings).Error; err != nil {
			return err
		}

		// Active Locks of OTHER users (or this user in different tabs)
		var activeReservations []models.EventReservation
		if err := tx.Preload("Tickets").Where(
			"event_id = ? AND ((status = 'PENDING' AND expires_at > ?) OR (status = 'PENDING_PAYMENT' AND payment_expires_at > ?))",
			req.EventID, time.Now(), time.Now(),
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
		layoutAvailableMap := make(map[string]int)
		hasLayoutAvailableMap := make(map[string]bool)
		ticketCategories := event.TicketCategories
		if event.IsLayoutBased && event.LayoutJSON != "" {
			var layout struct {
				Elements []struct {
					Type        string  `json:"type"`
					SectionType string  `json:"sectionType"`
					Name        string  `json:"name"`
					Price       float64 `json:"price"`
					Capacity    int     `json:"capacity"`
					Available   *int    `json:"available"`
				} `json:"elements"`
			}
			if err := json.Unmarshal([]byte(event.LayoutJSON), &layout); err == nil {
				var extractedCategories []models.TicketCategory
				for _, el := range layout.Elements {
					if el.Type == "section" && el.SectionType == "class" {
						name := el.Name
						if name == "" {
							name = "Unnamed Section"
						}
						extractedCategories = append(extractedCategories, models.TicketCategory{
							Name:     name,
							Price:    el.Price,
							Capacity: el.Capacity,
						})
						if el.Available != nil {
							layoutAvailableMap[name] = *el.Available
							hasLayoutAvailableMap[name] = true
						}
					}
				}
				if len(extractedCategories) > 0 {
					ticketCategories = extractedCategories
				}
			}
		}

		requestedQty := make(map[string]int, len(req.Tickets))
		for _, reqTicket := range req.Tickets {
			if reqTicket.Quantity <= 0 {
				return fmt.Errorf("invalid ticket quantity for %s", reqTicket.Category)
			}
			requestedQty[reqTicket.Category] += reqTicket.Quantity
		}
		for category, quantity := range requestedQty {

			var categoryCapacity int
			foundCategory := false

			for _, tc := range ticketCategories {
				if tc.Name == category {
					categoryCapacity = tc.Capacity
					foundCategory = true
					break
				}
			}

			if !foundCategory {
				return fmt.Errorf("invalid ticket category: %s", category)
			}

			totalLimit := categoryCapacity
			if hasLayoutAvailableMap[category] {
				totalLimit = layoutAvailableMap[category]
			} else if categoryCapacity <= 0 {
				// Capacity <= 0 with no explicit available limit is treated as unlimited
				continue
			}

			currentReserved := bookedQty[category]
			if currentReserved+quantity > totalLimit {
				available := totalLimit - currentReserved
				if available < 0 {
					available = 0
				}
				return fmt.Errorf("Only %d tickets available for %s category (currently locked/booked by others)", available, category)
			}
		}

		// 6. Create the Reservation
		expiresTime := time.Now().Add(10 * time.Minute)
		if hasPrevious && originalExpiresAt.After(time.Now()) {
			// Only inherit the original expiry if it is still in the future.
			// If the previous reservation already expired while the user was editing,
			// grant a fresh 10-minute window so the new reservation is not DOA.
			expiresTime = originalExpiresAt
		}

		reservation = models.EventReservation{
			ID:        uuid.New().String(),
			EventID:   req.EventID,
			UserID:    req.UserID,
			CreatedAt: time.Now(),
			ExpiresAt: expiresTime,
			Status:    "PENDING",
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

	// ✅ CACHE INVALIDATION
	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("event")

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

	authUserID, _ := c.Locals("userId").(string)
	if authUserID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}

	if config.DB == nil {
		return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"error": "database unavailable"})
	}

	txErr := config.DB.Transaction(func(tx *gorm.DB) error {
		// OWNERSHIP CHECK FIRST: verify the reservation belongs to this user and is not
		// already linked to a booking before we delete anything.
		var res models.EventReservation
		if err := tx.Where(
			"id = ? AND user_id = ? AND (booking_id IS NULL OR booking_id = '')",
			req.ReservationID, authUserID,
		).First(&res).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				// Nothing to unlock (already confirmed, or belongs to another user) — treat as success
				return nil
			}
			return err
		}
		// Delete child tickets first (FK), then the parent row.
		if err := tx.Where("reservation_id = ?", res.ID).Delete(&models.ReservationTicket{}).Error; err != nil {
			return err
		}
		return tx.Delete(&res).Error
	})
	if txErr != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "failed to delete reservation"})
	}

	// ✅ CACHE INVALIDATION
	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("event")

	return c.JSON(fiber.Map{"success": true})
}

// Lock reservation to active PENDING_PAYMENT phase with a 5-minute checkout grace period
func StartPaymentProcess(c *fiber.Ctx) error {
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

	authUserID, _ := c.Locals("userId").(string)
	if authUserID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}

	var res models.EventReservation
	if err := config.DB.Where("id = ? AND user_id = ?", req.ReservationID, authUserID).First(&res).Error; err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"error": "reservation not found"})
	}

	// 1. If already in PENDING_PAYMENT and still valid, return success idempotently
	if res.Status == "PENDING_PAYMENT" {
		if res.PaymentExpiresAt != nil && res.PaymentExpiresAt.After(time.Now()) {
			return c.JSON(fiber.Map{
				"success":            true,
				"status":             "PENDING_PAYMENT",
				"payment_expires_at": *res.PaymentExpiresAt,
			})
		}
		// Payment window expired
		config.DB.Model(&models.EventReservation{}).Where("id = ?", res.ID).Update("status", "EXPIRED")
		return c.Status(fiber.StatusGone).JSON(fiber.Map{"error": "Your payment reservation window has expired. Please select tickets again."})
	}

	// 2. Verify standard reservation hasn't expired yet
	if res.Status == "EXPIRED" || (res.Status == "PENDING" && res.ExpiresAt.Before(time.Now())) {
		config.DB.Model(&models.EventReservation{}).Where("id = ? AND status = 'PENDING'", res.ID).Update("status", "EXPIRED")
		return c.Status(fiber.StatusGone).JSON(fiber.Map{"error": "Your reservation has expired. Please select tickets again."})
	}

	// Verify underlying event is still active and sales are open
	var ev models.Event
	if err := config.DB.Where("id = ?", res.EventID).First(&ev).Error; err != nil || ev.Status != "approved" || ev.IsCanceled {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "This event is no longer available for booking."})
	}
	if ev.IsSalesPaused {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Ticket sales are currently paused for this event."})
	}
	if ev.TicketCloseDate != nil && time.Now().After(*ev.TicketCloseDate) {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Ticket bookings have closed for this event."})
	}

	if config.DB == nil {
		return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"error": "database unavailable"})
	}

	// 3. Transition to PENDING_PAYMENT conditionally
	paymentExpiresAt := time.Now().Add(5 * time.Minute)
	now := time.Now()

	updateRes := config.DB.Model(&models.EventReservation{}).
		Where("id = ? AND user_id = ? AND status = 'PENDING' AND expires_at > ?", req.ReservationID, authUserID, now).
		Updates(map[string]interface{}{
			"status":             "PENDING_PAYMENT",
			"payment_started_at": &now,
			"payment_expires_at": &paymentExpiresAt,
		})

	if updateRes.Error != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "failed to lock payment state"})
	}
	if updateRes.RowsAffected == 0 {
		return c.Status(fiber.StatusGone).JSON(fiber.Map{"error": "Your reservation is no longer active or payment has already started."})
	}

	// ✅ CACHE INVALIDATION
	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("event")

	return c.JSON(fiber.Map{
		"success":            true,
		"status":             "PENDING_PAYMENT",
		"payment_expires_at": paymentExpiresAt,
	})
}

// Handle failed checkout / revert state back to standard PENDING
func FailPaymentProcess(c *fiber.Ctx) error {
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

	authUserID, _ := c.Locals("userId").(string)
	if authUserID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}

	if config.DB == nil {
		return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"error": "database unavailable"})
	}

	// ✅ CACHE INVALIDATION
	defer func() {
		cm := cache.NewCacheManager()
		cm.InvalidateEntityType("event")
	}()

	var finalStatus string
	txErr := config.DB.Transaction(func(tx *gorm.DB) error {
		var res models.EventReservation
		if err := tx.Where("id = ? AND user_id = ? AND status = 'PENDING_PAYMENT'", req.ReservationID, authUserID).First(&res).Error; err != nil {
			return errors.New("active payment reservation not found")
		}

		if res.ExpiresAt.After(time.Now()) {
			// Revert back to standard PENDING and clear booking_id so user can resume standard checkout
			up := tx.Model(&models.EventReservation{}).
				Where("id = ? AND user_id = ? AND status = 'PENDING_PAYMENT'", res.ID, authUserID).
				Updates(map[string]interface{}{
					"status":             "PENDING",
					"booking_id":         "",
					"payment_started_at": nil,
					"payment_expires_at": nil,
				})
			if up.Error != nil {
				return up.Error
			}
			if up.RowsAffected == 0 {
				return errors.New("reservation state conflict")
			}
			finalStatus = "PENDING"
			return nil
		} else {
			// Standard reservation expired — clean up tickets and reservation row
			if err := tx.Where("reservation_id = ?", res.ID).Delete(&models.ReservationTicket{}).Error; err != nil {
				return err
			}
			if err := tx.Where("id = ? AND status = 'PENDING_PAYMENT'", res.ID).Delete(&models.EventReservation{}).Error; err != nil {
				return err
			}
			finalStatus = "EXPIRED"
			return nil
		}
	})

	if txErr != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": txErr.Error()})
	}

	return c.JSON(fiber.Map{"success": true, "status": finalStatus})
}

func VerifyReservation(c *fiber.Ctx) error {
	c.Set("Cache-Control", "no-store, max-age=0")

	var req struct {
		EventID       string `json:"event_id"`
		ReservationID string `json:"reservation_id"`
	}

	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "invalid request body"})
	}

	if req.EventID == "" || req.ReservationID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "event_id and reservation_id are required"})
	}

	authUserID, _ := c.Locals("userId").(string)
	if authUserID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}

	if config.DB == nil {
		return c.Status(fiber.StatusServiceUnavailable).JSON(fiber.Map{"error": "database unavailable"})
	}

	var res models.EventReservation
	err := config.DB.Where(
		"id = ? AND event_id = ? AND user_id = ?",
		req.ReservationID, req.EventID, authUserID,
	).Where(
		"((status = 'PENDING' AND expires_at > ?) OR (status = 'PENDING_PAYMENT' AND payment_expires_at > ?)) AND (booking_id IS NULL OR booking_id = '')",
		time.Now(), time.Now(),
	).First(&res).Error

	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return c.JSON(fiber.Map{"valid": false})
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "database error"})
	}

	return c.JSON(fiber.Map{"valid": true})
}
