package verification

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"ticpin-backend/models"
	"time"
)

type PANVerifyRequest struct {
	PAN  string `json:"pan"`
	Name string `json:"name"`
}

type PANVerifyResponse struct {
	Status         string `json:"status"`
	Message        string `json:"message"`
	VerificationID string `json:"verification_id"`
	ReferenceID    int    `json:"reference_id"`
	PAN            string `json:"pan"`
	Name           string `json:"name"`
	NameMatch      string `json:"name_match"`
	DOBMatch       string `json:"dob_match"`
	PANStatus      string `json:"pan_status"`
}

type SingleGSTResponse struct {
	ReferenceID           int    `json:"reference_id"`
	GSTIN                 string `json:"GSTIN"`
	LegalNameOfBusiness   string `json:"legal_name_of_business"`
	TradeNameOfBusiness   string `json:"trade_name_of_business"`
	TaxpayerType          string `json:"taxpayer_type"`
	GSTInStatus           string `json:"gst_in_status"`
	PrincipalPlaceAddress string `json:"principal_place_address"`
	Valid                 bool   `json:"valid"`
	Message               string `json:"message"`
}

type GSTListResponse struct {
	Status         string              `json:"status"`
	Message        string              `json:"message"`
	VerificationID string              `json:"verification_id"`
	ReferenceID    int                 `json:"reference_id"`
	PAN            string              `json:"pan"`
	GSTINList      []models.GSTAccount `json:"gstin_list"`
}

func VerifyPAN(pan, name, verificationID string) (*PANVerifyResponse, error) {
	url := "https://api.cashfree.com/verification/pan/advance"
	if os.Getenv("CASHFREE_ENV") == "sandbox" {
		url = "https://sandbox.cashfree.com/verification/pan/advance"
	}

	verificationID = fmt.Sprintf("%s_%d", verificationID, time.Now().UnixMilli())

	reqBody, _ := json.Marshal(map[string]interface{}{
		"pan":             pan,
		"name":            name,
		"verification_id": verificationID,
	})

	req, err := http.NewRequest("POST", url, bytes.NewBuffer(reqBody))
	if err != nil {
		return nil, err
	}

	if err := getCashfreeHeaders(req); err != nil {
		return nil, err
	}

	client := &http.Client{Timeout: 30 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("cashfree request failed: %w", err)
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(resp.Body)
	fmt.Printf("Cashfree Response - Status: %d, Body: %s\n", resp.StatusCode, string(body))

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("cashfree error: %s", string(body))
	}

	var raw struct {
		Status         string `json:"status"`
		Message        string `json:"message"`
		VerificationID string `json:"verification_id"`
		ReferenceID    int    `json:"reference_id"`
		PAN            string `json:"pan"`
		RegisteredName string `json:"registered_name"`
		NamePanCard    string `json:"name_pan_card"`
		Type           string `json:"type"`
	}
	if err := json.Unmarshal(body, &raw); err != nil {
		return nil, err
	}

	nameProvided := strings.ToUpper(strings.TrimSpace(name))
	nameOnPan := strings.ToUpper(strings.TrimSpace(raw.NamePanCard))
	registeredName := strings.ToUpper(strings.TrimSpace(raw.RegisteredName))

	matched := false
	if nameOnPan != "" && nameProvided == nameOnPan {
		matched = true
	}
	if registeredName != "" && nameProvided == registeredName {
		matched = true
	}

	// 1. Substring matching
	if !matched && nameOnPan != "" && (strings.Contains(nameOnPan, nameProvided) || strings.Contains(nameProvided, nameOnPan)) {
		matched = true
	}
	if !matched && registeredName != "" && (strings.Contains(registeredName, nameProvided) || strings.Contains(nameProvided, registeredName)) {
		matched = true
	}

	// 2. Token-based word overlap matching (ignoring short initials like 'B' or 'R')
	if !matched {
		providedTokens := strings.Fields(nameProvided)
		panTokens := strings.Fields(nameOnPan)
		regTokens := strings.Fields(registeredName)

		for _, pt := range providedTokens {
			if len(pt) <= 2 {
				continue
			}
			for _, t := range panTokens {
				if pt == t {
					matched = true
					break
				}
			}
			for _, t := range regTokens {
				if pt == t {
					matched = true
					break
				}
			}
			if matched {
				break
			}
		}
	}

	if !matched {
		return nil, fmt.Errorf("Name is not same as in the PAN. Please enter correct name.")
	}

	if len(strings.TrimSpace(pan)) != 10 {
		return nil, fmt.Errorf("PAN must be exactly 10 characters long")
	}

	if raw.Status == "INVALID" || (strings.TrimSpace(raw.RegisteredName) == "" && strings.TrimSpace(raw.NamePanCard) == "") {
		return nil, fmt.Errorf("PAN card does not exist. Please enter a correct PAN number.")
	}

	displayName := raw.RegisteredName
	if displayName == "" {
		displayName = raw.NamePanCard
	}

	return &PANVerifyResponse{
		Status:         raw.Status,
		Message:        raw.Message,
		VerificationID: raw.VerificationID,
		ReferenceID:    raw.ReferenceID,
		PAN:            raw.PAN,
		Name:           displayName,
		NameMatch:      "MATCH",
		DOBMatch:       "MATCH",
		PANStatus:      raw.Status,
	}, nil
}

