package manualbooking

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/url"
	"strings"
	"time"

	"ticpin-backend/config"
	"ticpin-backend/models"
	bookingsvc "ticpin-backend/services/booking"
	"ticpin-backend/services/bookingstatus"
	offersvc "ticpin-backend/services/offer"
	attendessvc "ticpin-backend/services/organizer/attendes"
	"ticpin-backend/services/payment"
	usersvc "ticpin-backend/services/user"
	_ "ticpin-backend/services/whatsapp"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

func normalizeEmail(email string) string {
	return strings.TrimSpace(strings.ToLower(email))
}

func CreateAdmin(eventID, email, name string) (*models.ManualBookingAdmin, error) {
	email = normalizeEmail(email)
	if email == "" || eventID == "" {
		return nil, errors.New("email and event are required")
	}

	var existing models.ManualBookingAdmin
	if err := config.DB.Where("email = ?", email).First(&existing).Error; err == nil {
		return nil, errors.New("email already registered")
	}

	admin := models.ManualBookingAdmin{
		ID:       uuid.New().String(),
		EventID:  eventID,
		Email:    email,
		Name:     strings.TrimSpace(name),
		IsActive: true,
	}
	if err := config.DB.Create(&admin).Error; err != nil {
		return nil, err
	}
	return &admin, nil
}

func ListAdminsByEvent(eventID string) ([]models.ManualBookingAdmin, error) {
	var admins []models.ManualBookingAdmin
	err := config.DB.Where("event_id = ?", eventID).Order("created_at desc").Find(&admins).Error
	return admins, err
}

func DeleteAdmin(id string) error {
	return config.DB.Where("id = ?", id).Delete(&models.ManualBookingAdmin{}).Error
}

func GetAdminByEmail(email string) (*models.ManualBookingAdmin, error) {
	email = normalizeEmail(email)
	var admin models.ManualBookingAdmin
	err := config.DB.Where("email = ? AND is_active = ?", email, true).First(&admin).Error
	if err != nil {
		return nil, err
	}
	return &admin, nil
}

func SendAdminOTP(admin *models.ManualBookingAdmin) error {
	otp := config.GenerateOTP()
	expiry := time.Now().Add(10 * time.Minute)
	admin.OTP = otp
	admin.OTPExpiry = expiry
	if err := config.DB.Save(admin).Error; err != nil {
		return err
	}
	// Reuse admin email sender; subject is set by the unified OTP helper.
	return config.SendAdminOTP(admin.Email, otp)
}

func VerifyAdminOTP(admin *models.ManualBookingAdmin, otp string) error {
	if strings.TrimSpace(admin.OTP) == "" {
		return errors.New("otp not sent")
	}
	if time.Now().After(admin.OTPExpiry) {
		return errors.New("otp expired")
	}
	if admin.OTP != strings.TrimSpace(otp) {
		return errors.New("invalid otp")
	}
	admin.OTP = ""
	admin.OTPExpiry = time.Time{}
	return config.DB.Save(admin).Error
}

