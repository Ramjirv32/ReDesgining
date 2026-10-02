package manualbooking

import (
	"encoding/json"
	"strings"
	"time"

	"ticpin-backend/config"
	"ticpin-backend/models"
	"ticpin-backend/services/bookingstatus"
	eventservice "ticpin-backend/services/event"
	manualbookingsvc "ticpin-backend/services/manualbooking"
	"ticpin-backend/services/whatsapp"

	"github.com/gofiber/fiber/v2"
)

type ManualBookingPublicCategory struct {
	ID        uint    `json:"id"`
	Name      string  `json:"name"`
	Price     float64 `json:"price"`
	Capacity  int     `json:"capacity"`
	Available int     `json:"available"`
}

type ManualBookingPublicEvent struct {
	ID               string                        `json:"id"`
	Name             string                        `json:"name"`
	Date             string                        `json:"date"`
	Time             string                        `json:"time"`
	City             string                        `json:"city"`
	VenueName        string                        `json:"venue_name"`
	VenueAddress     string                        `json:"venue_address"`
	PortraitImageURL string                        `json:"portrait_image_url"`
	Status           string                        `json:"status"`
	IsBookable       bool                          `json:"is_bookable"`
	IsLayoutBased    bool                          `json:"is_layout_based"`
	LayoutJSON       string                        `json:"layout_json"`
	TicketCategories []ManualBookingPublicCategory `json:"ticket_categories"`
}

// computeAvailableCategories calculates real-time available tickets per category.
// It counts all sale-status bookings PLUS recent pending (within 30 min) so that
// tickets being held by an in-progress online payment flow are shown as occupied.
func computeAvailableCategories(eventID string, categories []models.TicketCategory) []ManualBookingPublicCategory {
	type CatSum struct {
		Category string
		Total    int
	}

	// Include all confirmed sale statuses
	countStatuses := bookingstatus.SaleStatuses()
	// Also include "pending" bookings created in the last 30 minutes (in-progress payment)
	// so that slots temporarily reserved by Razorpay link flow show as occupied.
	countStatuses = append(countStatuses, "pending")

	var sums []CatSum
	_ = config.DB.Model(&models.BookingTicket{}).
		Select("booking_tickets.category, sum(booking_tickets.quantity) as total").
		Joins("JOIN bookings ON bookings.id = booking_tickets.booking_id").
		Where(
			"bookings.event_id = ? AND (bookings.status IN ? OR (bookings.status = ? AND bookings.created_at > ?))",
			eventID,
			bookingstatus.SaleStatuses(),
			"pending",
			time.Now().Add(-30*time.Minute),
		).
		Group("booking_tickets.category").Scan(&sums).Error

	bookedMap := make(map[string]int)
	for _, s := range sums {
		bookedMap[s.Category] = s.Total
	}

	// Also count active unexpired online reservations
	var activeReservations []models.EventReservation
	err := config.DB.Preload("Tickets").Where(
		"event_id = ? AND ((status = 'PENDING' AND expires_at > ?) OR (status = 'PENDING_PAYMENT' AND payment_expires_at > ?)) AND (booking_id IS NULL OR booking_id = '')",
		eventID, time.Now(), time.Now(),
	).Find(&activeReservations).Error
	if err == nil {
		for _, r := range activeReservations {
			for _, t := range r.Tickets {
				bookedMap[t.Category] += t.Quantity
			}
		}
	}

	out := make([]ManualBookingPublicCategory, len(categories))
	for i, tc := range categories {
		rem := tc.Capacity - bookedMap[tc.Name]
		if rem < 0 {
			rem = 0
		}
		out[i] = ManualBookingPublicCategory{
			ID:        tc.ID,
			Name:      tc.Name,
			Price:     tc.Price,
			Capacity:  tc.Capacity,
			Available: rem,
		}
	}
	return out
}

