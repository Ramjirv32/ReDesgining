package payment

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"math/rand"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"
)

type GatewayType string

const (
	GatewayCashfree             GatewayType = "cashfree"
	GatewayRazorpay             GatewayType = "razorpay"
	defaultCashfreeClientID                 = "CF1205067D886NCG141OC73AAR5P0"
	defaultCashfreeClientSecret             = "cfsk_ma_prod_73f20c5b67cf30edc26a08467e5270fd_07488959"
	defaultCashfreePaymentURL               = "https://api.cashfree.com/pg"
)

func DefaultCashfreeClientSecret() string {
	return defaultCashfreeClientSecret
}

var (
	httpClient = &http.Client{
		Timeout: 30 * time.Second,
		Transport: &http.Transport{
			MaxIdleConns:        100,
			MaxIdleConnsPerHost: 10,
			IdleConnTimeout:     90 * time.Second,
		},
	}
	// Track last gateway for alternating pattern
	lastGateway GatewayType = GatewayRazorpay
)

// GetPaymentGatewayAlternating returns alternating gateway: Razorpay -> Cashfree -> Razorpay -> Cashfree
func GetPaymentGatewayAlternating() GatewayType {
	if lastGateway == GatewayRazorpay {
		lastGateway = GatewayCashfree
		fmt.Println("DEBUG: [PAYMENT_GATEWAY] Alternating: CASHFREE")
		return GatewayCashfree
	}
	lastGateway = GatewayRazorpay
	fmt.Println("DEBUG: [PAYMENT_GATEWAY] Alternating: RAZORPAY")
	return GatewayRazorpay
}

// GetPaymentGatewayWeighted uses random weighting (original behavior)
func GetPaymentGatewayWeighted() GatewayType {
	weightStr := os.Getenv("PAYMENT_TRAFFIC_WEIGHT_CASHFREE")
	weight := 0.5
	if weightStr != "" {
		if w, err := strconv.ParseFloat(weightStr, 64); err == nil {
			weight = w
		} else {
			fmt.Printf("DEBUG: Error parsing PAYMENT_TRAFFIC_WEIGHT_CASHFREE: %v\n", err)
		}
	}

	r := rand.Float64()
	fmt.Printf("DEBUG: [PAYMENT_GATEWAY] Raw Weight Env: '%s', Parsed Weight: %.2f, Random: %.4f\n", weightStr, weight, r)

	if r < weight {
		fmt.Println("DEBUG: [PAYMENT_GATEWAY] Decision: CASHFREE")
		return GatewayCashfree
	}
	fmt.Println("DEBUG: [PAYMENT_GATEWAY] Decision: RAZORPAY")
	return GatewayRazorpay
}

// GetPaymentGateway is the default selector - uses alternating for play, weighted for others
func GetPaymentGateway() GatewayType {
	return GatewayRazorpay
}

// GetPaymentGatewayForPlay uses alternating pattern: Razorpay -> Cashfree -> Razorpay -> Cashfree
func GetPaymentGatewayForPlay() GatewayType {
	return GatewayRazorpay
}

type OrderRequest struct {
	OrderID       string
	OrderAmount   float64
	Currency      string
	CustomerID    string
	CustomerEmail string
	CustomerPhone string
	ReturnURL     string
	Notes         map[string]string
}

type OrderResponse struct {
	Gateway     GatewayType `json:"gateway"`
	OrderID     string      `json:"order_id"`
	SessionID   string      `json:"payment_session_id,omitempty"`
	RazorpayKey string      `json:"razorpay_key,omitempty"`
}

