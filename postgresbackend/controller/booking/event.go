package bookingctrl

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strings"
	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	bookingsvc "ticpin-backend/services/booking"
	"ticpin-backend/services/bookingstatus"
	couponsvc "ticpin-backend/services/coupon"
	attendessvc "ticpin-backend/services/organizer/attendes"
	"ticpin-backend/services/payment"
	"ticpin-backend/services/pricing"
	"time"

	"github.com/gofiber/fiber/v2"
	"gorm.io/gorm"
)

func GetEventQuote(c *fiber.Ctx) error {
	if config.DB == nil {
		return c.Status(503).JSON(fiber.Map{"error": "database not connected"})
	}

	var req struct {
		EventID        string                 `json:"event_id"`
		ReservationID  string                 `json:"reservation_id"`
		Tickets        []models.BookingTicket `json:"tickets"`
		CouponCode     string                 `json:"coupon_code"`
		OfferID        string                 `json:"offer_id"`
		UseTicpass     bool                   `json:"use_ticpass"`
		DonationAmount float64                `json:"donation_amount"`
		BillingState   string                 `json:"billing_state"`
	}

	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request payload"})
	}

	authUserID, _ := c.Locals("userId").(string)
	userEmail, _ := c.Locals("userEmail").(string)

	res, err := pricing.CalculateEventPricing(pricing.EventPricingParams{
		UserID:         authUserID,
		UserEmail:      userEmail,
		EventID:        req.EventID,
		ReservationID:  req.ReservationID,
		Tickets:        req.Tickets,
		CouponCode:     req.CouponCode,
		OfferID:        req.OfferID,
		UseTicpass:     req.UseTicpass,
		DonationAmount: req.DonationAmount,
		BillingState:   req.BillingState,
	})
	if err != nil {
		if strings.HasPrefix(err.Error(), "offer_invalid") {
			return c.Status(409).JSON(fiber.Map{"error": "offer_invalid", "message": err.Error()})
		}
		return c.Status(400).JSON(fiber.Map{"error": err.Error()})
	}

	return c.JSON(res)
}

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
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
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
			// Verify user ownership on idempotency path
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
				var ev models.Event
				if err := config.DB.Where("id = ?", existing.EventID).First(&ev).Error; err != nil {
					return c.Status(404).JSON(fiber.Map{"error": "event not found"})
				}
				if ev.Status != "approved" || ev.IsCanceled {
					return c.Status(400).JSON(fiber.Map{"error": "event is no longer available for booking"})
				}
				if ev.IsSalesPaused {
					return c.Status(400).JSON(fiber.Map{"error": "event ticket sales are currently paused"})
				}

				// Require verified payment for confirmation
				if existing.GrandTotal > 0 {
					if req.PaymentGateway != "razorpay" && req.PaymentGateway != "cashfree" {
						return c.Status(400).JSON(fiber.Map{"error": "payment_gateway must be razorpay or cashfree"})
					}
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
				} else if req.Status == "" {
					// Empty status only accepted if verification succeeded or grandTotal == 0
					req.Status = "booked"
				}

				now := time.Now()
				txErr := config.DB.Transaction(func(tx *gorm.DB) error {
					res := tx.Model(&models.Booking{}).
						Where("id = ? AND status = 'pending'", existing.ID).
						Updates(map[string]interface{}{
							"status":         "booked",
							"payment_id":     req.PaymentID,
							"paid_at":        now,
							"payment_status": "booked",
						})
					if res.Error != nil {
						return res.Error
					}
					if res.RowsAffected == 0 {
						return errors.New("booking is no longer in pending status")
					}

					eventId := existing.EventID
					userId := existing.UserID
					if req.ReservationID != "" {
						resUp := tx.Model(&models.EventReservation{}).
							Where("id = ? AND event_id = ? AND user_id = ? AND status IN ('PENDING', 'PENDING_PAYMENT')", req.ReservationID, eventId, userId).
							Updates(map[string]interface{}{"booking_id": existing.ID, "status": "CONFIRMED"})
						if resUp.Error != nil {
							return resUp.Error
						}
					}
					// Also confirm any pending reservation linked to this event/user/booking
					var reservation models.EventReservation
					if err := tx.Where(
						"event_id = ? AND user_id = ? AND (booking_id IS NULL OR booking_id = '' OR booking_id = ?) AND status IN ?",
						eventId, userId, existing.ID, []string{"PENDING", "PENDING_PAYMENT"},
					).Order("created_at desc").First(&reservation).Error; err == nil {
						tx.Model(&reservation).Updates(map[string]interface{}{"booking_id": existing.ID, "status": "CONFIRMED"})
					}

					// Increment coupon usage now that booking is confirmed
					if existing.CouponCode != "" {
						var dbCoupon models.Coupon
						if err := tx.Where("code = ?", existing.CouponCode).First(&dbCoupon).Error; err == nil {
							_ = couponsvc.IncrementUsageTx(tx, dbCoupon.ID, dbCoupon.MaxUses, existing.UserID, existing.UserEmail, existing.ID, existing.GrandTotal)
						}
					}
					return nil
				})

				if txErr != nil {
					return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "failed to confirm booking: " + txErr.Error()})
				}

				cm := cache.NewCacheManager()
				cm.InvalidateEntityType("event")
				attendessvc.InvalidateOrganizerEventCaches(existing.OrganizerID, existing.EventID)

				// Send confirmation email in background
				go func(id string) {
					bookingsvc.SendConfirmationEmailWithRetry(id, "events")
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
				res := config.DB.Model(&models.Booking{}).
					Where("id = ? AND status = 'pending'", existing.ID).
					Update("status", req.Status)
				if res.Error != nil {
					return c.Status(500).JSON(fiber.Map{"error": "failed to update booking status"})
				}
				return c.Status(200).JSON(fiber.Map{
					"message": "event booking " + req.Status,
					"status":  req.Status,
				})
			}
		}
	}

	// Invalidate event cache after successful booking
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

	bookingStatus := req.Status
	if bookingStatus == "" {
		bookingStatus = "pending"
	}

	// 1. Authoritatively calculate pricing pre-flight
	allowExpiredForPayment := (bookingStatus == "booked" || bookingStatus == "confirmed")
	pricingParams := pricing.EventPricingParams{
		UserID:         authUserID,
		UserEmail:      req.UserEmail,
		EventID:        req.EventID,
		ReservationID:  req.ReservationID,
		CouponCode:     req.CouponCode,
		OfferID:        req.OfferID,
		UseTicpass:     req.UseTicpass,
		DonationAmount: req.DonationAmount,
		BillingState:   req.State,
	}

	prePricing, err := pricing.CalculateEventPricingTx(config.DB, pricingParams, allowExpiredForPayment)
	if err != nil {
		if strings.HasPrefix(err.Error(), "offer_invalid") {
			return c.Status(409).JSON(fiber.Map{"error": "offer_invalid", "message": err.Error()})
		}
		return c.Status(400).JSON(fiber.Map{"error": err.Error()})
	}

	// SERVER-SIDE PAYMENT VERIFICATION (OUTSIDE ADVISORY LOCK TRANSACTION)
	paymentVerified := false
	if (bookingStatus == "booked" || bookingStatus == "confirmed") && prePricing.GrandTotal > 0 {
		if req.PaymentGateway != "razorpay" && req.PaymentGateway != "cashfree" {
			return c.Status(400).JSON(fiber.Map{"error": "payment_gateway must be razorpay or cashfree"})
		}
		if req.PaymentGateway == "razorpay" {
			if req.PaymentID == "" {
				return c.Status(400).JSON(fiber.Map{"error": "payment_id is required for booked status"})
			}
			ok, err := payment.VerifyPaymentWithRazorpay(req.PaymentID)
			if err != nil || !ok {
				return c.Status(400).JSON(fiber.Map{"error": fmt.Sprintf("payment verification failed: %v", err)})
			}
			okAmount, err := payment.VerifyPaymentAmount(req.PaymentID, int64(math.Round(prePricing.GrandTotal*100)))
			if err != nil || !okAmount {
				return c.Status(400).JSON(fiber.Map{"error": fmt.Sprintf("payment amount verification failed: %v", err)})
			}
			paymentVerified = true
		} else if req.PaymentGateway == "cashfree" {
			if req.OrderID == "" {
				return c.Status(400).JSON(fiber.Map{"error": "order_id is required for booked status"})
			}
			ok, err := payment.VerifyPaymentWithCashfree(req.OrderID)
			if err != nil || !ok {
				return c.Status(400).JSON(fiber.Map{"error": fmt.Sprintf("payment verification failed: %v", err)})
			}
			okAmount, err := payment.VerifyCashfreePaymentAmount(req.OrderID, prePricing.GrandTotal)
			if err != nil || !okAmount {
				return c.Status(400).JSON(fiber.Map{"error": fmt.Sprintf("payment amount verification failed: %v", err)})
			}
			paymentVerified = true
		}
	} else if (bookingStatus == "booked" || bookingStatus == "confirmed") && prePricing.GrandTotal == 0 {
		paymentVerified = true
	}

	// Add 30-second timeout to transaction to prevent indefinite hangs
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	var booking models.Booking

	txErr := config.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Acquire exclusive advisory lock for the event
		lockKeyStr := fmt.Sprintf("event_booking:%s", req.EventID)
		if err := tx.Exec("SELECT pg_advisory_xact_lock(hashtext(?))", lockKeyStr).Error; err != nil {
			return err
		}

		// Re-run authoritative pricing calculation inside transaction
		pricingRes, err := pricing.CalculateEventPricingTx(tx, pricingParams, paymentVerified)
		if err != nil {
			return err
		}

		reservation := pricingRes.Reservation
		if reservation == nil {
			return errors.New("active reservation required")
		}

		// Check capacity for each ticket category inside transaction
		type CategorySum struct {
			Category string
			Total    int
		}
		var sums []CategorySum
		err = tx.Model(&models.BookingTicket{}).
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

		for _, requestedTicket := range pricingRes.Tickets {
			var categoryCapacity int
			for _, tc := range pricingRes.Event.TicketCategories {
				if tc.Name == requestedTicket.Category {
					categoryCapacity = tc.Capacity
					break
				}
			}

			currentBooked := categoryBookings[requestedTicket.Category]
			if categoryCapacity > 0 && currentBooked+requestedTicket.Quantity > categoryCapacity {
				return fmt.Errorf("Only %d tickets available for %s category",
					categoryCapacity-currentBooked, requestedTicket.Category)
			}
		}

		var offerID, offerTitle, offerType string
		var offerVal, offerDisc float64
		if pricingRes.AutomaticOffer != nil {
			offerID = pricingRes.AutomaticOffer.ID
			offerTitle = pricingRes.AutomaticOffer.Title
			offerType = pricingRes.AutomaticOffer.DiscountType
			offerVal = pricingRes.AutomaticOffer.DiscountValue
			offerDisc = pricingRes.AutomaticOffer.DiscountAmount
		}

		var couponCode string
		var couponDisc float64
		if pricingRes.Coupon != nil {
			couponCode = pricingRes.Coupon.Code
			couponDisc = pricingRes.Coupon.DiscountAmount
		}

		booking = models.Booking{
			UserEmail:             req.UserEmail,
			UserName:              req.UserName,
			UserPhone:             req.UserPhone,
			UserID:                req.UserID,
			Nationality:           req.Nationality,
			State:                 req.State,
			EventID:               req.EventID,
			OrganizerID:           pricingRes.OrganizerID,
			EventName:             pricingRes.Event.Name,
			Tickets:               pricingRes.Tickets,
			OrderAmount:           pricingRes.TicketSubtotal,
			TicketPrice:           pricingRes.TicketSubtotal,
			BookingFee:            pricingRes.BookingFee,
			PlatformFee:           pricingRes.PlatformFeeBeforeGST,
			TotalGST:              pricingRes.TotalGST,
			CGST:                  pricingRes.CGST,
			SGST:                  pricingRes.SGST,
			IGST:                  pricingRes.IGST,
			TotalPayable:          pricingRes.GrandTotal,
			OrganizerState:        pricingRes.OrganizerState,
			DiscountAmount:        pricingRes.TotalDiscount,
			OfferDiscountAmount:   offerDisc,
			CouponDiscountAmount:  couponDisc,
			TicpassDiscountAmount: pricingRes.TicpassDiscountAmount,
			OfferID:               offerID,
			OfferTitle:            offerTitle,
			OfferDiscountType:     offerType,
			OfferDiscountValue:    offerVal,
			CouponCode:            couponCode,
			OrderID:               req.OrderID,
			GrandTotal:            pricingRes.GrandTotal,
			PaymentID:             req.PaymentID,
			PaymentGateway:        req.PaymentGateway,
			Status:                bookingStatus,
			BookedAt:              time.Now(),
			TicpassApplied:        pricingRes.TicpassApplied,
			DonationAmount:        pricingRes.DonationAmount,
		}

		if err := bookingsvc.CreateTx(tx, &booking); err != nil {
			return err
		}

		// Link reservation: mark CONFIRMED on booked/confirmed; keep active on pending
		resTargetStatus := "CONFIRMED"
		if bookingStatus == "pending" {
			resTargetStatus = reservation.Status // retain PENDING / PENDING_PAYMENT
		}
		resUp := tx.Model(&models.EventReservation{}).
			Where("id = ? AND event_id = ? AND user_id = ?", reservation.ID, req.EventID, req.UserID).
			Updates(map[string]interface{}{"booking_id": booking.ID, "status": resTargetStatus})
		if resUp.Error != nil {
			return resUp.Error
		}
		if resUp.RowsAffected == 0 {
			return errors.New("failed to link reservation to booking")
		}

		if (bookingStatus == "booked" || bookingStatus == "confirmed") && couponCode != "" {
			var dbCoupon models.Coupon
			if err := tx.Where("code = ?", couponCode).First(&dbCoupon).Error; err == nil {
				if err := couponsvc.IncrementUsageTx(tx, dbCoupon.ID, dbCoupon.MaxUses, req.UserID, req.UserEmail, booking.ID, pricingRes.GrandTotal); err != nil {
					return err
				}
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
	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("event")
	attendessvc.InvalidateOrganizerEventCaches(booking.OrganizerID, booking.EventID)

	// Send confirmation email
	if booking.Status == "booked" || booking.Status == "confirmed" {
		go func(id string) {
			bookingsvc.SendConfirmationEmailWithRetry(id, "events")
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
		"grand_total":     booking.GrandTotal,
		"discount_amount": booking.DiscountAmount,
		"status":          booking.Status,
		"ticpass_applied": booking.TicpassApplied,
	})
}

func GetEventAvailability(c *fiber.Ctx) error {
	eventID := c.Params("id")
	availability, err := bookingsvc.GetAvailability(eventID)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Failed to fetch event availability"})
	}
	return c.JSON(fiber.Map{"booked": availability})
}

