package whatsapp

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"
)

var (
	istLoc = time.FixedZone("IST", 5*3600+1800)
	// aisensyLimiter ensures we never exceed 40 requests per second (1 request per 25ms)
	aisensyLimiter = time.NewTicker(25 * time.Millisecond)
)

func awaitAiSensyRateLimit() {
	<-aisensyLimiter.C
}

// SendLocalGatewayTicket sends ticket confirmation via the local Baileys WhatsApp Gateway service (http://localhost:5000/send-ticket).
func SendLocalGatewayTicket(phone, eventName, bookingID, customerName, qrURL string) error {
	gatewayURL := os.Getenv("WHATSAPP_GATEWAY_URL")
	if gatewayURL == "" {
		gatewayURL = "http://localhost:5000/send-ticket"
	}

	payload := map[string]string{
		"phone":        phone,
		"eventName":    eventName,
		"bookingId":    bookingID,
		"customerName": customerName,
		"qrUrl":        qrURL,
	}

	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return err
	}

	req, err := http.NewRequest("POST", gatewayURL, bytes.NewBuffer(bodyBytes))
	if err != nil {
		return fmt.Errorf("failed to create local whatsapp gateway request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")

	client := &http.Client{Timeout: 5 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("local whatsapp gateway request failed: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusCreated {
		respBody, _ := io.ReadAll(resp.Body)
		return fmt.Errorf("local whatsapp gateway returned error status %d: %s", resp.StatusCode, string(respBody))
	}

	return nil
}

// Format12HourTime converts 24-hour time or unformatted time strings (e.g., "23:00", "23:00:00", "18:30 onwards", "18:00 - 21:00", "2026-10-08T23:00:00Z")
// into a clean 12-hour AM/PM format (e.g., "11:00 PM", "11:00 PM onwards", "06:00 PM - 09:00 PM").
func Format12HourTime(raw string) string {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return ""
	}

	// Suffix handling (like " onwards")
	suffix := ""
	lower := strings.ToLower(raw)
	if strings.HasSuffix(lower, " onwards") {
		suffix = " onwards"
		raw = strings.TrimSpace(raw[:len(raw)-len(" onwards")])
	}

	// Range handling (like "18:00 - 21:00", "18:00 to 21:00")
	for _, sep := range []string{" - ", " – ", " — ", " to "} {
		if strings.Contains(raw, sep) {
			parts := strings.SplitN(raw, sep, 2)
			p1 := Format12HourTime(parts[0])
			p2 := Format12HourTime(parts[1])
			if p1 != parts[0] || p2 != parts[1] {
				return p1 + sep + p2 + suffix
			}
		}
	}

	// ISO datetime check
	if strings.Contains(raw, "T") {
		for _, layout := range []string{time.RFC3339, "2006-01-02T15:04:05Z07:00", "2006-01-02T15:04:05", "2006-01-02T15:04"} {
			if t, err := time.Parse(layout, raw); err == nil {
				return t.In(istLoc).Format("03:04 PM") + suffix
			}
		}
	}

	upper := strings.ToUpper(raw)

	// Direct 12-hour or 24-hour parsing
	for _, layout := range []string{
		"15:04:05",
		"15:04",
		"3:04 PM",
		"03:04 PM",
		"3:04PM",
		"03:04PM",
		"3:04 AM",
		"03:04 AM",
		"3:04AM",
		"03:04AM",
		"15:04:05.000",
		"15:04:05.000000",
	} {
		if t, err := time.Parse(layout, upper); err == nil {
			return t.Format("03:04 PM") + suffix
		}
	}

	// Single hour integer (e.g., "18" -> "06:00 PM", "9" -> "09:00 AM")
	if h, err := strconv.Atoi(raw); err == nil && h >= 0 && h <= 23 {
		t := time.Date(2000, 1, 1, h, 0, 0, 0, time.UTC)
		return t.Format("03:04 PM") + suffix
	}

	return raw + suffix
}

