package paymentctrl

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"os"
	"ticpin-backend/config"
	"ticpin-backend/models"
	bookingservice "ticpin-backend/services/bookings"
	paymentsvc "ticpin-backend/services/payment"
	passservice "ticpin-backend/services/pass"
	profileservice "ticpin-backend/services/profile"
	"time"

	"github.com/gofiber/fiber/v2"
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

	// SECURITY: Prevent duplicate webhook processing (idempotency)
	if paymentsvc.IsWebhookProcessed(event.ID) {
		fmt.Printf("DEBUG: Duplicate webhook detected and ignored: %s\n", event.ID)
		return c.Status(200).JSON(fiber.Map{"status": "ignored", "message": "duplicate webhook"})
	}

	// Mark this webhook as processed
	paymentsvc.MarkWebhookProcessed(event.ID)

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
				return c.Status(200).JSON(fiber.Map{"status": "ignored", "message": "no order data"})
			}
		}

		entity, ok := orderPayload["entity"].(map[string]interface{})
		if !ok {
			fmt.Println("DEBUG: Could not parse order entity")
			return c.Status(200).JSON(fiber.Map{"status": "ignored", "message": "no entity"})
		}

		orderID, _ := entity["id"].(string)
		if orderID == "" {
			fmt.Println("DEBUG: No order ID found in webhook")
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
			return c.Status(200).JSON(fiber.Map{"status": "received", "message": "pass processed"})

		case "event":
			var booking models.Booking
			if err := config.DB.Where("payment_id = ? OR order_id = ?", orderID, orderID).First(&booking).Error; err == nil {
				if paidAmount >= booking.GrandTotal-1.0 && paidAmount <= booking.GrandTotal+1.0 {
					result := config.DB.Model(&booking).Updates(map[string]interface{}{"status": "booked", "paid_at": now, "transaction_id": orderID, "payment_status": "booked"})
					if result.Error == nil && result.RowsAffected > 0 {
						fmt.Printf("DEBUG: Successfully updated event booking for Order ID: %s\n", orderID)
						go func() {
							bookingservice.SendConfirmationEmail(orderID, "events")
						}()
					}
				} else {
					fmt.Printf("WARNING: Razorpay Payment amount mismatch for Event Booking. Paid: %f, Expected: %f\n", paidAmount, booking.GrandTotal)
					config.DB.Model(&booking).Update("status", "failed")
				}
			}

		case "play":
			var booking models.PlayBooking
			if err := config.DB.Where("payment_id = ? OR order_id = ?", orderID, orderID).First(&booking).Error; err == nil {
				if paidAmount >= booking.GrandTotal-1.0 && paidAmount <= booking.GrandTotal+1.0 {
					result := config.DB.Model(&booking).Updates(map[string]interface{}{"status": "booked", "paid_at": now})
					if result.Error == nil && result.RowsAffected > 0 {
						fmt.Printf("DEBUG: Successfully updated play booking for Order ID: %s\n", orderID)
						go func() {
							bookingservice.SendConfirmationEmail(orderID, "play")
						}()
					}
				} else {
					fmt.Printf("WARNING: Razorpay Payment amount mismatch for Play Booking. Paid: %f, Expected: %f\n", paidAmount, booking.GrandTotal)
					config.DB.Model(&booking).Update("status", "failed")
				}
			}

		case "dining":
			var booking models.DiningBooking
			if err := config.DB.Where("payment_id = ? OR order_id = ?", orderID, orderID).First(&booking).Error; err == nil {
				if paidAmount >= booking.GrandTotal-1.0 && paidAmount <= booking.GrandTotal+1.0 {
					result := config.DB.Model(&booking).Updates(map[string]interface{}{"status": "booked", "paid_at": now})
					if result.Error == nil && result.RowsAffected > 0 {
						fmt.Printf("DEBUG: Successfully updated dining booking for Order ID: %s\n", orderID)
						go func() {
							bookingservice.SendConfirmationEmail(orderID, "dining")
						}()
					}
				} else {
					fmt.Printf("WARNING: Razorpay Payment amount mismatch for Dining Booking. Paid: %f, Expected: %f\n", paidAmount, booking.GrandTotal)
					config.DB.Model(&booking).Update("status", "failed")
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
					if paidAmount >= expectedAmount-1.0 && paidAmount <= expectedAmount+1.0 {
						updates := map[string]interface{}{"status": "booked", "paid_at": now}
						if t.category == "events" {
							updates["transaction_id"] = orderID
							updates["payment_status"] = "booked"
						}
						result := config.DB.Model(t.model).
							Where("payment_id = ? OR order_id = ?", orderID, orderID).
							Updates(updates)
						if result.Error == nil && result.RowsAffected > 0 {
							fmt.Printf("DEBUG: Successfully updated booking status for Order/Payment ID: %s in table: %s\n", orderID, t.category)
							go func(id string, cat string) {
								bookingservice.SendConfirmationEmail(id, cat)
							}(orderID, t.category)
							break
						}
					} else {
						fmt.Printf("WARNING: Razorpay Payment amount mismatch for default %s Booking. Paid: %f, Expected: %f\n", t.category, paidAmount, expectedAmount)
						config.DB.Model(t.model).Where("payment_id = ? OR order_id = ?", orderID, orderID).Update("status", "failed")
					}
				}
			}
		}

	case "payment.failed":
		paymentPayload, exists := event.Payload["payment"].(map[string]interface{})
		if !exists {
			fmt.Println("DEBUG: Required payment payload missing for payment.failed")
			return c.Status(200).JSON(fiber.Map{"status": "ignored", "message": "no payment data"})
		}

		entity, ok := paymentPayload["entity"].(map[string]interface{})
		if !ok {
			fmt.Println("DEBUG: Could not parse payment entity for payment.failed")
			return c.Status(200).JSON(fiber.Map{"status": "ignored", "message": "no payment entity"})
		}

		orderID, _ := entity["order_id"].(string)
		if orderID == "" {
			fmt.Println("DEBUG: No order ID found in payment.failed webhook")
			return c.Status(200).JSON(fiber.Map{"status": "ignored"})
		}

		fmt.Printf("DEBUG: Processing payment.failed for Order ID: %s\n", orderID)

		now := time.Now()
		updateFields := map[string]interface{}{"status": "failed", "failed_at": now}

		tables := []interface{}{&models.Booking{}, &models.PlayBooking{}, &models.DiningBooking{}}
		for _, m := range tables {
			result := config.DB.Model(m).
				Where("payment_id = ? OR order_id = ?", orderID, orderID).
				Updates(updateFields)
			if result.Error == nil && result.RowsAffected > 0 {
				fmt.Printf("DEBUG: Successfully updated booking status to 'failed' for Order ID: %s\n", orderID)
				break
			}
		}

	case "payment.created":
		fmt.Printf("DEBUG: Payment initiated - Order ID will be tracked\n")

	case "order.created":
		fmt.Printf("DEBUG: Order created - tracking order lifecycle\n")

	case "refund.processed":
		paymentPayload, exists := event.Payload["payment"].(map[string]interface{})
		if !exists {
			fmt.Println("DEBUG: Required payment payload missing for refund.processed")
			return c.Status(200).JSON(fiber.Map{"status": "ignored", "message": "no payment data"})
		}

		entity, ok := paymentPayload["entity"].(map[string]interface{})
		if !ok {
			fmt.Println("DEBUG: Could not parse payment entity for refund.processed")
			return c.Status(200).JSON(fiber.Map{"status": "ignored", "message": "no payment entity"})
		}

		orderID, _ := entity["order_id"].(string)
		if orderID == "" {
			fmt.Println("DEBUG: No order ID found in refund.processed webhook")
			return c.Status(200).JSON(fiber.Map{"status": "ignored"})
		}

		fmt.Printf("DEBUG: Processing refund.processed for Order ID: %s\n", orderID)

		now := time.Now()
		refundFields := map[string]interface{}{"status": "refunded", "refunded_at": now}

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

	case "settlement.completed":
		fmt.Printf("DEBUG: Settlement completed - useful for accounting\n")

	default:
		fmt.Printf("DEBUG: Unhandled Razorpay Webhook Event: %s\n", event.Event)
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
