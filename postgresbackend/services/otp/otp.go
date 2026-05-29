package otp

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"ticpin-backend/config"
)

// SendOTP is handled by Firebase frontend SDK
func SendOTP(emailOrPhone, category string) error {
	if strings.Contains(emailOrPhone, "@") {
		return errors.New("firebase otp supports phone only")
	}
	return nil
}

// Verify Firebase ID Token
func VerifyOTP(firebaseIDToken string) (string, error) {
	if config.FirebaseAuth == nil {
		return "", errors.New("firebase auth client not initialised: please set FIREBASE_SERVICE_ACCOUNT_JSON in .env")
	}

	token, err := config.FirebaseAuth.VerifyIDToken(context.Background(), firebaseIDToken)
	if err != nil {
		return "", fmt.Errorf("invalid firebase token: %v", err)
	}

	// Extract the phone number claim
	phoneNumber, ok := token.Claims["phone_number"].(string)
	if !ok || phoneNumber == "" {
		return "", errors.New("phone number claim not found in token")
	}

	return phoneNumber, nil
}
