package config

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"
)

type WhatsAppText struct {
	Body string `json:"body"`
}

type WhatsAppTextMessageReq struct {
	MessagingProduct string       `json:"messaging_product"`
	To               string       `json:"to"`
	Type             string       `json:"type"`
	Text             WhatsAppText `json:"text"`
}

type TemplateParameter struct {
	Type string `json:"type"`
	Text string `json:"text"`
}

type TemplateComponent struct {
	Type       string              `json:"type"`
	Parameters []TemplateParameter `json:"parameters"`
}

type TemplateLanguage struct {
	Code string `json:"code"`
}

type WhatsAppTemplate struct {
	Name       string              `json:"name"`
	Language   TemplateLanguage    `json:"language"`
	Components []TemplateComponent `json:"components"`
}

type WhatsAppTemplateMessageReq struct {
	MessagingProduct string           `json:"messaging_product"`
	To               string           `json:"to"`
	Type             string           `json:"type"`
	Template         WhatsAppTemplate `json:"template"`
}

// SendWhatsAppOTP sends a text message OTP to the specified number
func SendWhatsAppOTP(toPhone, otpCode string) error {
	// Normalize phone number
	toPhone = strings.TrimSpace(toPhone)
	toPhone = strings.TrimPrefix(toPhone, "+")
	if len(toPhone) == 10 {
		toPhone = "91" + toPhone
	}

	if toPhone == "" {
		toPhone = Cfg.WhatsAppSandboxPhone
		if toPhone == "" {
			toPhone = "919345150564"
		}
	}

	payload := WhatsAppTextMessageReq{
		MessagingProduct: "whatsapp",
		To:               toPhone,
		Type:             "text",
		Text: WhatsAppText{
			Body: fmt.Sprintf("Your OTP is %s", otpCode),
		},
	}

	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return err
	}

	req, err := http.NewRequest("POST", Cfg.WhatsAppMetaURL, bytes.NewBuffer(bodyBytes))
	if err != nil {
		return err
	}

	req.Header.Set("Authorization", "Bearer "+Cfg.WhatsAppBearerToken)
	req.Header.Set("Content-Type", "application/json")

	client := &http.Client{}
	resp, err := client.Do(req)
	if err != nil {
		fmt.Printf("Error calling WhatsApp API: %v\n", err)
		fmt.Printf("[MOCK OTP FALLBACK] WhatsApp send failed, but continuing. OTP: %s\n", otpCode)
		return nil
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 400 {
		var errResp map[string]interface{}
		json.NewDecoder(resp.Body).Decode(&errResp)
		fmt.Printf("WhatsApp API Error Response: %+v\n", errResp)
		fmt.Printf("[MOCK OTP FALLBACK] WhatsApp API error (status %d), but continuing. OTP: %s\n", resp.StatusCode, otpCode)
		return nil
	}

	fmt.Printf("✅ WhatsApp OTP sent successfully to: %s\n", toPhone)
	return nil
}

// SendWhatsAppBookingConfirmation sends a template play/event booking confirmation message
func SendWhatsAppBookingConfirmation(customerName, venueName, activityName, dateStr, timeStr string) error {
	toPhone := Cfg.WhatsAppSandboxPhone
	if toPhone == "" {
		toPhone = "919345150564"
	}

	timeStr = strings.TrimSpace(timeStr)
	for _, layout := range []string{"15:04", "15:04:05", "3:04 PM", "03:04 PM", "3:04PM", "03:04PM", "3:04 AM", "03:04 AM", "3:04AM", "03:04AM"} {
		if t, err := time.Parse(layout, timeStr); err == nil {
			timeStr = t.Format("03:04 PM")
			break
		}
	}

	payload := WhatsAppTemplateMessageReq{
		MessagingProduct: "whatsapp",
		To:               toPhone,
		Type:             "template",
		Template: WhatsAppTemplate{
			Name: "play_bookingconfirmation",
			Language: TemplateLanguage{
				Code: "en_US",
			},
			Components: []TemplateComponent{
				{
					Type: "body",
					Parameters: []TemplateParameter{
						{Type: "text", Text: customerName},
						{Type: "text", Text: venueName},
						{Type: "text", Text: activityName},
						{Type: "text", Text: dateStr},
						{Type: "text", Text: timeStr},
					},
				},
			},
		},
	}

	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return err
	}

	req, err := http.NewRequest("POST", Cfg.WhatsAppMetaURL, bytes.NewBuffer(bodyBytes))
	if err != nil {
		return err
	}

	req.Header.Set("Authorization", "Bearer "+Cfg.WhatsAppBearerToken)
	req.Header.Set("Content-Type", "application/json")

	client := &http.Client{}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 400 {
		return fmt.Errorf("whatsapp template API error: status %d", resp.StatusCode)
	}

	return nil
}