// patchLayoutJSONAvailability injects real-time available counts into LayoutJSON elements
// so the frontend can correctly show sold-out state for layout-based events.
func patchLayoutJSONAvailability(layoutJSON string, catMap map[string]int) string {
	if layoutJSON == "" {
		return layoutJSON
	}
	var layout map[string]interface{}
	if err := json.Unmarshal([]byte(layoutJSON), &layout); err != nil {
		return layoutJSON
	}
	elements, ok := layout["elements"].([]interface{})
	if !ok {
		return layoutJSON
	}
	for _, el := range elements {
		m, ok := el.(map[string]interface{})
		if !ok {
			continue
		}
		if m["type"] == "section" && m["sectionType"] == "class" {
			name, _ := m["name"].(string)
			if avail, exists := catMap[name]; exists {
				m["available"] = avail
			}
		}
	}
	layout["elements"] = elements
	b, err := json.Marshal(layout)
	if err != nil {
		return layoutJSON
	}
	return string(b)
}

func ListPublicEvents(c *fiber.Ctx) error {
	q := strings.TrimSpace(c.Query("q"))
	var events []models.Event
	db := config.DB.Preload("TicketCategories").Where("status = ? AND is_canceled = ? AND (coalesce(event_end_date, date) >= ?)", "approved", false, time.Now())
	if q != "" {
		db = db.Where("name ILIKE ? OR city ILIKE ?", "%"+q+"%", "%"+q+"%")
	}
	if err := db.Order("date asc").Limit(50).Find(&events).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	out := make([]ManualBookingPublicEvent, 0, len(events))
	for _, ev := range events {
		categories := ev.TicketCategories
		if categories == nil {
			categories = []models.TicketCategory{}
		}
		computedCats := computeAvailableCategories(ev.ID, categories)
		// Build a catName -> available map for layout patching
		catMap := make(map[string]int, len(computedCats))
		for _, cc := range computedCats {
			catMap[cc.Name] = cc.Available
		}
		out = append(out, ManualBookingPublicEvent{
			ID:               ev.ID,
			Name:             ev.Name,
			Date:             ev.Date.Format("2006-01-02"),
			Time:             ev.Time,
			City:             ev.City,
			VenueName:        ev.VenueName,
			VenueAddress:     ev.VenueAddress,
			PortraitImageURL: ev.PortraitImageURL,
			Status:           string(eventservice.LifecycleStatusFor(&ev, time.Now())),
			IsBookable:       eventservice.IsBookable(&ev, time.Now()),
			IsLayoutBased:    ev.IsLayoutBased,
			LayoutJSON:       patchLayoutJSONAvailability(ev.LayoutJSON, catMap),
			TicketCategories: computedCats,
		})
	}
	return c.JSON(fiber.Map{"data": out})
}

func GetPublicEvent(c *fiber.Ctx) error {
	id := c.Params("id")
	if id == "" {
		return c.Status(400).JSON(fiber.Map{"error": "event id is required"})
	}
	var event models.Event
	if err := config.DB.Preload("TicketCategories").Where("id = ?", id).First(&event).Error; err != nil || event.IsCanceled || !strings.EqualFold(event.Status, "approved") {
		return c.Status(404).JSON(fiber.Map{"error": "event not found"})
	}
	computedCats := computeAvailableCategories(event.ID, event.TicketCategories)
	catMap := make(map[string]int, len(computedCats))
	for _, cc := range computedCats {
		catMap[cc.Name] = cc.Available
	}
	return c.JSON(fiber.Map{
		"data": ManualBookingPublicEvent{
			ID:               event.ID,
			Name:             event.Name,
			Date:             event.Date.Format("2006-01-02"),
			Time:             event.Time,
			City:             event.City,
			VenueName:        event.VenueName,
			VenueAddress:     event.VenueAddress,
			PortraitImageURL: event.PortraitImageURL,
			Status:           string(eventservice.LifecycleStatusFor(&event, time.Now())),
			IsBookable:       eventservice.IsBookable(&event, time.Now()),
			IsLayoutBased:    event.IsLayoutBased,
			LayoutJSON:       patchLayoutJSONAvailability(event.LayoutJSON, catMap),
			TicketCategories: computedCats,
		},
	})
}