func CreateBooking(admin *models.ManualBookingAdmin, customerName, customerPhone, customerEmail string, tickets []models.BookingTicket, orderAmount, bookingFee float64, paymentMethod, transactionID, offlinePaymentMode string) (*models.Booking, *models.ManualBooking, string, string, string, error) {
	customerName = strings.TrimSpace(customerName)
	customerPhone = strings.TrimSpace(customerPhone)
	cleanDigits := strings.Map(func(r rune) rune {
		if r >= '0' && r <= '9' {
			return r
		}
		return -1
	}, customerPhone)
	if len(cleanDigits) == 12 && strings.HasPrefix(cleanDigits, "91") {
		cleanDigits = cleanDigits[2:]
	}
	if len(cleanDigits) == 10 {
		customerPhone = cleanDigits
	}

	customerEmail = strings.TrimSpace(strings.ToLower(customerEmail))
	if customerName == "" || customerPhone == "" {
		return nil, nil, "", "", "", errors.New("customer name and valid phone are required")
	}
	if len(tickets) == 0 {
		return nil, nil, "", "", "", errors.New("at least one ticket is required")
	}

	var event models.Event
	if err := config.DB.Preload("TicketCategories").Where("id = ? AND status = ?", admin.EventID, "approved").First(&event).Error; err != nil {
		return nil, nil, "", "", "", errors.New("event not found or not approved")
	}

	// Completed events are read-only; enforce this for organizers and admins.
	location, _ := time.LoadLocation(event.Timezone)
	if location == nil {
		location, _ = time.LoadLocation("Asia/Kolkata")
	}
	if location == nil {
		location = time.UTC
	}
	nowLocal := time.Now().In(location)
	eventEnd := event.Date.In(location)
	if event.EventEndDate != nil {
		eventEnd = event.EventEndDate.In(location)
	} else {
		eventEnd = time.Date(eventEnd.Year(), eventEnd.Month(), eventEnd.Day(), 23, 59, 59, 999999999, location)
	}
	if nowLocal.After(eventEnd) {
		return nil, nil, "", "", "", errors.New("cannot create manual booking for an event that has already ended")
	}

	// Validate prices and build expected subtotal
	var expectedSubtotal float64
	for i := range tickets {
		t := &tickets[i]
		if t.Quantity <= 0 {
			return nil, nil, "", "", "", fmt.Errorf("invalid quantity for %s", t.Category)
		}
		found := false
		for _, tc := range event.TicketCategories {
			if tc.Name == t.Category {
				expectedSubtotal += tc.Price * float64(t.Quantity)
				found = true
				break
			}
		}
		if !found {
			return nil, nil, "", "", "", fmt.Errorf("invalid ticket category: %s", t.Category)
		}
	}

	user, err := usersvc.Login(customerPhone)
	if err != nil {
		return nil, nil, "", "", "", fmt.Errorf("failed to process user: %w", err)
	}
	user.Name = customerName
	_ = config.DB.Save(user)

	var booking models.Booking
	var manual models.ManualBooking
	var shortURL, qrImageURL, qrCodeID string

	txErr := config.DB.Transaction(func(tx *gorm.DB) error {
		// Acquire PostgreSQL Advisory Lock for event ticket operations (matching main event_booking lock)
		lockKeyStr := fmt.Sprintf("event_booking:%s", admin.EventID)
		if err := tx.Exec("SELECT pg_advisory_xact_lock(hashtext(?))", lockKeyStr).Error; err != nil {
			return fmt.Errorf("failed to acquire event advisory lock: %w", err)
		}

		var event models.Event
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Preload("TicketCategories").Where("id = ?", admin.EventID).First(&event).Error; err != nil {
			return errors.New("event not found")
		}

		type CatSum struct {
			Category string
			Total    int
		}
		var sums []CatSum
		if err := tx.Model(&models.BookingTicket{}).
			Select("category, sum(quantity) as total").
			Joins("JOIN bookings ON bookings.id = booking_tickets.booking_id").
			Where("bookings.event_id = ? AND bookings.status IN ?", admin.EventID, bookingstatus.SaleStatuses()).
			Group("category").Scan(&sums).Error; err != nil {
			return errors.New("failed to check availability")
		}
		booked := make(map[string]int)
		for _, s := range sums {
			booked[s.Category] = s.Total
		}

		// Also count active unexpired online reservations so manual booking never overtakes slots held by active online checkouts
		var activeReservations []models.EventReservation
		if err := tx.Preload("Tickets").Where(
			"event_id = ? AND ((status = 'PENDING' AND expires_at > ?) OR (status = 'PENDING_PAYMENT' AND payment_expires_at > ?)) AND (booking_id IS NULL OR booking_id = '')",
			admin.EventID, time.Now(), time.Now(),
		).Find(&activeReservations).Error; err == nil {
			for _, r := range activeReservations {
				for _, t := range r.Tickets {
					booked[t.Category] += t.Quantity
				}
			}
		}

		availabilities := make(map[string]int)
		for _, tc := range event.TicketCategories {
			rem := tc.Capacity - booked[tc.Name]
			if rem < 0 {
				rem = 0
			}
			availabilities[tc.Name] = rem
		}

		if event.IsLayoutBased && event.LayoutJSON != "" {
			var layout struct {
				Elements []struct {
					Type        string `json:"type"`
					SectionType string `json:"sectionType"`
					Name        string `json:"name"`
					Available   *int   `json:"available"`
				} `json:"elements"`
			}
			if err := json.Unmarshal([]byte(event.LayoutJSON), &layout); err == nil {
				for _, el := range layout.Elements {
					if el.Type == "section" && el.SectionType == "class" && el.Available != nil {
						if *el.Available <= 0 {
							availabilities[el.Name] = 0
						} else if *el.Available < availabilities[el.Name] {
							availabilities[el.Name] = *el.Available
						}
					}
				}
			}
		}

		for _, t := range tickets {
			avail := availabilities[t.Category]
			if avail <= 0 {
				return fmt.Errorf("ticket category '%s' is SOLD OUT", t.Category)
			}
			if t.Quantity > avail {
				return fmt.Errorf("only %d ticket(s) available for %s", avail, t.Category)
			}
		}

		// Sync Redis ticket counts using main Ticpin TicketAvailabilityServiceFixed
		tas := bookingsvc.NewTicketAvailabilityServiceFixed()
		for _, t := range tickets {
			ok, err := tas.DecrementTicketsWithFallback(admin.EventID, t.Category, int64(t.Quantity))
			if err != nil || !ok {
				return fmt.Errorf("ticket category '%s' is SOLD OUT or has insufficient inventory", t.Category)
			}
		}

		isOffline := strings.ToLower(paymentMethod) == "offline" || strings.ToLower(paymentMethod) == "cash" || strings.ToLower(paymentMethod) == "manual" || strings.ToLower(paymentMethod) == "upi_direct" || strings.ToLower(paymentMethod) == "bank_transfer"

		statusStr := "pending"
		gatewayStr := "razorpay_link"
		paymentIDStr := ""
		paymentStatusStr := ""
		if isOffline {
			statusStr = "booked"
			paymentStatusStr = "captured"

			cleanMode := strings.TrimSpace(offlinePaymentMode)
			if cleanMode != "" {
				gatewayStr = cleanMode
			} else {
				gatewayStr = "cash"
			}

			cleanTxID := strings.TrimSpace(transactionID)
			if cleanTxID != "" {
				paymentIDStr = cleanTxID
			} else {
				paymentIDStr = fmt.Sprintf("OFFLINE-%s-%d", strings.ToUpper(gatewayStr), time.Now().UnixNano()/1e6)
			}
		}

		userEmail := admin.Email
		if strings.Contains(customerEmail, "@") {
			userEmail = customerEmail
		}

		// Evaluate and apply best dynamic event offer if available
		var discountAmount float64
		var offerID string
		bestOffer, err := offersvc.GetBestOfferForEntityTx(tx, "event", admin.EventID, expectedSubtotal)
		if err == nil && bestOffer != nil {
			discountAmount = bestOffer.DiscountAmount
			if bestOffer.Offer.ID != "" {
				offerID = bestOffer.Offer.ID
			}
		}

		if discountAmount >= expectedSubtotal {
			discountAmount = expectedSubtotal
		} else if (expectedSubtotal - discountAmount) > 0 && (expectedSubtotal - discountAmount) < 1.0 {
			discountAmount = math.Max(0, expectedSubtotal-1.0)
		}

		// Authoritative Booking fee calculation: ticket subtotal * 6%
		calculatedBookingFee := math.Round((expectedSubtotal * 0.06) * 100) / 100
		platformFeeBeforeGST := math.Round((calculatedBookingFee / 1.18) * 100) / 100
		totalGST := math.Round((calculatedBookingFee - platformFeeBeforeGST) * 100) / 100
		cgst := math.Round((totalGST / 2.0) * 100) / 100
		sgst := math.Round((totalGST - cgst) * 100) / 100

		grandTotal := math.Round(math.Max(0, expectedSubtotal-discountAmount+calculatedBookingFee)*100) / 100
		if grandTotal > 0 && grandTotal < 1.0 {
			grandTotal = 1.0
		}

		b := models.Booking{
			IsManual:       true,
			UserEmail:      userEmail,
			UserName:       customerName,
			UserPhone:      customerPhone,
			UserID:         user.ID,
			EventID:        admin.EventID,
			OrganizerID:    event.OrganizerID,
			EventName:      event.Name,
			Tickets:        tickets,
			OrderAmount:    expectedSubtotal,
			BookingFee:     calculatedBookingFee,
			DiscountAmount: discountAmount,
			OfferID:        offerID,
			GrandTotal:     grandTotal,
			Status:         statusStr,
			PaymentID:      paymentIDStr,
			PaymentStatus:  paymentStatusStr,
			TicketPrice:    expectedSubtotal,
			PlatformFee:    platformFeeBeforeGST,
			CGST:           cgst,
			SGST:           sgst,
			IGST:           0,
			TotalGST:       totalGST,
			TotalPayable:   grandTotal,
			OrganizerState: event.City,
			PaymentGateway: gatewayStr,
		}
		if err := bookingsvc.CreateTx(tx, &b); err != nil {
			return err
		}

		manual = models.ManualBooking{
			ID:            uuid.New().String(),
			BookingID:     b.BookingID,
			EventID:       admin.EventID,
			AdminID:       admin.ID,
			AdminEmail:    admin.Email,
			CustomerName:  customerName,
			CustomerPhone: customerPhone,
			OrderAmount:   expectedSubtotal,
			BookingFee:    calculatedBookingFee,
			GrandTotal:    grandTotal,
			PaymentID:     paymentIDStr,
			Status:        statusStr,
		}
		if err := tx.Create(&manual).Error; err != nil {
			return err
		}

		if !isOffline {
			paymentAmount := grandTotal
			if paymentAmount <= 0 {
				paymentAmount = 1.0
			}
			phoneDigits := strings.Map(func(r rune) rune {
				if r >= '0' && r <= '9' {
					return r
				}
				return -1
			}, customerPhone)
			if len(phoneDigits) == 12 && strings.HasPrefix(phoneDigits, "91") {
				phoneDigits = phoneDigits[2:]
			}
			phoneFormatted := phoneDigits
			if len(phoneDigits) == 10 {
				phoneFormatted = "+91" + phoneDigits
			}

			linkResp, err := payment.CreateRazorpayPaymentLink(
				paymentAmount,
				b.BookingID,
				fmt.Sprintf("Ticket booking for %s", event.Name),
				customerName,
				userEmail,
				phoneFormatted,
			)
			if err != nil {
				return fmt.Errorf("failed to create razorpay payment link: %w", err)
			}
			shortURL = linkResp.PaymentLinkURL
			qrCodeID = linkResp.PaymentLinkID

			manual.PaymentLinkID = linkResp.PaymentLinkID
			manual.PaymentLinkURL = linkResp.PaymentLinkURL
			manual.QRShortURL = linkResp.PaymentLinkURL
			manual.OrderID = linkResp.PaymentLinkID
			b.PaymentGateway = "razorpay_link"
			if err := tx.Save(&manual).Error; err != nil {
				return err
			}
		}

		booking = b
		return nil
	})

	if txErr != nil {
		return nil, nil, "", "", "", txErr
	}

	if booking.BookingID != "" {
		ticketQRData := fmt.Sprintf("https://ticpin.in/ticket/%s", booking.BookingID)
		ticketQRURL := fmt.Sprintf("https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=%s", url.QueryEscape(ticketQRData))
		if cloudURL, err := config.UploadQRImageFromURL("events-qrcode", booking.BookingID, ticketQRURL); err == nil {
			manual.QRCloudinaryURL = cloudURL
			if err := config.DB.Save(&manual).Error; err != nil {
				fmt.Printf("WARN: failed to save cloudinary qr url: %v\n", err)
			}
		} else {
			fmt.Printf("WARN: failed to upload ticket QR to cloudinary: %v\n", err)
		}
	}

	if booking.Status == "booked" || booking.Status == "confirmed" {
		go func() {
			if event.OrganizerID != "" {
				attendessvc.InvalidateOrganizerEventCaches(event.OrganizerID, admin.EventID)
			}
			if err := bookingsvc.SendConfirmationEmail(booking.ID, "events"); err != nil {
				fmt.Printf("WARN: failed to send manual booking confirmation notifications (Email & WhatsApp): %v\n", err)
			} else {
				fmt.Printf("✅ Manual booking confirmation (Email & WhatsApp) sent for booking %s\n", booking.BookingID)
			}
		}()
	}

	return &booking, &manual, shortURL, qrImageURL, qrCodeID, nil
}

