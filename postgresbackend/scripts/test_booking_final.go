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
)

// Booking Confirmation Template with dynamic QR
const (
	TEMPLATE_BOOKING = "HX0ed9fb5ae6f0dbaf36ecdab3ee7fa6ae"
)

type TwilioResponse struct {
	SID    string `json:"sid"`
	Status string `json:"status"`
}

// SendBookingConfirmation sends booking with dynamic QR image
func SendBookingConfirmation(to, eventName, bookingID, qrImageURL string) error {
	apiURL := fmt.Sprintf("https://api.twilio.com/2010-04-01/Accounts/%s/Messages.json", TWILIO_ACCOUNT_SID)
	
	// Build content variables
	contentVars := fmt.Sprintf(`{"1":"%s","4":"%s"}`, eventName, bookingID)
	
	data := url.Values{}
	data.Set("To", "whatsapp:"+to)
	data.Set("MessagingServiceSid", MESSAGING_SERVICE_SID)
	data.Set("ContentSid", TEMPLATE_BOOKING)
	data.Set("ContentVariables", contentVars)
	data.Set("MediaUrl", qrImageURL)  // DYNAMIC QR IMAGE
	
	fmt.Printf("\n📤 Sending Booking Confirmation\n")
	fmt.Printf("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n")
	fmt.Printf("📱 To: %s\n", to)
	fmt.Printf("🎫 Event: %s\n", eventName)
	fmt.Printf("📋 Booking ID: %s\n", bookingID)
	fmt.Printf("🖼️  QR Image: %s\n", qrImageURL)
	fmt.Printf("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n")
	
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
		return fmt.Errorf("HTTP error %d: %s", resp.StatusCode, string(body))
	}
	
	var twilioResp TwilioResponse
	if err := json.Unmarshal(body, &twilioResp); err != nil {
		return fmt.Errorf("failed to parse response: %v", err)
	}
	
	fmt.Printf("\n✅ Booking confirmation sent successfully!\n")
	fmt.Printf("📬 Message SID: %s\n", twilioResp.SID)
	fmt.Printf("📊 Status: %s\n\n", twilioResp.Status)
	
	return nil
}

func main() {
	fmt.Println("\n🚀 Ticpin Booking Confirmation with Dynamic QR")
	fmt.Println("====================================================")
	
	// Test booking data
	phoneNumber := "+916383667872"
	eventName := "Thalapathy Kacheri"
	bookingID := "IJJYDPTA"
	qrImageURL := "https://plus.unsplash.com/premium_photo-1764177093366-49d3e0b59365?w=500&auto=format&fit=crop&q=60&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxmZWF0dXJlZC1waG90b3MtZmVlZHwyfHx8ZW58MHx8fHx8"
	
	err := SendBookingConfirmation(phoneNumber, eventName, bookingID, qrImageURL)
	if err != nil {
		fmt.Printf("❌ Error: %v\n", err)
		os.Exit(1)
	}
	
	fmt.Println("🎉 Test completed!")
}