func SendOTP(c *fiber.Ctx) error {
	var req struct {
		Email   string `json:"email"`
		EventID string `json:"event_id"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body"})
	}
	req.Email = strings.TrimSpace(strings.ToLower(req.Email))
	if req.Email == "" || req.EventID == "" {
		return c.Status(400).JSON(fiber.Map{"error": "email and event are required"})
	}

	admin, err := manualbookingsvc.GetAdminByEmail(req.Email)
	if err != nil || admin.EventID != req.EventID {
		return c.Status(404).JSON(fiber.Map{"error": "manual booking admin not found for this event"})
	}

	if err := manualbookingsvc.SendAdminOTP(admin); err != nil {
		if strings.HasPrefix(err.Error(), "cooldown:") {
			return c.Status(429).JSON(fiber.Map{"error": "Too many attempts. Please wait before retrying."})
		}
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	return c.JSON(fiber.Map{"message": "otp sent", "email": admin.Email})
}

func VerifyOTP(c *fiber.Ctx) error {
	var req struct {
		Email   string `json:"email"`
		EventID string `json:"event_id"`
		OTP     string `json:"otp"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "invalid request body"})
	}
	req.Email = strings.TrimSpace(strings.ToLower(req.Email))
	if req.Email == "" || req.EventID == "" || req.OTP == "" {
		return c.Status(400).JSON(fiber.Map{"error": "email, event and otp are required"})
	}

	admin, err := manualbookingsvc.GetAdminByEmail(req.Email)
	if err != nil || admin.EventID != req.EventID {
		return c.Status(404).JSON(fiber.Map{"error": "manual booking admin not found for this event"})
	}

	if err := manualbookingsvc.VerifyAdminOTP(admin, req.OTP); err != nil {
		return c.Status(401).JSON(fiber.Map{"error": "Request failed. Please try again."})
	}

	token, err := config.GenerateManualBookingToken(admin.ID, admin.Email, admin.EventID)
	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "failed to generate session"})
	}

	c.Cookie(&fiber.Cookie{
		Name:     "mb_token",
		Value:    token,
		Expires:  time.Now().Add(12 * time.Hour),
		HTTPOnly: true,
		Secure:   true,
		SameSite: "None",
	})

	return c.JSON(fiber.Map{
		"message":  "otp verified",
		"token":    token,
		"admin_id": admin.ID,
		"email":    admin.Email,
		"event_id": admin.EventID,
	})
}

func adminFromHeader(c *fiber.Ctx) (*config.ManualBookingClaims, error) {
	tokenStr := ""
	auth := c.Get("Authorization")
	if auth != "" {
		parts := strings.SplitN(auth, " ", 2)
		if len(parts) == 2 && strings.ToLower(parts[0]) == "bearer" {
			tokenStr = parts[1]
		}
	}
	if tokenStr == "" {
		tokenStr = c.Cookies("mb_token")
	}

	if tokenStr != "" {
		// 1. First check if it's a dedicated Manual Booking token with valid AdminID
		claims, err := config.ParseManualBookingToken(tokenStr)
		if err == nil && claims != nil && claims.AdminID != "" {
			return claims, nil
		}

		// 2. Fall back to parsing as Organizer/Admin Token
		orgClaims, errOrg := config.ParseOrganizerToken(tokenStr)
		if errOrg == nil && orgClaims != nil {
			adminID := "super_admin"
			if orgClaims.IsAdmin || orgClaims.Role == "admin" {
				adminID = "super_admin"
			} else if orgClaims.Role == "organizer" && orgClaims.OrganizerID != "" {
				adminID = orgClaims.OrganizerID
			} else if orgClaims.OrganizerID != "" {
				adminID = orgClaims.OrganizerID
			}
			return &config.ManualBookingClaims{
				AdminID: adminID,
				Email:   orgClaims.Email,
				EventID: "",
			}, nil
		}
	}

	// 3. Check Admin Access session cookie (ticpin_admin_access)
	adminToken := c.Cookies(config.AdminAccessCookieName())
	if adminToken != "" {
		claims, err := config.ParseOrganizerToken(adminToken)
		if err == nil && claims != nil {
			adminID := "super_admin"
			if !claims.IsAdmin && claims.Role == "organizer" && claims.OrganizerID != "" {
				adminID = claims.OrganizerID
			}
			return &config.ManualBookingClaims{
				AdminID: adminID,
				Email:   claims.Email,
				EventID: "",
			}, nil
		}
	}

	// 4. Check Organizer session cookie (ticpin_token)
	orgToken := c.Cookies("ticpin_token")
	if orgToken != "" {
		claims, err := config.ParseOrganizerToken(orgToken)
		if err == nil && claims != nil {
			adminID := "super_admin"
			if !claims.IsAdmin && claims.Role == "organizer" && claims.OrganizerID != "" {
				adminID = claims.OrganizerID
			} else if claims.OrganizerID != "" {
				adminID = claims.OrganizerID
			}
			return &config.ManualBookingClaims{
				AdminID: adminID,
				Email:   claims.Email,
				EventID: "",
			}, nil
		}
	}

	return nil, fiber.NewError(401, "missing authorization token")
}

