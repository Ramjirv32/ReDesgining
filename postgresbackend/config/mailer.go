package config

import (
	"bytes"
	"embed"
	"fmt"
	"html/template"
	"io"
	"math/rand"
	"os"
	"strings"
	"time"

	gomail "gopkg.in/gomail.v2"
)

type EmailAttachment struct {
	Name    string
	Content []byte
}

//go:embed templates
var templateFS embed.FS

type BookingEmailData struct {
	Day               string
	Date              string
	Month             string
	Time              string
	EventName         string
	PlayName          string
	Venue             string
	VenueAddress      string
	Location          string
	BookingID         string
	TicketCount       int
	GateOpeningTime   string
	Duration          int
	Offer             string
	UserPhone         string
	EventImageURL     string
	PlayImageURL      string
	RestaurantName    string
	RestaurantAddress string
	VoucherID         string
	VoucherValue      string
	PartySize         int
	PassName          string
	PurchaseID        string
	QRPayload         string
}

type CancellationEmailData struct {
	BookingID       string
	CategoryLabel   string
	VenueName       string
	EventName       string
	Venue           string
	Location        string
	Day             string
	Date            string
	Month           string
	Time            string
	TicketCount     int
	GateOpeningTime string
	Offer           string
	EventImageURL   string
	RefundAmount    string
}

func sendEmailWithAttachments(from, pass, to, subject, body string, attachments []EmailAttachment) error {
	cleanPass := strings.ReplaceAll(pass, " ", "")

	fmt.Printf("[SMTP DEBUG] Gmail (Attachments: %d): %s -> %s\n", len(attachments), from, to)

	m := gomail.NewMessage()

	// Format From header with friendly display name to prevent spam classification
	displayName := "Ticpin"
	if strings.Contains(from, "events") {
		displayName = "Ticpin Events"
	} else if strings.Contains(from, "play") {
		displayName = "Ticpin Play"
	} else if strings.Contains(from, "dining") {
		displayName = "Ticpin Dining"
	} else if strings.Contains(from, "ticpinpass") {
		displayName = "Ticpin Pass"
	} else if strings.Contains(from, "support") {
		displayName = "Ticpin Support"
	}
	m.SetHeader("From", m.FormatAddress(from, displayName))
	m.SetHeader("To", to)
	m.SetHeader("Subject", subject)
	m.SetBody("text/html", body)

	for _, att := range attachments {
		attCopy := att
		m.Attach(attCopy.Name, gomail.SetCopyFunc(func(w io.Writer) error {
			_, err := w.Write(attCopy.Content)
			return err
		}))
	}

	// Use port 465 with implicit SSL (more reliable on many hosting providers)
	d := gomail.NewDialer("smtp.gmail.com", 465, from, cleanPass)

	// Enable SSL
	d.SSL = true

	// Set timeouts like Node.js
	d.LocalName = "ticpin.in"

	// Add retry logic
	var lastErr error
	maxRetries := 3

	for i := 0; i < maxRetries; i++ {
		fmt.Printf("SMTP attempt %d/%d for: %s\n", i+1, maxRetries, to)

		// Create a channel for timeout handling
		done := make(chan error, 1)

		go func() {
			done <- d.DialAndSend(m)
		}()

		// Wait with 15 second timeout per attempt (like Node.js socketTimeout)
		select {
		case err := <-done:
			if err == nil {
				fmt.Printf("✅ OTP sent successfully to: %s\n", to)
				return nil
			}
			lastErr = err
			fmt.Printf("❌ SMTP attempt %d failed: %v\n", i+1, err)

			if strings.Contains(err.Error(), "535") || strings.Contains(err.Error(), "authentication") {
				return fmt.Errorf("authentication failed: %w", err)
			}

			if i < maxRetries-1 {
				time.Sleep(time.Duration(i+1) * time.Second)
			}

		case <-time.After(15 * time.Second):
			lastErr = fmt.Errorf("connection timeout after 15 seconds")
			fmt.Printf("⏱️ SMTP attempt %d timed out\n", i+1)

			if i < maxRetries-1 {
				time.Sleep(time.Duration(i+1) * time.Second)
			}
		}
	}

	return fmt.Errorf("failed after %d attempts: %w", maxRetries, lastErr)
}