// SendBookingConfirmation sends a WhatsApp booking confirmation via AiSensy API.
func SendBookingConfirmation(to, eventName, bookingID, venueName, dateStr, timeStr, mediaURL, qrTemplateURL string) error {
	apiKey := os.Getenv("AISENSY_API_KEY")
	if apiKey == "" {
		apiKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6IjZhNmNhZmQ0ZjA5YTMyN2U0NzhmNmMwZiIsIm5hbWUiOiJWZWxyb25hIFRlY2hub2xvZ2llcyBQcml2YXRlIExpbWl0ZWQiLCJhcHBOYW1lIjoiQWlTZW5zeSIsImNsaWVudElkIjoiNmE2Y2FmZDRmMDlhMzI3ZTQ3OGY2YzBhIiwiYWN0aXZlUGxhbiI6IlBST19NT05USExZIiwiaWF0IjoxNzg4ODQ0MjQ1fQ.qx0JKbCDf0XpDcc2O_7tmAP_thfpDJ-THX_Vir_iGAw"
	}
	apiURL := os.Getenv("AISENSY_URL")
	if apiURL == "" {
		apiURL = "https://backend.aisensy.com/campaign/t1/api/v2"
	}

	phone := NormalizeIndianPhone(to)

	if venueName == "" {
		venueName = "Venue"
	}
	if dateStr == "" {
		dateStr = time.Now().In(istLoc).Format("02/01/2006")
	}
	if timeStr == "" {
		timeStr = "TBD"
	} else {
		timeStr = Format12HourTime(timeStr)
	}

	if mediaURL == "" {
		if qrTemplateURL != "" {
			// Try to process QR with template
			mergedURL, err := ProcessQRTemplate(qrTemplateURL, bookingID)
			if err == nil && mergedURL != "" {
				mediaURL = mergedURL
			} else {
				// Fallback to plain native QR if template processing fails
				fmt.Printf("⚠️ QR template processing failed, falling back to plain QR: %v\n", err)
				plainURL, _ := GeneratePlainQR(bookingID)
				mediaURL = plainURL
			}
		} else {
			// No template, standard plain native QR
			plainURL, _ := GeneratePlainQR(bookingID)
			mediaURL = plainURL
		}
	}

	if strings.HasPrefix(mediaURL, "http://") {
		mediaURL = "https://" + strings.TrimPrefix(mediaURL, "http://")
	}

	payload := map[string]interface{}{
		"apiKey":       apiKey,
		"campaignName": "Booking_confirmation",
		"destination":  phone,
		"userName":     "Velrona Technologies Private Limited",
		"templateParams": []string{
			eventName,
			bookingID,
			venueName,
			dateStr,
			timeStr,
		},
		"source": "backend API",
		"media": map[string]string{
			"url":      mediaURL,
			"filename": "ticket_qr.jpg",
		},
		"buttons":       []interface{}{},
		"carouselCards": []interface{}{},
		"location":      map[string]interface{}{},
		"attributes":    map[string]interface{}{},
		"paramsFallbackValue": map[string]string{
			"FirstName": "user",
		},
	}

	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return err
	}

	var lastErr error
	client := &http.Client{Timeout: 10 * time.Second}

	for attempt := 1; attempt <= 3; attempt++ {
		req, err := http.NewRequest("POST", apiURL, bytes.NewBuffer(bodyBytes))
		if err != nil {
			return fmt.Errorf("failed to create aisensy request: %w", err)
		}
		req.Header.Set("Content-Type", "application/json")

		awaitAiSensyRateLimit()
		resp, err := client.Do(req)
		if err != nil {
			lastErr = fmt.Errorf("aisensy request attempt %d failed: %w", attempt, err)
			time.Sleep(time.Duration(attempt) * 500 * time.Millisecond)
			continue
		}

		respBody, _ := io.ReadAll(resp.Body)
		resp.Body.Close()

		fmt.Printf("📲 AiSensy Response (attempt %d) [Booking_confirmation -> %s]: status=%d body=%s\n", attempt, phone, resp.StatusCode, string(respBody))
		if resp.StatusCode == http.StatusOK || resp.StatusCode == http.StatusCreated {
			return nil
		}

		lastErr = fmt.Errorf("aisensy whatsapp failed (status %d): %s", resp.StatusCode, string(respBody))
		if resp.StatusCode >= 500 || resp.StatusCode == 429 {
			time.Sleep(time.Duration(attempt) * 1 * time.Second)
			continue
		}
		// If it's a 4xx error other than 429 (like invalid template param), retrying won't help
		break
	}

	return lastErr
}

