package whatsapp

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

// SendLocalGatewayTicket sends ticket confirmation via the local Baileys WhatsApp Gateway service (http://localhost:5000/send-ticket).
func SendLocalGatewayTicket(phone, eventName, bookingID, customerName, qrURL string) error {
	gatewayURL := os.Getenv("WHATSAPP_GATEWAY_URL")
	if gatewayURL == "" {
		gatewayURL = "http://localhost:5000/send-ticket"
	}

	payload := map[string]string{
		"phone":        phone,
		"eventName":    eventName,
		"bookingId":    bookingID,
		"customerName": customerName,
		"qrUrl":        qrURL,
	}

	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return err
	}

	req, err := http.NewRequest("POST", gatewayURL, bytes.NewBuffer(bodyBytes))
	if err != nil {
		return fmt.Errorf("failed to create local whatsapp gateway request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")

	client := &http.Client{Timeout: 5 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("local whatsapp gateway request failed: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusCreated {
		respBody, _ := io.ReadAll(resp.Body)
		return fmt.Errorf("local whatsapp gateway returned error status %d: %s", resp.StatusCode, string(respBody))
	}

	return nil
}

// SendBookingConfirmation sends a WhatsApp template message with an optional media URL (e.g. a Cloudinary QR image).
// The Twilio credentials and template SID are read from environment variables.
func SendBookingConfirmation(to, eventName, bookingID, mediaURL string) error {
	accountSID := os.Getenv("TWILIO_ACCOUNT_SID")
	if accountSID == "" {
		accountSID = "ACe58040ae6794748237c168dfa54d3c51"
	}
	apiKeySID := os.Getenv("TWILIO_API_KEY_SID")
	if apiKeySID == "" {
		apiKeySID = "SKa9093b056267df243cc91cb4128ac7aa"
	}
	apiKeySecret := os.Getenv("TWILIO_API_KEY_SECRET")
	if apiKeySecret == "" {
		apiKeySecret = "DD77tma2YvXVij7ru0Gzh1lQil6i2bX6"
	}
	messagingServiceSID := os.Getenv("TWILIO_MESSAGING_SERVICE_SID")
	if messagingServiceSID == "" {
		messagingServiceSID = "MG1ccb2847712bff5826e1910339498b7a"
	}
	templateSID := os.Getenv("TWILIO_TEMPLATE_SID_TICPIN_EVENT_NEW")
	if templateSID == "" {
		templateSID = "HXa00b2c16a65c1c9ed8b164056da878ee"
	}

	apiURL := fmt.Sprintf("https://api.twilio.com/2010-04-01/Accounts/%s/Messages.json", accountSID)

	contentVars := fmt.Sprintf(`{"1":"%s","2":"%s"}`, eventName, bookingID)

	data := url.Values{}
	data.Set("To", "whatsapp:"+to)
	data.Set("MessagingServiceSid", messagingServiceSID)
	data.Set("ContentSid", templateSID)
	data.Set("ContentVariables", contentVars)
	if mediaURL != "" {
		data.Set("MediaUrl", mediaURL)
	}

	req, err := http.NewRequest("POST", apiURL, strings.NewReader(data.Encode()))
	if err != nil {
		return fmt.Errorf("failed to create twilio request: %w", err)
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.SetBasicAuth(apiKeySID, apiKeySecret)

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return fmt.Errorf("twilio request failed: %w", err)
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != http.StatusCreated && resp.StatusCode != http.StatusOK {
		return fmt.Errorf("twilio whatsapp failed (status %d): %s", resp.StatusCode, string(body))
	}

	return nil
}

// NormalizeIndianPhone ensures a full E.164 format for Indian numbers.
// If the number is 10 digits it is prefixed with +91.
func NormalizeIndianPhone(phone string) string {
	p := strings.TrimSpace(phone)
	p = strings.TrimPrefix(p, "+")
	if len(p) == 10 && strings.HasPrefix(p, "9") || strings.HasPrefix(p, "8") || strings.HasPrefix(p, "7") || strings.HasPrefix(p, "6") {
		return "+91" + p
	}
	if !strings.HasPrefix(p, "+") {
		return "+" + p
	}
	return p
}
