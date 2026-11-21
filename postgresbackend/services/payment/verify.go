package payment

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"os"
	"strings"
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
	ID        string `json:"id"`
	Amount    int64  `json:"amount"`
	Currency  string `json:"currency"`
	Status    string `json:"status"`
	OrderID   string `json:"order_id"`
	Method    string `json:"method"`
	Captured  bool   `json:"captured"`
	Email     string `json:"email"`
	Contact   string `json:"contact"`
	CreatedAt int64  `json:"created_at"`
	Fee       int64  `json:"fee,omitempty"`
	Tax       int64  `json:"tax,omitempty"`
	ErrorCode string `json:"error_code,omitempty"`
	ErrorDesc string `json:"error_description,omitempty"`
}

// VerifyPaymentWithRazorpay verifies payment status with Razorpay
// Returns true only if payment was successfully captured
func VerifyPaymentWithRazorpay(paymentID string) (bool, error) {
	payment, err := getRazorpayPayment(paymentID)
	if err != nil {
		return false, err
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

// VerifyRazorpayPaymentForOrder verifies a captured payment is bound to the
// expected provider order and exact amount. Booking confirmation should use
// this instead of verifying payment ID and amount in separate API requests.
func VerifyRazorpayPaymentForOrder(paymentID, expectedOrderID string, expectedAmountInPaise int64) (bool, error) {
	if strings.TrimSpace(expectedOrderID) == "" {
		return false, errors.New("expected order_id cannot be empty")
	}
	payment, err := getRazorpayPayment(paymentID)
	if err != nil {
		return false, err
	}
	if payment.OrderID != expectedOrderID {
		return false, errors.New("payment order_id does not match booking order")
	}
	if !strings.EqualFold(payment.Currency, "INR") {
		return false, errors.New("payment currency is not INR")
	}
	if payment.Amount != expectedAmountInPaise {
		return false, fmt.Errorf("payment amount mismatch: got %d paise, expected %d paise", payment.Amount, expectedAmountInPaise)
	}
	if (payment.Status != "captured" && payment.Status != "authorized") || !payment.Captured {
		return false, fmt.Errorf("payment not captured: status=%s", payment.Status)
	}
	return true, nil
}

func getRazorpayPayment(paymentID string) (RazorpayPaymentResponse, error) {
	if paymentID == "" {
		return RazorpayPaymentResponse{}, errors.New("payment_id cannot be empty")
	}
	apiKey := os.Getenv("RAZORPAY_KEY_ID")
	if apiKey == "" {
		apiKey = os.Getenv("NEXT_PUBLIC_RAZORPAY_KEY_ID")
	}
	apiSecret := os.Getenv("RAZORPAY_KEY_SECRET")
	if apiKey == "" || apiSecret == "" {
		return RazorpayPaymentResponse{}, errors.New("razorpay credentials not configured: check RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET environment variables")
	}

	url := fmt.Sprintf("https://api.razorpay.com/v1/payments/%s", paymentID)
	req, err := http.NewRequest("GET", url, nil)
	if err != nil {
		return RazorpayPaymentResponse{}, fmt.Errorf("failed to create request: %w", err)
	}
	auth := base64.StdEncoding.EncodeToString([]byte(apiKey + ":" + apiSecret))
	req.Header.Add("Authorization", "Basic "+auth)
	req.Header.Add("Content-Type", "application/json")
	resp, err := (&http.Client{Timeout: 10 * time.Second}).Do(req)
	if err != nil {
		return RazorpayPaymentResponse{}, fmt.Errorf("payment verification request failed: %w", err)
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return RazorpayPaymentResponse{}, fmt.Errorf("failed to read response: %w", err)
	}
	var payment RazorpayPaymentResponse
	if err := json.Unmarshal(body, &payment); err != nil {
		return RazorpayPaymentResponse{}, fmt.Errorf("failed to parse payment response: %w", err)
	}
	if resp.StatusCode != http.StatusOK {
		return RazorpayPaymentResponse{}, fmt.Errorf("razorpay returned status %d: %s - %s", resp.StatusCode, payment.ErrorCode, payment.ErrorDesc)
	}
	if payment.ID != paymentID {
		return RazorpayPaymentResponse{}, errors.New("payment ID does not match requested payment")
	}
	return payment, nil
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

	// Verify exact amount in paise matches
	if payment.Amount != expectedAmountInPaise {
		return false, fmt.Errorf("amount mismatch: got %d paise, expected %d paise", payment.Amount, expectedAmountInPaise)
	}

	return true, nil
}

// VerifyPaymentWithCashfree verifies order status with Cashfree
func VerifyPaymentWithCashfree(orderID string) (bool, error) {
	if orderID == "" {
		return false, errors.New("order_id cannot be empty")
	}

	clientID := os.Getenv("CASHFREE_CLIENT_ID")
	clientSecret := os.Getenv("CASHFREE_CLIENT_SECRET")
	baseURL := os.Getenv("CASHFREE_PAYMENT_URL")
	if baseURL == "" {
		baseURL = defaultCashfreePaymentURL
	}
	if clientID == "" {
		clientID = defaultCashfreeClientID
	}
	if clientSecret == "" {
		clientSecret = defaultCashfreeClientSecret
	}

	url := fmt.Sprintf("%s/orders/%s", baseURL, orderID)
	req, err := http.NewRequest("GET", url, nil)
	if err != nil {
		return false, err
	}

	req.Header.Add("x-client-id", clientID)
	req.Header.Add("x-client-secret", clientSecret)
	req.Header.Add("x-api-version", "2023-08-01")
	req.Header.Add("Content-Type", "application/json")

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

	var result map[string]interface{}
	if err := json.Unmarshal(body, &result); err != nil {
		return false, err
	}

	if resp.StatusCode != 200 {
		return false, fmt.Errorf("cashfree returned status %d: %s", resp.StatusCode, string(body))
	}

	status, _ := result["order_status"].(string)
	if status != "PAID" {
		return false, fmt.Errorf("cashfree order not paid: status=%s", status)
	}

	return true, nil
}

// VerifyCashfreePaymentAmount checks if the paid amount matches expected amount
func VerifyCashfreePaymentAmount(orderID string, expectedAmount float64) (bool, error) {
	if orderID == "" {
		return false, errors.New("order_id cannot be empty")
	}

	clientID := os.Getenv("CASHFREE_CLIENT_ID")
	clientSecret := os.Getenv("CASHFREE_CLIENT_SECRET")
	baseURL := os.Getenv("CASHFREE_PAYMENT_URL")
	if baseURL == "" {
		baseURL = defaultCashfreePaymentURL
	}
	if clientID == "" {
		clientID = defaultCashfreeClientID
	}
	if clientSecret == "" {
		clientSecret = defaultCashfreeClientSecret
	}

	url := fmt.Sprintf("%s/orders/%s", baseURL, orderID)
	req, err := http.NewRequest("GET", url, nil)
	if err != nil {
		return false, err
	}

	req.Header.Add("x-client-id", clientID)
	req.Header.Add("x-client-secret", clientSecret)
	req.Header.Add("x-api-version", "2023-08-01")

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

	var result map[string]interface{}
	if err := json.Unmarshal(body, &result); err != nil {
		return false, err
	}

	if resp.StatusCode != 200 {
		return false, fmt.Errorf("cashfree returned status %d", resp.StatusCode)
	}

	orderAmount, ok := result["order_amount"].(float64)
	if !ok {
		if amountVal, exists := result["order_amount"]; exists {
			switch v := amountVal.(type) {
			case float64:
				orderAmount = v
			case float32:
				orderAmount = float64(v)
			case int:
				orderAmount = float64(v)
			case int64:
				orderAmount = float64(v)
			}
		}
	}

	// Verify exact amount matches (converted to paise)
	orderPaise := int64(math.Round(orderAmount * 100))
	expectedPaise := int64(math.Round(expectedAmount * 100))
	if orderPaise != expectedPaise {
		return false, fmt.Errorf("amount mismatch: got %.2f (paise: %d), expected %.2f (paise: %d)", orderAmount, orderPaise, expectedAmount, expectedPaise)
	}

	return true, nil
}