func CreateOrderCashfree(req OrderRequest) (*OrderResponse, error) {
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

	fmt.Printf("DEBUG: Cashfree API - ClientID: %s, BaseURL: %s\n", clientID, baseURL)
	if clientID == "" {
		fmt.Println("DEBUG: WARNING - CASHFREE_CLIENT_ID is empty!")
	}

	expiry := time.Now().Add(30 * time.Minute).In(time.FixedZone("IST", 5*3600+30*60)).
		Format("2006-01-02T15:04:05-07:00")

	orderAmount := req.OrderAmount
	if orderAmount < 1.0 && orderAmount > 0 {
		orderAmount = 1.0 // Cashfree requires minimum ₹1.00
	}

	payload := map[string]interface{}{
		"order_id":          req.OrderID,
		"order_amount":      orderAmount,
		"order_currency":    req.Currency,
		"order_expiry_time": expiry,
		"customer_details": map[string]string{
			"customer_id":    req.CustomerID,
			"customer_email": req.CustomerEmail,
			"customer_phone": req.CustomerPhone,
		},
	}
	if req.ReturnURL != "" {
		payload["order_meta"] = map[string]string{
			"return_url": req.ReturnURL + "?order_id={order_id}&order_token={order_token}",
		}
	}

	jsonPayload, _ := json.Marshal(payload)
	fmt.Printf("DEBUG: Cashfree Request Payload: %s\n", string(jsonPayload))

	httpReq, err := http.NewRequest("POST", baseURL+"/orders", bytes.NewBuffer(jsonPayload))
	if err != nil {
		return nil, err
	}

	httpReq.Header.Add("x-client-id", clientID)
	httpReq.Header.Add("x-client-secret", clientSecret)
	httpReq.Header.Add("x-api-version", "2023-08-01")
	httpReq.Header.Add("Content-Type", "application/json")

	fmt.Printf("DEBUG: Cashfree Request URL: %s\n", httpReq.URL.String())
	fmt.Printf("DEBUG: Cashfree Request Headers: %+v\n", httpReq.Header)

	resp, err := httpClient.Do(httpReq)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(resp.Body)
	fmt.Printf("DEBUG: Cashfree Response Status: %d\n", resp.StatusCode)
	fmt.Printf("DEBUG: Cashfree Response Body: %s\n", string(body))

	var result map[string]interface{}
	if err := json.Unmarshal(body, &result); err != nil {
		return nil, fmt.Errorf("cashfree response parse error: %s", string(body))
	}

	// Check for error response
	if resp.StatusCode != 200 {
		return nil, fmt.Errorf("cashfree order creation failed: %s", string(body))
	}

	sessionID, _ := result["payment_session_id"].(string)
	if sessionID == "" {
		// Version 2022-01-01 uses order_token
		sessionID, _ = result["order_token"].(string)
	}

	if sessionID == "" {
		return nil, fmt.Errorf("cashfree order creation failed: %s", string(body))
	}

	return &OrderResponse{
		Gateway:   GatewayCashfree,
		OrderID:   req.OrderID,
		SessionID: sessionID,
	}, nil
}

func CreateOrderRazorpay(req OrderRequest) (*OrderResponse, error) {
	keyID, keySecret := getRazorpayCredentials()

	amountPaise := int64(math.Round(req.OrderAmount * 100))
	if amountPaise < 100 && amountPaise > 0 {
		amountPaise = 100 // Razorpay minimum charge is 100 paise (₹1.00)
	}
	payload := map[string]interface{}{
		"amount":   amountPaise,
		"currency": req.Currency,
		"receipt":  req.OrderID,
	}
	if req.Notes != nil {
		payload["notes"] = req.Notes
	}

	jsonPayload, _ := json.Marshal(payload)
	httpReq, err := http.NewRequest("POST", "https://api.razorpay.com/v1/orders", bytes.NewBuffer(jsonPayload))
	if err != nil {
		return nil, err
	}

	auth := base64.StdEncoding.EncodeToString([]byte(keyID + ":" + keySecret))
	httpReq.Header.Add("Authorization", "Basic "+auth)
	httpReq.Header.Add("Content-Type", "application/json")

	resp, err := httpClient.Do(httpReq)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(resp.Body)
	fmt.Printf("DEBUG: Razorpay Order Creation Response: Status %d, Body: %s\n", resp.StatusCode, string(body))
	var result map[string]interface{}
	if err := json.Unmarshal(body, &result); err != nil {
		return nil, fmt.Errorf("razorpay response parse error: %s", string(body))
	}

	orderID, _ := result["id"].(string)
	if orderID == "" {
		return nil, fmt.Errorf("razorpay order creation failed: %s", string(body))
	}

	return &OrderResponse{
		Gateway:     GatewayRazorpay,
		OrderID:     orderID,
		RazorpayKey: keyID,
	}, nil
}