func sendOTP(from, pass, to, subject, body string) error {
	return sendEmailWithAttachments(from, pass, to, subject, body, nil)
}

func renderOTPTemplate(category, otp string) (string, error) {
	tmpl, err := template.ParseFS(templateFS, "templates/otp.html")
	if err != nil {
		fmt.Printf("❌ Failed to parse embedded OTP template: %v\n", err)
		return "", err
	}

	var body bytes.Buffer
	data := struct {
		Category string
		OTP      string
	}{
		Category: category,
		OTP:      otp,
	}

	if err := tmpl.Execute(&body, data); err != nil {
		return "", err
	}

	return body.String(), nil
}

func renderBookingTemplate(templateName string, data BookingEmailData) (string, error) {
	tmpl, err := template.ParseFS(templateFS, "templates/"+templateName)
	if err != nil {
		fmt.Printf("❌ Failed to parse embedded booking template %s: %v\n", templateName, err)
		return "", err
	}

	var body bytes.Buffer
	if err := tmpl.Execute(&body, data); err != nil {
		return "", err
	}

	return body.String(), nil
}

func renderCancellationTemplate(data CancellationEmailData) (string, error) {
	tmpl, err := template.ParseFS(templateFS, "templates/cancellation.html")
	if err != nil {
		fmt.Printf("❌ Failed to parse embedded cancellation template: %v\n", err)
		return "", err
	}

	var body bytes.Buffer
	if err := tmpl.Execute(&body, data); err != nil {
		return "", err
	}
	return body.String(), nil
}

func parseCancellationDate(dateStr string) (day, date, month, timeStr string) {
	dateStr = strings.TrimSpace(dateStr)
	if dateStr == "" {
		return "", "", "", ""
	}

	baseDate := dateStr
	if idx := strings.Index(dateStr, " ("); idx != -1 {
		baseDate = strings.TrimSpace(dateStr[:idx])
		timeStr = strings.TrimSuffix(strings.TrimSpace(dateStr[idx+1:]), ")")
	}

	if parsed, err := time.Parse("2006-01-02", baseDate); err == nil {
		return parsed.Format("Mon"), parsed.Format("02"), parsed.Format("Jan 2006"), timeStr
	}

	return "", dateStr, "", timeStr
}

func SendBookingConfirmation(toEmail string, category string, data BookingEmailData, attachments ...EmailAttachment) error {
	var from, pass, subject, templateName string

	switch category {
	case "play":
		from = Cfg.PlayEmail
		pass = Cfg.PlayAppPass
		subject = "[Ticpin] Booking Confirmation - " + data.PlayName + " (#" + data.BookingID + ")"
		templateName = "play_confirmation.html"
	case "events":
		from = Cfg.EventsEmail
		pass = Cfg.EventsAppPass
		subject = "[Ticpin] Ticket Confirmation - " + data.EventName + " (#" + data.BookingID + ")"
		templateName = "event_confirmation.html"
	case "dining":
		from = Cfg.DiningEmail
		pass = Cfg.DiningAppPass
		subject = "[Ticpin] Dining Booking Confirmation - " + data.RestaurantName + " (#" + data.BookingID + ")"
		templateName = "dining_confirmation.html"
	case "pass":
		from = Cfg.EventsEmail
		pass = Cfg.EventsAppPass
		subject = "[Ticpin] Ticpin Pass Purchase Confirmation - #" + data.PurchaseID
		templateName = "pass_confirmation.html"
	default:
		return fmt.Errorf("invalid category for confirmation email")
	}

	if from == "" || pass == "" {
		// Fallback to events if vertical specific not set
		from = Cfg.EventsEmail
		pass = Cfg.EventsAppPass
	}

	body, err := renderBookingTemplate(templateName, data)
	if err != nil {
		return fmt.Errorf("failed to render template: %v", err)
	}

	return sendEmailWithAttachments(from, pass, toEmail, subject, body, attachments)
}

