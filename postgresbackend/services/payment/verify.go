package payment

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"time"
)

// RazorpayPaymentStatus represents payment status from Razorpay
type RazorpayPaymentStatus string

const (
	PaymentCaptured   RazorpayPaymentStatus = "captured"
	PaymentFailed     RazorpayPaymentStatus = "failed"
	PaymentAuthorized RazorpayPaymentStatus = "authorized"
	PaymentPending    RazorpayPaymentStatus = "pending"
)

// RazorpayPaymentResponse represents payment data from Razorpay API
type RazorpayPaymentResponse struct {
	ID        string  `json:"id"`
	Amount    int64   `json:"amount"`
	Currency  string  `json:"currency"`
	Status    string  `json:"status"`
	OrderID   string  `json:"order_id"`
	Method    string  `json:"method"`
	Captured  bool    `json:"captured"`
	Email     string  `json:"email"`
	Contact   string  `json:"contact"`
	CreatedAt int64   `json:"created_at"`
	Fee       int64   `json:"fee,omitempty"`
	Tax       int64   `json:"tax,omitempty"`
	ErrorCode string  `json:"error_code,omitempty"`
	ErrorDesc string  `json:"error_description,omitempty"`
}

// VerifyPaymentWithRazorpay verifies payment status with Razorpay
// Returns true only if payment was successfully captured
func VerifyPaymentWithRazorpay(paymentID string) (bool, error) {
	if paymentID == "" {
		return false, errors.New("payment_id cannot be empty")
	}

	apiKey := os.Getenv("RAZORPAY_KEY_ID")
	if apiKey == "" {
		apiKey = os.Getenv("NEXT_PUBLIC_RAZORPAY_KEY_ID")
	}
	apiSecret := os.Getenv("RAZORPAY_KEY_SECRET")

	if apiKey == "" || apiSecret == "" {
		return false, errors.New("razorpay credentials not configured: check RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET environment variables")
	}

	// Create request to Razorpay API
	url := fmt.Sprintf("https://api.razorpay.com/v1/payments/%s", paymentID)

	req, err := http.NewRequest("GET", url, nil)
	if err != nil {
		return false, fmt.Errorf("failed to create request: %w", err)
	}

	// Basic auth with Razorpay credentials
	auth := base64.StdEncoding.EncodeToString([]byte(apiKey + ":" + apiSecret))
	req.Header.Add("Authorization", "Basic "+auth)
	req.Header.Add("Content-Type", "application/json")

	// Execute request with timeout
	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return false, fmt.Errorf("payment verification request failed: %w", err)
	}
	defer resp.Body.Close()

	// Read response body
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return false, fmt.Errorf("failed to read response: %w", err)
	}

	// Parse response
	var payment RazorpayPaymentResponse
	if err := json.Unmarshal(body, &payment); err != nil {
		return false, fmt.Errorf("failed to parse payment response: %w", err)
	}

	// Check HTTP status
	if resp.StatusCode != 200 {
		return false, fmt.Errorf("razorpay returned status %d: %s - %s", 
			resp.StatusCode, payment.ErrorCode, payment.ErrorDesc)
	}

	// Verify payment ID matches (prevent payment ID swapping)
	if payment.ID != paymentID {
		return false, fmt.Errorf("payment ID mismatch: received %s, expected %s", payment.ID, paymentID)
	}

	// Only accept if payment is captured or authorized
	// Captured = payment completed
	// Authorized = payment approved but not yet captured
	if payment.Status != "captured" && payment.Status != "authorized" {
		return false, fmt.Errorf("payment not captured: status=%s", payment.Status)
	}

	if !payment.Captured {
		return false, errors.New("payment not marked as captured")
	}

	return true, nil
}

// VerifyPaymentAmount checks if payment amount matches expected amount
// This helps prevent amount tampering
func VerifyPaymentAmount(paymentID string, expectedAmountInPaise int64) (bool, error) {
	if paymentID == "" {
		return false, errors.New("payment_id cannot be empty")
	}

	apiKey := os.Getenv("RAZORPAY_KEY_ID")
	if apiKey == "" {
		apiKey = os.Getenv("NEXT_PUBLIC_RAZORPAY_KEY_ID")
	}
	apiSecret := os.Getenv("RAZORPAY_KEY_SECRET")

	if apiKey == "" || apiSecret == "" {
		return false, errors.New("razorpay credentials not configured: check RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET environment variables")
	}

	url := fmt.Sprintf("https://api.razorpay.com/v1/payments/%s", paymentID)

	req, err := http.NewRequest("GET", url, nil)
	if err != nil {
		return false, err
	}

	auth := base64.StdEncoding.EncodeToString([]byte(apiKey + ":" + apiSecret))
	req.Header.Add("Authorization", "Basic "+auth)

	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return false, err
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return false, err
	}

	var payment RazorpayPaymentResponse
	if err := json.Unmarshal(body, &payment); err != nil {
		return false, err
	}

	if resp.StatusCode != 200 {
		return false, fmt.Errorf("razorpay error: %s", payment.ErrorDesc)
	}

	// Verify amount matches (within 1 paise tolerance for rounding)
	if payment.Amount < expectedAmountInPaise-1 || payment.Amount > expectedAmountInPaise+1 {
		return false, fmt.Errorf("amount mismatch: got %d, expected %d", payment.Amount, expectedAmountInPaise)
	}

	return true, nil
}
