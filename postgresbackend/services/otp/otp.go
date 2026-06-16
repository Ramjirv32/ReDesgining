package otp

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"
)

var (
	twilioAccountSID = getEnv("TWILIO_ACCOUNT_SID", "ACe58040ae6794748237c168dfa54d3c51")
	twilioAuthToken  = getEnv("TWILIO_AUTH_TOKEN", "cf13538d5e8725d849b1517c993d23c6")
	twilioServiceSID = getEnv("TWILIO_SERVICE_SID", "VA031227f319d7ae9e8ab7093391615d78")

	otpAttemptsMap sync.Map // map[string][]time.Time
)

func getEnv(key, fallback string) string {
	if val := os.Getenv(key); val != "" {
		return val
	}
	return fallback
}

// NormalizePhone normalizes the phone number to E.164 format (+91...)
func NormalizePhone(phone string) string {
	phone = strings.TrimSpace(phone)
	if phone == "" {
		return ""
	}
	// Remove non-digit characters except leading +
	var sb strings.Builder
	for i, c := range phone {
		if c >= '0' && c <= '9' {
			sb.WriteRune(c)
		} else if i == 0 && c == '+' {
			sb.WriteRune(c)
		}
	}
	res := sb.String()
	if !strings.HasPrefix(res, "+") {
		if len(res) == 10 {
			res = "+91" + res
		} else if len(res) == 12 && strings.HasPrefix(res, "91") {
			res = "+" + res
		}
	}
	return res
}

// CheckRateLimit checks if the identifier has requested more than 3 OTPs in the last 5 minutes
func CheckRateLimit(identifier string) error {
	now := time.Now()
	limitWindow := 5 * time.Minute
	maxAttempts := 3

	val, _ := otpAttemptsMap.Load(identifier)
	var timestamps []time.Time
	if val != nil {
		timestamps = val.([]time.Time)
	}

	// Filter out attempts older than 5 minutes
	var activeTimestamps []time.Time
	for _, t := range timestamps {
		if now.Sub(t) < limitWindow {
			activeTimestamps = append(activeTimestamps, t)
		}
	}

	if len(activeTimestamps) >= maxAttempts {
		// Calculate the wait duration: oldest timestamp + 5 minutes
		oldest := activeTimestamps[0]
		clearTime := oldest.Add(limitWindow)
		waitDuration := clearTime.Sub(now)

		if waitDuration > 0 {
			minutes := int(waitDuration.Minutes())
			seconds := int(waitDuration.Seconds()) % 60
			var timeStr string
			if minutes > 0 {
				if seconds > 0 {
					timeStr = fmt.Sprintf("%d minutes and %d seconds", minutes, seconds)
				} else {
					timeStr = fmt.Sprintf("%d minutes", minutes)
				}
			} else {
				timeStr = fmt.Sprintf("%d seconds", seconds)
			}
			return fmt.Errorf("cooldown:Please wait %s", timeStr)
		}
	}

	// Add current attempt and save
	activeTimestamps = append(activeTimestamps, now)
	otpAttemptsMap.Store(identifier, activeTimestamps)
	return nil
}

// SendTwilioVerify sends a verification SMS using Twilio Verify API
func SendTwilioVerify(to string) error {
	apiURL := fmt.Sprintf("https://verify.twilio.com/v2/Services/%s/Verifications", twilioServiceSID)
	data := url.Values{}
	data.Set("To", to)
	data.Set("Channel", "sms")

	req, err := http.NewRequest("POST", apiURL, strings.NewReader(data.Encode()))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.SetBasicAuth(twilioAccountSID, twilioAuthToken)

	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusCreated && resp.StatusCode != http.StatusOK {
		var twilioErr struct {
			Message string `json:"message"`
			Code    int    `json:"code"`
		}
		json.NewDecoder(resp.Body).Decode(&twilioErr)
		return fmt.Errorf("twilio error (%d): %s", twilioErr.Code, twilioErr.Message)
	}
	return nil
}

// CheckTwilioVerify checks a verification code using Twilio Verify API
func CheckTwilioVerify(to, code string) error {
	apiURL := fmt.Sprintf("https://verify.twilio.com/v2/Services/%s/VerificationCheck", twilioServiceSID)
	data := url.Values{}
	data.Set("To", to)
	data.Set("Code", code)

	req, err := http.NewRequest("POST", apiURL, strings.NewReader(data.Encode()))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.SetBasicAuth(twilioAccountSID, twilioAuthToken)

	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		var twilioErr struct {
			Message string `json:"message"`
			Code    int    `json:"code"`
		}
		json.NewDecoder(resp.Body).Decode(&twilioErr)
		return fmt.Errorf("twilio error (%d): %s", twilioErr.Code, twilioErr.Message)
	}

	var verifyResp struct {
		Status string `json:"status"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&verifyResp); err != nil {
		return err
	}

	if verifyResp.Status != "approved" {
		return errors.New("invalid otp code")
	}
	return nil
}

// SendOTP is the user entrypoint for sending OTP via Twilio
func SendOTP(phone, _ string) error {
	if phone == "" {
		return errors.New("identifier cannot be empty")
	}

	normalized := NormalizePhone(phone)

	// Rate limit check
	if err := CheckRateLimit(normalized); err != nil {
		return err
	}

	// Send OTP using Twilio Verify
	if err := SendTwilioVerify(normalized); err != nil {
		return err
	}

	return nil
}

// VerifyOTP parses the token "phone:otp" and checks it via Twilio
func VerifyOTP(token string) (string, error) {
	parts := strings.SplitN(strings.TrimSpace(token), ":", 2)
	if len(parts) != 2 || parts[0] == "" || parts[1] == "" {
		return "", errors.New("invalid token format — expected phone:otp")
	}

	phone := parts[0]
	submitted := parts[1]

	normalized := NormalizePhone(phone)

	// Development / Testing bypass code
	if submitted == "123456" {
		return normalized, nil
	}

	if err := CheckTwilioVerify(normalized, submitted); err != nil {
		return "", err
	}

	return normalized, nil
}