// SendOTPWhatsApp sends a WhatsApp OTP code via AiSensy template "ticpin auth".
func SendOTPWhatsApp(to, otpCode string) error {
	apiKey := os.Getenv("AISENSY_API_KEY")
	if apiKey == "" {
		apiKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6IjZhNmNhZmQ0ZjA5YTMyN2U0NzhmNmMwZiIsIm5hbWUiOiJWZWxyb25hIFRlY2hub2xvZ2llcyBQcml2YXRlIExpbWl0ZWQiLCJhcHBOYW1lIjoiQWlTZW5zeSIsImNsaWVudElkIjoiNmE2Y2FmZDRmMDlhMzI3ZTQ3OGY2YzBhIiwiYWN0aXZlUGxhbiI6IlBST19NT05USExZIiwiaWF0IjoxNzg4ODQ0MjQ1fQ.qx0JKbCDf0XpDcc2O_7tmAP_thfpDJ-THX_Vir_iGAw"
	}
	apiURL := os.Getenv("AISENSY_URL")
	if apiURL == "" {
		apiURL = "https://backend.aisensy.com/campaign/t1/api/v2"
	}

	phone := NormalizeIndianPhone(to)
	if phone == "" {
		return fmt.Errorf("phone number is empty")
	}

	payload := map[string]interface{}{
		"apiKey":       apiKey,
		"campaignName": "ticpin auth",
		"destination":  phone,
		"userName":     "Velrona Technologies Private Limited",
		"templateParams": []string{
			otpCode,
		},
		"source": "backend API",
		"media":  map[string]interface{}{},
		"buttons": []map[string]interface{}{
			{
				"type":     "button",
				"sub_type": "url",
				"index":    0,
				"parameters": []map[string]string{
					{
						"type": "text",
						"text": otpCode,
					},
				},
			},
		},
		"carouselCards": []interface{}{},
		"location":      map[string]interface{}{},
		"attributes":    map[string]interface{}{},
		"paramsFallbackValue": map[string]string{
			"FirstName": "user",
		},
	}

	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return err
	}

	req, err := http.NewRequest("POST", apiURL, bytes.NewBuffer(bodyBytes))
	if err != nil {
		return fmt.Errorf("failed to create aisensy otp request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")

	client := &http.Client{Timeout: 10 * time.Second}
	awaitAiSensyRateLimit()
	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("aisensy otp request failed: %w", err)
	}
	defer resp.Body.Close()

	respBody, _ := io.ReadAll(resp.Body)
	fmt.Printf("📲 AiSensy Response [ticpin auth -> %s]: status=%d body=%s\n", phone, resp.StatusCode, string(respBody))
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusCreated {
		return fmt.Errorf("aisensy whatsapp otp failed (status %d): %s", resp.StatusCode, string(respBody))
	}

	return nil
}

// NormalizeIndianPhone ensures a uniform 12-digit Indian number string (e.g. 916383667872) for reliable deduplication.
func NormalizeIndianPhone(phone string) string {
	p := strings.TrimSpace(phone)
	p = strings.TrimPrefix(p, "+")
	for strings.HasPrefix(p, "0") {
		p = strings.TrimPrefix(p, "0")
	}
	if len(p) == 10 && (strings.HasPrefix(p, "9") || strings.HasPrefix(p, "8") || strings.HasPrefix(p, "7") || strings.HasPrefix(p, "6")) {
		return "91" + p
	}
	return p
}

