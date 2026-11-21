package otp

import (
	"errors"
	"fmt"
	"os"
	"strings"
	"sync"
	"time"

	"ticpin-backend/config"
	"ticpin-backend/services/whatsapp"
)

var (
	otpAttemptsMap  sync.Map   // map[string][]time.Time
	otpSentStateMap sync.Map   // map[string]OTPState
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

// NormalizeIndianPhone normalizes a valid Indian mobile number to E.164 format
// (+91...). It deliberately returns an empty string for unsupported input so
// mobile authentication cannot create accounts under multiple phone formats.
func NormalizeIndianPhone(phone string) string {
	phone = strings.TrimSpace(phone)
	if phone == "" {
		return ""
	}

	var digits strings.Builder
	for _, c := range phone {
		if c >= '0' && c <= '9' {
			digits.WriteRune(c)
		} else if c != '+' && c != ' ' && c != '-' && c != '(' && c != ')' && c != '.' {
			return ""
		}
	}

	value := digits.String()
	switch {
	case len(value) == 10:
		if value[0] < '6' || value[0] > '9' {
			return ""
		}
		return "+91" + value
	case len(value) == 12 && strings.HasPrefix(value, "91"):
		if value[2] < '6' || value[2] > '9' {
			return ""
		}
		return "+" + value
	default:
		return ""
	}
}

// NormalizePhone normalizes phone input to E.164 format (+91...). It retains
// the legacy fallback behavior used by non-mobile tools; mobile auth uses the
// strict NormalizeIndianPhone function above.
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
	isEmail := strings.Contains(identifier, "@")
	targetID := identifier
	if !isEmail {
		targetID = NormalizePhone(identifier)
	}

	otpMutex.Lock()
	defer otpMutex.Unlock()

	now := time.Now()
	limitWindow := 5 * time.Minute
	maxAttempts := 3

	val, _ := otpAttemptsMap.Load(targetID)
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
					timeStr = fmt.Sprintf("%d minute(s) and %d second(s)", minutes, seconds)
				} else {
					timeStr = fmt.Sprintf("%d minute(s)", minutes)
				}
			} else {
				timeStr = fmt.Sprintf("%d second(s)", seconds)
			}

			targetType := "phone number"
			if isEmail {
				targetType = "email address"
			}
			return fmt.Errorf("cooldown:Too many OTP requests. Maximum 3 OTPs per 5 minutes allowed for this %s. Please wait %s before requesting again.", targetType, timeStr)
		}
	}

	// Add current attempt and save
	activeTimestamps = append(activeTimestamps, now)
	otpAttemptsMap.Store(targetID, activeTimestamps)
	return nil
}

// SendTwilioVerify sends a verification code using AiSensy WhatsApp API (legacy shim)
func SendTwilioVerify(to string) error {
	otpCode := config.GenerateOTP()
	return whatsapp.SendOTPWhatsApp(to, otpCode)
}

// SendTwilioSMS sends a custom SMS message (fallback log)
func SendTwilioSMS(to, body string) error {
	fmt.Printf("[MOCK SMS] Would send to %s: %s\n", to, body)
	return nil
}

// CheckTwilioVerify checks a verification code (legacy shim)
func CheckTwilioVerify(to, code string) error {
	return errors.New("legacy verification method deprecated")
}

type StoredUserOTP struct {
	Code   string
	Expiry time.Time
}

var userOTPCodeStore sync.Map // map[string]StoredUserOTP

// SendOTP is the user entrypoint for sending OTP via AiSensy WhatsApp
// devOTPCode is the fixed non-production OTP used for mobile QA.
const devOTPCode = "123456"

func SendOTP(phone, _ string) (bool, int, error) {
	if phone == "" {
		return false, 0, errors.New("identifier cannot be empty")
	}

	normalized := NormalizePhone(phone)

	// Check rate limit (max 3 requests per 5 minutes)
	if err := CheckRateLimit(normalized); err != nil {
		return false, 0, err
	}

	// Generate 6-digit OTP code
	otpCode := config.GenerateOTP()

	// TEMPORARY TEST SETUP: fixed OTP outside production so mobile QA can sign in
	// while AiSensy delivery is unavailable. Remove before production rollout.
	if config.Cfg.Env != "production" {
		otpCode = devOTPCode
	}
	expiry := time.Now().Add(10 * time.Minute)

	userOTPCodeStore.Store(normalized, StoredUserOTP{
		Code:   otpCode,
		Expiry: expiry,
	})

	RecordOTPStore(normalized)

	// AiSensy WhatsApp delivery is disabled outside production for the test setup.
	if config.Cfg.Env == "production" {
		if err := whatsapp.SendOTPWhatsApp(normalized, otpCode); err != nil {
			fmt.Printf("⚠️ AiSensy User WhatsApp OTP Warning: %v\n", err)
			return false, 0, err
		}
	} else {
		fmt.Printf("[DEV-OTP] phone=%s code=%s (AiSensy disabled)\n", normalized, otpCode)
	}

	return false, 120, nil
}

// VerifyOTP parses the token "phone:otp" and verifies it against stored AiSensy OTP
func VerifyOTP(token string) (string, error) {
	parts := strings.SplitN(strings.TrimSpace(token), ":", 2)
	if len(parts) != 2 || parts[0] == "" || parts[1] == "" {
		return "", errors.New("invalid token format — expected phone:otp")
	}

	phone := parts[0]
	submitted := parts[1]

	normalized := NormalizePhone(phone)

	val, ok := userOTPCodeStore.Load(normalized)
	if !ok {
		return "", errors.New("otp not found or expired")
	}

	stored := val.(StoredUserOTP)
	if time.Now().After(stored.Expiry) {
		userOTPCodeStore.Delete(normalized)
		return "", errors.New("otp expired")
	}

	if stored.Code != submitted {
		return "", errors.New("invalid otp code")
	}

	userOTPCodeStore.Delete(normalized)
	ClearCooldown(normalized)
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
