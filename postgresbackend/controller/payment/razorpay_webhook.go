package paymentctrl

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"math"
	"os"
	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	bookingservice "ticpin-backend/services/booking"
	couponsvc "ticpin-backend/services/coupon"
	attendessvc "ticpin-backend/services/organizer/attendes"
	passservice "ticpin-backend/services/pass"
	paymentsvc "ticpin-backend/services/payment"
	profileservice "ticpin-backend/services/profile"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/rs/zerolog/log"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

func RazorpayWebhook(c *fiber.Ctx) error {
	// SECURITY: Verify webhook IP is from Razorpay (if configured)
	if verifyIP := os.Getenv("RAZORPAY_WEBHOOK_IP_WHITELIST"); verifyIP == "true" {
		clientIP := c.IP()
		allowedIPs := []string{
			"35.154.76.140",
			"35.154.76.172",
			"54.163.192.237",
		}
		allowed := false
		for _, ip := range allowedIPs {
			if clientIP == ip {
				allowed = true
				break
			}
		}
		if !allowed {
			fmt.Printf("WARNING: Webhook from unauthorized IP: %s\n", clientIP)
			return c.Status(403).JSON(fiber.Map{"error": "unauthorized ip"})
		}
	}

	signature := c.Get("X-Razorpay-Signature")
	secret := os.Getenv("RAZORPAY_WEBHOOK_SECRET")

	if secret == "" {
		fmt.Println("CRITICAL: RAZORPAY_WEBHOOK_SECRET is not set")
		return c.Status(500).JSON(fiber.Map{"error": "webhook secret not configured"})
	}

	body := c.Body()

	h := hmac.New(sha256.New, []byte(secret))
	h.Write(body)
	expectedSignature := hex.EncodeToString(h.Sum(nil))

	if signature != expectedSignature {
		fmt.Printf("DEBUG: Razorpay Webhook Signature Mismatch - Got: %s, Expected: %s\n", signature, expectedSignature)
		return c.Status(400).JSON(fiber.Map{"error": "invalid signature"})
	}

	var event struct {
		ID        string                 `json:"id"`
		CreatedAt int64                  `json:"created_at"`
		Event     string                 `json:"event"`
		Payload   map[string]interface{} `json:"payload"`
	}

	if err := c.BodyParser(&event); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "cannot parse body"})
	}

	// SECURITY: Prevent duplicate webhook processing (idempotency across cluster)
	if !paymentsvc.TryAcquireWebhookProcessing(event.ID) {
		fmt.Printf("DEBUG: Duplicate webhook detected and ignored: %s\n", event.ID)
		return c.Status(200).JSON(fiber.Map{"status": "ignored", "message": "duplicate webhook"})
	}
	processedSuccessfully := false
	defer func() {
		if processedSuccessfully {
			paymentsvc.MarkWebhookProcessed(event.ID)
		}
	}()

	fmt.Printf("DEBUG: Received Razorpay Webhook Event: %s (ID: %s)\n", event.Event, event.ID)

	switch event.Event {
	case "order.paid", "payment.captured":
		orderPayload, exists := event.Payload["order"].(map[string]interface{})
		if !exists {
			paymentPayload, pExists := event.Payload["payment"].(map[string]interface{})
			if pExists {
				orderPayload = paymentPayload
			} else {
				fmt.Println("DEBUG: Required payload entities missing")
				processedSuccessfully = true
				return c.Status(200).JSON(fiber.Map{"status": "ignored", "message": "no order data"})
			}
		}

		entity, ok := orderPayload["entity"].(map[string]interface{})
		if !ok {
			fmt.Println("DEBUG: Could not parse order entity")
			processedSuccessfully = true
			return c.Status(200).JSON(fiber.Map{"status": "ignored", "message": "no entity"})
		}

		primaryID, _ := entity["id"].(string)
		rzpOrderID, _ := entity["order_id"].(string)
		orderID := primaryID
		if orderID == "" {
			orderID = rzpOrderID
		}
		if orderID == "" {
			fmt.Println("DEBUG: No order/payment ID found in webhook")
			processedSuccessfully = true
			return c.Status(200).JSON(fiber.Map{"status": "ignored"})
		}

		notes, _ := entity["notes"].(map[string]interface{})
		bookingType := ""
		if notes != nil {
			bookingType, _ = notes["booking_type"].(string)
		}

		fmt.Printf("DEBUG: Processing order.paid for Order ID: %s, Booking Type: %s\n", orderID, bookingType)

		// Sync profile from notes if available
		userIDForSync, _ := notes["user_id"].(string)
		if userIDForSync != "" {
			go syncProfileFromNotes(userIDForSync, notes)
		}

		now := time.Now()

		amountVal, _ := entity["amount"].(float64) // in paisa
		paidAmount := amountVal / 100.0

		switch bookingType {
		case "pass":
			userID, _ := notes["user_id"].(string)
			passID, _ := notes["pass_id"].(string)
			customerPhone, _ := notes["customer_phone"].(string)

			if paidAmount < passservice.PassPrice-0.01 || paidAmount > passservice.PassPrice+0.01 {
				fmt.Printf("WARNING: Razorpay Pass price mismatch. Paid: %f, Expected: %f\n", paidAmount, passservice.PassPrice)
				processedSuccessfully = true
				return c.Status(200).JSON(fiber.Map{"status": "ignored", "message": "payment amount mismatch"})
			}

			if userID != "" {
				if passID != "" {
					_, err := passservice.Renew(passID, orderID)
					if err != nil {
						fmt.Printf("DEBUG: Error renewing pass from webhook: %v\n", err)
					} else {
						fmt.Printf("DEBUG: Successfully renewed pass %s for User: %s via Razorpay\n", passID, userID)
					}
				} else {
					_, err := passservice.Apply(userID, orderID, customerPhone, orderID, models.TicpinPass{
						Status: "active",
						Price:  paidAmount,
					})
					if err != nil {
						fmt.Printf("DEBUG: Error creating pass from webhook: %v\n", err)
					} else {
						fmt.Printf("DEBUG: Successfully created pass for User: %s via Razorpay\n", userID)
					}
				}
			}
			processedSuccessfully = true
			return c.Status(200).JSON(fiber.Map{"status": "received", "message": "pass processed"})

		case "event":
			var booking models.Booking
			searchIDs := []string{}
			if primaryID != "" {
				searchIDs = append(searchIDs, primaryID)
			}
			if rzpOrderID != "" {
				searchIDs = append(searchIDs, rzpOrderID)
			}
			if err := config.DB.Where("payment_id IN ? OR order_id IN ? OR id IN ?", searchIDs, searchIDs, searchIDs).First(&booking).Error; err == nil {
				if int64(math.Round(amountVal)) == int64(math.Round(booking.GrandTotal*100)) {
					var rowsUpdated int64
					txErr := config.DB.Transaction(func(tx *gorm.DB) error {
						if err := tx.Exec("SELECT pg_advisory_xact_lock(hashtext(?))", "event_booking:"+booking.EventID).Error; err != nil {
							return err
						}
						var locked models.Booking
						if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ?", booking.ID).First(&locked).Error; err != nil {
							return err
						}
						if locked.Status == "booked" || locked.Status == "confirmed" {
							return nil
						}
						if locked.Status != "pending" && locked.Status != "failed" {
							return nil
						}
						var reservation models.EventReservation
						resErr := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where(
							"booking_id = ? AND event_id = ? AND user_id = ? AND status IN ('PENDING', 'PENDING_PAYMENT')",
							locked.ID, locked.EventID, locked.UserID,
						).First(&reservation).Error

						if resErr != nil {
							// Check if reservation is still active by time even if status changed
							resErr = tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where(
								"booking_id = ? AND event_id = ? AND user_id = ? AND ((status = 'PENDING' AND expires_at > ?) OR (status = 'PENDING_PAYMENT' AND payment_expires_at > ?))",
								locked.ID, locked.EventID, locked.UserID, now, now,
							).First(&reservation).Error
						}

						if resErr != nil {
							log.Error().Err(resErr).
								Str("booking_id", locked.ID).
								Str("payment_id", primaryID).
								Msg("[CRITICAL_PAYMENT_RECOVERY] Payment captured by Razorpay but reservation expired/swept. Confirming booking to protect user payment.")
						}

						providerPaymentID := locked.PaymentID
						if primaryID != "" && primaryID != locked.OrderID {
							providerPaymentID = primaryID
						}
						result := tx.Model(&models.Booking{}).
							Where("id = ? AND status IN ('pending', 'failed')", locked.ID).
							Updates(map[string]interface{}{
								"status":         "booked",
								"paid_at":        now,
								"payment_id":     providerPaymentID,
								"transaction_id": orderID,
								"payment_status": "booked",
							})
						if result.Error != nil {
							return result.Error
						}
						rowsUpdated = result.RowsAffected
						if rowsUpdated > 0 && resErr == nil {
							resUp := tx.Model(&reservation).Updates(map[string]interface{}{"status": "CONFIRMED"})
							if resUp.Error != nil {
								return resUp.Error
							}
						}

							// Increment coupon usage upon confirmed payment
							if booking.CouponCode != "" {
								var dbCoupon models.Coupon
								if err := tx.Where("code = ?", booking.CouponCode).First(&dbCoupon).Error; err == nil {
									_ = couponsvc.IncrementUsageTx(tx, dbCoupon.ID, dbCoupon.MaxUses, booking.UserID, booking.UserEmail, booking.ID, booking.GrandTotal)
								}
							}
						return nil
					})
					if txErr == nil {
						fmt.Printf("DEBUG: Successfully processed event booking for Order ID: %s, Booking ID: %s (updated: %v)\n", orderID, booking.BookingID, rowsUpdated > 0)
						if rowsUpdated > 0 {
							cm := cache.NewCacheManager()
							cm.InvalidateEntityType("event")
							attendessvc.InvalidateOrganizerEventCaches(booking.OrganizerID, booking.EventID)
							bookingIDToEmail := booking.ID
							go func() {
								bookingservice.SendConfirmationEmailWithRetry(bookingIDToEmail, "events")
							}()
						}
						processedSuccessfully = true
					} else {
						fmt.Printf("ERROR: Razorpay event payment captured but confirmation failed for booking %s: %v\n", booking.ID, txErr)
						return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "booking confirmation failed"})
					}
				} else {
					fmt.Printf("WARNING: Razorpay Payment amount mismatch for Event Booking. Paid: %f, Expected: %f\n", paidAmount, booking.GrandTotal)
					config.DB.Model(&booking).Where("id = ? AND status = 'pending'", booking.ID).Update("status", "failed")
					processedSuccessfully = true
				}
			}

		case "play":
			var booking models.PlayBooking
			searchIDs := []string{}
			if primaryID != "" {
				searchIDs = append(searchIDs, primaryID)
			}
			if rzpOrderID != "" {
				searchIDs = append(searchIDs, rzpOrderID)
			}
			if len(searchIDs) > 0 && config.DB.Where("payment_id IN ? OR order_id IN ?", searchIDs, searchIDs).First(&booking).Error == nil {
				expectedPaise := int64(math.Round(booking.GrandTotal * 100))
				if int64(math.Round(amountVal)) != expectedPaise {
					fmt.Printf("WARNING: Razorpay Payment amount mismatch for Play Booking. Paid paise: %d, Expected paise: %d\n", int64(math.Round(amountVal)), expectedPaise)
					config.DB.Model(&booking).Where("id = ? AND status = 'pending'", booking.ID).Update("status", "failed")
					processedSuccessfully = true
				} else if booking.Status == "booked" || booking.Status == "confirmed" {
					processedSuccessfully = true
				} else {
					providerPaymentID := booking.PaymentID
					if primaryID != "" && primaryID != booking.OrderID {
						providerPaymentID = primaryID
					}
					txErr := config.DB.Transaction(func(tx *gorm.DB) error {
						_, err := bookingservice.ConfirmPlayBookingTx(tx, booking.ID, booking.UserID, booking.PlayID, providerPaymentID, "razorpay", false)
						return err
					})
					if txErr != nil {
						fmt.Printf("ERROR: Razorpay payment captured for play booking %s but booking confirmation failed: %v\n", booking.ID, txErr)
						return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "booking confirmation failed"})
					} else {
						fmt.Printf("DEBUG: Successfully confirmed play booking %s for Order ID: %s\n", booking.ID, orderID)
						go func(id string) {
							if err := bookingservice.SendConfirmationEmail(id, "play"); err != nil {
								fmt.Printf("ERROR: Failed to send play confirmation email: %v\n", err)
							}
						}(booking.ID)
						processedSuccessfully = true
					}
				}
			}

		case "dining":
			var booking models.DiningBooking
			searchIDs := []string{}
			if primaryID != "" {
				searchIDs = append(searchIDs, primaryID)
			}
			if rzpOrderID != "" {
				searchIDs = append(searchIDs, rzpOrderID)
			}
			if len(searchIDs) > 0 && config.DB.Where("payment_id IN ? OR order_id IN ?", searchIDs, searchIDs).First(&booking).Error == nil {
				if int64(math.Round(amountVal)) == int64(math.Round(booking.GrandTotal*100)) {
					if booking.Status == "booked" || booking.Status == "confirmed" {
						processedSuccessfully = true
						break
					}
					result := config.DB.Model(&models.DiningBooking{}).Where("id = ? AND status = 'pending'", booking.ID).
						Updates(map[string]interface{}{"status": "booked", "paid_at": now})
					if result.Error == nil && result.RowsAffected > 0 {
						fmt.Printf("DEBUG: Successfully updated dining booking %s for Order ID: %s\n", booking.ID, orderID)
						go func(id string) { _ = bookingservice.SendConfirmationEmail(id, "dining") }(booking.ID)
					}
					if result.Error == nil {
						processedSuccessfully = true
					}
				} else {
					fmt.Printf("WARNING: Razorpay Payment amount mismatch for Dining Booking. Paid: %f, Expected: %f\n", paidAmount, booking.GrandTotal)
					config.DB.Model(&booking).Where("id = ? AND status = 'pending'", booking.ID).Update("status", "failed")
					processedSuccessfully = true
				}
			}

		default:
			// Search across all tables
			tables := []struct {
				model    interface{}
				category string
			}{
				{&models.Booking{}, "events"},
				{&models.PlayBooking{}, "play"},
				{&models.DiningBooking{}, "dining"},
			}
			for _, t := range tables {
				var expectedAmount float64
				var found bool
				switch t.category {
				case "play":
					var b models.PlayBooking
					if err := config.DB.Where("payment_id = ? OR order_id = ?", orderID, orderID).First(&b).Error; err == nil {
						expectedAmount = b.GrandTotal
						found = true
					}
				case "events":
					var b models.Booking
					if err := config.DB.Where("payment_id = ? OR order_id = ?", orderID, orderID).First(&b).Error; err == nil {
						expectedAmount = b.GrandTotal
						found = true
					}
				case "dining":
					var b models.DiningBooking
					if err := config.DB.Where("payment_id = ? OR order_id = ?", orderID, orderID).First(&b).Error; err == nil {
						expectedAmount = b.GrandTotal
						found = true
					}
				}

				if found {
					paidPaise := int64(math.Round(paidAmount * 100))
					expectedPaise := int64(math.Round(expectedAmount * 100))
					if paidPaise == expectedPaise {
						updates := map[string]interface{}{"status": "booked", "paid_at": now}
						if t.category == "events" {
							updates["transaction_id"] = orderID
							updates["payment_status"] = "booked"
						}
						result := config.DB.Model(t.model).
							Where("(payment_id = ? OR order_id = ?) AND status IN ('pending', 'failed')", orderID, orderID).
							Updates(updates)
						if result.Error == nil && result.RowsAffected > 0 {
							fmt.Printf("DEBUG: Successfully updated booking status for Order/Payment ID: %s in table: %s\n", orderID, t.category)
							if t.category == "events" {
								var eventBooking models.Booking
								if err := config.DB.Where("payment_id = ? OR order_id = ?", orderID, orderID).First(&eventBooking).Error; err == nil {
									attendessvc.InvalidateOrganizerEventCaches(eventBooking.OrganizerID, eventBooking.EventID)
								}
							}
							go func(id string, cat string) {
								bookingservice.SendConfirmationEmail(id, cat)
							}(orderID, t.category)
							processedSuccessfully = true
							break
						}
						if result.Error == nil {
							processedSuccessfully = true
						}
					} else {
						fmt.Printf("WARNING: Razorpay Payment amount mismatch for default %s Booking. Paid: %f (paise: %d), Expected: %f (paise: %d)\n", t.category, paidAmount, paidPaise, expectedAmount, expectedPaise)
						config.DB.Model(t.model).Where("payment_id = ? OR order_id = ?", orderID, orderID).Update("status", "failed")
						processedSuccessfully = true
					}
				}
			}
		}

	case "payment.failed":
		paymentPayload, exists := event.Payload["payment"].(map[string]interface{})
		if !exists {
			fmt.Println("DEBUG: Required payment payload missing for payment.failed")
			processedSuccessfully = true
			return c.Status(200).JSON(fiber.Map{"status": "ignored", "message": "no payment data"})
		}

		entity, ok := paymentPayload["entity"].(map[string]interface{})
		if !ok {
			fmt.Println("DEBUG: Could not parse payment entity for payment.failed")
			processedSuccessfully = true
			return c.Status(200).JSON(fiber.Map{"status": "ignored", "message": "no payment entity"})
		}

		orderID, _ := entity["order_id"].(string)
		if orderID == "" {
			fmt.Println("DEBUG: No order ID found in payment.failed webhook")
			processedSuccessfully = true
			return c.Status(200).JSON(fiber.Map{"status": "ignored"})
		}

		fmt.Printf("DEBUG: Processing payment.failed for Order ID: %s\n", orderID)

		now := time.Now()
		updateFields := map[string]interface{}{"status": "failed", "failed_at": now}

		tables := []interface{}{&models.Booking{}, &models.PlayBooking{}, &models.DiningBooking{}}
		for _, m := range tables {
			result := config.DB.Model(m).
				Where("(payment_id = ? OR order_id = ?) AND status = 'pending'", orderID, orderID).
				Updates(updateFields)
			if result.Error == nil && result.RowsAffected > 0 {
				fmt.Printf("DEBUG: Successfully updated booking status to 'failed' for Order ID: %s\n", orderID)
				processedSuccessfully = true
				break
			}
		}

	case "payment.created":
		fmt.Printf("DEBUG: Payment initiated - Order ID will be tracked\n")
		processedSuccessfully = true

	case "order.created":
		fmt.Printf("DEBUG: Order created - tracking order lifecycle\n")
		processedSuccessfully = true

	case "refund.processed":
		paymentPayload, exists := event.Payload["payment"].(map[string]interface{})
		if !exists {
			fmt.Println("DEBUG: Required payment payload missing for refund.processed")
			processedSuccessfully = true
			return c.Status(200).JSON(fiber.Map{"status": "ignored", "message": "no payment data"})
		}

		entity, ok := paymentPayload["entity"].(map[string]interface{})
		if !ok {
			fmt.Println("DEBUG: Could not parse payment entity for refund.processed")
			processedSuccessfully = true
			return c.Status(200).JSON(fiber.Map{"status": "ignored", "message": "no payment entity"})
		}

		orderID, _ := entity["order_id"].(string)
		if orderID == "" {
			fmt.Println("DEBUG: No order ID found in refund.processed webhook")
			processedSuccessfully = true
			return c.Status(200).JSON(fiber.Map{"status": "ignored"})
		}

		fmt.Printf("DEBUG: Processing refund.processed for Order ID: %s\n", orderID)

		now := time.Now()
		refundFields := map[string]interface{}{"status": "refunded", "refunded_at": now}
		var eventBooking models.Booking
		eventBookingFound := config.DB.Where("(payment_id = ? OR order_id = ?) AND status != ? AND status != ?",
			orderID, orderID, "refunded", "cancelled").First(&eventBooking).Error == nil

		// Check play bookings for ticpass refund
		var playBooking models.PlayBooking
		err := config.DB.Where("(payment_id = ? OR order_id = ?) AND status != ? AND status != ?",
			orderID, orderID, "refunded", "cancelled").First(&playBooking).Error
		if err == nil && playBooking.TicpassApplied && playBooking.UserID != "" {
			pass, pErr := passservice.GetActiveByUserID(playBooking.UserID)
			if pErr == nil && pass != nil {
				_, rErr := passservice.RefundTurfBooking(pass.ID)
				if rErr != nil {
					fmt.Printf("ERROR: Failed to refund Ticpass turf benefit for User: %s, Error: %v\n", playBooking.UserID, rErr)
				} else {
					fmt.Printf("DEBUG: Refunded Ticpass turf benefit for User: %s\n", playBooking.UserID)
				}
			}
		}

		// Check dining bookings for ticpass refund
		var diningBooking models.DiningBooking
		err = config.DB.Where("(payment_id = ? OR order_id = ?) AND status != ? AND status != ?",
			orderID, orderID, "refunded", "cancelled").First(&diningBooking).Error
		if err == nil && diningBooking.TicpassApplied && diningBooking.UserID != "" {
			pass, pErr := passservice.GetActiveByUserID(diningBooking.UserID)
			if pErr == nil && pass != nil {
				_, rErr := passservice.RefundDiningVoucher(pass.ID)
				if rErr != nil {
					fmt.Printf("ERROR: Failed to refund Ticpass dining benefit for User: %s, Error: %v\n", diningBooking.UserID, rErr)
				} else {
					fmt.Printf("DEBUG: Refunded Ticpass dining benefit for User: %s\n", diningBooking.UserID)
				}
			}
		}

		// Update all booking tables to refunded
		tables := []interface{}{&models.Booking{}, &models.PlayBooking{}, &models.DiningBooking{}}
		for _, m := range tables {
			result := config.DB.Model(m).
				Where("payment_id = ? OR order_id = ?", orderID, orderID).
				Updates(refundFields)
			if result.Error == nil && result.RowsAffected > 0 {
				fmt.Printf("DEBUG: Successfully updated booking status to 'refunded' for Order ID: %s\n", orderID)
				break
			}
		}

		if eventBookingFound {
			attendessvc.InvalidateOrganizerEventCaches(eventBooking.OrganizerID, eventBooking.EventID)
		}
		processedSuccessfully = true

	case "settlement.completed":
		fmt.Printf("DEBUG: Settlement completed - useful for accounting\n")
		processedSuccessfully = true

	default:
		fmt.Printf("DEBUG: Unhandled Razorpay Webhook Event: %s\n", event.Event)
		processedSuccessfully = true
	}

	return c.Status(200).JSON(fiber.Map{
		"status":  "received",
		"message": "webhook processed",
	})
}

