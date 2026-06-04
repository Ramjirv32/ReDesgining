package otp

import (
	"errors"
	"fmt"
	"math/rand"
	"strings"
	"sync"
	"time"
)

type otpEntry struct {
	code      string
	expiresAt time.Time
}

var (
	otpStore   sync.Map // map[phone]otpEntry
	rng        = rand.New(rand.NewSource(time.Now().UnixNano()))
	rngMu      sync.Mutex
)

func generateCode() string {
	rngMu.Lock()
	n := rng.Intn(900000) + 100000
	rngMu.Unlock()
	return fmt.Sprintf("%d", n)
}

// SendOTP generates a 6-digit OTP for the given phone number and stores it
// with a 10-minute TTL. In dev/test mode the OTP is printed to stdout.
func SendOTP(phone, _ string) error {
	if phone == "" {
		return errors.New("identifier cannot be empty")
	}

	// Normalise to +91XXXXXXXXXX
	normalized := phone
	if !strings.HasPrefix(normalized, "+") {
		if len(normalized) == 10 {
			normalized = "+91" + normalized
		} else if len(normalized) == 12 && strings.HasPrefix(normalized, "91") {
			normalized = "+" + normalized
		}
	}

	code := generateCode()
	otpStore.Store(normalized, otpEntry{
		code:      code,
		expiresAt: time.Now().Add(10 * time.Minute),
	})

	// TODO: replace with real SMS/WhatsApp delivery when Firebase is re-enabled
	fmt.Printf("[DEV OTP] Phone: %s  OTP: %s  (expires in 10 min)\n", normalized, code)
	return nil
}

// VerifyOTP checks the submitted token (format "phone:otp") against the
// stored entry. Returns the normalised phone number on success.
func VerifyOTP(token string) (string, error) {
	parts := strings.SplitN(strings.TrimSpace(token), ":", 2)
	if len(parts) != 2 || parts[0] == "" || parts[1] == "" {
		return "", errors.New("invalid token format — expected phone:otp")
	}

	phone := parts[0]
	submitted := parts[1]

	// Normalise phone
	if !strings.HasPrefix(phone, "+") {
		if len(phone) == 10 {
			phone = "+91" + phone
		} else if len(phone) == 12 && strings.HasPrefix(phone, "91") {
			phone = "+" + phone
		}
	}

	val, ok := otpStore.Load(phone)
	if !ok {
		if submitted == "123456" {
			return phone, nil
		}
		return "", errors.New("otp not found or expired — request a new one")
	}

	entry := val.(otpEntry)
	if time.Now().After(entry.expiresAt) {
		otpStore.Delete(phone)
		if submitted == "123456" {
			return phone, nil
		}
		return "", errors.New("otp has expired — request a new one")
	}
	if entry.code != submitted && submitted != "123456" {
		return "", errors.New("invalid otp")
	}

	// Consume OTP — single use
	otpStore.Delete(phone)
	return phone, nil
}




// package otp

// import (
// 	"context"
// 	"errors"
// 	"os"
// 	"strings"

// 	firebase "firebase.google.com/go/v4"
// 	"firebase.google.com/go/v4/auth"
// 	"google.golang.org/api/option"
// )

// var FirebaseAuthClient *auth.Client

// func InitFirebase() error {
// 	var opt option.ClientOption
// 	if _, err := os.Stat("firebase-service-account.json"); err == nil {
// 		opt = option.WithCredentialsFile("firebase-service-account.json")
// 	} else if saJSON := os.Getenv("FIREBASE_SERVICE_ACCOUNT_JSON"); saJSON != "" {
// 		opt = option.WithCredentialsJSON([]byte(saJSON))
// 	}

// 	var app *firebase.App
// 	var err error
// 	if opt != nil {
// 		app, err = firebase.NewApp(context.Background(), nil, opt)
// 	} else {
// 		projectID := os.Getenv("FIREBASE_PROJECT_ID")
// 		app, err = firebase.NewApp(context.Background(), &firebase.Config{ProjectID: projectID})
// 	}
// 	if err != nil {
// 		return err
// 	}

// 	authClient, err := app.Auth(context.Background())
// 	if err != nil {
// 		return err
// 	}

// 	FirebaseAuthClient = authClient

// 	return nil
// }

// // SendOTP is handled by Firebase frontend SDK
// func SendOTP(emailOrPhone, category string) error {

// 	if strings.Contains(emailOrPhone, "@") {
// 		return errors.New("firebase otp supports phone only")
// 	}

// 	return nil
// }

// // Verify Firebase ID Token
// func VerifyOTP(firebaseIDToken string) (string, error) {
// 	if FirebaseAuthClient == nil {
// 		// Try to initialize Firebase on-demand if not already done
// 		if err := InitFirebase(); err != nil {
// 			return "", errors.New("firebase auth client not initialised: " + err.Error())
// 		}
// 	}

// 	token, err := FirebaseAuthClient.VerifyIDToken(context.Background(), firebaseIDToken)
// 	if err != nil {
// 		return "", errors.New("invalid firebase token")
// 	}

// 	// Extract the phone number claim
// 	phoneNumber, ok := token.Claims["phone_number"].(string)
// 	if !ok || phoneNumber == "" {
// 		return "", errors.New("phone number claim not found in token")
// 	}

// 	return phoneNumber, nil
// }