func CreateOrder(req OrderRequest) (*OrderResponse, error) {
	if req.Currency == "" {
		req.Currency = "INR"
	}
	if req.CustomerID == "" {
		req.CustomerID = "user_" + req.CustomerPhone
	}
	gateway := GetPaymentGateway()
	return CreateOrderWithGateway(req, gateway)
}

// CreateOrderWithGateway creates order with specified gateway
func CreateOrderWithGateway(req OrderRequest, gateway GatewayType) (*OrderResponse, error) {
	if req.Currency == "" {
		req.Currency = "INR"
	}
	if req.CustomerID == "" {
		req.CustomerID = "user_" + req.CustomerPhone
	}
	if gateway == GatewayCashfree {
		return CreateOrderCashfree(req)
	}
	return CreateOrderRazorpay(req)
}

// CreateRefundRazorpay initiates a refund for a Razorpay payment
func CreateRefundRazorpay(paymentID string, amount float64, notes map[string]string) (string, error) {
	url := fmt.Sprintf("https://api.razorpay.com/v1/payments/%s/refund", paymentID)

	payload := map[string]interface{}{
		"amount": int(amount * 100), // paise
	}

	if len(notes) > 0 {
		payload["notes"] = notes
	}

	body, _ := json.Marshal(payload)

	req, err := http.NewRequest("POST", url, bytes.NewBuffer(body))
	if err != nil {
		return "", err
	}

	keyID, keySecret := getRazorpayCredentials()

	req.SetBasicAuth(keyID, keySecret)
	req.Header.Set("Content-Type", "application/json")

	client := &http.Client{}
	resp, err := client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	respBody, _ := io.ReadAll(resp.Body)

	if resp.StatusCode >= 400 {
		return "", fmt.Errorf("razorpay refund failed with status %d: %s", resp.StatusCode, string(respBody))
	}

	var jsonResp map[string]interface{}
	json.Unmarshal(respBody, &jsonResp)

	if id, ok := jsonResp["id"].(string); ok {
		return id, nil
	}

	return "", fmt.Errorf("could not parse refund id from razorpay response")
}

// ======================= RAZORPAYX PAYOUTS =======================

func CreateRazorpayContact(name, email, phone, referenceID string) (string, error) {
	url := "https://api.razorpay.com/v1/contacts"

	payload := map[string]interface{}{
		"name":         name,
		"email":        email,
		"contact":      phone,
		"type":         "vendor",
		"reference_id": referenceID,
	}

	body, _ := json.Marshal(payload)
	req, err := http.NewRequest("POST", url, bytes.NewBuffer(body))
	if err != nil {
		return "", err
	}

	keyID, keySecret := getRazorpayCredentials()
	req.SetBasicAuth(keyID, keySecret)
	req.Header.Set("Content-Type", "application/json")

	resp, err := httpClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	respBody, _ := io.ReadAll(resp.Body)
	if resp.StatusCode >= 400 {
		return "", fmt.Errorf("create contact failed: %s", string(respBody))
	}

	var jsonResp map[string]interface{}
	json.Unmarshal(respBody, &jsonResp)
	if id, ok := jsonResp["id"].(string); ok {
		return id, nil
	}
	return "", fmt.Errorf("could not parse contact id")
}