func SendUnifiedOTP(toEmail, otp string, category string) error {
	var from, pass string

	switch strings.ToLower(category) {
	case "play":
		from = Cfg.PlayEmail
		pass = Cfg.PlayAppPass
	case "events", "event":
		from = Cfg.EventsEmail
		pass = Cfg.EventsAppPass
	case "dining":
		from = Cfg.DiningEmail
		pass = Cfg.DiningAppPass
	case "admin":
		from = Cfg.EventsEmail
		pass = Cfg.EventsAppPass
	default:
		// Default to Play for general user OTP
		from = Cfg.PlayEmail
		pass = Cfg.PlayAppPass
	}

	// Final fallback to Events if module specific is empty
	if from == "" || pass == "" {
		from = Cfg.EventsEmail
		pass = Cfg.EventsAppPass
	}

	body, err := renderOTPTemplate("Ticpin", otp)
	if err != nil {
		body = fmt.Sprintf("<h2>Your Ticpin OTP: <b>%s</b></h2><p>Valid for 5 minutes.</p>", otp)
	}

	subject := "[Ticpin] Your OTP Verification Code: " + otp

	fmt.Printf("\n🔑 [OTP LOG] GENERATED OTP FOR %s (%s): %s\n\n", toEmail, category, otp)

	// Dispatch email sending in background so HTTP response returns instantly (~20ms)
	// and never blocks user UI for 45s on SMTP network timeouts
	go func() {
		if err := sendOTP(from, pass, toEmail, subject, body); err != nil {
			fmt.Printf("❌ Background OTP email send failed for %s: %v\n", toEmail, err)
		} else {
			fmt.Printf("✅ Background OTP email successfully sent to %s\n", toEmail)
		}
	}()

	return nil
}

func SendPlayOTP(toEmail, otp string) error {
	return SendUnifiedOTP(toEmail, otp, "play")
}

func SendEventsOTP(toEmail, otp string) error {
	return SendUnifiedOTP(toEmail, otp, "events")
}

func SendDiningOTP(toEmail, otp string) error {
	return SendUnifiedOTP(toEmail, otp, "dining")
}

func SendAdminOTP(toEmail, otp string) error {
	return SendUnifiedOTP(toEmail, otp, "admin")
}

func GenerateOTP() string {
	return fmt.Sprintf("%06d", rand.Intn(1000000))
}

func SendStatusEmail(toEmail, vertical, status, reason string) error {
	var from, pass string

	switch strings.ToLower(vertical) {
	case "play":
		from = Cfg.PlayEmail
		pass = Cfg.PlayAppPass
	case "events", "event":
		from = Cfg.EventsEmail
		pass = Cfg.EventsAppPass
	case "dining":
		from = Cfg.DiningEmail
		pass = Cfg.DiningAppPass
	default:
		from = Cfg.EventsEmail
		pass = Cfg.EventsAppPass
	}

	if from == "" || pass == "" {
		from = Cfg.EventsEmail
		pass = Cfg.EventsAppPass
	}

	subject := fmt.Sprintf("[Ticpin] Organizer Application Update: %s", strings.Title(status))
	var body string
	if status == "approved" {
		body = fmt.Sprintf("<h2>Congratulations!</h2><p>Your application for <b>%s</b> has been <b>approved</b>.</p><p>You can now log in and start creating listings.</p>", vertical)
	} else {
		body = fmt.Sprintf("<h2>Application Update</h2><p>Your application for <b>%s</b> has been <b>rejected</b>.</p><p><b>Reason:</b> %s</p><p>Please update your details and resubmit.</p>", vertical, reason)
	}

	return sendOTP(from, pass, toEmail, subject, body)
}

type SaleTicketDetail struct {
	Category string  `json:"category"`
	Price    float64 `json:"price"`
	Quantity int     `json:"quantity"`
}

type SaleNotificationData struct {
	EventName     string             `json:"event_name"`
	CustomerName  string             `json:"customer_name"`
	CustomerEmail string             `json:"customer_email"`
	CustomerPhone string             `json:"customer_phone"`
	BookingID     string             `json:"booking_id"`
	AmountPaid    float64            `json:"amount_paid"`
	BookedAt      string             `json:"booked_at"`
	Tickets       []SaleTicketDetail `json:"tickets"`
}

