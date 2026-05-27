package verification

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha1"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"fmt"
	"io"
	"net/http"
	"os"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"

	_ "embed"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/bson/primitive"
)

//go:embed accountId_99798_public_key.pem
var cashfreePublicKeyPEM []byte

type PANVerificationResponse struct {
	Status         string `json:"status"`
	Message        string `json:"message"`
	ReferenceID    int    `json:"reference_id"`
	VerificationID string `json:"verification_id"`
	RegisteredName string `json:"registered_name"`
	NamePanCard    string `json:"name_pan_card"`
}

type GSTListItem struct {
	GSTIN  string `json:"gstin"`
	Status string `json:"status"`
	State  string `json:"state"`
}

type LegacyGSTListResponse struct {
	ReferenceID    int           `json:"reference_id"`
	VerificationID string        `json:"verification_id"`
	Status         string        `json:"status"`
	PAN            string        `json:"pan"`
	GSTINList      []GSTListItem `json:"gstin_list"`
}

func getCashfreeHeaders(req *http.Request) error {
	clientID := os.Getenv("CASHFREE_VERIFICATION_CLIENT_ID")
	if clientID == "" {
		clientID = os.Getenv("CASHFREE_CLIENT_ID")
	}
	if clientID == "" {
		return fmt.Errorf("missing CASHFREE_VERIFICATION_CLIENT_ID")
	}

	clientSecret := os.Getenv("CASHFREE_VERIFICATION_CLIENT_SECRET")
	if clientSecret == "" {
		clientSecret = os.Getenv("CASHFREE_CLIENT_SECRET")
	}

	req.Header.Set("x-client-id", clientID)
	req.Header.Set("Content-Type", "application/json")
	if clientSecret != "" {
		req.Header.Set("x-client-secret", clientSecret)
	}

	// Determine the public key PEM content
	var pemContent []byte
	keyPath := os.Getenv("CASHFREE_VERIFICATION_PUBLIC_KEY_PATH")
	if keyPath != "" {
		var err error
		pemContent, err = os.ReadFile(keyPath)
		if err != nil {
			return fmt.Errorf("failed to read public key path %s: %w", keyPath, err)
		}
	} else {
		// Fallback to embedded PEM content if no path is configured
		pemContent = cashfreePublicKeyPEM
	}

	use2FA := os.Getenv("CASHFREE_VERIFICATION_USE_2FA") == "true"
	if use2FA && len(pemContent) > 0 {
		timestamp := time.Now().Unix()
		data := fmt.Sprintf("%s.%d", clientID, timestamp)

		block, _ := pem.Decode(pemContent)
		if block == nil {
			return fmt.Errorf("failed to decode public key PEM block")
		}

		pubKey, err := x509.ParsePKIXPublicKey(block.Bytes)
		if err != nil {
			pubKey, err = x509.ParsePKCS1PublicKey(block.Bytes)
			if err != nil {
				return fmt.Errorf("failed to parse public key: %w", err)
			}
		}

		rsaPub, ok := pubKey.(*rsa.PublicKey)
		if !ok {
			return fmt.Errorf("public key is not RSA")
		}

		encryptedBytes, err := rsa.EncryptOAEP(
			sha1.New(),
			rand.Reader,
			rsaPub,
			[]byte(data),
			nil,
		)
		if err != nil {
			return fmt.Errorf("encryption failed: %w", err)
		}

		signature := base64.StdEncoding.EncodeToString(encryptedBytes)
		req.Header.Set("x-cf-signature", signature)
		req.Header.Set("x-cf-timestamp", fmt.Sprintf("%d", timestamp))
	} else {
		// If public key 2FA is not enabled or not available, we must have client secret
		if clientSecret == "" {
			return fmt.Errorf("neither public key nor client secret is available for authentication")
		}
	}

	return nil
}

