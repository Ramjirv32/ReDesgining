package bookingctrl

import (
	"fmt"
	"net/url"
	"strings"
	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	bookingsvc "ticpin-backend/services/booking"
	couponsvc "ticpin-backend/services/coupon"
	offersvc "ticpin-backend/services/offer"
	passsvc "ticpin-backend/services/pass"
	playservice "ticpin-backend/services/play"
	"ticpin-backend/services/payment"
	"ticpin-backend/utils"
	"time"
    "math"
	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
)

func parseScheduleTimeMins(value string, period string) (int, error) {
	v := strings.TrimSpace(value)
	if v == "" {
		return 0, fmt.Errorf("empty time")
	}
	if period != "" {
		t, err := time.Parse("03:04 PM", fmt.Sprintf("%s %s", v, strings.ToUpper(strings.TrimSpace(period))))
		if err == nil {
			return t.Hour()*60 + t.Minute(), nil
		}
	}
	t, err := time.Parse("15:04", v)
	if err == nil {
		return t.Hour()*60 + t.Minute(), nil
	}
	t, err = time.Parse("03:04 PM", v)
	if err != nil {
		return 0, err
	}
	return t.Hour()*60 + t.Minute(), nil
}

func slotStartMins(slot string) (int, error) {
	parts := strings.SplitN(slot, " - ", 2)
	if len(parts) != 2 {
		return 0, fmt.Errorf("invalid slot label")
	}
	return parseScheduleTimeMins(parts[0], "")
}

func resolveHourlyPriceForSlot(play *models.Play, date string, slot string) float64 {
	dateObj, err := time.Parse("2006-01-02", date)
	if err != nil {
		return 0
	}
	dayName := dateObj.Weekday().String()
	isWeekend := dateObj.Weekday() == time.Saturday || dateObj.Weekday() == time.Sunday
	slotStart, err := slotStartMins(slot)
	if err != nil {
		return 0
	}

	if play.PricingFormat == "custom" {
		for _, ca := range play.CustomAvailabilities {
			matchesDay := strings.EqualFold(ca.Day, dayName)
			matchesDate := strings.TrimSpace(ca.Date) != "" && strings.TrimSpace(ca.Date) == date
			if !matchesDay && !matchesDate {
				continue
			}
			openMins, err1 := parseScheduleTimeMins(ca.OpeningTime, ca.OpeningPeriod)
			closeMins, err2 := parseScheduleTimeMins(ca.ClosingTime, ca.ClosingPeriod)
			if err1 == nil && err2 == nil && slotStart >= openMins && slotStart < closeMins && ca.Price > 0 {
				return ca.Price
			}
		}
	}

	if play.PricingFormat == "fixed" {
		for _, p := range play.PricingPlans {
			openMins, err1 := parseScheduleTimeMins(p.StartTime, "")
			closeMins, err2 := parseScheduleTimeMins(p.EndTime, "")
			if err1 == nil && err2 == nil && slotStart >= openMins && slotStart < closeMins {
				if isWeekend && p.UseWeekendPricing && p.WeekendPrice > 0 {
					return p.WeekendPrice
				}
				if p.Price > 0 {
					return p.Price
				}
			}
		}
	}
	return 0
}