func SendSaleNotification(toEmail string, data SaleNotificationData) error {
	from := os.Getenv("EVENTS_EMAIL")
	if from == "" {
		from = os.Getenv("ADMIN_EMAIL")
	}
	pass := os.Getenv("EVENTS_APP_PASSWORD")
	if pass == "" {
		pass = os.Getenv("ADMIN_APP_PASSWORD")
	}
	if from == "" || pass == "" {
		return nil
	}
	tmpl, err := template.ParseFS(templateFS, "templates/sale_notification.html")
	if err != nil {
		fmt.Printf("❌ Failed to parse embedded sale notification template: %v\n", err)
		return err
	}

	var body bytes.Buffer
	if err := tmpl.Execute(&body, data); err != nil {
		fmt.Printf("❌ Failed to execute embedded sale notification template: %v\n", err)
		return err
	}

	subject := fmt.Sprintf("[Ticpin] New Sale: %s", data.EventName)
	return sendOTP(from, pass, toEmail, subject, body.String())
}

func SendNotificationEmail(toEmail, subject, content, imageURL string) error {
	from := os.Getenv("EVENTS_EMAIL")
	if from == "" {
		from = "events@ticpin.in"
	}
	pass := os.Getenv("EVENTS_APP_PASSWORD")

	var body string
	if imageURL != "" {
		body = fmt.Sprintf(`
<html><body style="font-family:sans-serif;color:#222;max-width:600px;margin:auto;">
  <h2 style="color:#5331EA;">%s</h2>
  <div style="margin:20px 0; line-height:1.6;">%s</div>
  <img src="%s" style="width:100%%; border-radius:15px; margin-top:20px;" />
  <p style="color:#AEAEAE;font-size:12px;margin-top:24px;">Sent from Ticpin Admin Panel.</p>
</body></html>`, subject, content, imageURL)
	} else {
		body = fmt.Sprintf(`
<html><body style="font-family:sans-serif;color:#222;max-width:600px;margin:auto;">
  <h2 style="color:#5331EA;">%s</h2>
  <div style="margin:20px 0; line-height:1.6;">%s</div>
  <p style="color:#AEAEAE;font-size:12px;margin-top:24px;">Sent from Ticpin Admin Panel.</p>
</body></html>`, subject, content)
	}

	return sendOTP(from, pass, toEmail, subject, body)
}

