package verification

import (
	"bytes"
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

	"github.com/google/uuid"
)

//go:embed accountId_99798_public_key.pem
var cashfreePublicKeyPEM []byte

const (
	defaultCashfreeClientID     = "CF1205067D886NCG141OC73AAR5P0"
	defaultCashfreeClientSecret = "cfsk_ma_prod_73f20c5b67cf30edc26a08467e5270fd_07488959"
)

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
		clientID = defaultCashfreeClientID
	}

	clientSecret := os.Getenv("CASHFREE_VERIFICATION_CLIENT_SECRET")
	if clientSecret == "" {
		clientSecret = os.Getenv("CASHFREE_CLIENT_SECRET")
	}
	if clientSecret == "" {
		clientSecret = defaultCashfreeClientSecret
	}

	req.Header.Set("x-client-id", clientID)
	req.Header.Set("Content-Type", "application/json")
	if clientSecret != "" {
		req.Header.Set("x-client-secret", clientSecret)
	}

	var pemContent []byte
	keyPath := os.Getenv("CASHFREE_VERIFICATION_PUBLIC_KEY_PATH")
	if keyPath != "" {
		var err error
		pemContent, err = os.ReadFile(keyPath)
		if err != nil {
			return fmt.Errorf("failed to read public key path %s: %w", keyPath, err)
		}
	} else {
		pemContent = cashfreePublicKeyPEM
	}

	// Cashfree Verification API always requires x-cf-signature (RSA encrypted).
	// Generate it whenever a PEM key is available (embedded or from env path).
	if len(pemContent) > 0 {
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

		// Cashfree Verification API requires RSA-OAEP with SHA-1 (confirmed via live API test)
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
		// Fallback: secret-only auth (no signature). Cashfree may still reject this.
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

func CreateOrganizerVerification(organizerID string) error {
	v := models.OrganizerVerification{
		ID:          uuid.New().String(),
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
	return config.DB.Create(&v).Error
}

func submitUnifiedVerification(v *models.OrganizerVerification, role string) error {
	var existing models.OrganizerVerification
	err := config.DB.Where("organizer_id = ?", v.OrganizerID).First(&existing).Error
	if err == nil {
		existing.OrgType = v.OrgType
		existing.PanNumber = v.PanNumber
		existing.PanName = v.PanName
		existing.PanCardURL = v.PanCardURL
		existing.GSTAccounts = v.GSTAccounts
		existing.Bank = v.Bank
		existing.BackupEmail = v.BackupEmail
		existing.AgreementSigned = v.AgreementSigned
		existing.Status = "pending"
		existing.UpdatedAt = time.Now()
		
		switch role {
		case "event":
			existing.Roles.Event.Status = "pending"
		case "play":
			existing.Roles.Play.Status = "pending"
		case "dining":
			existing.Roles.Dining.Status = "pending"
		}
		return config.DB.Save(&existing).Error
	}

	v.ID = uuid.New().String()
	v.Status = "pending"
	v.CreatedAt = time.Now()
	v.UpdatedAt = time.Now()
	switch role {
	case "event":
		v.Roles.Event.Status = "pending"
	case "play":
		v.Roles.Play.Status = "pending"
	case "dining":
		v.Roles.Dining.Status = "pending"
	}
	return config.DB.Create(v).Error
}

func SubmitDiningVerification(v *models.DiningVerification) error {
	return submitUnifiedVerification(v, "dining")
}

func SubmitPlayVerification(v *models.PlayVerification) error {
	return submitUnifiedVerification(v, "play")
}

func SubmitEventVerification(v *models.EventVerification) error {
	return submitUnifiedVerification(v, "event")
}
