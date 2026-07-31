package whatsapp

import (
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
)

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