func ListBookingsByAdmin(adminID string) ([]models.ManualBooking, error) {
	var rows []models.ManualBooking
	err := config.DB.Preload("Tickets").Where("admin_id = ?", adminID).Order("created_at desc").Find(&rows).Error
	return rows, err
}

// ManualBookingWithStatus extends ManualBooking with verification (check-in/checkout) info and discount data.
type ManualBookingWithStatus struct {
	models.ManualBooking
	EventName       string  `json:"event_name"`
	DiscountAmount  float64 `json:"discount_amount"`
	OfferID         string  `json:"offer_id"`
	OfferTitle      string  `json:"offer_title"`
	VerifiedStatus  string  `json:"verified_status"`
	CheckInTimeStr  string  `json:"check_in_time_str"`
	CheckOutTimeStr string  `json:"check_out_time_str"`
	VerifiedGate    string  `json:"verified_gate"`
	VerifiedDay     string  `json:"verified_day"`
	VerifiedBy      string  `json:"verified_by"`
}

func ListAllManualBookings(eventID string) ([]ManualBookingWithStatus, error) {
	var rows []models.ManualBooking
	q := config.DB.Model(&models.ManualBooking{}).Where("status IN ?", []string{"booked", "confirmed", "Paid"})
	if eventID != "" {
		q = q.Where("event_id = ?", eventID)
	}
	if err := q.Order("created_at desc").Find(&rows).Error; err != nil {
		return nil, err
	}

	if len(rows) == 0 {
		return []ManualBookingWithStatus{}, nil
	}

	eventIDsSet := make(map[string]bool)
	var bookingIDs []string
	for _, mb := range rows {
		if mb.EventID != "" {
			eventIDsSet[mb.EventID] = true
		}
		if mb.BookingID != "" {
			bookingIDs = append(bookingIDs, mb.BookingID)
		}
	}

	var eventIDs []string
	for id := range eventIDsSet {
		eventIDs = append(eventIDs, id)
	}

	eventsMap := make(map[string]string)
	if len(eventIDs) > 0 {
		var events []models.Event
		if err := config.DB.Where("id IN ?", eventIDs).Find(&events).Error; err == nil {
			for _, ev := range events {
				eventsMap[ev.ID] = ev.Name
			}
		}
	}

	verifiedMap := make(map[string]models.VerifiedBooking)
	bookingDataMap := make(map[string]models.Booking)
	if len(bookingIDs) > 0 {
		var verifiedList []models.VerifiedBooking
		if err := config.DB.Where("booking_id IN ?", bookingIDs).Find(&verifiedList).Error; err == nil {
			for _, vb := range verifiedList {
				verifiedMap[vb.BookingID] = vb
			}
		}
		var bookingList []models.Booking
		if err := config.DB.Where("booking_id IN ?", bookingIDs).Find(&bookingList).Error; err == nil {
			for _, bk := range bookingList {
				bookingDataMap[bk.BookingID] = bk
			}
		}
	}

	result := make([]ManualBookingWithStatus, 0, len(rows))
	for _, mb := range rows {
		item := ManualBookingWithStatus{ManualBooking: mb}
		if name, ok := eventsMap[mb.EventID]; ok {
			item.EventName = name
		}
		if bk, ok := bookingDataMap[mb.BookingID]; ok {
			item.DiscountAmount = bk.DiscountAmount
			item.OfferID = bk.OfferID
			item.OfferTitle = bk.OfferTitle
		}
		if vb, ok := verifiedMap[mb.BookingID]; ok {
			item.VerifiedStatus = vb.Status
			item.CheckInTimeStr = vb.CheckInTimeStr
			item.CheckOutTimeStr = vb.CheckOutTimeStr
			item.VerifiedGate = vb.Gate
			item.VerifiedDay = vb.Day
			item.VerifiedBy = vb.VerifiedBy
		}
		result = append(result, item)
	}
	return result, nil
}