func CreateRazorpayFundAccount(contactID, name, ifsc, accountNumber string) (string, error) {
	url := "https://api.razorpay.com/v1/fund_accounts"

	payload := map[string]interface{}{
		"contact_id":   contactID,
		"account_type": "bank_account",
		"bank_account": map[string]interface{}{
			"name":           name,
			"ifsc":           ifsc,
			"account_number": accountNumber,
		},
	}

	body, _ := json.Marshal(payload)
	req, err := http.NewRequest("POST", url, bytes.NewBuffer(body))
	if err != nil {
		return "", err
	}

	keyID, keySecret := getRazorpayCredentials()
	req.SetBasicAuth(keyID, keySecret)
	req.Header.Set("Content-Type", "application/json")

	resp, err := httpClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	respBody, _ := io.ReadAll(resp.Body)
	if resp.StatusCode >= 400 {
		return "", fmt.Errorf("create fund account failed: %s", string(respBody))
	}

	var jsonResp map[string]interface{}
	json.Unmarshal(respBody, &jsonResp)
	if id, ok := jsonResp["id"].(string); ok {
		return id, nil
	}
	return "", fmt.Errorf("could not parse fund account id")
}

func TriggerRazorpayPayout(fundAccountID string, amount float64, referenceID, narration string) (string, error) {
	url := "https://api.razorpay.com/v1/payouts"

	// Create payout request. Mode: IMPS for immediate, NEFT for standard processing.
	// We'll queue it if low balance.
	payload := map[string]interface{}{
		"account_number":       os.Getenv("RAZORPAY_PAYOUT_ACCOUNT"), // Business account number used to fund payouts (requires X config)
		"fund_account_id":      fundAccountID,
		"amount":               int(amount * 100), // convert to paise
		"currency":             "INR",
		"mode":                 "IMPS",
		"purpose":              "payout",
		"queue_if_low_balance": true,
		"reference_id":         referenceID,
		"narration":            narration,
	}

	// For safety, if Payout Account isn't set, default to standard "business" type.
	if os.Getenv("RAZORPAY_PAYOUT_ACCOUNT") == "" {
		delete(payload, "account_number")
	}

	body, _ := json.Marshal(payload)
	req, err := http.NewRequest("POST", url, bytes.NewBuffer(body))
	if err != nil {
		return "", err
	}

	keyID, keySecret := getRazorpayCredentials()
	req.SetBasicAuth(keyID, keySecret)
	req.Header.Set("Content-Type", "application/json")

	resp, err := httpClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	respBody, _ := io.ReadAll(resp.Body)
	if resp.StatusCode >= 400 {
		return "", fmt.Errorf("payout failed: %s", string(respBody))
	}

	var jsonResp map[string]interface{}
	json.Unmarshal(respBody, &jsonResp)
	if id, ok := jsonResp["id"].(string); ok {
		return id, nil // payout ID
	}
	return "", fmt.Errorf("could not parse payout id")
}

// CreateRefundCashfree initiates a refund for a Cashfree order
func CreateRefundCashfree(orderID string, amount float64, notes map[string]string) (string, error) {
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

	refundID := fmt.Sprintf("REFUND_%s_%d", orderID, time.Now().UnixMilli())
	payload := map[string]interface{}{
		"refund_amount": amount,
		"refund_id":     refundID,
	}
	if len(notes) > 0 {
		payload["refund_note"] = notes["reason"]
	}

	body, _ := json.Marshal(payload)
	url := fmt.Sprintf("%s/orders/%s/refunds", baseURL, orderID)
	req, err := http.NewRequest("POST", url, bytes.NewBuffer(body))
	if err != nil {
		return "", err
	}
	req.Header.Set("x-client-id", clientID)
	req.Header.Set("x-client-secret", clientSecret)
	req.Header.Set("x-api-version", "2023-08-01")
	req.Header.Set("Content-Type", "application/json")

	resp, err := httpClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	respBody, _ := io.ReadAll(resp.Body)
	if resp.StatusCode >= 400 {
		return "", fmt.Errorf("cashfree refund failed with status %d: %s", resp.StatusCode, string(respBody))
	}

	var jsonResp map[string]interface{}
	json.Unmarshal(respBody, &jsonResp)
	if id, ok := jsonResp["refund_id"].(string); ok {
		return id, nil
	}
	return refundID, nil
}