func SendCancellationEmail(toEmail, bookingID, category, venueName, date, grandTotal string) error {
	from := os.Getenv("EVENTS_EMAIL")
	if from == "" {
		from = os.Getenv("ADMIN_EMAIL")
	}
	pass := os.Getenv("EVENTS_APP_PASSWORD")
	if pass == "" {
		pass = os.Getenv("ADMIN_APP_PASSWORD")
	}
	if from == "" || pass == "" {
		return nil
	}

	subject := "[Ticpin] Booking Cancelled - #" + bookingID

	var categoryLabel string
	switch category {
	case "events":
		categoryLabel = "Event"
	case "play":
		categoryLabel = "Play"
	case "dining":
		categoryLabel = "Dining"
	default:
		categoryLabel = "Booking"
	}

	dayStr, dateStr, monthStr, timeStr := parseCancellationDate(date)

	var eventImageURL string
	var venueLocation string
	var eventName string

	if DB != nil {
		var bk struct {
			EventID  string
			PlayID   string
			DiningID string
			City     string
		}
		if category == "events" {
			_ = DB.Table("bookings").Select("event_id, city").Where("booking_id = ? OR id = ?", bookingID, bookingID).Scan(&bk)
			if bk.EventID != "" {
				var ev struct {
					Name              string
					LandscapeImageURL string
					PortraitImageURL  string
					VenueName         string
					City              string
					VenueAddress      string
				}
				_ = DB.Table("events").Select("name, landscape_image_url, portrait_image_url, venue_name, city, venue_address").Where("id = ?", bk.EventID).Scan(&ev)
				eventName = ev.Name
				if ev.LandscapeImageURL != "" {
					eventImageURL = ev.LandscapeImageURL
				} else {
					eventImageURL = ev.PortraitImageURL
				}
				if ev.VenueName != "" && ev.City != "" {
					venueLocation = ev.VenueName + ", " + ev.City
				} else if ev.VenueAddress != "" {
					venueLocation = ev.VenueAddress
				} else if ev.City != "" {
					venueLocation = ev.City
				} else {
					venueLocation = ev.VenueName
				}
			}
		} else if category == "play" {
			_ = DB.Table("play_bookings").Select("play_id, city").Where("booking_id = ? OR id = ?", bookingID, bookingID).Scan(&bk)
			if bk.PlayID != "" {
				var pl struct {
					Name              string
					LandscapeImageURL string
					PortraitImageURL  string
					VenueName         string
					VenueAddress      string
				}
				_ = DB.Table("plays").Select("name, landscape_image_url, portrait_image_url, venue_name, venue_address").Where("id = ?", bk.PlayID).Scan(&pl)
				eventName = pl.Name
				if pl.LandscapeImageURL != "" {
					eventImageURL = pl.LandscapeImageURL
				} else {
					eventImageURL = pl.PortraitImageURL
				}
				if pl.VenueAddress != "" {
					venueLocation = pl.VenueAddress
				} else {
					venueLocation = pl.VenueName
				}
			}
		} else if category == "dining" {
			_ = DB.Table("dining_bookings").Select("dining_id, city").Where("booking_id = ? OR id = ?", bookingID, bookingID).Scan(&bk)
			if bk.DiningID != "" {
				var dn struct {
					Name              string
					LandscapeImageURL string
					PortraitImageURL  string
					VenueName         string
				}
				_ = DB.Table("dinings").Select("name, landscape_image_url, portrait_image_url, venue_name").Where("id = ?", bk.DiningID).Scan(&dn)
				eventName = dn.Name
				if dn.LandscapeImageURL != "" {
					eventImageURL = dn.LandscapeImageURL
				} else {
					eventImageURL = dn.PortraitImageURL
				}
				venueLocation = dn.VenueName
			}
		}

		if venueLocation == "" {
			venueLocation = bk.City
		}
	}

	if eventName == "" {
		eventName = strings.TrimSpace(venueName)
	}
	if eventName == "" {
		eventName = categoryLabel
	}

	if venueLocation == "" {
		venueLocation = eventName
	}

	data := CancellationEmailData{
		BookingID:       bookingID,
		CategoryLabel:   categoryLabel,
		VenueName:       venueLocation,
		EventName:       eventName,
		Venue:           venueLocation,
		Location:        venueLocation,
		Day:             dayStr,
		Date:            dateStr,
		Month:           monthStr,
		Time:            timeStr,
		TicketCount:     0,
		GateOpeningTime: "",
		Offer:           "",
		EventImageURL:   eventImageURL,
		RefundAmount:    grandTotal,
	}

	body, err := renderCancellationTemplate(data)
	if err != nil {
		// Fallback to simple HTML if template fails
		body = fmt.Sprintf("<h2>Booking Cancelled</h2><p>Your %s booking #%s has been cancelled. Refund: ₹%s</p>", categoryLabel, bookingID, grandTotal)
	}

	return sendOTP(from, pass, toEmail, subject, body)
}
func SendPassConfirmationEmail(toEmail string, data BookingEmailData) error {
	from := os.Getenv("ADMIN_EMAIL")
	pass := os.Getenv("ADMIN_APP_PASSWORD")
	subject := "[Ticpin] Welcome to Ticpin Pass! Your Pass Details Inside"

	tmpl, err := template.ParseFS(templateFS, "templates/pass_confirmation.html")
	if err != nil {
		return fmt.Errorf("failed to parse embedded pass template: %v", err)
	}

	var body bytes.Buffer
	if err := tmpl.Execute(&body, data); err != nil {
		return fmt.Errorf("failed to render pass template: %v", err)
	}

	return sendOTP(from, pass, toEmail, subject, body.String())
}

