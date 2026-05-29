package otp

import (
	"context"
	"errors"
	"os"
	"strings"

	firebase "firebase.google.com/go/v4"
	"firebase.google.com/go/v4/auth"
	"google.golang.org/api/option"
)

var FirebaseAuthClient *auth.Client

func InitFirebase() error {
	var opt option.ClientOption
	if _, err := os.Stat("firebase-service-account.json"); err == nil {
		opt = option.WithCredentialsFile("firebase-service-account.json")
	} else if saJSON := os.Getenv("FIREBASE_SERVICE_ACCOUNT_JSON"); saJSON != "" {
		opt = option.WithCredentialsJSON([]byte(saJSON))
	}

	var app *firebase.App
	var err error
	if opt != nil {
		app, err = firebase.NewApp(context.Background(), nil, opt)
	} else {
		projectID := os.Getenv("FIREBASE_PROJECT_ID")
		app, err = firebase.NewApp(context.Background(), &firebase.Config{ProjectID: projectID})
	}
	if err != nil {
		return err
	}

	authClient, err := app.Auth(context.Background())
	if err != nil {
		return err
	}

	FirebaseAuthClient = authClient

	return nil
}

// SendOTP is handled by Firebase frontend SDK
func SendOTP(emailOrPhone, category string) error {

	if strings.Contains(emailOrPhone, "@") {
		return errors.New("firebase otp supports phone only")
	}

	return nil
}

// Verify Firebase ID Token
func VerifyOTP(firebaseIDToken string) (string, error) {
	if FirebaseAuthClient == nil {
		// Try to initialize Firebase on-demand if not already done
		if err := InitFirebase(); err != nil {
			return "", errors.New("firebase auth client not initialised: " + err.Error())
		}
	}

	token, err := FirebaseAuthClient.VerifyIDToken(context.Background(), firebaseIDToken)
	if err != nil {
		return "", errors.New("invalid firebase token")
	}

	// Extract the phone number claim
	phoneNumber, ok := token.Claims["phone_number"].(string)
	if !ok || phoneNumber == "" {
		return "", errors.New("phone number claim not found in token")
	}

	return phoneNumber, nil
}
