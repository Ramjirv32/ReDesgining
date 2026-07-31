package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"

	"github.com/joho/godotenv"
)

type QRCodeRequest struct {
	Type          string                 `json:"type"`
	Name          string                 `json:"name"`
	Usage         string                 `json:"usage"`
	FixedAmount   bool                   `json:"fixed_amount"`
	PaymentAmount int                    `json:"payment_amount"` // In paise (100 paise = ₹1)
	Description   string                 `json:"description,omitempty"`
	Notes         map[string]interface{} `json:"notes,omitempty"`
}

type QRCodeResponse struct {
	ID            string                 `json:"id"`
	Entity        string                 `json:"entity"`
	Type          string                 `json:"type"`
	Name          string                 `json:"name"`
	Usage         string                 `json:"usage"`
	FixedAmount   bool                   `json:"fixed_amount"`
	PaymentAmount int                    `json:"payment_amount"`
	Status        string                 `json:"status"`
	ImageURL      string                 `json:"image_url"`
	ShortURL      string                 `json:"short_url"`
	CloseBy       int64                  `json:"close_by"`
	ClosedReason  string                 `json:"closed_reason"`
	Notes         map[string]interface{} `json:"notes"`
	CreatedAt     int64                  `json:"created_at"`
	Error         *struct {
		Code        string `json:"code"`
		Description string `json:"description"`
		Source      string `json:"source"`
		Step        string `json:"step"`
		Reason      string `json:"reason"`
	} `json:"error,omitempty"`
}

func main() {
	fmt.Println("🚀 Testing Razorpay Dynamic QR Code Generation (₹1 / 100 paise)")
	fmt.Println("===============================================================")

	// Load .env file
	if err := godotenv.Load(".env"); err != nil {
		godotenv.Load("../.env")
	}

	keyID := os.Getenv("RAZORPAY_KEY_ID")
	keySecret := os.Getenv("RAZORPAY_KEY_SECRET")

	if keyID == "" || keySecret == "" {
		fmt.Println("❌ Error: RAZORPAY_KEY_ID or RAZORPAY_KEY_SECRET is not set in .env")
		os.Exit(1)
	}

	fmt.Printf("🔑 Key ID: %s\n", keyID)

	// Create payload for ₹1 (100 paise) for "Thalapathy Celebration 2026"
	reqPayload := QRCodeRequest{
		Type:          "upi_qr",
		Name:          "Thalapathy Celebration 2026",
		Usage:         "single_use",
		FixedAmount:   true,
		PaymentAmount: 100, // 100 paise = ₹1.00
		Description:   "Dummy Test Booking - Re 1",
		Notes: map[string]interface{}{
			"booking_id": "TEST_THALAPATHY_1001",
			"event_name": "Thalapathy Celebration 2026",
			"user_phone": "+916383667872",
		},
	}

	jsonBytes, err := json.MarshalIndent(reqPayload, "", "  ")
	if err != nil {
		fmt.Printf("❌ Failed to marshal request: %v\n", err)
		os.Exit(1)
	}

	fmt.Println("\n📤 Sending POST to https://api.razorpay.com/v1/payments/qr_codes ...")
	fmt.Printf("Payload:\n%s\n", string(jsonBytes))

	req, err := http.NewRequest("POST", "https://api.razorpay.com/v1/payments/qr_codes", bytes.NewBuffer(jsonBytes))
	if err != nil {
		fmt.Printf("❌ Failed to create HTTP request: %v\n", err)
		os.Exit(1)
	}

	req.Header.Set("Content-Type", "application/json")
	req.SetBasicAuth(keyID, keySecret)

	client := &http.Client{}
	resp, err := client.Do(req)
	if err != nil {
		fmt.Printf("❌ Request error: %v\n", err)
		os.Exit(1)
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(resp.Body)
	if err != nil {
		fmt.Printf("❌ Failed to read response body: %v\n", err)
		os.Exit(1)
	}

	fmt.Printf("\n📥 HTTP Status: %s (%d)\n", resp.Status, resp.StatusCode)

	var qrResp QRCodeResponse
	if err := json.Unmarshal(respBody, &qrResp); err != nil {
		fmt.Printf("Raw Response:\n%s\n", string(respBody))
		os.Exit(1)
	}

	if resp.StatusCode >= 200 && resp.StatusCode < 300 {
		fmt.Println("✅ Razorpay QR Code Created Successfully!")
		fmt.Println("===============================================================")
		fmt.Printf("🆔 QR ID:         %s\n", qrResp.ID)
		fmt.Printf("📌 Status:        %s\n", qrResp.Status)
		fmt.Printf("💰 Amount:        ₹%.2f (%d paise)\n", float64(qrResp.PaymentAmount)/100.0, qrResp.PaymentAmount)
		fmt.Printf("🖼️  QR Image URL:  %s\n", qrResp.ImageURL)
		fmt.Printf("🔗 Short URL:     %s\n", qrResp.ShortURL)
		fmt.Println("===============================================================")
		fmt.Println("\nFull Response JSON:")
		var prettyJSON bytes.Buffer
		json.Indent(&prettyJSON, respBody, "", "  ")
		fmt.Println(prettyJSON.String())
	} else {
		fmt.Println("❌ Razorpay QR Creation Failed!")
		if qrResp.Error != nil {
			fmt.Printf("Code:        %s\n", qrResp.Error.Code)
			fmt.Printf("Description: %s\n", qrResp.Error.Description)
			fmt.Printf("Reason:      %s\n", qrResp.Error.Reason)
		}
		fmt.Println("Raw Response:")
		fmt.Println(string(respBody))
	}
}