// CreateRefundForGateway initiates a refund using the correct gateway for this booking.
// paymentOrOrderID should be payment_id for Razorpay, order_id for Cashfree.
// gateway should match the booking's payment_gateway field.
func CreateRefundForGateway(gateway, paymentOrOrderID string, amount float64, notes map[string]string) (string, error) {
	if gateway == "cashfree" {
		return CreateRefundCashfree(paymentOrOrderID, amount, notes)
	}
	// Default: Razorpay (covers "razorpay", "FREE", "TICPASS", and legacy empty gateway)
	if paymentOrOrderID == "" {
		return "", fmt.Errorf("payment_id is required for razorpay refund")
	}
	return CreateRefundRazorpay(paymentOrOrderID, amount, notes)
}

// CreateRefund initiates a refund based on payment gateway — kept for backward compatibility.
// Prefer CreateRefundForGateway when the gateway is known.
func CreateRefund(paymentID string, amount float64, notes map[string]string) (string, error) {
	return CreateRefundRazorpay(paymentID, amount, notes)
}

// VerifyRazorpaySignature verifies the authenticity of Razorpay payment
func VerifyRazorpaySignature(orderID, paymentID, signature string) bool {
	_, secret := getRazorpayCredentials()
	if secret == "" {
		fmt.Println("DEBUG: RAZORPAY_KEY_SECRET is empty!")
		return false
	}

	payload := orderID + "|" + paymentID
	h := hmac.New(sha256.New, []byte(secret))
	h.Write([]byte(payload))
	expectedSignature := hex.EncodeToString(h.Sum(nil))

	return expectedSignature == signature
}

type ManualPaymentLinkResponse struct {
	PaymentLinkID  string
	PaymentLinkURL string
}

// CreateRazorpayPaymentLink creates a single-use Razorpay payment link for the amount.
// The returned short_url can be rendered as a QR code for the customer to scan.
func CreateRazorpayPaymentLink(amount float64, referenceID, description, customerName, customerEmail, customerPhone string) (*ManualPaymentLinkResponse, error) {
	keyID, keySecret := getRazorpayCredentials()
	if keyID == "" || keySecret == "" {
		return nil, fmt.Errorf("razorpay credentials not configured")
	}

	amountPaise := int64(math.Round(amount * 100))
	if amountPaise < 100 && amountPaise > 0 {
		amountPaise = 100 // Minimum Razorpay link amount is 100 paise (₹1.00)
	}
	payload := map[string]interface{}{
		"amount":          amountPaise,
		"currency":        "INR",
		"reference_id":    referenceID,
		"description":     description,
		"reminder_enable": false,
		"customer": map[string]interface{}{
			"name":    customerName,
			"email":   customerEmail,
			"contact": customerPhone,
		},
		"notify": map[string]interface{}{
			"sms":   false,
			"email": false,
		},
	}

	jsonPayload, _ := json.Marshal(payload)
	httpReq, err := http.NewRequest("POST", "https://api.razorpay.com/v1/payment_links/", bytes.NewBuffer(jsonPayload))
	if err != nil {
		return nil, err
	}
	httpReq.Header.Add("Content-Type", "application/json")
	httpReq.SetBasicAuth(keyID, keySecret)

	resp, err := httpClient.Do(httpReq)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(resp.Body)
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("razorpay payment link creation failed: %s", string(body))
	}

	var result struct {
		ID       string `json:"id"`
		ShortURL string `json:"short_url"`
		Status   string `json:"status"`
	}
	if err := json.Unmarshal(body, &result); err != nil {
		return nil, fmt.Errorf("razorpay payment link parse error: %s", string(body))
	}
	if result.ID == "" || result.ShortURL == "" {
		return nil, fmt.Errorf("razorpay payment link response missing id or short_url: %s", string(body))
	}

	return &ManualPaymentLinkResponse{
		PaymentLinkID:  result.ID,
		PaymentLinkURL: result.ShortURL,
	}, nil
}