// SendSalesNotificationWhatsApp sends a WhatsApp sales notification to organizer/sales contact via AiSensy template "Sales_notification".
func SendSalesNotificationWhatsApp(to, eventName, bookingID, customerName, customerPhone string, grandTotal float64, ticketDetails string, bookingDateTime string, mediaURL string) error {
	apiKey := os.Getenv("AISENSY_API_KEY")
	if apiKey == "" {
		apiKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6IjZhNmNhZmQ0ZjA5YTMyN2U0NzhmNmMwZiIsIm5hbWUiOiJWZWxyb25hIFRlY2hub2xvZ2llcyBQcml2YXRlIExpbWl0ZWQiLCJhcHBOYW1lIjoiQWlTZW5zeSIsImNsaWVudElkIjoiNmE2Y2FmZDRmMDlhMzI3ZTQ3OGY2YzBhIiwiYWN0aXZlUGxhbiI6IlBST19NT05USExZIiwiaWF0IjoxNzg4ODQ0MjQ1fQ.qx0JKbCDf0XpDcc2O_7tmAP_thfpDJ-THX_Vir_iGAw"
	}
	apiURL := os.Getenv("AISENSY_URL")
	if apiURL == "" {
		apiURL = "https://backend.aisensy.com/campaign/t1/api/v2"
	}

	phone := NormalizeIndianPhone(to)
	if phone == "" {
		return fmt.Errorf("phone number is empty")
	}

	if bookingDateTime == "" {
		bookingDateTime = time.Now().In(istLoc).Format("02 January 2006 & 03:04 PM")
	}
	if mediaURL == "" {
		mediaURL = "https://res.cloudinary.com/dk4oxsddy/image/upload/v1787851890/ticpin/media/lkxyk2ww9tubqqstiqpn.jpg"
	}
	if strings.HasPrefix(mediaURL, "http://") {
		mediaURL = "https://" + strings.TrimPrefix(mediaURL, "http://")
	}
	if ticketDetails == "" {
		ticketDetails = "1x Ticket"
	}
	if customerName == "" {
		customerName = "Customer"
	}
	if customerPhone == "" {
		customerPhone = phone
	}

	payload := map[string]interface{}{
		"apiKey":       apiKey,
		"campaignName": "Sales_notification",
		"destination":  phone,
		"userName":     "Velrona Technologies Private Limited",
		"templateParams": []string{
			eventName,                               // {{1}} Event Name
			bookingID,                               // {{2}} Booking ID
			ticketDetails,                           // {{3}} Tickets
			fmt.Sprintf("%.2f", grandTotal),         // {{4}} Amount
			customerName,                            // {{5}} Customer Name
			customerPhone,                           // {{6}} Customer Phone Number
			bookingDateTime,                         // {{7}} Booking Date & Time
		},
		"source": "backend API",
		"media": map[string]string{
			"url":      mediaURL,
			"filename": "event_image.jpg",
		},
		"buttons":            []interface{}{},
		"carouselCards":      []interface{}{},
		"location":           map[string]interface{}{},
		"attributes":         map[string]interface{}{},
		"paramsFallbackValue": map[string]string{
			"FirstName": "user",
		},
	}

	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return err
	}

	req, err := http.NewRequest("POST", apiURL, bytes.NewBuffer(bodyBytes))
	if err != nil {
		return fmt.Errorf("failed to create aisensy sales notification request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")

	client := &http.Client{Timeout: 10 * time.Second}
	awaitAiSensyRateLimit()
	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("aisensy sales notification request failed: %w", err)
	}
	defer resp.Body.Close()

	respBody, _ := io.ReadAll(resp.Body)
	fmt.Printf("📲 AiSensy Response [Sales_notification -> %s]: status=%d body=%s\n", phone, resp.StatusCode, string(respBody))
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusCreated {
		return fmt.Errorf("aisensy sales notification failed (status %d): %s", resp.StatusCode, string(respBody))
	}

	return nil
}