func VerifyPANLegacy(pan, name string) (*PANVerificationResponse, error) {
	url := "https://api.cashfree.com/verification/pan/advance"
	if os.Getenv("CASHFREE_ENV") == "sandbox" {
		url = "https://sandbox.cashfree.com/verification/pan/advance"
	}

	payload := map[string]string{
		"pan":             pan,
		"name":            name,
		"verification_id": fmt.Sprintf("pan_%s_%d", pan, time.Now().UnixMilli()),
	}
	jsonPayload, _ := json.Marshal(payload)

	req, err := http.NewRequest("POST", url, bytes.NewBuffer(jsonPayload))
	if err != nil {
		return nil, err
	}
	if err := getCashfreeHeaders(req); err != nil {
		return nil, err
	}

	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()

	body, _ := io.ReadAll(res.Body)
	if res.StatusCode != 200 {
		return nil, fmt.Errorf("verification failed with status: %d, body: %s", res.StatusCode, string(body))
	}

	var result PANVerificationResponse
	if err := json.Unmarshal(body, &result); err != nil {
		return nil, err
	}

	return &result, nil
}

func GetGSTByPAN(pan string) (*LegacyGSTListResponse, error) {
	url := "https://api.cashfree.com/verification/pan-gstin"
	if os.Getenv("CASHFREE_ENV") == "sandbox" {
		url = "https://sandbox.cashfree.com/verification/pan-gstin"
	}

	payload := map[string]string{
		"pan":             pan,
		"verification_id": fmt.Sprintf("gst_list_%s_%d", pan, time.Now().UnixMilli()),
	}
	jsonPayload, _ := json.Marshal(payload)

	req, err := http.NewRequest("POST", url, bytes.NewBuffer(jsonPayload))
	if err != nil {
		return nil, err
	}
	if err := getCashfreeHeaders(req); err != nil {
		return nil, err
	}

	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()

	body, _ := io.ReadAll(res.Body)
	if res.StatusCode != 200 {
		return nil, fmt.Errorf("fetching GST list failed with status: %d, body: %s", res.StatusCode, string(body))
	}

	var result LegacyGSTListResponse
	if err := json.Unmarshal(body, &result); err != nil {
		return nil, err
	}

	return &result, nil
}

// CreateOrganizerVerification creates a new organizer verification record
func CreateOrganizerVerification(organizerID primitive.ObjectID) error {
	v := models.OrganizerVerification{
		ID:          primitive.NewObjectID(),
		OrganizerID: organizerID,
		PanVerified: false,
		Roles: models.RoleVerifications{
			Event:  models.RoleStatus{Status: "not_applied", ProfileCompleted: false},
			Play:   models.RoleStatus{Status: "not_applied", ProfileCompleted: false},
			Dining: models.RoleStatus{Status: "not_applied", ProfileCompleted: false},
		},
		CreatedAt: time.Now(),
		UpdatedAt: time.Now(),
	}
	col := config.GetDB().Collection("organizer_verifications")
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_, err := col.InsertOne(ctx, v)
	return err
}

// SubmitDiningVerification submits a dining verification request
func SubmitDiningVerification(v *models.DiningVerification) error {
	v.ID = primitive.NewObjectID()
	v.Status = "pending"
	v.CreatedAt = time.Now()
	v.UpdatedAt = time.Now()
	col := config.GetDB().Collection("dining_verifications")
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if _, err := col.InsertOne(ctx, v); err != nil {
		return err
	}
	return setRolePending(v.OrganizerID, "dining")
}

// SubmitPlayVerification submits a play verification request
func SubmitPlayVerification(v *models.PlayVerification) error {
	v.ID = primitive.NewObjectID()
	v.Status = "pending"
	v.CreatedAt = time.Now()
	v.UpdatedAt = time.Now()
	col := config.GetDB().Collection("play_verifications")
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if _, err := col.InsertOne(ctx, v); err != nil {
		return err
	}
	return setRolePending(v.OrganizerID, "play")
}

// SubmitEventVerification submits an event verification request
func SubmitEventVerification(v *models.EventVerification) error {
	v.ID = primitive.NewObjectID()
	v.Status = "pending"
	v.CreatedAt = time.Now()
	v.UpdatedAt = time.Now()
	col := config.GetDB().Collection("event_verifications")
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if _, err := col.InsertOne(ctx, v); err != nil {
		return err
	}
	return setRolePending(v.OrganizerID, "event")
}

// setRolePending sets a role status to pending
func setRolePending(organizerID primitive.ObjectID, role string) error {
	col := config.GetDB().Collection("organizer_verifications")
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	field := "roles." + role + ".status"
	_, err := col.UpdateOne(ctx, bson.M{"organizer_id": organizerID}, bson.M{
		"$set": bson.M{field: "pending", "updatedAt": time.Now()},
	})
	return err
}
