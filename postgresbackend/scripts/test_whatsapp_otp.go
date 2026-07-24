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

// WhatsApp Template SID and Messaging Service
const (
	TEMPLATE_OTP_IN       = "HX46f986fd2beca03ec04ac9a34b8ce773"
	MESSAGING_SERVICE_SID = "MG1ccb2847712bff5826e1910339498b7a"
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

// SendWhatsAppTemplateProduction sends OTP using approved template via Messaging Service
func SendWhatsAppTemplateProduction(to, otp string) error {
	apiURL := fmt.Sprintf("https://api.twilio.com/2010-04-01/Accounts/%s/Messages.json", TWILIO_ACCOUNT_SID)
	
	// Build the content variables as JSON
	contentVars := fmt.Sprintf(`{"1":"%s"}`, otp)
	
	data := url.Values{}
	data.Set("To", "whatsapp:"+to)
	data.Set("MessagingServiceSid", MESSAGING_SERVICE_SID)
	data.Set("ContentSid", TEMPLATE_OTP_IN)
	data.Set("ContentVariables", contentVars)
	
	fmt.Printf("📤 Sending OTP Template via PRODUCTION (Messaging Service) to: %s\n", to)
	fmt.Printf("🔐 OTP: %s\n", otp)
	fmt.Printf("📋 Template SID: %s\n", TEMPLATE_OTP_IN)
	fmt.Printf("� Messaging Service: %s\n", MESSAGING_SERVICE_SID)
	fmt.Printf("�🔧 Variables: %s\n\n", contentVars)
	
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
	
	fmt.Printf("✅ OTP Template sent successfully via PRODUCTION!\n")
	fmt.Printf("📬 Message SID: %s\n", twilioResp.SID)
	fmt.Printf("📊 Status: %s\n\n", twilioResp.Status)
	
	return nil
}

// SendWhatsAppTemplateSandbox sends OTP using template via sandbox (for testing)
func SendWhatsAppTemplateSandbox(to, otp string) error {
	apiURL := fmt.Sprintf("https://api.twilio.com/2010-04-01/Accounts/%s/Messages.json", TWILIO_ACCOUNT_SID)
	
	contentVars := fmt.Sprintf(`{"1":"%s"}`, otp)
	
	data := url.Values{}
	data.Set("To", "whatsapp:"+to)
	data.Set("From", "whatsapp:+14155238886")
	data.Set("ContentSid", TEMPLATE_OTP_IN)
	data.Set("ContentVariables", contentVars)
	
	fmt.Printf("📤 Sending OTP Template via SANDBOX to: %s\n", to)
	fmt.Printf("🔐 OTP: %s\n", otp)
	fmt.Printf("📋 Template SID: %s\n", TEMPLATE_OTP_IN)
	fmt.Printf("🔧 Variables: %s\n\n", contentVars)
	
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
	
	fmt.Printf("✅ OTP Template sent successfully via SANDBOX!\n")
	fmt.Printf("📬 Message SID: %s\n", twilioResp.SID)
	fmt.Printf("📊 Status: %s\n\n", twilioResp.Status)
	
	return nil
}

func main() {
	testPhone := "+919345150564"
	otp := "654321"
	
	fmt.Println("🚀 Twilio WhatsApp OTP Template Test Script")
	fmt.Println("==========================================\n")
	
	fmt.Printf("Test Phone: %s\n", testPhone)
	fmt.Printf("OTP Code: %s\n\n", otp)
	
	// Try production first
	fmt.Println("🔵 Attempting PRODUCTION with Messaging Service...")
	err := SendWhatsAppTemplateProduction(testPhone, otp)
	if err != nil {
		fmt.Printf("⚠️  Production failed: %v\n\n", err)
		fmt.Println("🟡 Attempting SANDBOX...")
		err = SendWhatsAppTemplateSandbox(testPhone, otp)
		if err != nil {
			fmt.Printf("❌ Sandbox also failed: %v\n", err)
			os.Exit(1)
		}
	}
	
	fmt.Println("🎉 OTP sent successfully!")
}