func CreateBooking(c *fiber.Ctx) error {
	claims, err := adminFromHeader(c)
	if err != nil {
		return c.Status(401).JSON(fiber.Map{"error": "Request failed. Please try again."})
	}

	var req struct {
		CustomerName       string                 `json:"customer_name"`
		CustomerPhone      string                 `json:"customer_phone"`
		CustomerEmail      string                 `json:"customer_email"`
		PaymentMethod      string                 `json:"payment_method"`
		TransactionID      string                 `json:"transaction_id"`
		OfflinePaymentMode string                 `json:"offline_payment_mode"`
		Tickets            []models.BookingTicket `json:"tickets"`
		OrderAmount        float64                `json:"order_amount"`
		BookingFee         float64                `json:"booking_fee"`
	}
	if err := c.BodyParser(&req); err != nil {
		return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
	}
	if req.CustomerName == "" || req.CustomerPhone == "" || len(req.Tickets) == 0 {
		return c.Status(400).JSON(fiber.Map{"error": "customer name, phone and tickets are required"})
	}

	eventID := c.Params("id")

	var admin models.ManualBookingAdmin
	if claims.AdminID == "super_admin" {
		admin = models.ManualBookingAdmin{
			ID:       "super_admin",
			EventID:  eventID,
			Email:    claims.Email,
			Name:     "Super Admin",
			IsActive: true,
		}
	} else if err := config.DB.Where("id = ?", claims.AdminID).First(&admin).Error; err == nil {
		// Validated ManualBookingAdmin - ensure assigned to this event
		if admin.EventID != eventID {
			return c.Status(403).JSON(fiber.Map{"error": "admin not authorized for this event"})
		}
	} else {
		// Organizer session - verify event ownership
		var count int64
		if err := config.DB.Model(&models.Event{}).Where("id = ? AND organizer_id = ?", eventID, claims.AdminID).Count(&count).Error; err != nil || count == 0 {
			return c.Status(403).JSON(fiber.Map{"error": "organizer does not own this event"})
		}
		admin = models.ManualBookingAdmin{
			ID:       claims.AdminID,
			EventID:  eventID,
			Email:    claims.Email,
			Name:     "Organizer Admin",
			IsActive: true,
		}
	}

	booking, manual, shortURL, qrImageURL, qrCodeID, err := manualbookingsvc.CreateBooking(&admin, req.CustomerName, req.CustomerPhone, req.CustomerEmail, req.Tickets, req.OrderAmount, req.BookingFee, req.PaymentMethod, req.TransactionID, req.OfflinePaymentMode)
	if err != nil {
		return c.Status(400).JSON(fiber.Map{"error": err.Error()})
	}

	return c.Status(201).JSON(fiber.Map{
		"message":           "booking created",
		"booking_id":        booking.BookingID,
		"manual_booking_id": manual.ID,
		"status":            manual.Status,
		"grand_total":       manual.GrandTotal,
		"payment_link_url":  shortURL,
		"qr_image_url":      qrImageURL,
		"qr_cloudinary_url": manual.QRCloudinaryURL,
		"qr_code_id":        qrCodeID,
	})
}

func ListMyBookings(c *fiber.Ctx) error {
	claims, err := adminFromHeader(c)
	if err != nil {
		return c.Status(401).JSON(fiber.Map{"error": "Request failed. Please try again."})
	}

	var bookings []models.ManualBooking
	if claims.AdminID == "super_admin" {
		err = config.DB.Preload("Tickets").Order("created_at desc").Find(&bookings).Error
	} else {
		// Check if claims.AdminID is a ManualBookingAdmin
		var mba models.ManualBookingAdmin
		if errMBA := config.DB.Where("id = ?", claims.AdminID).First(&mba).Error; errMBA == nil {
			bookings, err = manualbookingsvc.ListBookingsByAdmin(claims.AdminID)
		} else {
			// Organizer session: find all manual bookings for events owned by this organizer
			var ownedEvents []string
			if errEv := config.DB.Model(&models.Event{}).Where("organizer_id = ?", claims.AdminID).Pluck("id", &ownedEvents).Error; errEv == nil && len(ownedEvents) > 0 {
				err = config.DB.Preload("Tickets").Where("event_id IN ?", ownedEvents).Order("created_at desc").Find(&bookings).Error
			}
		}
	}

	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	return c.JSON(fiber.Map{"data": bookings})
}