func syncProfileFromNotes(userID string, notes map[string]interface{}) {
	if userID == "" {
		return
	}
	name, _ := notes["billing_name"].(string)
	email, _ := notes["billing_email"].(string)
	phone, _ := notes["billing_phone"].(string)
	state, _ := notes["billing_state"].(string)
	city, _ := notes["billing_city"].(string)
	address, _ := notes["billing_address"].(string)
	pincode, _ := notes["billing_pincode"].(string)

	if name == "" && email == "" && phone == "" {
		return
	}

	p := &models.Profile{
		Name:    name,
		Email:   email,
		Phone:   phone,
		State:   state,
		City:    city,
		Address: address,
		Pincode: pincode,
	}

	existing, err := profileservice.GetByUserID(userID)
	if err != nil {
		p.UserID = userID
		err = profileservice.Create(p)
		if err != nil {
			fmt.Printf("DEBUG: Webhook failed to create profile for user %s: %v\n", userID, err)
		} else {
			fmt.Printf("DEBUG: Webhook created profile for user %s from payment notes\n", userID)
		}
	} else if existing != nil {
		err = profileservice.Update(userID, p)
		if err != nil {
			fmt.Printf("DEBUG: Webhook failed to update profile for user %s: %v\n", userID, err)
		} else {
			fmt.Printf("DEBUG: Webhook updated profile for user %s from payment notes\n", userID)
		}
	}
}
