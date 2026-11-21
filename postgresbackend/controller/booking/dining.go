package bookingctrl

import (
	"fmt"
	"math"
	"strings"
	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	bookingService "ticpin-backend/services/booking"
	couponsvc "ticpin-backend/services/coupon"
	offersvc "ticpin-backend/services/offer"
	passsvc "ticpin-backend/services/pass"
	"ticpin-backend/services/payment"
	"ticpin-backend/utils"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
)

func CreateDiningBooking(c *fiber.Ctx) error {
	// Check if database is connected
	if config.DB == nil {
		return c.Status(503).JSON(fiber.Map{"error": "database not connected"})
	}

	var req struct {
		UserEmail      string  `json:"user_email" validate:"required,email"`
		UserName       string  `json:"user_name" validate:"required,min=3,max=50"`
		UserPhone      string  `json:"user_phone"`
		Address        string  `json:"address"`
		City           string  `json:"city"`
		State          string  `json:"state"`
		Pincode        string  `json:"pincode"`
		Nationality    string  `json:"nationality"`
		DiningID       string  `json:"dining_id" validate:"required"`
		VenueName      string  `json:"venue_name" validate:"required,min=2,max=100"`
		Date           string  `json:"date" validate:"required"`
		TimeSlot       string  `json:"time_slot" validate:"required"`
		Guests         int     `json:"guests" validate:"required,min=1,max=20"`
		OrderAmount    float64 `json:"order_amount" validate:"required,min=0"`
		BookingFee     float64 `json:"booking_fee" validate:"min=0"`
		CouponCode     string  `json:"coupon_code" validate:"omitempty,max=20"`
		OfferID        string  `json:"offer_id" validate:"omitempty"`
		UserID         string  `json:"user_id" validate:"omitempty"`
		PaymentID      string  `json:"payment_id" validate:"omitempty"`
		OrderID        string  `json:"order_id"`
		PaymentGateway string  `json:"payment_gateway" validate:"required"`
		Status         string  `json:"status"`
		UseTicpass     bool    `json:"use_ticpass"`
	}

	if err := utils.ParseAndValidate(c, &req); err != nil {
		return err
	}
	authUserID, _ := c.Locals("userId").(string)
	if authUserID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized: user session not found"})
	}
	if req.UserID != "" && req.UserID != authUserID {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": "forbidden: cannot create booking for another user"})
	}
	req.UserID = authUserID
	req.PaymentID = strings.TrimSpace(req.PaymentID)
	req.OrderID = strings.TrimSpace(req.OrderID)
	if req.PaymentID == "" && req.OrderID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "payment_id or order_id is required"})
	}
	if req.Status != "" && req.Status != "pending" && req.Status != "booked" && req.Status != "confirmed" && req.Status != "failed" && req.Status != "cancelled" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "invalid booking status"})
	}

	fmt.Printf("DEBUG: CreateDiningBooking - DiningID: %s, User: %s, PaymentID: %s\n",
		req.DiningID, req.UserEmail, req.PaymentID)

	identifierFilter, identifierValues := bookingIdentifierFilter(req.PaymentID, req.OrderID)
	var existingMatches []models.DiningBooking
	if identifierFilter != "" {
		if err := config.DB.Where(identifierFilter, identifierValues...).Find(&existingMatches).Error; err != nil {
			return c.Status(500).JSON(fiber.Map{"error": "could not check booking status"})
		}
		if len(existingMatches) > 1 {
			return bookingIdentifierConflict(c)
		}
		if len(existingMatches) == 1 {
			existing := existingMatches[0]
			if existing.UserID != authUserID || existing.DiningID != req.DiningID ||
				!bookingIdentifiersMatch(req.PaymentID, req.OrderID, existing.PaymentID, existing.OrderID, existing.Status) {
				return bookingIdentifierConflict(c)
			}
			// 1. If it exists and status is already booked, just return it (Idempotency)
			if existing.Status == "booked" || existing.Status == "confirmed" {
				return c.Status(200).JSON(fiber.Map{
					"message":         "dining booking already confirmed",
					"booking_id":      existing.BookingID,
					"id":              existing.ID,
					"grand_total":     existing.GrandTotal,
					"discount_amount": existing.DiscountAmount,
					"status":          existing.Status,
				})
			}

			// 2. If it exists as "pending" and we are now confirming it (status "booked" or empty)
			if existing.Status == "pending" && (req.Status == "booked" || req.Status == "confirmed" || req.Status == "") {
				// Verify payment before updating status
				if existing.GrandTotal > 0 {
					if req.PaymentGateway == "razorpay" {
						ok, err := payment.VerifyRazorpayPaymentForOrder(req.PaymentID, existing.OrderID, int64(math.Round(existing.GrandTotal*100)))
						if err != nil || !ok {
							return c.Status(400).JSON(fiber.Map{"error": fmt.Sprintf("payment verification failed: %v", err)})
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
					} else {
						return c.Status(400).JSON(fiber.Map{"error": "payment_gateway must be razorpay or cashfree"})
					}
				}

				now := time.Now()
				result := config.DB.Model(&models.DiningBooking{}).
					Where("id = ? AND user_id = ? AND dining_id = ? AND status = 'pending'", existing.ID, authUserID, req.DiningID).
					Updates(map[string]interface{}{"status": "booked", "payment_id": req.PaymentID, "payment_gateway": req.PaymentGateway, "booked_at": &now})
				if result.Error != nil {
					return c.Status(500).JSON(fiber.Map{"error": "could not confirm dining booking"})
				}
				if result.RowsAffected == 0 {
					return bookingIdentifierConflict(c)
				}
				return c.Status(200).JSON(fiber.Map{
					"message":         "dining booking confirmed",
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
					"message":         "dining booking pending",
					"booking_id":      existing.BookingID,
					"id":              existing.ID,
					"grand_total":     existing.GrandTotal,
					"discount_amount": existing.DiscountAmount,
					"status":          existing.Status,
				})
			}
			if existing.Status == "pending" && (req.Status == "failed" || req.Status == "cancelled") {
				result := config.DB.Model(&models.DiningBooking{}).
					Where("id = ? AND user_id = ? AND dining_id = ? AND status = 'pending'", existing.ID, authUserID, req.DiningID).
					Update("status", req.Status)
				if result.Error != nil {
					return c.Status(500).JSON(fiber.Map{"error": "could not update dining booking"})
				}
				if result.RowsAffected == 0 {
					return bookingIdentifierConflict(c)
				}
				return c.JSON(fiber.Map{"message": "dining booking status updated", "status": req.Status})
			}
			return bookingIdentifierConflict(c)
		}
	}
	if req.Status == "failed" || req.Status == "cancelled" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "cannot create a terminal booking status"})
	}

	// Clean up unlinked expired locks (older than 15 minutes or past expiry) to prevent stale unlinked holds.
	// Converted locks with booking_id are preserved for the booking audit trail.
	fifteenMinutesAgo := time.Now().Add(-15 * time.Minute)
	config.DB.Where("(booking_id IS NULL OR booking_id = '') AND (expires_at < ? OR created_at < ?)", time.Now(), fifteenMinutesAgo).Delete(&models.SlotLock{})

	// Check if user already has a booking for this time slot
	var existingBooking models.DiningBooking
	err := config.DB.Where("user_id = ? AND dining_id = ? AND date = ? AND time_slot = ? AND status IN ?",
		authUserID, req.DiningID, req.Date, req.TimeSlot, []string{"pending", "booked", "confirmed"}).First(&existingBooking).Error
	if err == nil {
		return c.Status(400).JSON(fiber.Map{"error": "you already have a booking for this time slot"})
	}

	if req.Date == "" || req.TimeSlot == "" {
		return c.Status(400).JSON(fiber.Map{"error": "date and time_slot are required"})
	}
	if req.Guests <= 0 {
		return c.Status(400).JSON(fiber.Map{"error": "guests must be at least 1"})
	}

	// 1. Fetch dining area to verify prices
	var dining models.Dining
	if err := config.DB.Where("id = ?", req.DiningID).First(&dining).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "dining venue not found"})
	}
	if dining.Status != "approved" {
		return c.Status(400).JSON(fiber.Map{"error": "booking is not allowed for unapproved dining venues"})
	}

	// 2. Verify subtotal (OrderAmount)
	expectedSubtotal := dining.PriceStartsFrom * float64(req.Guests)

	// Compare with tolerance
	if int64(math.Round(req.OrderAmount*100)) != int64(math.Round(expectedSubtotal*100)) {
		fmt.Printf("SECURITY ALERT: Dining Price mismatch for user %s. Expected: %f, Got: %f\n",
			req.UserEmail, expectedSubtotal, req.OrderAmount)
		return c.Status(400).JSON(fiber.Map{"error": "invalid order amount"})
	}

	// 3. Verify booking fee
	if req.BookingFee > 50 {
		fmt.Printf("SECURITY ALERT: Unexpected booking fee for dining: %f\n", req.BookingFee)
		return c.Status(400).JSON(fiber.Map{"error": "invalid booking fee"})
	}

	var discountAmount float64
	var appliedCouponCode string
	var couponIDToIncrement string
	var couponMaxUses int
	if req.CouponCode != "" {
		result, err := couponsvc.Validate(req.CouponCode, "dining", req.OrderAmount, req.UserID, req.UserEmail, req.DiningID)
		if err == nil {
			discountAmount = result.DiscountAmount
			appliedCouponCode = result.Coupon.Code
			couponIDToIncrement = result.Coupon.ID
			couponMaxUses = result.Coupon.MaxUses
		}
	}

	var offerObjID string
	if req.OfferID != "" {
		offerResult, err := offersvc.ValidateOffer(req.OfferID, "dining", req.DiningID, req.OrderAmount)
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

	// Check if user wants to use Ticpass dining benefits
	var ticpassApplied bool
	var ticpassDecremented bool
	if req.UseTicpass && req.UserID != "" {
		pass, err := passsvc.GetActiveByUserID(req.UserID)
		if err == nil && pass != nil {
			if pass.Benefits.DiningVouchers.Remaining > 0 {
				voucherVal := float64(pass.Benefits.DiningVouchers.ValueEach)
				if voucherVal <= 0 {
					voucherVal = 250
				}

				discountAmount += voucherVal
				ticpassApplied = true

				// Decrement the benefit usage in DB
				_, err = passsvc.UseDiningVoucher(pass.ID)
				if err != nil {
					fmt.Printf("ERROR: Failed to decrement Ticpass dining benefit: %v\n", err)
				} else {
					fmt.Printf("DEBUG: Used 1 Ticpass dining voucher (₹%.2f) for user %s.\n", voucherVal, req.UserID)
					ticpassDecremented = true
				}
			}
		}
	}

	// Re-calculate grand total with Ticpass
	grandTotal = (req.OrderAmount + req.BookingFee) - discountAmount
	if grandTotal < 0 {
		grandTotal = 0
	}

	booking := &models.DiningBooking{
		UserEmail:      req.UserEmail,
		UserName:       req.UserName,
		UserPhone:      req.UserPhone,
		UserID:         req.UserID,
		Address:        req.Address,
		City:           req.City,
		State:          req.State,
		Pincode:        req.Pincode,
		Nationality:    req.Nationality,
		DiningID:       req.DiningID,
		VenueName:      req.VenueName,
		Date:           req.Date,
		TimeSlot:       req.TimeSlot,
		Guests:         req.Guests,
		OrderAmount:    req.OrderAmount,
		BookingFee:     req.BookingFee,
		DiscountAmount: discountAmount,
		CouponCode:     appliedCouponCode,
		OfferID:        offerObjID,
		GrandTotal:     grandTotal,
		PaymentID:      req.PaymentID,
		OrderID:        req.OrderID,
		PaymentGateway: req.PaymentGateway,
		Status:         req.Status,
		TicpassApplied: ticpassApplied,
	}

	booking.ID = uuid.New().String()
	booking.BookingID = utils.HashObjectID(booking.ID)
	booking.BookedAt = time.Now()

	if booking.Status == "" {
		booking.Status = "pending"
	}

	// Verify payment for new bookings if they are marked confirmed/booked immediately
	if (booking.Status == "booked" || booking.Status == "confirmed") && grandTotal > 0 {
		if req.PaymentGateway == "razorpay" {
			ok, err := payment.VerifyRazorpayPaymentForOrder(req.PaymentID, req.OrderID, int64(math.Round(grandTotal*100)))
			if err != nil || !ok {
				return c.Status(400).JSON(fiber.Map{"error": fmt.Sprintf("payment verification failed: %v", err)})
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
		} else {
			return c.Status(400).JSON(fiber.Map{"error": "payment_gateway must be razorpay or cashfree"})
		}
	}

	// CRITICAL: Lock the time slot
	lockDoc := models.SlotLock{
		ID:          uuid.New().String(),
		Type:        "dining",
		ReferenceID: req.DiningID,
		Date:        req.Date,
		Slot:        req.TimeSlot,
		BookingID:   booking.ID,
		ExpiresAt:   time.Now().Add(15 * time.Minute),
		CreatedAt:   time.Now(),
	}

	err = config.DB.Create(&lockDoc).Error
	if err != nil {
		if config.IsDuplicateKeyError(err) {
			if ticpassDecremented {
				pass, errGet := passsvc.GetActiveByUserID(req.UserID)
				if errGet == nil && pass != nil {
					_, _ = passsvc.RestoreDiningVoucher(pass.ID)
				}
			}
			return c.Status(400).JSON(fiber.Map{
				"error": "This time slot was just booked by someone else. Please select a different time.",
			})
		}
		if ticpassDecremented {
			pass, errGet := passsvc.GetActiveByUserID(req.UserID)
			if errGet == nil && pass != nil {
				_, _ = passsvc.RestoreDiningVoucher(pass.ID)
			}
		}
		return c.Status(500).JSON(fiber.Map{"error": "Failed to reserve time slot"})
	}

	if err := bookingService.CreateDining(booking); err != nil {
		// Clean up the lock if booking fails
		config.DB.Where("booking_id = ?", booking.ID).Delete(&models.SlotLock{})
		if ticpassDecremented {
			fmt.Printf("INFO: Dining booking failed, attempting to restore dining voucher for user %s\n", req.UserID)
			pass, errGet := passsvc.GetActiveByUserID(req.UserID)
			if errGet == nil && pass != nil {
				_, restoreErr := passsvc.RestoreDiningVoucher(pass.ID)
				if restoreErr != nil {
					fmt.Printf("ERROR: Failed to restore dining voucher: %v\n", restoreErr)
				} else {
					fmt.Printf("DEBUG: Successfully restored dining voucher for user %s\n", req.UserID)
				}
			}
		}
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	// ✅ CACHE INVALIDATION
	if req.UserID != "" {
		cache.GlobalCache.Delete("user:bookings:" + req.UserID)
		fmt.Printf("[Cache] Invalidated booking list for user %s\n", req.UserID)
	}

	cache.GlobalCache.Delete("dining:slots:" + req.DiningID + ":" + req.Date + ":" + req.TimeSlot)
	fmt.Printf("[Cache] Invalidated slot for dining %s on %s at %s\n", req.DiningID, req.Date, req.TimeSlot)

	cm := cache.NewCacheManager()
	cm.InvalidateEntityType("dining")
	fmt.Printf("[Cache] Invalidated all dining caches after booking creation\n")

	bookingIDStr := booking.ID

	if couponIDToIncrement != "" {
		_ = couponsvc.IncrementUsage(couponIDToIncrement, couponMaxUses, req.UserID, req.UserEmail, bookingIDStr, grandTotal)
	}

	// Send confirmation email
	if booking.Status == "booked" || booking.Status == "confirmed" {
		go func(id string) {
			if err := bookingService.SendConfirmationEmail(id, "dining"); err != nil {
				fmt.Printf(" Failed to send dining confirmation email: %v\n", err)
			}
		}(booking.ID)
	}

	message := "dining booking confirmed"
	if booking.Status == "pending" {
		message = "dining booking staged - awaiting payment"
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
