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

// New Approved Template SID: ticpin_event_new
const (
	TEMPLATE_TICPIN_EVENT_NEW = "HXa00b2c16a65c1c9ed8b164056da878ee"
	QR_IMAGE_URL               = "https://images.unsplash.com/photo-1595079676339-1534801ad6cf?w=500&auto=format&fit=crop&q=60&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxzZWFyY2h8Mnx8cXIlMjBjb2RlfGVufDB8fDB8fHww"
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

// SendBookingWithTemplate sends WhatsApp message using template HXa00b2c16a65c1c9ed8b164056da878ee
func SendBookingWithTemplate(to, eventName, bookingID, mediaURL string) error {
	apiURL := fmt.Sprintf("https://api.twilio.com/2010-04-01/Accounts/%s/Messages.json", TWILIO_ACCOUNT_SID)

	contentVars := fmt.Sprintf(`{"1":"%s","2":"%s"}`, eventName, bookingID)

	data := url.Values{}
	data.Set("To", "whatsapp:"+to)
	data.Set("MessagingServiceSid", MESSAGING_SERVICE_SID)
	data.Set("ContentSid", TEMPLATE_TICPIN_EVENT_NEW)
	data.Set("ContentVariables", contentVars)
	if mediaURL != "" {
		data.Set("MediaUrl", mediaURL)
	}

	fmt.Printf("\n📤 Sending WhatsApp Template Message\n")
	fmt.Printf("=====================================\n")
	fmt.Printf("📱 To:                  %s\n", to)
	fmt.Printf("📋 Template SID:        %s\n", TEMPLATE_TICPIN_EVENT_NEW)
	fmt.Printf("🎫 Event Name ({{1}}):  %s\n", eventName)
	fmt.Printf("🔢 Booking ID ({{2}}):   %s\n", bookingID)
	fmt.Printf("🖼️  Media URL:           %s\n", mediaURL)
	fmt.Printf("🔧 ContentVariables:    %s\n\n", contentVars)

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
	fmt.Println("Response JSON:")
	fmt.Println(string(body))

	if resp.StatusCode != http.StatusCreated && resp.StatusCode != http.StatusOK {
		var twilioErr TwilioError
		if err := json.Unmarshal(body, &twilioErr); err == nil {
			return fmt.Errorf("Twilio Error (%d): %s", twilioErr.Code, twilioErr.Message)
		}
		return fmt.Errorf("HTTP %d: %s", resp.StatusCode, string(body))
	}

	var twilioResp TwilioResponse
	if err := json.Unmarshal(body, &twilioResp); err != nil {
		return fmt.Errorf("failed to parse response: %v", err)
	}

	fmt.Printf("\n✅ WhatsApp message sent successfully!\n")
	fmt.Printf("📬 Message SID: %s\n", twilioResp.SID)
	fmt.Printf("📊 Status:      %s\n\n", twilioResp.Status)

	return nil
}

func main() {
	testPhone := "+916383667872"
	eventName := "Thalapathy Celebration 2026"
	bookingID := "TICPIN-884920"

	fmt.Println("🚀 Testing WhatsApp Template: ticpin_event_new")
	fmt.Println("===============================================")

	err := SendBookingWithTemplate(testPhone, eventName, bookingID, QR_IMAGE_URL)
	if err != nil {
		fmt.Printf("❌ Error: %v\n", err)
		os.Exit(1)
	}

	fmt.Println("🎉 Test completed successfully!")
}
