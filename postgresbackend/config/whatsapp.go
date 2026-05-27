package config

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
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

// SendWhatsAppOTP sends a text message OTP to the sandbox number
func SendWhatsAppOTP(otpCode string) error {
	toPhone := Cfg.WhatsAppSandboxPhone
	if toPhone == "" {
		toPhone = "919345150564"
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
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 400 {
		return fmt.Errorf("whatsapp API error: status %d", resp.StatusCode)
	}

	return nil
}

// SendWhatsAppBookingConfirmation sends a template play/event booking confirmation message
func SendWhatsAppBookingConfirmation(customerName, venueName, activityName, dateStr, timeStr string) error {
	toPhone := Cfg.WhatsAppSandboxPhone
	if toPhone == "" {
		toPhone = "919345150564"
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