// GetCapturedPaymentForLink checks if a Razorpay order or payment link has been paid.
func GetCapturedPaymentForLink(searchID string) (string, error) {
	if searchID == "" {
		return "", nil
	}
	keyID, keySecret := getRazorpayCredentials()
	if keyID == "" || keySecret == "" {
		return "", fmt.Errorf("razorpay credentials not configured")
	}

	// 1. If searchID starts with "order_", query Razorpay Order Payments API
	if strings.HasPrefix(searchID, "order_") {
		url := fmt.Sprintf("https://api.razorpay.com/v1/orders/%s/payments", searchID)
		httpReq, err := http.NewRequest("GET", url, nil)
		if err != nil {
			return "", err
		}
		httpReq.SetBasicAuth(keyID, keySecret)

		resp, err := httpClient.Do(httpReq)
		if err != nil {
			return "", err
		}
		defer resp.Body.Close()

		body, _ := io.ReadAll(resp.Body)
		if resp.StatusCode >= 200 && resp.StatusCode < 300 {
			var orderPayments struct {
				Entity string `json:"entity"`
				Count  int    `json:"count"`
				Items  []struct {
					ID     string `json:"id"`
					Status string `json:"status"` // "captured", "authorized", "failed"
				} `json:"items"`
			}
			if err := json.Unmarshal(body, &orderPayments); err == nil {
				for _, item := range orderPayments.Items {
					if item.Status == "captured" || item.Status == "authorized" {
						return item.ID, nil
					}
				}
			}
		}
		return "", nil
	}

	// 2. Otherwise query Razorpay Payment Links API
	url := fmt.Sprintf("https://api.razorpay.com/v1/payment_links/%s", searchID)
	httpReq, err := http.NewRequest("GET", url, nil)
	if err != nil {
		return "", err
	}
	httpReq.SetBasicAuth(keyID, keySecret)

	resp, err := httpClient.Do(httpReq)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(resp.Body)
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("razorpay payment link fetch failed: %s", string(body))
	}

	var result struct {
		Status     string `json:"status"` // "created", "partially_paid", "expired", "cancelled", "paid"
		AmountPaid int64  `json:"amount_paid"`
		Payments   []struct {
			PaymentID string `json:"payment_id"`
			Amount    int64  `json:"amount"`
			Status    string `json:"status"` // "captured", "failed", etc.
		} `json:"payments"`
	}
	if err := json.Unmarshal(body, &result); err != nil {
		return "", fmt.Errorf("razorpay payment link parse error: %s", string(body))
	}

	// If the link status is "paid", return the payment ID from payments array
	if result.Status == "paid" {
		for _, p := range result.Payments {
			if p.PaymentID != "" {
				return p.PaymentID, nil
			}
		}
		// Link is paid but no payment ID in response — return a sentinel so we still mark as booked
		return "razorpay_link_paid", nil
	}

	return "", nil
}

// ManualQRResponse holds Razorpay UPI QR creation result.
type ManualQRResponse struct {
	QRCodeID   string
	ImageURL   string
	ShortURL   string
	PaymentURL string
}

