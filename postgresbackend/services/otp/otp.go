package otp

import (
	"context"
	"errors"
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

// Verify Firebase ID Token returns the phone number/uid identifier
func VerifyOTP(firebaseIDToken string) (string, error) {
	if config.FirebaseAuth == nil {
		return "", errors.New("firebase auth not initialized")
	}

	token, err := config.FirebaseAuth.VerifyIDToken(context.Background(), firebaseIDToken)
	if err != nil {
		return "", errors.New("invalid firebase token")
	}

	// Phone is usually in token.Claims["phone_number"]
	phone, ok := token.Claims["phone_number"].(string)
	if !ok {
		// If phone_number is not present, check firebase.identities.phone
		if identities, ok := token.Claims["firebase"].(map[string]interface{}); ok {
			if identitiesMap, ok := identities["identities"].(map[string]interface{}); ok {
				if phoneList, ok := identitiesMap["phone"].([]interface{}); ok && len(phoneList) > 0 {
					phone = phoneList[0].(string)
				}
			}
		}
	}

	if phone == "" {
		// Fallback to UID if it looks like a phone identifier
		if strings.HasPrefix(token.UID, "+") {
			return token.UID, nil
		}
		return "", errors.New("phone number not found in token")
	}

	return phone, nil
}
