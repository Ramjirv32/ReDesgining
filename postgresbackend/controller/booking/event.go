package bookingctrl

import (
	"context"
	"encoding/json"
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
	"gorm.io/gorm/clause"
)

var errReservationAlreadyLinked = errors.New("reservation is already linked to a booking")

func bookingIdentifierFilter(paymentID, orderID string) (string, []interface{}) {
	var clauses []string
	var values []interface{}
	if paymentID = strings.TrimSpace(paymentID); paymentID != "" {
		clauses = append(clauses, "payment_id = ?")
		values = append(values, paymentID)
	}
	if orderID = strings.TrimSpace(orderID); orderID != "" {
		clauses = append(clauses, "order_id = ?")
		values = append(values, orderID)
	}
	return strings.Join(clauses, " OR "), values
}

func bookingIdentifiersMatch(paymentID, orderID, existingPaymentID, existingOrderID, existingStatus string) bool {
	paymentID = strings.TrimSpace(paymentID)
	orderID = strings.TrimSpace(orderID)
	if orderID != "" && existingOrderID != orderID {
		return false
	}
	if paymentID != "" && existingPaymentID != "" && existingPaymentID != paymentID {
		// The web Play checkout historically stages the provider order ID in
		// payment_id. Accept that pending-only shape when the order ID also matches.
		return existingStatus == "pending" && orderID != "" &&
			existingOrderID == orderID && existingPaymentID == existingOrderID
	}
	return true
}

func bookingIdentifierConflict(c *fiber.Ctx) error {
	return c.Status(fiber.StatusConflict).JSON(fiber.Map{"error": "booking conflict"})
}

type eventCategoryCapacityLimit struct {
	Quantity int
	Limited  bool
}

