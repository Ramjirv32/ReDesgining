package paymentctrl

import (
	"fmt"
	"strconv"
	"ticpin-backend/config"
	"ticpin-backend/models"
	passservice "ticpin-backend/services/pass"
	"ticpin-backend/services/payment"
	"ticpin-backend/services/pricing"
	"time"

	"github.com/gofiber/fiber/v2"
)

func CreateOrderHandler(c *fiber.Ctx) error {
	var req struct {
		Amount        float64           `json:"amount"`
		CustomerID    string            `json:"customer_id"`
		CustomerEmail string            `json:"customer_email"`
		CustomerPhone string            `json:"customer_phone"`
		ReturnURL     string            `json:"return_url"`
		Type          string            `json:"type"`
		Notes         map[string]string `json:"notes"`
	}

	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	authUserID, _ := c.Locals("userId").(string)
	if authUserID != "" {
		req.CustomerID = authUserID
	}

	if req.Amount <= 0 {
		return c.Status(400).JSON(fiber.Map{"error": "amount must be positive"})
	}

	if req.CustomerPhone == "" {
		return c.Status(400).JSON(fiber.Map{"error": "customer_phone is required"})
	}

	if req.Type == "pass" && req.CustomerID != "" {
		existingPass, err := passservice.GetActiveByUserID(req.CustomerID)
		if err == nil && existingPass != nil {
			return c.Status(400).JSON(fiber.Map{
				"error": "You already have an active Ticpin Pass. You can only have one active pass at a time.",
				"code":  "ACTIVE_PASS_EXISTS",
			})
		}
	}

	bookingType := req.Type
	if bookingType == "" {
		bookingType = "booking"
	}
	orderID := fmt.Sprintf("TICPIN_%s_%d", bookingType, time.Now().UnixMilli())
	if bookingType == "pass" && req.CustomerID != "" {
		orderID = fmt.Sprintf("pass_%s_%d", req.CustomerID, time.Now().Unix()%10000)
	}

	notes := req.Notes
	if notes == nil {
		notes = make(map[string]string)
	}
	if req.Type != "" {
		notes["booking_type"] = req.Type
	}

	// Server-side authoritative amount recalculation for event bookings to prevent client-side amount tampering
	if req.Type == "event" || notes["event_id"] != "" || notes["reservation_id"] != "" {
		eventID := notes["event_id"]
		if eventID != "" {
			var donationAmount float64
			if dStr, ok := notes["donation_amount"]; ok && dStr != "" {
				donationAmount, _ = strconv.ParseFloat(dStr, 64)
			}
			pricingRes, err := pricing.CalculateEventPricing(pricing.EventPricingParams{
				UserID:         req.CustomerID,
				UserEmail:      req.CustomerEmail,
				EventID:        eventID,
				ReservationID:  notes["reservation_id"],
				CouponCode:     notes["coupon_code"],
				OfferID:        notes["offer_id"],
				UseTicpass:     notes["use_ticpass"] == "true",
				DonationAmount: donationAmount,
				BillingState:   notes["billing_state"],
			})
			if err != nil {
				return c.Status(400).JSON(fiber.Map{"error": "Failed to calculate booking amount: " + err.Error()})
			}
			if pricingRes != nil && pricingRes.GrandTotal > 0 {
				req.Amount = pricingRes.GrandTotal
			}
		}
	}

	var gateway payment.GatewayType
	if req.Type == "play" {
		gateway = payment.GetPaymentGatewayForPlay()
	} else {
		gateway = payment.GetPaymentGateway()
	}

	result, err := payment.CreateOrderWithGateway(payment.OrderRequest{
		OrderID:       orderID,
		OrderAmount:   req.Amount,
		Currency:      "INR",
		CustomerID:    req.CustomerID,
		CustomerEmail: req.CustomerEmail,
		CustomerPhone: req.CustomerPhone,
		ReturnURL:     req.ReturnURL,
		Notes:         notes,
	}, gateway)

	if err != nil {
		fmt.Printf("ERROR: payment.CreateOrderWithGateway failed: %v\n", err)
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	return c.JSON(result)
}

func VerifyPassHandler(c *fiber.Ctx) error {
	var req struct {
		RazorpayPaymentID string `json:"razorpay_payment_id"`
		RazorpayOrderID   string `json:"razorpay_order_id"`
		RazorpaySignature string `json:"razorpay_signature"`
		UserID            string `json:"user_id"`
		Email             string `json:"email"`
		Phone             string `json:"phone"`
	}

	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request"})
	}

	authUserID, _ := c.Locals("userId").(string)
	if authUserID != "" {
		req.UserID = authUserID
	}
	if req.UserID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "user_id is required"})
	}

	isValid := payment.VerifyRazorpaySignature(req.RazorpayOrderID, req.RazorpayPaymentID, req.RazorpaySignature)
	if !isValid {
		fmt.Printf("DEBUG: Invalid signature - order:%s payment:%s\n", req.RazorpayOrderID, req.RazorpayPaymentID)
		return c.Status(400).JSON(fiber.Map{"error": "invalid payment signature"})
	}

	p, err := passservice.Apply(req.UserID, req.RazorpayPaymentID, req.Phone, req.RazorpayOrderID, models.TicpinPass{
		Price: 1,
	})
	if err != nil {
		fmt.Printf("DEBUG: Failed to activate pass for user %s: %v\n", req.UserID, err)
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	emailTo := req.Email
	userPhone := req.Phone
	orderID := req.RazorpayOrderID
	go func() {
		now := time.Now()
		data := config.BookingEmailData{
			Day:        now.Format("Monday"),
			Date:       now.Format("02"),
			Month:      now.Format("January"),
			Time:       now.Format("03:04 PM"),
			PassName:   "Ticpin Pass",
			PurchaseID: orderID,
			UserPhone:  userPhone,
		}
		if err := config.SendPassConfirmationEmail(emailTo, data); err != nil {
			fmt.Printf("DEBUG: Pass confirmation email failed for %s: %v (pass already activated)\n", emailTo, err)
		} else {
			fmt.Printf("DEBUG: Pass confirmation email sent to %s\n", emailTo)
		}
	}()

	return c.JSON(fiber.Map{
		"success": true,
		"pass":    p,
	})
}

// CheckOrderStatusHandler checks payment status for a specific order on demand
func CheckOrderStatusHandler(c *fiber.Ctx) error {
	orderID := c.Query("order_id")
	if orderID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "order_id is required"})
	}

	isPaid, paymentID, bookingID := payment.ReconcileOrderByID(orderID)
	if isPaid {
		return c.JSON(fiber.Map{
			"status":     "PAID",
			"payment_id": paymentID,
			"booking_id": bookingID,
		})
	}

	return c.JSON(fiber.Map{
		"status": "PENDING",
	})
}

// CheckMobileOrderStatusHandler reconciles only a booking owned by the signed-in
// mobile user. The legacy public status endpoint remains available to web flows.
func CheckMobileOrderStatusHandler(c *fiber.Ctx) error {
	orderID := c.Query("order_id")
	if orderID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "order_id is required"})
	}
	userID, _ := c.Locals("userId").(string)
	if userID == "" {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "unauthorized"})
	}

	paid, paymentID, bookingID := payment.ReconcileOrderByIDForUser(orderID, userID)
	if paid {
		return c.JSON(fiber.Map{"status": "PAID", "payment_id": paymentID, "booking_id": bookingID})
	}
	return c.JSON(fiber.Map{"status": "PENDING"})
}
