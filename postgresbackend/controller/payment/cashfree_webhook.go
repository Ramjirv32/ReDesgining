package paymentctrl

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"fmt"
	stdlog "log"
	"math"
	"os"
	"strings"
	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	bookingservice "ticpin-backend/services/booking"
	couponsvc "ticpin-backend/services/coupon"
	attendessvc "ticpin-backend/services/organizer/attendes"
	passservice "ticpin-backend/services/pass"
	paymentsvc "ticpin-backend/services/payment"
	"time"

	"github.com/gofiber/fiber/v2"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

func cashfreeWebhookKey(eventName, orderID, paymentID, status string) string {
	return fmt.Sprintf("%s|%s|%s|%s", eventName, orderID, paymentID, status)
}

func CashfreeWebhook(c *fiber.Ctx) error {
	signature := c.Get("x-webhook-signature")
	secret := os.Getenv("CASHFREE_CLIENT_SECRET")
	if secret == "" {
		secret = paymentsvc.DefaultCashfreeClientSecret()
	}

	body := c.Body()
	timestamp := c.Get("x-webhook-timestamp")

	dataStr := timestamp + string(body)
	h := hmac.New(sha256.New, []byte(secret))
	h.Write([]byte(dataStr))
	expectedSignature := base64.StdEncoding.EncodeToString(h.Sum(nil))

	if signature == "" || signature != expectedSignature {
		fmt.Printf("DEBUG: Cashfree Webhook Signature Mismatch - Got: %s, Expected: %s\n", signature, expectedSignature)
		return c.Status(400).JSON(fiber.Map{"error": "invalid signature"})
	}

	var payload struct {
		EventName string `json:"event_name"`
		Data      struct {
			Order struct {
				OrderID     string  `json:"order_id"`
				OrderAmount float64 `json:"order_amount"`
			} `json:"order"`
			Payment struct {
				CFPaymentID   interface{} `json:"cf_payment_id"`
				PaymentStatus string      `json:"payment_status"`
				PaymentAmount float64     `json:"payment_amount"`
			} `json:"payment"`
		} `json:"data"`
	}

	if err := c.BodyParser(&payload); err != nil {
		fmt.Printf("DEBUG: Cashfree Webhook Parse Error: %v\n", err)
		return c.Status(400).JSON(fiber.Map{"error": "cannot parse body"})
	}

	orderID := payload.Data.Order.OrderID
	paymentID := ""
	if payload.Data.Payment.CFPaymentID != nil {
		paymentID = fmt.Sprintf("%v", payload.Data.Payment.CFPaymentID)
	}
	status := payload.Data.Payment.PaymentStatus
	webhookKey := cashfreeWebhookKey(payload.EventName, orderID, paymentID, status)

	fmt.Printf("DEBUG: Received Cashfree Webhook: %s for Order: %s (Status: %s)\n", payload.EventName, orderID, status)

	if orderID == "" {
		return c.Status(200).JSON(fiber.Map{"status": "ignored", "message": "no order_id"})
	}

	// Idempotency check: process exactly once
	if paymentsvc.IsWebhookProcessed(webhookKey) {
		fmt.Printf("DEBUG: Duplicate Cashfree webhook detected and ignored for Order: %s\n", orderID)
		return c.Status(200).JSON(fiber.Map{"status": "ignored", "message": "duplicate webhook"})
	}
	processedSuccessfully := false
	defer func() {
		if processedSuccessfully {
			paymentsvc.MarkWebhookProcessed(webhookKey)
		}
	}()

	paidAmount := payload.Data.Payment.PaymentAmount
	if paidAmount <= 0 {
		paidAmount = payload.Data.Order.OrderAmount
	}

	// Handle pass creation if it's a pass payment
	if status == "SUCCESS" {
		if strings.HasPrefix(orderID, "pass_") {
			parts := strings.Split(orderID, "_")
			if len(parts) >= 2 {
				userID := parts[1]
				if paidAmount < passservice.PassPrice-0.01 || paidAmount > passservice.PassPrice+0.01 {
					fmt.Printf("WARNING: Cashfree Pass price mismatch. Paid: %f, Expected: %f\n", paidAmount, passservice.PassPrice)
					processedSuccessfully = true
					return c.Status(200).JSON(fiber.Map{"status": "ignored", "message": "payment amount mismatch"})
				}
				_, err := passservice.Apply(userID, orderID, "", orderID, models.TicpinPass{
					Status: "active",
					Price:  paidAmount,
				})
				if err != nil {
					fmt.Printf("DEBUG: Error creating pass from cashfree webhook: %v\n", err)
				} else {
					fmt.Printf("DEBUG: Successfully created pass for User: %s via Cashfree\n", userID)
					processedSuccessfully = true
					return c.Status(200).JSON(fiber.Map{"status": "received", "message": "pass created"})
				}
			}
		}
	}

	var newStatus string
	if status == "SUCCESS" {
		newStatus = "booked"
	} else if status == "FAILED" || status == "CANCELLED" {
		newStatus = "failed"
	} else {
		processedSuccessfully = true
		return c.Status(200).JSON(fiber.Map{"status": "ignored", "message": "unhandled status"})
	}

	now := time.Now()

	// Update across all booking tables
	updateFields := map[string]interface{}{
		"status":     newStatus,
		"payment_id": paymentID,
	}
	if newStatus == "booked" {
		updateFields["paid_at"] = now
	}

	tables := []struct {
		model    interface{}
		category string
	}{
		{&models.PlayBooking{}, "play"},
		{&models.Booking{}, "events"},
		{&models.DiningBooking{}, "dining"},
	}

	for _, t := range tables {
		if newStatus == "booked" {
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
				if paidPaise != expectedPaise {
					fmt.Printf("WARNING: Cashfree Payment amount mismatch for %s Booking. Paid: %f (paise: %d), Expected: %f (paise: %d)\n", t.category, paidAmount, paidPaise, expectedAmount, expectedPaise)
					config.DB.Model(t.model).Where("(payment_id = ? OR order_id = ?) AND status = 'pending'", orderID, orderID).Update("status", "failed")
					processedSuccessfully = true
					continue
				}
			}
		}

		fieldsToUpdate := make(map[string]interface{})
		for k, v := range updateFields {
			fieldsToUpdate[k] = v
		}
		if t.category == "events" {
			fieldsToUpdate["transaction_id"] = paymentID
			fieldsToUpdate["payment_status"] = newStatus

			if newStatus == "booked" {
				var rowsUpdated int64
				var confirmedBooking models.Booking
				txErr := config.DB.Transaction(func(tx *gorm.DB) error {
					var candidate models.Booking
					if err := tx.Where("payment_id = ? OR order_id = ?", orderID, orderID).First(&candidate).Error; err != nil {
						return err
					}
					if err := tx.Exec("SELECT pg_advisory_xact_lock(hashtext(?))", "event_booking:"+candidate.EventID).Error; err != nil {
						return err
					}
					var booking models.Booking
					if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ?", candidate.ID).First(&booking).Error; err != nil {
						return err
					}
					if booking.Status == "booked" || booking.Status == "confirmed" {
						return nil
					}
					if booking.Status != "pending" && booking.Status != "failed" {
						return nil
					}
					now := time.Now()
					var reservation models.EventReservation
					resErr := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where(
						"booking_id = ? AND event_id = ? AND user_id = ? AND status IN ('PENDING', 'PENDING_PAYMENT')",
						booking.ID, booking.EventID, booking.UserID,
					).First(&reservation).Error
					if resErr != nil {
						resErr = tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where(
							"booking_id = ? AND event_id = ? AND user_id = ? AND ((status = 'PENDING' AND expires_at > ?) OR (status = 'PENDING_PAYMENT' AND payment_expires_at > ?))",
							booking.ID, booking.EventID, booking.UserID, now, now,
						).First(&reservation).Error
					}
					if resErr != nil {
						stdlog.Printf("[CRITICAL_PAYMENT_RECOVERY] Cashfree payment captured but reservation expired for booking %s", booking.ID)
					}
					fieldsToUpdate["paid_at"] = now
					result := tx.Model(&models.Booking{}).
						Where("id = ? AND status IN ('pending', 'failed')", booking.ID).
						Updates(fieldsToUpdate)
					if result.Error != nil {
						return result.Error
					}
					rowsUpdated = result.RowsAffected
					if rowsUpdated > 0 {
						if resErr == nil {
							resUp := tx.Model(&reservation).Updates(map[string]interface{}{"status": "CONFIRMED"})
							if resUp.Error != nil {
								return resUp.Error
							}
						}
						booking.Status = "booked"
						confirmedBooking = booking
						if booking.CouponCode != "" {
							var dbCoupon models.Coupon
							if err := tx.Where("code = ?", booking.CouponCode).First(&dbCoupon).Error; err == nil {
								_ = couponsvc.IncrementUsageTx(tx, dbCoupon.ID, dbCoupon.MaxUses, booking.UserID, booking.UserEmail, booking.ID, booking.GrandTotal)
							}
						}
					}
					return nil
				})
				if txErr == nil {
					fmt.Printf("DEBUG: Cashfree Webhook processed for events (updated: %v)\n", rowsUpdated > 0)
					processedSuccessfully = true
					if rowsUpdated > 0 {
						cm := cache.NewCacheManager()
						cm.InvalidateEntityType("event")
						attendessvc.InvalidateOrganizerEventCaches(confirmedBooking.OrganizerID, confirmedBooking.EventID)
						go func(id string, cat string) {
							bookingservice.SendConfirmationEmailWithRetry(id, cat)
						}(confirmedBooking.ID, t.category)
					}
				} else {
					fmt.Printf("ERROR: Cashfree event payment captured but confirmation failed: %v\n", txErr)
					return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "booking confirmation failed"})
				}
				continue
			} else {
				// For failed events
				result := config.DB.Model(t.model).
					Where("(payment_id = ? OR order_id = ?) AND status = 'pending'", orderID, orderID).
					Updates(fieldsToUpdate)
				if result.Error == nil {
					processedSuccessfully = true
				}
				continue
			}
		}

		if t.category == "play" {
			if newStatus == "booked" {
				var booking models.PlayBooking
				if err := config.DB.Where("payment_id = ? OR order_id = ?", orderID, orderID).First(&booking).Error; err != nil {
					continue
				}
				if booking.Status == "booked" || booking.Status == "confirmed" {
					processedSuccessfully = true
					continue
				}
				txErr := config.DB.Transaction(func(tx *gorm.DB) error {
					_, err := bookingservice.ConfirmPlayBookingTx(tx, booking.ID, booking.UserID, booking.PlayID, paymentID, "cashfree", false)
					return err
				})
				if txErr != nil {
					fmt.Printf("ERROR: Cashfree payment captured for play booking %s but booking confirmation failed: %v\n", booking.ID, txErr)
					return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "booking confirmation failed"})
				}
				processedSuccessfully = true
				go func(id string) {
					if err := bookingservice.SendConfirmationEmail(id, "play"); err != nil {
						fmt.Printf("DEBUG: Error sending play confirmation email via Cashfree: %v\n", err)
					}
				}(booking.ID)
				continue
			}
			result := config.DB.Model(&models.PlayBooking{}).
				Where("(payment_id = ? OR order_id = ?) AND status = 'pending'", orderID, orderID).
				Updates(fieldsToUpdate)
			if result.Error == nil {
				processedSuccessfully = true
			}
			continue
		}

		if t.category == "dining" {
			result := config.DB.Model(&models.DiningBooking{}).
				Where("(payment_id = ? OR order_id = ?) AND status = 'pending'", orderID, orderID).
				Updates(fieldsToUpdate)
			if result.Error == nil {
				processedSuccessfully = true
				if newStatus == "booked" && result.RowsAffected > 0 {
					var booking models.DiningBooking
					if err := config.DB.Where("payment_id = ? OR order_id = ?", paymentID, orderID).First(&booking).Error; err == nil {
						go func(id string) {
							if err := bookingservice.SendConfirmationEmail(id, "dining"); err != nil {
								fmt.Printf("DEBUG: Error sending dining confirmation email via Cashfree: %v\n", err)
							}
						}(booking.ID)
					}
				}
			}
			continue
		}

		result := config.DB.Model(t.model).
			Where("(payment_id = ? OR order_id = ?) AND status = 'pending'", orderID, orderID).
			Updates(fieldsToUpdate)
		if result.Error == nil && result.RowsAffected > 0 {
			fmt.Printf("DEBUG: Cashfree Webhook processed successfully for table: %s\n", t.category)
			processedSuccessfully = true
			if newStatus == "booked" {
				go func(id string, cat string) {
					err := bookingservice.SendConfirmationEmail(id, cat)
					if err != nil {
						fmt.Printf("DEBUG: Error sending confirmation email via Cashfree: %v\n", err)
					}
				}(orderID, t.category)
			}
		} else if result.Error == nil {
			processedSuccessfully = true
		}
	}

	return c.Status(200).JSON(fiber.Map{
		"status":  "received",
		"message": "webhook processed successfully",
	})
}
