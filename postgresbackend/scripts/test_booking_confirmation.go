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
)

// Booking Confirmation Template
const (
	TEMPLATE_BOOKING_CONFIRMATION = "HX8acaf6d8e35fe98ee5d71ae67e20583f"
	MESSAGING_SERVICE_SID         = "MG1ccb2847712bff5826e1910339498b7a"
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

// SendBookingConfirmation sends booking confirmation via WhatsApp
func SendBookingConfirmation(to string) error {
	apiURL := fmt.Sprintf("https://api.twilio.com/2010-04-01/Accounts/%s/Messages.json", TWILIO_ACCOUNT_SID)
	
	// This template has NO variables - it's a fixed card with hardcoded content
	// Template shows: "You are all set for Thalapathy kacheri - Here is your ticket"
	// With "View booking" button and media image
	
	data := url.Values{}
	data.Set("To", "whatsapp:"+to)
	data.Set("MessagingServiceSid", MESSAGING_SERVICE_SID)
	data.Set("ContentSid", TEMPLATE_BOOKING_CONFIRMATION)
	// NO ContentVariables - template has no variables
	
	fmt.Printf("📤 Sending Booking Confirmation via WhatsApp to: %s\n", to)
	fmt.Printf("📋 Template SID: %s\n", TEMPLATE_BOOKING_CONFIRMATION)
	fmt.Printf("📦 Messaging Service: %s\n", MESSAGING_SERVICE_SID)
	fmt.Printf("📄 Template Type: WhatsApp Card (no variables)\n\n")
	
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
	
	fmt.Printf("✅ Booking confirmation sent successfully!\n")
	fmt.Printf("📬 Message SID: %s\n", twilioResp.SID)
	fmt.Printf("📊 Status: %s\n\n", twilioResp.Status)
	
	return nil
}

func main() {
	testPhone := "+919345150564"
	
	fmt.Println("🚀 Twilio WhatsApp Booking Confirmation Test")
	fmt.Println("===========================================\n")
	
	fmt.Printf("Test Phone: %s\n", testPhone)
	fmt.Printf("Template: ticpin_booking_confirmation (HX8acaf6d8e35fe98ee5d71ae67e20583f)\n\n")
	
	err := SendBookingConfirmation(testPhone)
	if err != nil {
		fmt.Printf("❌ Error: %v\n", err)
		os.Exit(1)
	}
	
	fmt.Println("🎉 Booking confirmation sent successfully!")
}