func CreatePlayBooking(c *fiber.Ctx) error {
	// Check if database is connected
	if config.DB == nil {
		return c.Status(503).JSON(fiber.Map{"error": "database not connected"})
	}

	var req struct {
		UserEmail      string                 `json:"user_email" validate:"required,email"`
		UserName       string                 `json:"user_name" validate:"required,min=3,max=50"`
		UserPhone      string                 `json:"user_phone"`
		Address        string                 `json:"address"`
		City           string                 `json:"city"`
		State          string                 `json:"state"`
		Pincode        string                 `json:"pincode"`
		Nationality    string                 `json:"nationality"`
		PlayID         string                 `json:"play_id" validate:"required"`
		VenueName      string                 `json:"venue_name" validate:"required,min=2,max=100"`
		Date           string                 `json:"date" validate:"required"`
		Slot           string                 `json:"slot" validate:"required"`
		Duration       int                    `json:"duration" validate:"min=1,max=16"`
		Tickets        []models.BookingTicket `json:"tickets" validate:"required,min=1,dive"`
		OrderAmount    float64                `json:"order_amount" validate:"required,min=0"`
		BookingFee     float64                `json:"booking_fee" validate:"min=0"`
		CouponCode     string                 `json:"coupon_code" validate:"omitempty,max=20"`
		OfferID        string                 `json:"offer_id" validate:"omitempty"`
		UserID         string                 `json:"user_id" validate:"omitempty"`
		OrderID        string                 `json:"order_id"`
		PaymentID      string                 `json:"payment_id" validate:"required"`
		PaymentGateway string                 `json:"payment_gateway" validate:"required"`
		Status         string                 `json:"status"`
		UseTicpass     bool                   `json:"use_ticpass"`
		LockKey        string                 `json:"lock_key" validate:"omitempty"`
	}

	if err := utils.ParseAndValidate(c, &req); err != nil {
		return err
	}

	fmt.Printf("DEBUG: CreatePlayBooking - PlayID: %s, User: %s, PaymentID: %s\n",
		req.PlayID, req.UserEmail, req.PaymentID)

	if req.PaymentID != "" || req.OrderID != "" {
		var existing models.PlayBooking
		err := config.DB.Where("payment_id = ? OR order_id = ?", req.PaymentID, req.OrderID).First(&existing).Error
		if err == nil {
			// Bug #3 Fix: verify user ownership on idempotency path
			authUserID, _ := c.Locals("userId").(string)
			if authUserID != "" && existing.UserID != "" && existing.UserID != authUserID {
				return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": "forbidden: booking does not belong to user"})
			}
			if existing.Status == "booked" {
				return c.Status(200).JSON(fiber.Map{
					"message":         "play booking already confirmed",
					"booking_id":      existing.BookingID,
					"id":              existing.ID,
					"grand_total":     existing.GrandTotal,
					"discount_amount": existing.DiscountAmount,
					"status":          existing.Status,
				})
			}

			// 2. If it exists as "pending" and we are now confirming it (status "booked" or empty)
			if existing.Status == "pending" && (req.Status == "booked" || req.Status == "") {
				// Check if Ticpass should be applied and decremented for this pending booking confirmation
				if req.UseTicpass && req.UserID != "" && !existing.TicpassApplied {
					pass, err := passsvc.GetActiveByUserID(req.UserID)
					if err == nil && pass != nil && pass.Benefits.TurfBookings.Remaining > 0 {
						// Decrement Ticpass for this pending booking confirmation
						_, err = passsvc.UseTurfBooking(pass.ID)
						if err != nil {
							fmt.Printf("ERROR: Failed to decrement Ticpass for pending booking confirmation: %v\n", err)
						} else {
							fmt.Printf("DEBUG: Used 1 Ticpass turf benefit for user %s on pending booking confirmation. Booking ID: %s\n", req.UserID, existing.BookingID)
							// Update the booking to reflect Ticpass usage
							now := time.Now()
							config.DB.Model(&existing).Updates(map[string]interface{}{
								"status":          "booked",
								"payment_id":      req.PaymentID,
								"booked_at":       &now,
								"ticpass_applied": true,
								"discount_amount": existing.OrderAmount,
								"grand_total":     0.0,
							})
							// Trigger confirmation email in background
							go func(id string) {
								if err := bookingsvc.SendConfirmationEmail(id, "play"); err != nil {
									fmt.Printf("❌ Failed to send play confirmation email (ticpass path): %v\n", err)
								}
							}(existing.ID)

							return c.Status(200).JSON(fiber.Map{
								"message":         "play booking confirmed with Ticpass",
								"booking_id":      existing.BookingID,
								"id":              existing.ID,
								"grand_total":     0.0,
								"discount_amount": existing.OrderAmount,
								"status":          "booked",
							})
						}
					}
				}

				// If not a Ticpass booking and grandTotal > 0, verify payment
				if existing.GrandTotal > 0 {
					if req.PaymentGateway == "razorpay" {
						if req.PaymentID == "" {
							return c.Status(400).JSON(fiber.Map{"error": "payment_id is required"})
						}
						ok, err := payment.VerifyPaymentWithRazorpay(req.PaymentID)
						if err != nil || !ok {
							return c.Status(400).JSON(fiber.Map{"error": fmt.Sprintf("payment verification failed: %v", err)})
						}
						okAmount, err := payment.VerifyPaymentAmount(req.PaymentID, int64(existing.GrandTotal*100))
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
				}

				now := time.Now()
				config.DB.Model(&existing).Updates(map[string]interface{}{
					"status":     "booked",
					"payment_id": req.PaymentID,
					"booked_at":  &now,
				})

				// Trigger confirmation email in background
				go func(id string) {
					if err := bookingsvc.SendConfirmationEmail(id, "play"); err != nil {
						fmt.Printf("❌ Failed to send play confirmation email: %v\n", err)
					}
				}(existing.ID)

				return c.Status(200).JSON(fiber.Map{
					"message":         "play booking confirmed",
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
					"message":         "play booking pending",
					"booking_id":      existing.BookingID,
					"id":              existing.ID,
					"grand_total":     existing.GrandTotal,
					"discount_amount": existing.DiscountAmount,
					"status":          existing.Status,
				})
			}

			// 4. If booking exists but user cancelled/failed payment, clean up locks
			if existing.Status == "pending" && (req.Status == "cancelled" || req.Status == "failed") {
				// Clean up slot locks for this cancelled booking
				config.DB.Where("play_id = ? AND date = ? AND slot = ? AND booking_id = ?",
					req.PlayID, existing.Date, existing.Slot, existing.ID).Delete(&models.SlotLock{})

				// Update booking status
				config.DB.Model(&existing).Update("status", req.Status)

				return c.Status(200).JSON(fiber.Map{
					"message": "play booking cancelled and slot released",
					"status":  req.Status,
				})
			}
		}
	}

	// Clean up expired locks (older than 15 minutes) to prevent stale locks
	fifteenMinutesAgo := time.Now().Add(-15 * time.Minute)
	config.DB.Where("created_at < ?", fifteenMinutesAgo).Delete(&models.SlotLock{})

	// Bug #4 Fix: removed unsafe orphaned lock cleanup that caused race conditions.
	// Expired locks are handled by the 15-minute TTL cleanup above.
	// Only delete locks for explicitly cancelled bookings (already handled in path above).

	if req.PlayID == "" || req.Date == "" || req.Slot == "" {
		return c.Status(400).JSON(fiber.Map{"error": "play_id, date and slot are required"})
	}
	if len(req.Tickets) == 0 {
		return c.Status(400).JSON(fiber.Map{"error": "at least one court/ticket is required"})
	}

	// 1. Fetch play area to verify prices
	play, err := playservice.GetByID(req.PlayID, true)
	if err != nil || play == nil {
		return c.Status(404).JSON(fiber.Map{"error": "play not found"})
	}
	if play.Status != "approved" {
		return c.Status(400).JSON(fiber.Map{"error": "booking is not allowed for unapproved play listings"})
	}

	// 2. Verify subtotal (OrderAmount) against database prices
	var expectedSubtotal float64
	effectiveSchedulePrice := resolveHourlyPriceForSlot(play, req.Date, req.Slot)
	for _, reqTicket := range req.Tickets {
		found := false
		for _, dbTicket := range play.Courts {
			if dbTicket.Name == reqTicket.Category {
				dur := req.Duration
				if dur <= 0 {
					dur = 1
				}
				pricePerHour := dbTicket.Price
				if effectiveSchedulePrice > 0 {
					pricePerHour = effectiveSchedulePrice
				}
				expectedSubtotal += pricePerHour * float64(reqTicket.Quantity) * (float64(dur) / 2.0)
				found = true
				break
			}
		}
		if !found {
			return c.Status(400).JSON(fiber.Map{"error": "invalid ticket category: " + reqTicket.Category})
		}
	}

	// Compare with tolerance for floating point
	if req.OrderAmount < expectedSubtotal-1 || req.OrderAmount > expectedSubtotal+1 {
		if !req.UseTicpass {
			fmt.Printf("SECURITY ALERT: Price mismatch for user %s. Expected: %f, Got: %f\n",
				req.UserEmail, expectedSubtotal, req.OrderAmount)
			return c.Status(400).JSON(fiber.Map{"error": "invalid order amount"})
		}
		req.OrderAmount = expectedSubtotal
	}

	// 3. Verify booking fee (13% standard)
	expectedFee := math.Round(expectedSubtotal * 0.13)
	if req.BookingFee < expectedFee-1 || req.BookingFee > expectedFee+1 {
		req.BookingFee = expectedFee
	}

	var discountAmount float64
	var appliedCouponCode string
	var couponIDToIncrement string
	var couponMaxUses int
	if req.CouponCode != "" {
		result, err := couponsvc.Validate(req.CouponCode, "play", req.OrderAmount, req.UserID, req.UserEmail, req.PlayID)
		if err == nil {
			discountAmount = result.DiscountAmount
			appliedCouponCode = result.Coupon.Code
			couponIDToIncrement = result.Coupon.ID
			couponMaxUses = result.Coupon.MaxUses
		}
	}

	var offerObjID string
	if req.OfferID != "" {
		offerResult, err := offersvc.ValidateOffer(req.OfferID, "play", req.PlayID, req.OrderAmount)
		if err == nil {
			offerObjID = offerResult.Offer.ID
			discountAmount += offerResult.DiscountAmount
		}
	}

	// Cap total discount to order subtotal
	if discountAmount > req.OrderAmount {
		discountAmount = req.OrderAmount
	}

	grandTotal := (req.OrderAmount + req.BookingFee) - discountAmount
	if grandTotal < 0 {
		grandTotal = 0
	}

	var ticpassApplied bool
	var ticpassToDecrement bool
	var passID string
	if req.UseTicpass && req.UserID != "" {
		pass, err := passsvc.GetActiveByUserID(req.UserID)
		if err == nil && pass != nil {
			if pass.Benefits.TurfBookings.Remaining > 0 {
				discountAmount = req.OrderAmount
				ticpassApplied = true
				ticpassToDecrement = true
				passID = pass.ID
				fmt.Printf("DEBUG: Ticpass will be applied for user %s if booking succeeds. Pass ID: %s\n", req.UserID, passID)
			} else {
				ticpassDiscount := req.OrderAmount * 0.10
				discountAmount += ticpassDiscount
				ticpassApplied = true
				fmt.Printf("DEBUG: Applied 10%% Ticpass discount: %.2f for user %s (no free bookings left)\n", ticpassDiscount, req.UserID)
			}
		}
	}

	grandTotal = (req.OrderAmount + req.BookingFee) - discountAmount
	if grandTotal < 0 {
		grandTotal = 0
	}

	duration := req.Duration
	if duration <= 0 {
		duration = 1
	}

	booking := &models.PlayBooking{
		UserEmail:      req.UserEmail,
		UserName:       req.UserName,
		UserPhone:      req.UserPhone,
		UserID:         req.UserID,
		Address:        req.Address,
		City:           req.City,
		State:          req.State,
		Pincode:        req.Pincode,
		Nationality:    req.Nationality,
		PlayID:         req.PlayID,
		VenueName:      req.VenueName,
		Date:           req.Date,
		Slot:           req.Slot,
		Duration:       duration,
		Tickets: func() []models.PlayBookingTicket {
			pTickets := make([]models.PlayBookingTicket, len(req.Tickets))
			for i, t := range req.Tickets {
				pTickets[i] = models.PlayBookingTicket{
					Category: t.Category,
					Price:    t.Price,
					Quantity: t.Quantity,
				}
			}
			return pTickets
		}(),
		OrderAmount:    req.OrderAmount,
		BookingFee:     req.BookingFee,
		DiscountAmount: discountAmount,
		CouponCode:     appliedCouponCode,
		OfferID:        offerObjID,
		GrandTotal:     grandTotal,
		OrderID:        req.OrderID,
		PaymentID:      req.PaymentID,
		PaymentGateway: req.PaymentGateway,
		Status:         req.Status,
		BookedAt:       time.Now(),
		TicpassApplied: ticpassApplied,
		LockKey:        req.LockKey,
	}
	if booking.Status == "" {
		booking.Status = "booked"
	}

	// Verify payment for new bookings if they are marked confirmed/booked immediately
	if (booking.Status == "booked" || booking.Status == "confirmed") && grandTotal > 0 {
		if req.PaymentGateway == "razorpay" {
			if req.PaymentID == "" {
				return c.Status(400).JSON(fiber.Map{"error": "payment_id is required"})
			}
			ok, err := payment.VerifyPaymentWithRazorpay(req.PaymentID)
			if err != nil || !ok {
				return c.Status(400).JSON(fiber.Map{"error": fmt.Sprintf("payment verification failed: %v", err)})
			}
			okAmount, err := payment.VerifyPaymentAmount(req.PaymentID, int64(grandTotal*100))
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
			okAmount, err := payment.VerifyCashfreePaymentAmount(req.OrderID, grandTotal)
			if err != nil || !okAmount {
				return c.Status(400).JSON(fiber.Map{"error": fmt.Sprintf("payment amount verification failed: %v", err)})
			}
		}
	}

	// Only decrement Ticpass turf benefit if the booking is immediately confirmed/booked
	ticpassDecremented := false
	if ticpassToDecrement && passID != "" && (booking.Status == "booked" || booking.Status == "confirmed") {
		_, err = passsvc.UseTurfBooking(passID)
		if err != nil {
			return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
		}
		ticpassDecremented = true
	}

	booking.ID = uuid.New().String()
	booking.BookingID = utils.HashObjectID(booking.ID)

	if err := bookingsvc.CreatePlay(booking); err != nil {
		if ticpassDecremented && passID != "" {
			fmt.Printf("INFO: Booking failed, attempting to restore Ticpass benefit for user %s\n", req.UserID)
			_, restoreErr := passsvc.RestoreTurfBooking(passID)
			if restoreErr != nil {
				fmt.Printf("ERROR: Failed to restore Ticpass benefit: %v\n", restoreErr)
			} else {
				fmt.Printf("DEBUG: Successfully restored Ticpass benefit for user %s\n", req.UserID)
			}
		}

		if req.PlayID != "" && req.Date != "" && req.Slot != "" {
			config.DB.Where("play_id = ? AND date = ? AND slot = ? AND booking_id = ?",
				req.PlayID, req.Date, req.Slot, booking.ID).Delete(&models.SlotLock{})
		}

		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	// ✅ CACHE INVALIDATION
	if req.UserID != "" {
		cache.GlobalCache.Delete("user:bookings:" + req.UserID)
		fmt.Printf("[Cache] Invalidated booking list for user %s\n", req.UserID)
	}

	cache.GlobalCache.Delete("play:slots:" + req.PlayID + ":" + req.Date)
	fmt.Printf("[Cache] Invalidated slot availability for play %s on %s\n", req.PlayID, req.Date)

	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("play")
	fmt.Printf("[Cache] Invalidated all play caches after booking creation\n")

	bookingID := booking.ID

	if couponIDToIncrement != "" {
		_ = couponsvc.IncrementUsage(couponIDToIncrement, couponMaxUses, req.UserID, req.UserEmail, bookingID, grandTotal)
	}

	if booking.Status == "booked" || booking.Status == "confirmed" {
		go func(id string) {
			if err := bookingsvc.SendConfirmationEmail(id, "play"); err != nil {
				fmt.Printf("❌ Failed to send play confirmation email (new booking): %v\n", err)
			}
		}(booking.ID)
	}

	message := "play booking confirmed"
	if booking.Status == "pending" {
		message = "play booking staged - awaiting payment"
	}

	return c.Status(201).JSON(fiber.Map{
		"message":         message,
		"booking_id":      booking.BookingID,
		"id":              booking.ID,
		"grand_total":     grandTotal,
		"discount_amount": discountAmount,
		"status":          booking.Status,
	})
}

func GetPlaySlotAvailability(c *fiber.Ctx) error {
	c.Set("Cache-Control", "no-store, max-age=0")

	if config.DB == nil {
		return c.Status(503).JSON(fiber.Map{"error": "database not connected"})
	}

	playID := c.Params("id")

	for {
		decoded, err := url.PathUnescape(playID)
		if err != nil || decoded == playID {
			break
		}
		playID = decoded
	}

	date := c.Query("date")
	if date == "" {
		return c.Status(400).JSON(fiber.Map{"error": "date query param is required (YYYY-MM-DD)"})
	}

	play, err := playservice.GetByID(playID, false)
	if err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "play not found"})
	}

	lockKey := c.Query("lock_key")

	slots, err := bookingsvc.GetPlayBookedSlots(play.ID, date, lockKey)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}
	return c.JSON(fiber.Map{"booked_slots": slots})
}