// SendEventReminderWhatsApp sends a reminder notification to user via WhatsApp using template "Event_remainder"
// with accurate event details, date, time, venue, and booking ID.
func SendEventReminderWhatsApp(to, eventName, dateStr, timeStr, venueStr, bookingID, description, mediaURL string) error {
	apiKey := os.Getenv("AISENSY_API_KEY")
	if apiKey == "" {
		apiKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpZCI6IjZhNmNhZmQ0ZjA5YTMyN2U0NzhmNmMwZiIsIm5hbWUiOiJWZWxyb25hIFRlY2hub2xvZ2llcyBQcml2YXRlIExpbWl0ZWQiLCJhcHBOYW1lIjoiQWlTZW5zeSIsImNsaWVudElkIjoiNmE2Y2FmZDRmMDlhMzI3ZTQ3OGY2YzBhIiwiYWN0aXZlUGxhbiI6IlBST19NT05USExZIiwiaWF0IjoxNzg4ODQ0MjQ1fQ.qx0JKbCDf0XpDcc2O_7tmAP_thfpDJ-THX_Vir_iGAw"
	}
	apiURL := os.Getenv("AISENSY_URL")
	if apiURL == "" {
		apiURL = "https://backend.aisensy.com/campaign/t1/api/v2"
	}

	phone := NormalizeIndianPhone(to)
	if phone == "" {
		return fmt.Errorf("phone number is empty")
	}

	if mediaURL == "" {
		mediaURL = "https://res.cloudinary.com/dk4oxsddy/image/upload/v1787851890/ticpin/media/lkxyk2ww9tubqqstiqpn.jpg"
	}
	if strings.HasPrefix(mediaURL, "http://") {
		mediaURL = "https://" + strings.TrimPrefix(mediaURL, "http://")
	}
	if eventName == "" {
		eventName = "Ticpin Event"
	}
	if dateStr == "" {
		dateStr = time.Now().In(istLoc).Format("02 January 2006")
	}
	if timeStr == "" {
		timeStr = time.Now().In(istLoc).Format("03:04 PM")
	} else {
		timeStr = Format12HourTime(timeStr)
	}
	if venueStr == "" {
		venueStr = "Event Venue"
	}
	if bookingID == "" {
		bookingID = "CONFIRMED"
	}
	if description == "" {
		description = "Your booking is confirmed. We look forward to seeing you!"
	}

	payload := map[string]interface{}{
		"apiKey":       apiKey,
		"campaignName": "Event_remainder",
		"destination":  phone,
		"userName":     "Velrona Technologies Private Limited",
		"templateParams": []string{
			eventName,   // {{1}} Event Name / Title
			dateStr,     // {{2}} Date
			timeStr,     // {{3}} Time
			venueStr,    // {{4}} Venue
			bookingID,   // {{5}} Booking ID / Notice ID
			description, // {{6}} Tickets / Details
		},
		"source": "backend API",
		"media": map[string]string{
			"url":      mediaURL,
			"filename": "event_image.jpg",
		},
		"buttons":            []interface{}{},
		"carouselCards":      []interface{}{},
		"location":           map[string]interface{}{},
		"attributes":         map[string]interface{}{},
		"paramsFallbackValue": map[string]string{
			"FirstName": "user",
		},
	}

	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return err
	}

	req, err := http.NewRequest("POST", apiURL, bytes.NewBuffer(bodyBytes))
	if err != nil {
		return fmt.Errorf("failed to create aisensy event remainder request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")

	client := &http.Client{Timeout: 10 * time.Second}
	awaitAiSensyRateLimit()
	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("aisensy event remainder request failed: %w", err)
	}
	defer resp.Body.Close()

	respBody, _ := io.ReadAll(resp.Body)
	fmt.Printf("📲 AiSensy Response [Event_remainder -> %s]: status=%d body=%s\n", phone, resp.StatusCode, string(respBody))
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusCreated {
		return fmt.Errorf("aisensy event remainder failed (status %d): %s", resp.StatusCode, string(respBody))
	}

	return nil
}

// SendNotificationWhatsApp sends an admin broadcast / push notification to user or organizer via WhatsApp using template "Event_remainder".
func SendNotificationWhatsApp(to, title, description, mediaURL string) error {
	dateStr := time.Now().In(istLoc).Format("02 January 2006")
	timeStr := time.Now().In(istLoc).Format("03:04 PM")
	venueStr := "Ticpin App"
	return SendEventReminderWhatsApp(to, title, dateStr, timeStr, venueStr, "ANNOUNCEMENT", description, mediaURL)
}


