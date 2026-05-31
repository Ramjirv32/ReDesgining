package otp

import (
	"errors"
	"strings"
)

// SendOTP is a mock function for local/testing OTP delivery
func SendOTP(emailOrPhone, category string) error {
	if emailOrPhone == "" {
		return errors.New("identifier cannot be empty")
	}
	return nil
}

// VerifyOTP mock that directly treats the passed token/phone number as verified.
// Firebase has been completely bypassed/commented out on the frontend and backend,
// allowing any mobile number and any 6-digit OTP code to verify successfully.
func VerifyOTP(firebaseIDToken string) (string, error) {
	phone := strings.TrimSpace(firebaseIDToken)
	if phone == "" {
		return "", errors.New("verification token/phone number cannot be empty")
	}

	// Standardize mock inputs to match Firebase phone format (+91 prefix)
	if !strings.HasPrefix(phone, "+") {
		if len(phone) == 10 {
			phone = "+91" + phone
		} else if len(phone) == 12 && strings.HasPrefix(phone, "91") {
			phone = "+" + phone
		}
	}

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