func VerifyPaymentAndConfirm(manualBookingID string) (string, string, error) {
	var manual models.ManualBooking
	if err := config.DB.Where("id = ?", manualBookingID).First(&manual).Error; err != nil {
		return "", "", err
	}
	if manual.Status == "booked" || manual.Status == "confirmed" {
		return manual.PaymentID, manual.Status, nil
	}

	var paymentID string
	var err error
	// Always use PaymentLinkID (we now use Razorpay payment links, not QR codes)
	if manual.PaymentLinkID != "" {
		paymentID, err = payment.GetCapturedPaymentForLink(manual.PaymentLinkID)
	} else if manual.QRCodeID != "" {
		// Legacy QR code bookings
		paymentID, err = payment.GetCapturedPaymentForQR(manual.QRCodeID)
	}
	if err != nil {
		return "", "", err
	}
	if paymentID == "" {
		return "", manual.Status, nil
	}

	err = config.DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Model(&models.Booking{}).Where("booking_id = ?", manual.BookingID).Updates(map[string]interface{}{
			"status":         "booked",
			"payment_id":     paymentID,
			"payment_status": "captured",
		}).Error; err != nil {
			return err
		}
		if err := tx.Model(&manual).Updates(map[string]interface{}{
			"status":     "booked",
			"payment_id": paymentID,
		}).Error; err != nil {
			return err
		}
		return nil
	})
	if err != nil {
		return "", "", err
	}

	// Invalidate organizer overview and attendee caches async
	go func() {
		var ev models.Event
		if err := config.DB.Where("id = ?", manual.EventID).First(&ev).Error; err == nil && ev.OrganizerID != "" {
			attendessvc.InvalidateOrganizerEventCaches(ev.OrganizerID, manual.EventID)
		}
	}()

	// Automatic WhatsApp sending commented out per user request (Admin shares manually if needed):
	// if manual.QRCloudinaryURL != "" && manual.CustomerPhone != "" {
	// 	go func() {
	// 		var ev models.Event
	// 		if err := config.DB.Where("id = ?", manual.EventID).First(&ev).Error; err != nil {
	// 			return
	// 		}
	// 		phone := manual.CustomerPhone
	// 		if len(strings.TrimPrefix(phone, "+")) == 10 {
	// 			phone = "+91" + phone
	// 		}
	// 		if err := whatsapp.SendLocalGatewayTicket(phone, ev.Name, manual.BookingID, manual.CustomerName, manual.QRCloudinaryURL); err != nil {
	// 			fmt.Printf("WARN: Baileys WhatsApp Gateway send failed for manual booking %s: %v\n", manual.BookingID, err)
	// 		}
	// 	}()
	// }

	go func() {
		if err := bookingsvc.SendConfirmationEmail(manual.BookingID, "events"); err != nil {
			fmt.Printf("WARN: failed to send manual booking payment confirmation email: %v\n", err)
		}
	}()

	return paymentID, "booked", nil
}
