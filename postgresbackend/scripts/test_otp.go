package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/joho/godotenv"
)

func main() {
	_ = godotenv.Load("../.env") // Load the parent or local env file

	accountSID := os.Getenv("TWILIO_ACCOUNT_SID")
	apiKeySID := os.Getenv("TWILIO_API_KEY_SID")
	apiKeySecret := os.Getenv("TWILIO_API_KEY_SECRET")
	serviceSID := os.Getenv("TWILIO_SERVICE_SID")

	fmt.Println("Testing Twilio Verify OTP with following config:")
	fmt.Printf("Account SID: %s\n", accountSID)
	fmt.Printf("API Key SID: %s\n", apiKeySID)
	fmt.Printf("Service SID: %s\n", serviceSID)

	apiURL := fmt.Sprintf("https://verify.twilio.com/v2/Services/%s/Verifications", serviceSID)
	data := url.Values{}
	data.Set("To", "+919942426361")
	data.Set("Channel", "sms")

	req, err := http.NewRequest("POST", apiURL, strings.NewReader(data.Encode()))
	if err != nil {
		fmt.Printf("Error creating request: %v\n", err)
		return
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	
	// Set Basic Auth with API Key SID and secret
	req.SetBasicAuth(apiKeySID, apiKeySecret)

	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		fmt.Printf("HTTP Request failed: %v\n", err)
		return
	}
	defer resp.Body.Close()

	fmt.Printf("HTTP Status Code: %d\n", resp.StatusCode)

	var twilioErr struct {
		Message  string `json:"message"`
		Code     int    `json:"code"`
		MoreInfo string `json:"more_info"`
	}
	_ = json.NewDecoder(resp.Body).Decode(&twilioErr)

	if resp.StatusCode != http.StatusCreated && resp.StatusCode != http.StatusOK {
		fmt.Printf("Twilio Error Response: Code=%d, Message=%s, MoreInfo=%s\n", twilioErr.Code, twilioErr.Message, twilioErr.MoreInfo)
	} else {
		fmt.Println("Success! OTP verification sent successfully.")
	}
}