func CheckPayment(c *fiber.Ctx) error {
	claims, err := adminFromHeader(c)
	if err != nil {
		return c.Status(401).JSON(fiber.Map{"error": "Request failed. Please try again."})
	}
	manualID := c.Params("id")
	// Verify ownership: must match admin_id OR super_admin OR organizer owning event
	var manual models.ManualBooking
	if claims.AdminID == "super_admin" {
		if err := config.DB.Where("id = ?", manualID).First(&manual).Error; err != nil {
			return c.Status(404).JSON(fiber.Map{"error": "booking not found"})
		}
	} else if err := config.DB.Where("id = ? AND admin_id = ?", manualID, claims.AdminID).First(&manual).Error; err != nil {
		// Check if organizer owns the event for this manual booking
		var mb models.ManualBooking
		if err2 := config.DB.Where("id = ?", manualID).First(&mb).Error; err2 != nil {
			return c.Status(404).JSON(fiber.Map{"error": "booking not found"})
		}
		var count int64
		if err3 := config.DB.Model(&models.Event{}).Where("id = ? AND organizer_id = ?", mb.EventID, claims.AdminID).Count(&count).Error; err3 != nil || count == 0 {
			return c.Status(403).JSON(fiber.Map{"error": "forbidden: not authorized to check payment for this booking"})
		}
		manual = mb
	}
	// If already confirmed, short-circuit
	if manual.Status == "booked" || manual.Status == "confirmed" {
		return c.JSON(fiber.Map{
			"manual_booking_id": manualID,
			"status":            manual.Status,
			"payment_id":        manual.PaymentID,
		})
	}
	paymentID, status, err := manualbookingsvc.VerifyPaymentAndConfirm(manualID)
	if err != nil {
		// Razorpay transient error — return pending so the frontend keeps polling
		return c.JSON(fiber.Map{
			"manual_booking_id": manualID,
			"status":            "pending",
			"payment_id":        "",
		})
	}
	return c.JSON(fiber.Map{
		"manual_booking_id": manualID,
		"status":            status,
		"payment_id":        paymentID,
	})
}

func ResendWhatsApp(c *fiber.Ctx) error {
	claims, err := adminFromHeader(c)
	if err != nil {
		return c.Status(401).JSON(fiber.Map{"error": "Request failed. Please try again."})
	}
	id := c.Params("id")
	var manual models.ManualBooking
	if claims.AdminID == "super_admin" {
		if err := config.DB.Where("id = ?", id).First(&manual).Error; err != nil {
			return c.Status(404).JSON(fiber.Map{"error": "booking not found"})
		}
	} else if err := config.DB.Where("id = ? AND admin_id = ?", id, claims.AdminID).First(&manual).Error; err != nil {
		var mb models.ManualBooking
		if err2 := config.DB.Where("id = ?", id).First(&mb).Error; err2 != nil {
			return c.Status(404).JSON(fiber.Map{"error": "booking not found"})
		}
		var count int64
		if err3 := config.DB.Model(&models.Event{}).Where("id = ? AND organizer_id = ?", mb.EventID, claims.AdminID).Count(&count).Error; err3 != nil || count == 0 {
			return c.Status(403).JSON(fiber.Map{"error": "forbidden: not authorized for this booking"})
		}
		manual = mb
	}
	var ev models.Event
	if err := config.DB.Where("id = ?", manual.EventID).First(&ev).Error; err != nil {
		return c.Status(404).JSON(fiber.Map{"error": "event not found"})
	}
	phone := manual.CustomerPhone
	if len(strings.TrimPrefix(phone, "+")) == 10 {
		phone = "+91" + phone
	}
	if err := whatsapp.SendBookingConfirmation(phone, ev.Name, manual.BookingID, ev.VenueName, ev.Date.Format("02/01/2006"), ev.Time, "", ev.QRTemplateURL); err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}
	return c.JSON(fiber.Map{"message": "whatsapp image sent successfully"})
}
