package paymentctrl

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"fmt"
	"os"
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/models"
	bookingservice "ticpin-backend/services/booking"
	passservice "ticpin-backend/services/pass"
	"time"

	"github.com/gofiber/fiber/v2"
)

func CashfreeWebhook(c *fiber.Ctx) error {
	signature := c.Get("x-webhook-signature")
	secret := os.Getenv("CASHFREE_CLIENT_SECRET")

	if secret == "" {
		fmt.Println("CRITICAL: CASHFREE_CLIENT_SECRET is not set")
		return c.Status(500).JSON(fiber.Map{"error": "cashfree secret not configured"})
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
				OrderID string `json:"order_id"`
			} `json:"order"`
			Payment struct {
				CFPaymentID   interface{} `json:"cf_payment_id"`
				PaymentStatus string      `json:"payment_status"`
			} `json:"payment"`
		} `json:"data"`
	}

	if err := c.BodyParser(&payload); err != nil {
		fmt.Printf("DEBUG: Cashfree Webhook Parse Error: %v\n", err)
		return c.Status(400).JSON(fiber.Map{"error": "cannot parse body"})
	}

	orderID := payload.Data.Order.OrderID
	paymentID := fmt.Sprintf("%v", payload.Data.Payment.CFPaymentID)
	status := payload.Data.Payment.PaymentStatus

	fmt.Printf("DEBUG: Received Cashfree Webhook: %s for Order: %s (Status: %s)\n", payload.EventName, orderID, status)

	if orderID == "" {
		return c.Status(200).JSON(fiber.Map{"status": "ignored", "message": "no order_id"})
	}

	// Handle pass creation if it's a pass payment
	if status == "SUCCESS" {
		if strings.HasPrefix(orderID, "pass_") {
			parts := strings.Split(orderID, "_")
			if len(parts) >= 2 {
				userID := parts[1]
				_, err := passservice.Apply(userID, orderID, "", orderID, models.TicpinPass{
					Status: "active",
				})
				if err != nil {
					fmt.Printf("DEBUG: Error creating pass from cashfree webhook: %v\n", err)
				} else {
					fmt.Printf("DEBUG: Successfully created pass for User: %s via Cashfree\n", userID)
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
		return c.Status(200).JSON(fiber.Map{"status": "ignored", "message": "unhandled status"})
	}

	now := time.Now()

	// Update across all booking tables
	updateFields := map[string]interface{}{
		"status":     newStatus,
		"payment_id": paymentID,
		"paid_at":    now,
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
		fieldsToUpdate := make(map[string]interface{})
		for k, v := range updateFields {
			fieldsToUpdate[k] = v
		}
		if t.category == "events" {
			fieldsToUpdate["transaction_id"] = paymentID
			fieldsToUpdate["payment_status"] = newStatus
		}
		result := config.DB.Model(t.model).
			Where("payment_id = ? OR order_id = ?", orderID, orderID).
			Updates(fieldsToUpdate)
		if result.Error == nil && result.RowsAffected > 0 {
			fmt.Printf("DEBUG: Cashfree Webhook processed successfully for table: %s\n", t.category)
			if newStatus == "booked" {
				go func(id string, cat string) {
					err := bookingservice.SendConfirmationEmail(id, cat)
					if err != nil {
						fmt.Printf("DEBUG: Error sending confirmation email via Cashfree: %v\n", err)
					}
				}(orderID, t.category)
			}
		}
	}

	return c.Status(200).JSON(fiber.Map{
		"status":  "received",
		"message": "webhook processed successfully",
	})
}