// CreateRazorpayUPIQR creates a fixed-amount single-use Razorpay UPI QR code.
func CreateRazorpayUPIQR(amount float64, name, description string, notes map[string]interface{}) (*ManualQRResponse, error) {
	keyID, keySecret := getRazorpayCredentials()
	if keyID == "" || keySecret == "" {
		return nil, fmt.Errorf("razorpay credentials not configured")
	}

	amountPaise := int64(math.Round(amount * 100))
	if amountPaise < 100 && amountPaise > 0 {
		amountPaise = 100 // Minimum Razorpay charge is 100 paise (₹1.00)
	}
	payload := map[string]interface{}{
		"type":           "upi_qr",
		"name":           name,
		"usage":          "single_use",
		"fixed_amount":   true,
		"payment_amount": amountPaise,
		"description":    description,
		"notes":          notes,
	}

	jsonPayload, _ := json.Marshal(payload)
	httpReq, err := http.NewRequest("POST", "https://api.razorpay.com/v1/payments/qr_codes", bytes.NewBuffer(jsonPayload))
	if err != nil {
		return nil, err
	}
	httpReq.Header.Add("Content-Type", "application/json")
	httpReq.SetBasicAuth(keyID, keySecret)

	resp, err := httpClient.Do(httpReq)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(resp.Body)
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("razorpay qr creation failed: %s", string(body))
	}

	var result struct {
		ID         string `json:"id"`
		ImageURL   string `json:"image_url"`
		ShortURL   string `json:"short_url"`
		PaymentURL string `json:"payment_url"`
		Status     string `json:"status"`
		Error      *struct {
			Description string `json:"description"`
		} `json:"error"`
	}
	if err := json.Unmarshal(body, &result); err != nil {
		return nil, fmt.Errorf("razorpay qr parse error: %s", string(body))
	}
	if result.Error != nil && result.Error.Description != "" {
		return nil, fmt.Errorf("razorpay qr error: %s", result.Error.Description)
	}
	if result.ID == "" || result.ImageURL == "" {
		return nil, fmt.Errorf("razorpay qr response missing id or image_url: %s", string(body))
	}

	return &ManualQRResponse{
		QRCodeID:   result.ID,
		ImageURL:   result.ImageURL,
		ShortURL:   result.ShortURL,
		PaymentURL: result.PaymentURL,
	}, nil
}

// GetCapturedPaymentForQR polls Razorpay for the first captured payment associated with a QR code.
func GetCapturedPaymentForQR(qrCodeID string) (string, error) {
	if qrCodeID == "" {
		return "", nil
	}
	keyID, keySecret := getRazorpayCredentials()
	if keyID == "" || keySecret == "" {
		return "", fmt.Errorf("razorpay credentials not configured")
	}

	// Correct Razorpay endpoint: GET /v1/payments/qr-codes/{qrcode_id}/payments
	url := fmt.Sprintf("https://api.razorpay.com/v1/payments/qr-codes/%s/payments", qrCodeID)
	httpReq, err := http.NewRequest("GET", url, nil)
	if err != nil {
		return "", err
	}
	httpReq.SetBasicAuth(keyID, keySecret)

	resp, err := httpClient.Do(httpReq)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(resp.Body)
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("razorpay qr payment lookup failed: %s", string(body))
	}

	var result struct {
		Items []struct {
			ID     string `json:"id"`
			Status string `json:"status"`
		} `json:"items"`
	}
	if err := json.Unmarshal(body, &result); err != nil {
		return "", fmt.Errorf("razorpay qr payment lookup parse error: %s", string(body))
	}

	for _, p := range result.Items {
		if p.Status == "captured" {
			return p.ID, nil
		}
	}
	return "", nil
}

// getRazorpayCredentials returns standardized credentials with env fallbacks
func getRazorpayCredentials() (string, string) {
	keyID := os.Getenv("RAZORPAY_KEY_ID")
	if keyID == "" {
		keyID = os.Getenv("NEXT_PUBLIC_RAZORPAY_KEY_ID")
	}
	if keyID == "" {
		keyID = os.Getenv("RAZORPAY_KEY")
	}

	keySecret := os.Getenv("RAZORPAY_KEY_SECRET")
	if keySecret == "" {
		keySecret = os.Getenv("RAZORPAY_SECRET")
	}
	return keyID, keySecret
}
