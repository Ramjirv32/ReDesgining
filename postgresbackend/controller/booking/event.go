package bookingctrl

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	bookingsvc "ticpin-backend/services/booking"
	"ticpin-backend/services/bookingstatus"
	couponsvc "ticpin-backend/services/coupon"
	offersvc "ticpin-backend/services/offer"
	attendessvc "ticpin-backend/services/organizer/attendes"
	passsvc "ticpin-backend/services/pass"
	"ticpin-backend/services/payment"
	"time"

	"github.com/gofiber/fiber/v2"
	"gorm.io/gorm"
)

func CreateEventBooking(c *fiber.Ctx) error {
	// Check if database is connected
	if config.DB == nil {
		return c.Status(503).JSON(fiber.Map{"error": "database not connected"})
	}

	var req struct {
		UserEmail      string                 `json:"user_email"`
		UserName       string                 `json:"user_name"`
		UserPhone      string                 `json:"user_phone"`
		Nationality    string                 `json:"nationality"`
		State          string                 `json:"state"`
		EventID        string                 `json:"event_id"`
		EventName      string                 `json:"event_name"`
		Tickets        []models.BookingTicket `json:"tickets"`
		OrderAmount    float64                `json:"order_amount"`
		BookingFee     float64                `json:"booking_fee"`
		CouponCode     string                 `json:"coupon_code"`
		OfferID        string                 `json:"offer_id"`
		UserID         string                 `json:"user_id"`
		PaymentID      string                 `json:"payment_id"`
		OrderID        string                 `json:"order_id"`
		Status         string                 `json:"status"`
		PaymentGateway string                 `json:"payment_gateway"`
		UseTicpass     bool                   `json:"use_ticpass"`
		ReservationID  string                 `json:"reservation_id"`
		DonationAmount float64                `json:"donation_amount"`
	}

	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request: " + err.Error()})
	}

	authUserID, _ := c.Locals("userId").(string)
	if req.UserID == "" {
		req.UserID = authUserID
	}
	if authUserID == "" || req.UserID != authUserID {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": "forbidden: cannot create booking for another user"})
	}

	// Check for existing booking (by payment_id or order_id)
	var existing models.Booking
	if req.OrderID != "" || req.PaymentID != "" {
		err := config.DB.Where("payment_id = ? OR order_id = ?", req.PaymentID, req.OrderID).First(&existing).Error
		if err == nil {
			// BUG 3 Fix: Verify user ownership on idempotency path
			if existing.UserID != authUserID {
				return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": "forbidden: booking does not belong to user"})
			}

			// 1. If it exists and status is already booked, just return it (Idempotency)
			if existing.Status == "booked" || existing.Status == "confirmed" {
				return c.Status(200).JSON(fiber.Map{
					"message":         "booking already confirmed",
					"booking_id":      existing.BookingID,
					"id":              existing.ID,
					"grand_total":     existing.GrandTotal,
					"discount_amount": existing.DiscountAmount,
					"status":          existing.Status,
				})
			}

			// 2. If it exists as "pending" and we are now confirming it (status "booked" or empty)
			if existing.Status == "pending" && (req.Status == "booked" || req.Status == "") {
				// Verify payment before updating status
				if existing.GrandTotal > 0 {
					if req.PaymentGateway == "razorpay" {
						if req.PaymentID == "" {
							return c.Status(400).JSON(fiber.Map{"error": "payment_id is required"})
						}
						ok, err := payment.VerifyPaymentWithRazorpay(req.PaymentID)
						if err != nil || !ok {
							return c.Status(400).JSON(fiber.Map{"error": fmt.Sprintf("payment verification failed: %v", err)})
						}
						okAmount, err := payment.VerifyPaymentAmount(req.PaymentID, int64(math.Round(existing.GrandTotal*100)))
						if err != nil || !okAmount {
							return c.Status(400).JSON(fiber.Map{"error": fmt.Sprintf("payment amount verification failed: %v", err)})
						}
					} else if req.PaymentGateway == "cashfree" {
						// BUG 2 Fix: Enforce Cashfree server-side payment verification
						if req.OrderID == "" {
							return c.Status(400).JSON(fiber.Map{"error": "order_id is required"})
						}
						ok, err := payment.VerifyPaymentWithCashfree(req.OrderID)
						if err != nil || !ok {
							return c.Status(400).JSON(fiber.Map{"error": fmt.Sprintf("payment verification failed: %v", err)})
						}
						okAmount, err := payment.VerifyCashfreePaymentAmount(req.OrderID, existing.GrandTotal)
						if err != nil || !okAmount {
							return c.Status(400).JSON(fiber.Map{"error": fmt.Sprintf("payment amount verification failed: %v", err)})
						}
					}
				}

				now := time.Now()
				txErr := config.DB.Transaction(func(tx *gorm.DB) error {
					if err := tx.Model(&existing).Updates(map[string]interface{}{
						"status":         "booked",
						"payment_id":     req.PaymentID,
						"paid_at":        now,
						"payment_status": "booked",
					}).Error; err != nil {
						return err
					}

					eventId := existing.EventID
					userId := existing.UserID
					if req.ReservationID != "" {
						if err := tx.Model(&models.EventReservation{}).
							Where("id = ? AND event_id = ? AND user_id = ?", req.ReservationID, eventId, userId).
							Updates(map[string]interface{}{"booking_id": existing.ID, "status": "CONFIRMED"}).Error; err != nil {
							return err
						}
					} else {
						// Fallback: find any active pending reservation for this user and event and link it
						var reservation models.EventReservation
						if err := tx.Where(
							"event_id = ? AND user_id = ? AND (booking_id IS NULL OR booking_id = '') AND status IN ?",
							eventId, userId, []string{"PENDING", "PENDING_PAYMENT"},
						).Order("created_at desc").First(&reservation).Error; err == nil {
							tx.Model(&reservation).Updates(map[string]interface{}{"booking_id": existing.ID, "status": "CONFIRMED"})
						}
					}
					return nil
				})

				if txErr != nil {
					return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "failed to confirm booking: " + txErr.Error()})
				}

				// Send confirmation email in background
				go func(id string) {
					if err := bookingsvc.SendConfirmationEmail(id, "events"); err != nil {
						fmt.Printf("Failed to send events confirmation email (idempotency path): %v\n", err)
					}
				}(existing.ID)
				return c.Status(200).JSON(fiber.Map{
					"message":         "booking confirmed",
					"booking_id":      existing.BookingID,
					"id":              existing.ID,
					"grand_total":     existing.GrandTotal,
					"discount_amount": existing.DiscountAmount,
					"status":          "booked",
				})
			}

			// 3. If it is already pending and we're staging it again (e.g. retry)
			if existing.Status == "pending" && req.Status == "pending" {
				return c.Status(200).JSON(fiber.Map{
					"message":         "booking pending",
					"booking_id":      existing.BookingID,
					"id":              existing.ID,
					"grand_total":     existing.GrandTotal,
					"discount_amount": existing.DiscountAmount,
					"status":          existing.Status,
				})
			}

			// 4. If booking exists but user cancelled/failed payment, update status
			if existing.Status == "pending" && (req.Status == "cancelled" || req.Status == "failed") {
				config.DB.Model(&existing).Update("status", req.Status)
				return c.Status(200).JSON(fiber.Map{
					"message": "event booking cancelled",
					"status":  req.Status,
				})
			}
		}
	}

	// Invalidate event cache after successful booking (BUG 7 Fix: check bookingSuccess flag)
	var bookingSuccess bool
	defer func() {
		if recover() == nil && bookingSuccess {
			cm := cache.NewCacheManager()
			cm.InvalidateEntityType("event")
			fmt.Printf("[Cache] Invalidated all event caches after booking creation\n")
		}
	}()

	if req.UserEmail == "" {
		return c.Status(400).JSON(fiber.Map{"error": "user_email is required"})
	}
	if req.UserName == "" || len(req.UserName) < 3 {
		return c.Status(400).JSON(fiber.Map{"error": "name must be at least 3 characters"})
	}
	if req.EventID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "event_id is required"})
	}
	if len(req.Tickets) == 0 {
		return c.Status(400).JSON(fiber.Map{"error": "at least one ticket is required"})
	}

	var booking models.Booking
	var discountAmount float64
	var grandTotal float64
	var ticpassApplied bool

	// 1. Fetch event to verify prices (outside txn)
	var event models.Event
	if err := config.DB.Preload("TicketCategories").Where("id = ?", req.EventID).First(&event).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "event not found"})
	}
	if event.Status != "approved" {
		return c.Status(400).JSON(fiber.Map{"error": "booking is not allowed for unapproved events"})
	}

	// Reconstruct ticket categories from layout if layout-based
	ticketCategories := event.TicketCategories
	if event.IsLayoutBased && event.LayoutJSON != "" {
		var layout struct {
			Elements []struct {
				Type        string  `json:"type"`
				SectionType string  `json:"sectionType"`
				Name        string  `json:"name"`
				Price       float64 `json:"price"`
				Capacity    int     `json:"capacity"`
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
				}
			}
			if len(extractedCategories) > 0 {
				ticketCategories = extractedCategories
			}
		}
	}

	// Verify subtotal (OrderAmount) against database prices
	var expectedSubtotal float64
	for _, reqTicket := range req.Tickets {
		found := false
		for _, tc := range ticketCategories {
			if tc.Name == reqTicket.Category {
				expectedSubtotal += tc.Price * float64(reqTicket.Quantity)
				found = true
				break
			}
		}

		if !found {
			return c.Status(400).JSON(fiber.Map{"error": fmt.Sprintf("invalid ticket category: %s", reqTicket.Category)})
		}
	}

	// Compare with tolerance for floating point
	if req.OrderAmount < expectedSubtotal-1 || req.OrderAmount > expectedSubtotal+1 {
		return c.Status(400).JSON(fiber.Map{"error": "invalid order amount"})
	}

	// Verify booking fee (6% standard)
	expectedFee := float64(int(expectedSubtotal * 0.06))
	if req.BookingFee < expectedFee-1 || req.BookingFee > expectedFee+1 {
		req.BookingFee = expectedFee
	}

	var couponIDToIncrement string
	var couponMaxUses int
	var appliedCouponCode string
	if req.CouponCode != "" {
		result, err := couponsvc.Validate(req.CouponCode, "event", req.OrderAmount, req.UserID, req.UserEmail, req.EventID)
		if err == nil {
			discountAmount = result.DiscountAmount
			appliedCouponCode = result.Coupon.Code
			couponIDToIncrement = result.Coupon.ID
			couponMaxUses = result.Coupon.MaxUses
		}
	}

	var offerObjID string
	if req.OfferID != "" {
		offerResult, err := offersvc.ValidateOffer(req.OfferID, req.EventID, req.OrderAmount)
		if err == nil {
			offerObjID = offerResult.Offer.ID
			discountAmount += offerResult.DiscountAmount
		}
	}

	// Check if user wants to use Ticpass benefits
	if req.UseTicpass && req.UserID != "" {
		pass, err := passsvc.GetActiveByUserID(req.UserID)
		if err == nil && pass != nil && pass.Benefits.EventsDiscountActive {
			ticpassDiscount := req.OrderAmount * 0.10
			discountAmount += ticpassDiscount
			ticpassApplied = true
		}
	}

	// Cap total discount to order subtotal
	if discountAmount > req.OrderAmount {
		discountAmount = req.OrderAmount
	}

	// Bug #12 Fix: validate donation amount is non-negative
	if req.DonationAmount < 0 {
		return c.Status(400).JSON(fiber.Map{"error": "donation amount cannot be negative"})
	}

	grandTotal = (req.OrderAmount + req.BookingFee) - discountAmount + req.DonationAmount
	if grandTotal < 0 {
		grandTotal = 0
	}

	bookingStatus := req.Status
	if bookingStatus == "" {
		bookingStatus = "pending"
	}

	// SERVER-SIDE PAYMENT VERIFICATION (OUTSIDE ADVISORY LOCK TRANSACTION)
	if (bookingStatus == "booked" || bookingStatus == "confirmed") && grandTotal > 0 {
		if req.PaymentGateway == "razorpay" {
			if req.PaymentID == "" {
				return c.Status(400).JSON(fiber.Map{"error": "payment_id is required for booked status"})
			}
			ok, err := payment.VerifyPaymentWithRazorpay(req.PaymentID)
			if err != nil || !ok {
				return c.Status(400).JSON(fiber.Map{"error": fmt.Sprintf("payment verification failed: %v", err)})
			}
			okAmount, err := payment.VerifyPaymentAmount(req.PaymentID, int64(math.Round(grandTotal*100)))
			if err != nil || !okAmount {
				return c.Status(400).JSON(fiber.Map{"error": fmt.Sprintf("payment amount verification failed: %v", err)})
			}
		} else if req.PaymentGateway == "cashfree" {
			if req.OrderID == "" {
				return c.Status(400).JSON(fiber.Map{"error": "order_id is required for booked status"})
			}
			ok, err := payment.VerifyPaymentWithCashfree(req.OrderID)
			if err != nil || !ok {
				return c.Status(400).JSON(fiber.Map{"error": fmt.Sprintf("payment verification failed: %v", err)})
			}
			okAmount, err := payment.VerifyCashfreePaymentAmount(req.OrderID, grandTotal)
			if err != nil || !okAmount {
				return c.Status(400).JSON(fiber.Map{"error": fmt.Sprintf("payment amount verification failed: %v", err)})
			}
		}
	}

	// Add 30-second timeout to transaction to prevent indefinite hangs
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	txErr := config.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Acquire exclusive advisory lock for the event
		lockKeyStr := fmt.Sprintf("event_booking:%s", req.EventID)
		if err := tx.Exec("SELECT pg_advisory_xact_lock(hashtext(?))", lockKeyStr).Error; err != nil {
			return err
		}

		if req.ReservationID == "" {
			var activeRes models.EventReservation
			if err := tx.Where(
				"event_id = ? AND user_id = ? AND ((status = 'PENDING' AND expires_at > ?) OR (status = 'PENDING_PAYMENT' AND payment_expires_at > ?)) AND (booking_id IS NULL OR booking_id = '')",
				req.EventID, req.UserID, time.Now(), time.Now(),
			).Order("created_at desc").First(&activeRes).Error; err == nil {
				req.ReservationID = activeRes.ID
			} else {
				return errors.New("active reservation is required")
			}
		}

		// paymentAlreadyVerified is true when payment was confirmed above (before the transaction).
		// In that case we allow the reservation to have expired — the verified payment is the
		// authoritative proof that the user paid, so we must honour the booking even if the
		// slot-lock TTL ran out during the payment gateway round-trip (race condition: user
		// clicks Pay with ~10 s left, timer expires mid-payment).
		paymentAlreadyVerified := (bookingStatus == "booked" || bookingStatus == "confirmed") && grandTotal > 0

		var reservation models.EventReservation
		var resErr error
		if paymentAlreadyVerified {
			// Accept the reservation even if it has expired, as long as it is not yet linked
			// to another booking (booking_id IS NULL).
			resErr = tx.Preload("Tickets").Where(
				"id = ? AND event_id = ? AND user_id = ? AND status IN ? AND (booking_id IS NULL OR booking_id = '')",
				req.ReservationID,
				req.EventID,
				req.UserID,
				[]string{"PENDING", "PENDING_PAYMENT"},
			).First(&reservation).Error
		} else {
			// Strict check: reservation must still be within its lock window.
			resErr = tx.Preload("Tickets").Where(
				"id = ? AND event_id = ? AND user_id = ? AND ((status = 'PENDING' AND expires_at > ?) OR (status = 'PENDING_PAYMENT' AND payment_expires_at > ?)) AND (booking_id IS NULL OR booking_id = '')",
				req.ReservationID,
				req.EventID,
				req.UserID,
				time.Now(),
				time.Now(),
			).First(&reservation).Error
		}
		if resErr != nil {
			if errors.Is(resErr, gorm.ErrRecordNotFound) {
				if paymentAlreadyVerified {
					return errors.New("reservation not found or already used — payment received, please contact support")
				}
				return errors.New("reservation expired or not found")
			}
			return resErr
		}

		reservedTickets := make(map[string]int)
		for _, ticket := range reservation.Tickets {
			reservedTickets[ticket.Category] += ticket.Quantity
		}
		requestedTickets := make(map[string]int)
		for _, ticket := range req.Tickets {
			if ticket.Quantity <= 0 {
				return fmt.Errorf("invalid ticket quantity for %s", ticket.Category)
			}
			requestedTickets[ticket.Category] += ticket.Quantity
		}
		if len(reservedTickets) != len(requestedTickets) {
			return errors.New("booking tickets do not match active reservation")
		}
		for category, reservedQty := range reservedTickets {
			if requestedTickets[category] != reservedQty {
				return errors.New("booking tickets do not match active reservation")
			}
		}

		// Calculate current total tickets booked for this event inside transaction via direct group query
		type CategorySum struct {
			Category string
			Total    int
		}
		var sums []CategorySum
		err := tx.Model(&models.BookingTicket{}).
			Select("category, sum(quantity) as total").
			Group("category").
			Where("booking_id IN (SELECT id FROM bookings WHERE event_id = ? AND status IN ?)", req.EventID, bookingstatus.SaleStatuses()).
			Scan(&sums).Error
		if err != nil {
			return errors.New("failed to check availability")
		}

		categoryBookings := make(map[string]int)
		for _, s := range sums {
			categoryBookings[s.Category] = s.Total
		}

		// Check capacity for each ticket category being booked
		for _, requestedTicket := range req.Tickets {
			var categoryCapacity int
			var currentBooked int

			// Find capacity for this ticket category
			for _, tc := range ticketCategories {
				if tc.Name == requestedTicket.Category {
					categoryCapacity = tc.Capacity
					break
				}
			}

			currentBooked = categoryBookings[requestedTicket.Category]

			if categoryCapacity <= 0 {
				continue
			}

			if currentBooked+requestedTicket.Quantity > categoryCapacity {
				return fmt.Errorf("Only %d tickets available for %s category",
					categoryCapacity-currentBooked, requestedTicket.Category)
			}
		}

		booking = models.Booking{
			UserEmail:      req.UserEmail,
			UserName:       req.UserName,
			UserPhone:      req.UserPhone,
			UserID:         req.UserID,
			Nationality:    req.Nationality,
			State:          req.State,
			EventID:        req.EventID,
			EventName:      req.EventName,
			Tickets:        req.Tickets,
			OrderAmount:    req.OrderAmount,
			BookingFee:     req.BookingFee,
			DiscountAmount: discountAmount,
			CouponCode:     appliedCouponCode,
			OfferID:        offerObjID,
			OrderID:        req.OrderID,
			GrandTotal:     grandTotal,
			PaymentID:      req.PaymentID,
			PaymentGateway: req.PaymentGateway,
			Status:         bookingStatus,
			BookedAt:       time.Now(),
			TicpassApplied: ticpassApplied,
			DonationAmount: req.DonationAmount,
		}

		if err := bookingsvc.CreateTx(tx, &booking); err != nil {
			return err
		}

		if err := tx.Model(&models.EventReservation{}).Where("id = ? AND event_id = ? AND user_id = ?", req.ReservationID, req.EventID, req.UserID).Updates(map[string]interface{}{"booking_id": booking.ID, "status": "CONFIRMED"}).Error; err != nil {
			return err
		}

		if couponIDToIncrement != "" {
			if err := couponsvc.IncrementUsageTx(tx, couponIDToIncrement, couponMaxUses, req.UserID, req.UserEmail, booking.ID, grandTotal); err != nil {
				return err
			}
		}

		return nil
	})

	if txErr != nil {
		return c.Status(400).JSON(fiber.Map{"error": txErr.Error()})
	}

	// Check for timeout
	if ctx.Err() == context.DeadlineExceeded {
		return c.Status(504).JSON(fiber.Map{"error": "booking creation timeout - please try again"})
	}

	bookingSuccess = true
	attendessvc.InvalidateOrganizerEventCaches(booking.OrganizerID, booking.EventID)

	// Send confirmation email
	if booking.Status == "booked" || booking.Status == "confirmed" {
		go func(id string) {
			if err := bookingsvc.SendConfirmationEmail(id, "events"); err != nil {
				fmt.Printf("❌ Failed to send events confirmation email (new booking): %v\n", err)
			}
		}(booking.ID)
	}

	message := "booking confirmed"
	if booking.Status == "pending" {
		message = "booking staged - awaiting payment"
	}

	return c.Status(201).JSON(fiber.Map{
		"message":         message,
		"booking_id":      booking.BookingID,
		"id":              booking.ID,
		"grand_total":     grandTotal,
		"discount_amount": discountAmount,
		"status":          booking.Status,
		"ticpass_applied": ticpassApplied,
	})
}

func GetEventAvailability(c *fiber.Ctx) error {
	eventID := c.Params("id")
	availability, err := bookingsvc.GetAvailability(eventID)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": err.Error()})
	}
	return c.JSON(fiber.Map{"booked": availability})
}