func eventCategoryCapacities(event *models.Event) map[string]eventCategoryCapacityLimit {
	capacities := make(map[string]eventCategoryCapacityLimit)
	if event == nil {
		return capacities
	}
	for _, category := range event.TicketCategories {
		capacities[category.Name] = eventCategoryCapacityLimit{
			Quantity: category.Capacity,
			Limited:  category.Capacity > 0,
		}
	}
	if !event.IsLayoutBased || event.LayoutJSON == "" {
		return capacities
	}
	var layout struct {
		Elements []struct {
			Type        string `json:"type"`
			SectionType string `json:"sectionType"`
			Name        string `json:"name"`
			Capacity    int    `json:"capacity"`
			Available   *int   `json:"available"`
		} `json:"elements"`
	}
	if err := json.Unmarshal([]byte(event.LayoutJSON), &layout); err != nil {
		return capacities
	}
	layoutCapacities := make(map[string]eventCategoryCapacityLimit)
	for _, element := range layout.Elements {
		if element.Type != "section" || element.SectionType != "class" {
			continue
		}
		name := strings.TrimSpace(element.Name)
		if name == "" {
			name = "Unnamed Section"
		}
		limit := eventCategoryCapacityLimit{Quantity: element.Capacity, Limited: element.Capacity > 0}
		if element.Available != nil {
			limit.Quantity = *element.Available
			limit.Limited = true
		}
		layoutCapacities[name] = limit
	}
	if len(layoutCapacities) > 0 {
		return layoutCapacities
	}
	return capacities
}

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
		// Opt-in: quote the tickets in the body even if an active reservation exists.
		PreferTickets bool `json:"prefer_tickets"`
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
		PreferTickets:  req.PreferTickets,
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
	if authUserID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized: user session not found"})
	}
	if req.UserID != "" && req.UserID != authUserID {
		return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": "forbidden: cannot create booking for another user"})
	}
	req.UserID = authUserID
	req.PaymentID = strings.TrimSpace(req.PaymentID)
	req.OrderID = strings.TrimSpace(req.OrderID)

	// Only non-empty identifiers participate in idempotency lookup. If both IDs
	// resolve to different rows, treat the request as a collision.
	identifierFilter, identifierValues := bookingIdentifierFilter(req.PaymentID, req.OrderID)
	if identifierFilter != "" || strings.TrimSpace(req.ReservationID) != "" {
		var matches []models.Booking
		if identifierFilter != "" {
			if err := config.DB.Where(identifierFilter, identifierValues...).Find(&matches).Error; err != nil {
				return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "could not check booking status"})
			}
		}
		if reservationID := strings.TrimSpace(req.ReservationID); reservationID != "" {
			var reservation models.EventReservation
			err := config.DB.Where("id = ? AND event_id = ? AND user_id = ?", reservationID, req.EventID, authUserID).First(&reservation).Error
			if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
				return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "could not check reservation status"})
			}
			if err == nil && reservation.BookingID != "" {
				var linked models.Booking
				err = config.DB.Where("id = ? AND event_id = ? AND user_id = ?", reservation.BookingID, req.EventID, authUserID).First(&linked).Error
				if errors.Is(err, gorm.ErrRecordNotFound) {
					return bookingIdentifierConflict(c)
				}
				if err != nil {
					return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "could not check reservation booking"})
				}
				if len(matches) > 0 && matches[0].ID != linked.ID {
					return bookingIdentifierConflict(c)
				}
				if len(matches) == 0 {
					matches = append(matches, linked)
				}
			}
		}
		if len(matches) > 1 {
			return bookingIdentifierConflict(c)
		}
		if len(matches) == 1 {
			existing := matches[0]
			if existing.UserID != authUserID || existing.EventID != req.EventID ||
				!bookingIdentifiersMatch(req.PaymentID, req.OrderID, existing.PaymentID, existing.OrderID, existing.Status) {
				return bookingIdentifierConflict(c)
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
			if existing.Status == "pending" && req.Status == "pending" {
				return c.Status(200).JSON(fiber.Map{
					"message":         "event booking already staged",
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
					}
				} else if req.Status == "" {
					// Empty status only accepted if verification succeeded or grandTotal == 0
					req.Status = "booked"
				}

				now := time.Now()
				txErr := config.DB.Transaction(func(tx *gorm.DB) error {
					if err := tx.Exec("SELECT pg_advisory_xact_lock(hashtext(?))", "event_booking:"+existing.EventID).Error; err != nil {
						return err
					}
					var reservation models.EventReservation
					resErr := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where(
						"booking_id = ? AND event_id = ? AND user_id = ? AND status IN ('PENDING', 'PENDING_PAYMENT')",
						existing.ID, existing.EventID, authUserID,
					).First(&reservation).Error
					if resErr != nil {
						resErr = tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where(
							"booking_id = ? AND event_id = ? AND user_id = ? AND ((status = 'PENDING' AND expires_at > ?) OR (status = 'PENDING_PAYMENT' AND payment_expires_at > ?))",
							existing.ID, existing.EventID, authUserID, now, now,
						).First(&reservation).Error
					}
					if resErr != nil {
						return errors.New("event reservation expired; select tickets again")
					}
					res := tx.Model(&models.Booking{}).
						Where("id = ? AND user_id = ? AND event_id = ? AND status = 'pending'", existing.ID, authUserID, req.EventID).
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

					resUp := tx.Model(&reservation).Updates(map[string]interface{}{"booking_id": existing.ID, "status": "CONFIRMED"})
					if resUp.Error != nil {
						return resUp.Error
					}
					if resUp.RowsAffected == 0 {
						return errors.New("event reservation could not be confirmed")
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
					if config.IsDuplicateKeyError(txErr) {
						return bookingIdentifierConflict(c)
					}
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
					Where("id = ? AND user_id = ? AND event_id = ? AND status = 'pending'", existing.ID, authUserID, req.EventID).
					Update("status", req.Status)
				if res.Error != nil {
					return c.Status(500).JSON(fiber.Map{"error": "failed to update booking status"})
				}
				if res.RowsAffected == 0 {
					return bookingIdentifierConflict(c)
				}
				return c.Status(200).JSON(fiber.Map{
					"message": "event booking " + req.Status,
					"status":  req.Status,
				})
			}
			return bookingIdentifierConflict(c)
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
	if req.Status != "" && req.Status != "pending" && req.Status != "booked" && req.Status != "confirmed" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "invalid booking status"})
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
			if req.OrderID == "" {
				return c.Status(400).JSON(fiber.Map{"error": "order_id is required for booked status"})
			}
			ok, err := payment.VerifyRazorpayPaymentForOrder(req.PaymentID, req.OrderID, int64(math.Round(prePricing.GrandTotal*100)))
			if err != nil || !ok {
				return c.Status(400).JSON(fiber.Map{"error": fmt.Sprintf("payment verification failed: %v", err)})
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
		now := time.Now()
		reservationActive := (reservation.Status == "PENDING" && reservation.ExpiresAt.After(now)) ||
			(reservation.Status == "PENDING_PAYMENT" && reservation.PaymentExpiresAt != nil && reservation.PaymentExpiresAt.After(now))
		if !reservationActive {
			return errors.New("reservation expired; please select tickets again")
		}
		if reservation.BookingID != "" {
			return errReservationAlreadyLinked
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
			Where(`booking_id IN (
				SELECT b.id FROM bookings b
				WHERE b.event_id = ? AND (
					b.status IN ? OR (
						b.status = 'pending' AND EXISTS (
							SELECT 1 FROM event_reservations r
							WHERE r.booking_id = b.id AND r.event_id = b.event_id
							  AND ((r.status = 'PENDING' AND r.expires_at > ?) OR
							       (r.status = 'PENDING_PAYMENT' AND r.payment_expires_at > ?))
						)
					)
				)
			)`, req.EventID, bookingstatus.SaleStatuses(), time.Now(), time.Now()).
			Scan(&sums).Error
		if err != nil {
			return errors.New("failed to check availability")
		}

		categoryBookings := make(map[string]int)
		for _, s := range sums {
			categoryBookings[s.Category] = s.Total
		}
		// Unlinked reservations hold capacity too. Linked reservations are already
		// represented by their pending or confirmed booking tickets above.
		var held []CategorySum
		if err := tx.Model(&models.ReservationTicket{}).
			Select("category, sum(quantity) as total").
			Where(`reservation_id IN (
				SELECT id FROM event_reservations
				WHERE event_id = ? AND id <> ? AND (booking_id IS NULL OR booking_id = '')
				  AND ((status = 'PENDING' AND expires_at > ?) OR
				       (status = 'PENDING_PAYMENT' AND payment_expires_at > ?))
			)`, req.EventID, reservation.ID, now, now).
			Group("category").Scan(&held).Error; err != nil {
			return errors.New("failed to check reserved ticket availability")
		}
		for _, s := range held {
			categoryBookings[s.Category] += s.Total
		}

		categoryCapacities := eventCategoryCapacities(pricingRes.Event)
		requestedQuantities := make(map[string]int, len(pricingRes.Tickets))
		for _, requestedTicket := range pricingRes.Tickets {
			requestedQuantities[requestedTicket.Category] += requestedTicket.Quantity
		}
		for category, requestedQuantity := range requestedQuantities {
			categoryCapacity := categoryCapacities[category]
			currentBooked := categoryBookings[category]
			if categoryCapacity.Limited && currentBooked+requestedQuantity > categoryCapacity.Quantity {
				return fmt.Errorf("Only %d tickets available for %s category",
					categoryCapacity.Quantity-currentBooked, category)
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
		if errors.Is(txErr, errReservationAlreadyLinked) {
			return bookingIdentifierConflict(c)
		}
		if config.IsDuplicateKeyError(txErr) {
			return bookingIdentifierConflict(c)
		}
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