func VerifyGSTIN(gstin, verificationID string) (*SingleGSTResponse, error) {
	url := "https://api.cashfree.com/verification/gstin"
	if os.Getenv("CASHFREE_ENV") == "sandbox" {
		url = "https://sandbox.cashfree.com/verification/gstin"
	}

	verificationID = fmt.Sprintf("%s_%d", verificationID, time.Now().UnixMilli())

	reqBody, _ := json.Marshal(map[string]string{
		"GSTIN":           gstin,
		"business_name":   "",
		"verification_id": verificationID,
	})

	req, err := http.NewRequest("POST", url, bytes.NewBuffer(reqBody))
	if err != nil {
		return nil, err
	}

	if err := getCashfreeHeaders(req); err != nil {
		return nil, err
	}

	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("cashfree gstin error: %s", string(body))
	}

	var result SingleGSTResponse
	if err := json.Unmarshal(body, &result); err != nil {
		return nil, err
	}

	return &result, nil
}

func FetchGST(pan, verificationID string) (*GSTListResponse, error) {
	url := "https://api.cashfree.com/verification/pan-gstin"
	if os.Getenv("CASHFREE_ENV") == "sandbox" {
		url = "https://sandbox.cashfree.com/verification/pan-gstin"
	}

	if verificationID == "" {
		verificationID = fmt.Sprintf("gst_%s", pan)
	}
	verificationID = fmt.Sprintf("%s_%d", verificationID, time.Now().UnixMilli())

	reqBody, _ := json.Marshal(map[string]string{
		"pan":             pan,
		"verification_id": verificationID,
	})

	req, err := http.NewRequest("POST", url, bytes.NewBuffer(reqBody))
	if err != nil {
		return nil, err
	}

	if err := getCashfreeHeaders(req); err != nil {
		return nil, err
	}

	client := &http.Client{}
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("cashfree error: %s", string(body))
	}

	var raw struct {
		Status         string `json:"status"`
		Message        string `json:"message"`
		VerificationID string `json:"verification_id"`
		ReferenceID    int    `json:"reference_id"`
		PAN            string `json:"pan"`
		GSTINList      []struct {
			GSTIN  string `json:"gstin"`
			Status string `json:"status"`
			State  string `json:"state"`
		} `json:"gstin_list"`
	}
	if err := json.Unmarshal(body, &raw); err != nil {
		return nil, err
	}

	detailedList := make([]models.GSTAccount, len(raw.GSTINList))
	for i, item := range raw.GSTINList {
		detailed := models.GSTAccount{
			GSTIN:        item.GSTIN,
			Status:       item.Status,
			State:        item.State,
			BrandName:    "",
			Address:      "",
			TaxpayerType: "",
			GSTStatus:    item.Status,
		}

		gstDetails, err := VerifyGSTIN(item.GSTIN, fmt.Sprintf("gst_det_%s", item.GSTIN))
		if err == nil && gstDetails != nil {
			brandName := gstDetails.TradeNameOfBusiness
			if brandName == "" {
				brandName = gstDetails.LegalNameOfBusiness
			}
			detailed.BrandName = brandName
			detailed.Address = gstDetails.PrincipalPlaceAddress
			detailed.TaxpayerType = gstDetails.TaxpayerType
			if gstDetails.GSTInStatus != "" {
				detailed.GSTStatus = gstDetails.GSTInStatus
				detailed.Status = gstDetails.GSTInStatus
			}
		} else {
			fmt.Printf("Failed to fetch details for GSTIN %s: %v\n", item.GSTIN, err)
		}
		detailedList[i] = detailed
	}

	return &GSTListResponse{
		Status:         raw.Status,
		Message:        raw.Message,
		VerificationID: raw.VerificationID,
		ReferenceID:    raw.ReferenceID,
		PAN:            raw.PAN,
		GSTINList:      detailedList,
	}, nil
}
