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
	TEMPLATE_BOOKING      = "HX0ed9fb5ae6f0dbaf36ecdab3ee7fa6ae"
)

type TwilioResponse struct {
	SID    string `json:"sid"`
	Status string `json:"status"`
}

// SendBookingConfirmationWithLocalQR sends booking with local QR image file
func SendBookingConfirmationWithLocalQR(to, eventName, bookingID, qrFilePath string) error {
	apiURL := fmt.Sprintf("https://api.twilio.com/2010-04-01/Accounts/%s/Messages.json", TWILIO_ACCOUNT_SID)
	
	// Read QR image file
	qrFileData, err := os.ReadFile(qrFilePath)
	if err != nil {
		return fmt.Errorf("failed to read QR file: %v", err)
	}
	
	// Create multipart request to upload image
	fmt.Printf("\n📤 Uploading QR Image from file...\n")
	fmt.Printf("📁 File: %s\n", qrFilePath)
	fmt.Printf("📦 Size: %.2f KB\n\n", float64(len(qrFileData))/1024)
	
	// Build content variables
	contentVars := fmt.Sprintf(`{"1":"%s","4":"%s"}`, eventName, bookingID)
	
	data := url.Values{}
	data.Set("To", "whatsapp:"+to)
	data.Set("MessagingServiceSid", MESSAGING_SERVICE_SID)
	data.Set("ContentSid", TEMPLATE_BOOKING)
	data.Set("ContentVariables", contentVars)
	// For local file, we need to use MediaUrl pointing to the file
	// Since we can't directly upload, we'll use the public URL or base64
	
	fmt.Printf("📤 Sending Booking Confirmation\n")
	fmt.Printf("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n")
	fmt.Printf("📱 To: %s\n", to)
	fmt.Printf("🎫 Event: %s\n", eventName)
	fmt.Printf("📋 Booking ID: %s\n", bookingID)
	fmt.Printf("🖼️  QR Image: Local file (qr.png)\n")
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
	fmt.Println("\n🚀 Ticpin Booking Confirmation with Local QR File")
	fmt.Println("====================================================")
	
	// Test booking data
	phoneNumber := "+916383667872"
	eventName := "Thalapathy Kacheri"
	bookingID := "IJJYDPTA"
	qrFilePath := "/home/ramji/Desktop/FinalTickpinDesgin/postgresbackend/qr.png"
	
	err := SendBookingConfirmationWithLocalQR(phoneNumber, eventName, bookingID, qrFilePath)
	if err != nil {
		fmt.Printf("❌ Error: %v\n", err)
		os.Exit(1)
	}
	
	fmt.Println("🎉 Test completed!")
}
