package main

import (
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
)

const (
	TWILIO_ACCOUNT_SID    = "ACe58040ae6794748237c168dfa54d3c51"
	TWILIO_API_KEY_SID    = "SKa9093b056267df243cc91cb4128ac7aa"
	TWILIO_API_KEY_SECRET = "DD77tma2YvXVij7ru0Gzh1lQil6i2bX6"
	MESSAGING_SERVICE_SID = "MG1ccb2847712bff5826e1910339498b7a"
	TEMPLATE_SID          = "HXa00b2c16a65c1c9ed8b164056da878ee"

	// Sample Cloudinary QR Code image URL generated in folder events-qrcode
	CLOUDINARY_QR_URL = "https://res.cloudinary.com/dk4oxsddy/image/upload/v1785258409/events-qrcode/sample_qr_1001.jpg"
)

func main() {
	fmt.Println("🚀 Testing WhatsApp Confirmation with Cloudinary QR Code Image")
	fmt.Println("==============================================================")

	toPhone := "+916383667872"
	eventName := "Thalapathy Celebration 2026"
	bookingID := "TICPIN-99203"

	apiURL := fmt.Sprintf("https://api.twilio.com/2010-04-01/Accounts/%s/Messages.json", TWILIO_ACCOUNT_SID)

	contentVars := fmt.Sprintf(`{"1":"%s","2":"%s"}`, eventName, bookingID)

	data := url.Values{}
	data.Set("To", "whatsapp:"+toPhone)
	data.Set("MessagingServiceSid", MESSAGING_SERVICE_SID)
	data.Set("ContentSid", TEMPLATE_SID)
	data.Set("ContentVariables", contentVars)
	data.Set("MediaUrl", CLOUDINARY_QR_URL)

	fmt.Printf("📱 To:                  %s\n", toPhone)
	fmt.Printf("📋 Template SID:        %s\n", TEMPLATE_SID)
	fmt.Printf("🖼️  Cloudinary QR URL:   %s\n\n", CLOUDINARY_QR_URL)

	req, err := http.NewRequest("POST", apiURL, strings.NewReader(data.Encode()))
	if err != nil {
		fmt.Printf("❌ Failed to build request: %v\n", err)
		os.Exit(1)
	}

	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.SetBasicAuth(TWILIO_API_KEY_SID, TWILIO_API_KEY_SECRET)

	client := &http.Client{}
	resp, err := client.Do(req)
	if err != nil {
		fmt.Printf("❌ Request error: %v\n", err)
		os.Exit(1)
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(resp.Body)
	fmt.Println("HTTP Status:", resp.Status)
	fmt.Println("Response JSON:")
	fmt.Println(string(body))

	if resp.StatusCode == 201 || resp.StatusCode == 200 {
		fmt.Println("\n✅ WhatsApp message with Cloudinary QR sent successfully!")
	} else {
		fmt.Println("\n❌ Failed to send WhatsApp message")
	}
}
