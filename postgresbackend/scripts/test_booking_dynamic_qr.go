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
	QR_IMAGE_URL          = "https://images.unsplash.com/photo-1595079676339-1534801ad6cf?w=500&auto=format&fit=crop&q=60&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxzZWFyY2h8Mnx8cXIlMjBjb2RlfGVufDB8fDB8fHww"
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

// SendBookingWithDynamicQRPlain sends booking confirmation with dynamic QR image (no template)
func SendBookingWithDynamicQRPlain(to, eventName string) error {
	apiURL := fmt.Sprintf("https://api.twilio.com/2010-04-01/Accounts/%s/Messages.json", TWILIO_ACCOUNT_SID)
	
	// Build message without using template
	message := fmt.Sprintf("You are all set for %s\n\nHere is your ticket.\n\nView booking: https://www.ticpin.in", eventName)
	
	data := url.Values{}
	data.Set("To", "whatsapp:"+to)
	data.Set("MessagingServiceSid", MESSAGING_SERVICE_SID)
	data.Set("Body", message)              // Plain text message
	data.Set("MediaUrl", QR_IMAGE_URL)     // Dynamic QR image
	
	fmt.Printf("📤 Sending Booking Confirmation with Dynamic QR to: %s\n", to)
	fmt.Printf("📋 Event: %s\n", eventName)
	fmt.Printf("📦 Messaging Service: %s\n", MESSAGING_SERVICE_SID)
	fmt.Printf("🖼️  QR Image URL: Unsplash QR Code\n")
	fmt.Printf("💬 Message: %s\n\n", message)
	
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
			fmt.Println("Raw Twilio Response:")
			fmt.Println(string(body))
			return fmt.Errorf("Twilio error (%d): %s", twilioErr.Code, twilioErr.Message)
		}
		return fmt.Errorf("HTTP error %d: %s", resp.StatusCode, string(body))
	}
	
	var twilioResp TwilioResponse
	if err := json.Unmarshal(body, &twilioResp); err != nil {
		return fmt.Errorf("failed to parse response: %v", err)
	}
	
	fmt.Printf("✅ Booking confirmation with dynamic QR sent successfully!\n")
	fmt.Printf("📬 Message SID: %s\n", twilioResp.SID)
	fmt.Printf("📊 Status: %s\n\n", twilioResp.Status)
	
	return nil
}

func main() {
	testPhone := "+916383667872"
	eventName := "Thalapathy Kacheri"
	
	fmt.Println("🚀 Twilio WhatsApp Booking with Dynamic QR (No Template)")
	fmt.Println("=====================================================\n")
	
	fmt.Printf("Test Phone: %s\n", testPhone)
	fmt.Printf("Event: %s\n\n", eventName)
	
	err := SendBookingWithDynamicQRPlain(testPhone, eventName)
	if err != nil {
		fmt.Printf("❌ Error: %v\n", err)
		os.Exit(1)
	}
	
	fmt.Println("🎉 Booking confirmation with dynamic QR sent successfully!")
}
