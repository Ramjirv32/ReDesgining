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
	otpAttemptsMap  sync.Map // map[string][]time.Time
	otpSentStateMap sync.Map // map[string]OTPState
	otpMutex        sync.Mutex // Protects otpAttemptsMap during slice operations
)

func getTwilioAccountSID() string {
	return "ACe58040ae6794748237c168dfa54d3c51"
}

func getTwilioAuthToken() string {
	return getEnv("TWILIO_AUTH_TOKEN", "")
}

func getTwilioApiKeySID() string {
	return "SKa9093b056267df243cc91cb4128ac7aa"
}

func getTwilioApiKeySecret() string {
	return "DD77tma2YvXVij7ru0Gzh1lQil6i2bX6"
}

func getTwilioServiceSID() string {
	return "VA031227f319d7ae9e8ab7093391615d78"
}

func getTwilioPhoneNumber() string {
	return getEnv("TWILIO_PHONE_NUMBER", "")
}

func getTwilioAuth() (string, string) {
	username := getTwilioApiKeySID()
	password := getTwilioApiKeySecret()
	if username == "" {
		username = getTwilioAccountSID()
		password = getTwilioAuthToken()
	}
	return username, password
}

type OTPState struct {
	SentAt time.Time
}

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
	otpMutex.Lock()
	defer otpMutex.Unlock()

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
	apiURL := fmt.Sprintf("https://verify.twilio.com/v2/Services/%s/Verifications", getTwilioServiceSID())
	data := url.Values{}
	data.Set("To", to)
	data.Set("Channel", "sms")

	req, err := http.NewRequest("POST", apiURL, strings.NewReader(data.Encode()))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	u, p := getTwilioAuth()
	req.SetBasicAuth(u, p)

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

// SendTwilioSMS sends a custom SMS message using Twilio Programmable SMS API
func SendTwilioSMS(to, body string) error {
	u, p := getTwilioAuth()
	if u == "" || p == "" {
		fmt.Printf("[MOCK SMS] Would send to %s: %s\n", to, body)
		return nil
	}

	if getTwilioPhoneNumber() == "" && getTwilioServiceSID() == "" {
		fmt.Printf("[MOCK SMS] Would send to %s: %s\n", to, body)
		return nil
	}

	apiURL := fmt.Sprintf("https://api.twilio.com/2010-04-01/Accounts/%s/Messages.json", getTwilioAccountSID())
	data := url.Values{}
	data.Set("To", to)
	if getTwilioPhoneNumber() != "" {
		data.Set("From", getTwilioPhoneNumber())
	} else {
		data.Set("MessagingServiceSid", getTwilioServiceSID())
	}
	data.Set("Body", body)

	req, err := http.NewRequest("POST", apiURL, strings.NewReader(data.Encode()))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.SetBasicAuth(u, p)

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
		return fmt.Errorf("twilio sms error (%d): %s", twilioErr.Code, twilioErr.Message)
	}
	return nil
}

// CheckTwilioVerify checks a verification code using Twilio Verify API
func CheckTwilioVerify(to, code string) error {
	apiURL := fmt.Sprintf("https://verify.twilio.com/v2/Services/%s/VerificationCheck", getTwilioServiceSID())
	data := url.Values{}
	data.Set("To", to)
	data.Set("Code", code)

	req, err := http.NewRequest("POST", apiURL, strings.NewReader(data.Encode()))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	u, p := getTwilioAuth()
	req.SetBasicAuth(u, p)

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
func SendOTP(phone, _ string) (bool, int, error) {
	if phone == "" {
		return false, 0, errors.New("identifier cannot be empty")
	}

	normalized := NormalizePhone(phone)

	// Check our cooldown and validity states
	if val, ok := otpSentStateMap.Load(normalized); ok {
		state := val.(OTPState)
		elapsed := time.Since(state.SentAt)
		if elapsed < 2*time.Minute {
			// Cooldown active, don't send a new OTP
			remaining := 120 - int(elapsed.Seconds())
			if remaining < 0 {
				remaining = 0
			}
			return true, remaining, nil
		}
	}

	// Rate limit check
	if err := CheckRateLimit(normalized); err != nil {
		return false, 0, err
	}

	// Send OTP using Twilio Verify
	if err := SendTwilioVerify(normalized); err != nil {
		return false, 0, err
	}

	// Store sent state
	otpSentStateMap.Store(normalized, OTPState{
		SentAt: time.Now(),
	})

	return false, 120, nil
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

	if err := CheckTwilioVerify(normalized, submitted); err != nil {
		return "", err
	}

	otpSentStateMap.Delete(normalized)
	return normalized, nil
}

// CheckCooldown returns (isCooldownActive, remainingSeconds) for a given identifier.
func CheckCooldown(identifier string) (bool, int) {
	normalized := identifier
	if !strings.Contains(identifier, "@") {
		normalized = NormalizePhone(identifier)
	}

	if val, ok := otpSentStateMap.Load(normalized); ok {
		state := val.(OTPState)
		elapsed := time.Since(state.SentAt)
		if elapsed < 2*time.Minute {
			remaining := 120 - int(elapsed.Seconds())
			if remaining < 0 {
				remaining = 0
			}
			return true, remaining
		}
	}
	return false, 0
}

// RecordOTPStore records the current time as the last sent time for the identifier.
func RecordOTPStore(identifier string) {
	normalized := identifier
	if !strings.Contains(identifier, "@") {
		normalized = NormalizePhone(identifier)
	}
	otpSentStateMap.Store(normalized, OTPState{
		SentAt: time.Now(),
	})
}

// ClearCooldown clears the cooldown state for a given identifier.
func ClearCooldown(identifier string) {
	normalized := identifier
	if !strings.Contains(identifier, "@") {
		normalized = NormalizePhone(identifier)
	}
	otpSentStateMap.Delete(normalized)
}
