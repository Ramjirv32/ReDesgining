package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
)

// Twilio credentials
const (
	TWILIO_ACCOUNT_SID    = "ACe58040ae6794748237c168dfa54d3c51"
	TWILIO_API_KEY_SID    = "SKa9093b056267df243cc91cb4128ac7aa"
	TWILIO_API_KEY_SECRET = "DD77tma2YvXVij7ru0Gzh1lQil6i2bX6"
	MESSAGING_SERVICE_SID = "MG1ccb2847712bff5826e1910339498b7a"
	TEMPLATE_SID          = "HXa00b2c16a65c1c9ed8b164056da878ee"
	QR_IMAGE_URL          = "https://res.cloudinary.com/dk4oxsddy/image/upload/v1785506420/events-qrcode/N6ULWUEV.jpg"
)

type TwilioError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
	Status  int    `json:"status"`
}

type TwilioResponse struct {
	SID    string `json:"sid"`
	Status string `json:"status"`
}

func SendBookingWithTemplateAndImage(to, eventName, bookingID string) error {
	apiURL := fmt.Sprintf("https://api.twilio.com/2010-04-01/Accounts/%s/Messages.json", TWILIO_ACCOUNT_SID)

	contentVars := fmt.Sprintf(`{"1":"%s","2":"%s"}`, eventName, bookingID)

	data := url.Values{}
	data.Set("To", "whatsapp:"+to)
	data.Set("MessagingServiceSid", MESSAGING_SERVICE_SID)
	data.Set("ContentSid", TEMPLATE_SID)
	data.Set("ContentVariables", contentVars)
	data.Set("MediaUrl", QR_IMAGE_URL)

	fmt.Printf("📤 Sending Booking Confirmation with Template & Cloudinary QR to: %s\n", to)
	fmt.Printf("📋 Event: %s\n", eventName)
	fmt.Printf("🎫 Booking ID: %s\n", bookingID)
	fmt.Printf("📦 Template SID: %s\n", TEMPLATE_SID)
	fmt.Printf("🖼️  QR Image URL: %s\n\n", QR_IMAGE_URL)

	req, err := http.NewRequest("POST", apiURL, strings.NewReader(data.Encode()))
	if err != nil {
		return fmt.Errorf("failed to create request: %v", err)
	}

	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.SetBasicAuth(TWILIO_API_KEY_SID, TWILIO_API_KEY_SECRET)

	client := &http.Client{}
	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("request failed: %v", err)
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(resp.Body)

	fmt.Println("HTTP Status:", resp.Status)
	fmt.Println("Response:")
	fmt.Println(string(body))

	if resp.StatusCode != http.StatusCreated && resp.StatusCode != http.StatusOK {
		var twilioErr TwilioError
		if err := json.Unmarshal(body, &twilioErr); err == nil {
			return fmt.Errorf("Twilio error (%d): %s", twilioErr.Code, twilioErr.Message)
		}
		return fmt.Errorf("HTTP error %d: %s", resp.StatusCode, string(body))
	}

	var twilioResp TwilioResponse
	if err := json.Unmarshal(body, &twilioResp); err != nil {
		return fmt.Errorf("failed to parse response: %v", err)
	}

	fmt.Printf("✅ Booking confirmation sent successfully!\n")
	fmt.Printf("📬 Message SID: %s\n", twilioResp.SID)
	fmt.Printf("📊 Status: %s\n\n", twilioResp.Status)

	return nil
}

func main() {
	testPhone := "+916383667872"
	eventName := "TESTING EVENT"
	bookingID := "N6ULWUEV"

	fmt.Println("🚀 Testing Twilio WhatsApp Manual Booking with Cloudinary QR")
	fmt.Println("=========================================================\n")

	err := SendBookingWithTemplateAndImage(testPhone, eventName, bookingID)
	if err != nil {
		fmt.Printf("❌ Error: %v\n", err)
		os.Exit(1)
	}

	fmt.Println("🎉 Test completed successfully!")
}