func SendReceiptAndInvoiceEmail(toEmail string, category string, bookingID string, receiptPdf []byte, invoicePdf []byte) error {
	var from, pass string
	switch category {
	case "play":
		from = Cfg.PlayEmail
		pass = Cfg.PlayAppPass
	case "events":
		from = Cfg.EventsEmail
		pass = Cfg.EventsAppPass
	case "dining":
		from = Cfg.DiningEmail
		pass = Cfg.DiningAppPass
	default:
		from = Cfg.EventsEmail
		pass = Cfg.EventsAppPass
	}
	if from == "" || pass == "" {
		from = Cfg.EventsEmail
		pass = Cfg.EventsAppPass
	}

	subject := "[Ticpin] Payment Receipt and Tax Invoice for Booking #" + bookingID
	body := `
<!DOCTYPE html>
<html>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; padding: 20px;">
    <p>Hi,</p>
    <p>Thank you for your transaction on Ticpin.</p>
    <p>Please find attached the Payment Receipt and Tax Invoice for your recent purchase (Booking #` + bookingID + `).</p>
    <p>Please note that the payment receipt is not your e-ticket. Your booking confirmation has been sent separately and can also be viewed in your Ticpin account.</p>
    <br>
    <p>Best regards,<br>Team Ticpin</p>
</body>
</html>`

	attachments := []EmailAttachment{
		{
			Name:    fmt.Sprintf("Receipt_%s.pdf", bookingID),
			Content: receiptPdf,
		},
		{
			Name:    fmt.Sprintf("Invoice_%s.pdf", bookingID),
			Content: invoicePdf,
		},
	}
	return sendEmailWithAttachments(from, pass, toEmail, subject, body, attachments)
}

func SendReceiptEmail(toEmail string, category string, bookingID string, receiptPdf []byte) error {
	var from, pass string
	switch category {
	case "play":
		from = Cfg.PlayEmail
		pass = Cfg.PlayAppPass
	case "events":
		from = Cfg.EventsEmail
		pass = Cfg.EventsAppPass
	case "dining":
		from = Cfg.DiningEmail
		pass = Cfg.DiningAppPass
	default:
		from = Cfg.EventsEmail
		pass = Cfg.EventsAppPass
	}
	if from == "" || pass == "" {
		from = Cfg.EventsEmail
		pass = Cfg.EventsAppPass
	}

	subject := "[Ticpin] Payment Receipt for Booking #" + bookingID
	body := `
<!DOCTYPE html>
<html>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; padding: 20px;">
    <p>Hi,</p>
    <p>Thank you for your transaction on Ticpin.</p>
    <p>Please find the receipt for your recent purchase attached. Please note that this is not your e-ticket. Your booking confirmation has been sent separately and can also be viewed in your Ticpin account.</p>
    <p>Receipt for your recent purchase on Ticpin.</p>
    <br>
    <p>Best regards,<br>Team Ticpin</p>
</body>
</html>`

	attachments := []EmailAttachment{
		{
			Name:    fmt.Sprintf("Receipt_%s.pdf", bookingID),
			Content: receiptPdf,
		},
	}
	return sendEmailWithAttachments(from, pass, toEmail, subject, body, attachments)
}

func SendInvoiceEmail(toEmail string, category string, bookingID string, invoicePdf []byte) error {
	var from, pass string
	switch category {
	case "play":
		from = Cfg.PlayEmail
		pass = Cfg.PlayAppPass
	case "events":
		from = Cfg.EventsEmail
		pass = Cfg.EventsAppPass
	case "dining":
		from = Cfg.DiningEmail
		pass = Cfg.DiningAppPass
	default:
		from = Cfg.EventsEmail
		pass = Cfg.EventsAppPass
	}
	if from == "" || pass == "" {
		from = Cfg.EventsEmail
		pass = Cfg.EventsAppPass
	}

	subject := "[Ticpin] Tax Invoice for Booking #" + bookingID
	body := `
<!DOCTYPE html>
<html>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; padding: 20px;">
    <p>Hi,</p>
    <p>Thank you for your transaction on Ticpin.</p>
    <p>Please find the tax invoice for your recent purchase attached.</p>
    <br>
    <p>Best regards,<br>Team Ticpin</p>
</body>
</html>`

	attachments := []EmailAttachment{
		{
			Name:    fmt.Sprintf("Invoice_%s.pdf", bookingID),
			Content: invoicePdf,
		},
	}
	return sendEmailWithAttachments(from, pass, toEmail, subject, body, attachments)
}
