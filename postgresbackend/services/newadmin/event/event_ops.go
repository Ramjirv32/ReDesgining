package event

import (
	"crypto/rand"
	"errors"
	"fmt"
	"math/big"
	"strings"
	"time"

	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	otpService "ticpin-backend/services/otp"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

type EventFinancials struct {
	EventID           string  `json:"event_id"`
	BookingCount      int64   `json:"booking_count"`
	TicketQuantity    int64   `json:"ticket_quantity"`
	GrossSales        float64 `json:"gross_sales"`
	BaseTicketSales   float64 `json:"base_ticket_sales"`
	BookingFees       float64 `json:"booking_fees"`
	Discounts         float64 `json:"discounts"`
	Refunds           float64 `json:"refunds"`
	Donations         float64 `json:"donations"`
	NetPayout         float64 `json:"net_payout"`
	PendingPayout     float64 `json:"pending_payout"`
	ApprovedPayout    float64 `json:"approved_payout"`
	CancelledBookings int64   `json:"cancelled_bookings"`
	ConfirmedBookings int64   `json:"confirmed_bookings"`
	PendingBookings   int64   `json:"pending_bookings"`
}

type TicketInventoryItem struct {
	Name      string  `json:"name"`
	Price     float64 `json:"price"`
	Capacity  int     `json:"capacity"`
	Sold      int     `json:"sold"`
	Remaining int     `json:"remaining"`
	ImageURL  string  `json:"image_url"`
	HasImage  bool    `json:"has_image"`
}

type EventInventory struct {
	EventID        string                `json:"event_id"`
	TotalCapacity  int                   `json:"total_capacity"`
	TotalSold      int                   `json:"total_sold"`
	TotalRemaining int                   `json:"total_remaining"`
	IsLayoutBased  bool                  `json:"is_layout_based"`
	LayoutJSON     string                `json:"layout_json"`
	Categories     []TicketInventoryItem `json:"categories"`
}

type EventOperations struct {
	Event      models.Event      `json:"event"`
	Organizer  interface{}       `json:"organizer"`
	Bookings   []models.Booking  `json:"bookings"`
	Financials EventFinancials   `json:"financials"`
	Inventory  EventInventory    `json:"inventory"`
	Gates      []models.Gate     `json:"gates"`
	Verifiers  []models.Verifier `json:"verifiers"`
	AuditLogs  []models.AuditLog `json:"audit_logs"`
}

func InvalidateEntity(entityType string) {
	cm := cache.NewCacheManager()
	cm.InvalidateEntityType(entityType)
}

func LoadEvent(id string) (models.Event, error) {
	var event models.Event
	err := config.DB.Preload("Guide").
		Preload("FAQs").
		Preload("Artists").
		Preload("TicketCategories").
		Preload("Payment").
		Preload("PointsOfContact").
		Preload("SalesNotifications").
		Where("id = ?", id).First(&event).Error
	return event, err
}

func ListEventBookings(eventID string, page, limit int, search, status string) ([]models.Booking, int64, error) {
	if page < 1 {
		page = 1
	}
	if limit < 1 || limit > 200 {
		limit = 50
	}

	db := config.DB.Preload("Tickets").Model(&models.Booking{}).Where("event_id = ?", eventID)
	if status != "" {
		db = db.Where("status = ?", status)
	}
	if search != "" {
		like := "%" + search + "%"
		db = db.Where("booking_id ILIKE ? OR user_name ILIKE ? OR user_email ILIKE ? OR user_phone ILIKE ?", like, like, like, like)
	}

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	var bookings []models.Booking
	err := db.Order("created_at desc").
		Limit(limit).
		Offset((page - 1) * limit).
		Find(&bookings).Error
	return bookings, total, err
}

func GetEventFinancials(eventID string) (EventFinancials, error) {
	var bookings []models.Booking
	if err := config.DB.Preload("Tickets").Where("event_id = ?", eventID).Find(&bookings).Error; err != nil {
		return EventFinancials{}, err
	}

	out := EventFinancials{EventID: eventID}
	out.BookingCount = int64(len(bookings))
	for _, b := range bookings {
		status := strings.ToLower(b.Status)
		switch status {
		case "cancelled", "canceled":
			out.CancelledBookings++
		case "pending":
			out.PendingBookings++
		default:
			out.ConfirmedBookings++
		}

		out.GrossSales += b.GrandTotal
		out.BaseTicketSales += b.OrderAmount
		out.BookingFees += b.BookingFee
		out.Discounts += b.DiscountAmount
		out.Refunds += b.RefundAmount
		out.Donations += b.DonationAmount
		out.NetPayout += b.NetPayout
		if strings.EqualFold(b.PayoutStatus, "pending_approval") {
			out.PendingPayout += b.NetPayout
		}
		if strings.EqualFold(b.PayoutStatus, "approved") {
			out.ApprovedPayout += b.NetPayout
		}
		for _, t := range b.Tickets {
			out.TicketQuantity += int64(t.Quantity)
		}
	}
	return out, nil
}

func GetEventInventory(eventID string) (EventInventory, error) {
	event, err := LoadEvent(eventID)
	if err != nil {
		return EventInventory{}, err
	}

	var tickets []models.BookingTicket
	if err := config.DB.Table("booking_tickets").
		Select("booking_tickets.*").
		Joins("JOIN bookings ON bookings.id = booking_tickets.booking_id").
		Where("bookings.event_id = ? AND bookings.status NOT IN ?", eventID, []string{"cancelled", "canceled"}).
		Find(&tickets).Error; err != nil {
		return EventInventory{}, err
	}

	soldByCategory := map[string]int{}
	for _, t := range tickets {
		soldByCategory[strings.ToLower(strings.TrimSpace(t.Category))] += t.Quantity
	}

	out := EventInventory{
		EventID:       eventID,
		IsLayoutBased: event.IsLayoutBased,
		LayoutJSON:    event.LayoutJSON,
	}
	for _, cat := range event.TicketCategories {
		sold := soldByCategory[strings.ToLower(strings.TrimSpace(cat.Name))]
		remaining := cat.Capacity - sold
		if remaining < 0 {
			remaining = 0
		}
		out.TotalCapacity += cat.Capacity
		out.TotalSold += sold
		out.TotalRemaining += remaining
		out.Categories = append(out.Categories, TicketInventoryItem{
			Name:      cat.Name,
			Price:     cat.Price,
			Capacity:  cat.Capacity,
			Sold:      sold,
			Remaining: remaining,
			ImageURL:  cat.ImageURL,
			HasImage:  cat.HasImage,
		})
	}
	return out, nil
}

func GetEventOperations(eventID string) (EventOperations, error) {
	event, err := LoadEvent(eventID)
	if err != nil {
		return EventOperations{}, err
	}

	bookings, _, err := ListEventBookings(eventID, 1, 50, "", "")
	if err != nil {
		return EventOperations{}, err
	}
	financials, err := GetEventFinancials(eventID)
	if err != nil {
		return EventOperations{}, err
	}
	inventory, err := GetEventInventory(eventID)
	if err != nil {
		return EventOperations{}, err
	}

	var organizer interface{}
	if event.OrganizerID != "" {
		var org models.Organizer
		if err := config.DB.Where("id = ?", event.OrganizerID).First(&org).Error; err == nil {
			organizer = org
		}
	}

	var gates []models.Gate
	var verifiers []models.Verifier
	if event.OrganizerID != "" {
		_ = config.DB.Where("organizer_id = ?", event.OrganizerID).Order("created_at desc").Find(&gates).Error
		_ = config.DB.Where("organizer_id = ?", event.OrganizerID).Order("created_at desc").Find(&verifiers).Error
	}

	var auditLogs []models.AuditLog
	_ = config.DB.Where("path ILIKE ? OR details::text ILIKE ?", "%"+eventID+"%", "%"+eventID+"%").
		Order("timestamp desc").
		Limit(50).
		Find(&auditLogs).Error

	return EventOperations{
		Event:      event,
		Organizer:  organizer,
		Bookings:   bookings,
		Financials: financials,
		Inventory:  inventory,
		Gates:      gates,
		Verifiers:  verifiers,
		AuditLogs:  auditLogs,
	}, nil
}

func UpdateEventStatus(eventID, status, reason, adminID, adminEmail, ip string) (models.Event, error) {
	status = strings.TrimSpace(strings.ToLower(status))
	allowed := map[string]bool{
		"draft": true, "pending": true, "approved": true, "rejected": true,
		"paused": true, "completed": true, "cancelled": true, "canceled": true,
	}
	if !allowed[status] {
		return models.Event{}, errors.New("invalid event status")
	}
	if status == "canceled" {
		status = "cancelled"
	}

	var event models.Event
	err := config.DB.Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("id = ?", eventID).First(&event).Error; err != nil {
			return err
		}

		updates := map[string]interface{}{
			"status":     status,
			"updated_at": time.Now(),
		}
		if status == "paused" {
			updates["is_sales_paused"] = true
		}
		if status == "approved" {
			updates["is_sales_paused"] = false
			updates["is_canceled"] = false
		}
		if status == "cancelled" {
			updates["is_canceled"] = true
			updates["is_sales_paused"] = true
		}

		if err := tx.Model(&event).Updates(updates).Error; err != nil {
			return err
		}
		return createAuditLog(tx, "newadmin.event.status", adminID, adminEmail, ip, "PUT", "/api/admin/newadmin/events/"+eventID+"/status", 200, map[string]interface{}{
			"event_id": eventID,
			"status":   status,
			"reason":   reason,
		})
	})
	if err != nil {
		return models.Event{}, err
	}

	InvalidateEntity("event")
	return LoadEvent(eventID)
}

func UpdateEventSales(eventID string, paused, canceled bool, adminID, adminEmail, ip string) (models.Event, error) {
	err := config.DB.Transaction(func(tx *gorm.DB) error {
		var event models.Event
		if err := tx.Where("id = ?", eventID).First(&event).Error; err != nil {
			return err
		}
		if err := tx.Model(&event).Updates(map[string]interface{}{
			"is_sales_paused": paused,
			"is_canceled":     canceled,
			"updated_at":      time.Now(),
		}).Error; err != nil {
			return err
		}
		return createAuditLog(tx, "newadmin.event.sales_control", adminID, adminEmail, ip, "PUT", "/api/admin/newadmin/events/"+eventID+"/sales", 200, map[string]interface{}{
			"event_id": eventID,
			"paused":   paused,
			"canceled": canceled,
		})
	})
	if err != nil {
		return models.Event{}, err
	}

	InvalidateEntity("event")
	return LoadEvent(eventID)
}

func ReplaceTicketCategories(eventID string, categories []models.TicketCategory, adminID, adminEmail, ip string) (EventInventory, error) {
	err := config.DB.Transaction(func(tx *gorm.DB) error {
		var event models.Event
		if err := tx.Where("id = ?", eventID).First(&event).Error; err != nil {
			return err
		}
		var tickets []models.BookingTicket
		_ = tx.Table("booking_tickets").
			Select("booking_tickets.*").
			Joins("JOIN bookings ON bookings.id = booking_tickets.booking_id").
			Where("bookings.event_id = ? AND bookings.status NOT IN ?", eventID, []string{"cancelled", "canceled"}).
			Find(&tickets).Error

		soldByCategory := map[string]int{}
		for _, t := range tickets {
			soldByCategory[strings.ToLower(strings.TrimSpace(t.Category))] += t.Quantity
		}

		if err := tx.Where("event_id = ?", eventID).Delete(&models.TicketCategory{}).Error; err != nil {
			return err
		}
		for i := range categories {
			categories[i].ID = 0
			categories[i].EventID = eventID
			if categories[i].Name == "" {
				return errors.New("ticket category name is required")
			}
			if categories[i].Capacity < 0 {
				return errors.New("ticket category capacity cannot be negative")
			}
			if categories[i].Price < 0 {
				return errors.New("ticket category price cannot be negative")
			}
			normName := strings.ToLower(strings.TrimSpace(categories[i].Name))
			if sold := soldByCategory[normName]; sold > 0 && categories[i].Capacity < sold {
				return fmt.Errorf("capacity for category %q (%d) cannot be less than tickets already sold (%d)", categories[i].Name, categories[i].Capacity, sold)
			}
		}
		if len(categories) > 0 {
			if err := tx.Create(&categories).Error; err != nil {
				return err
			}
		}
		total := 0
		minPrice := 0.0
		for i, cat := range categories {
			total += cat.Capacity
			if i == 0 || cat.Price < minPrice {
				minPrice = cat.Price
			}
		}
		if err := tx.Model(&event).Updates(map[string]interface{}{
			"total_tickets_available": total,
			"price_starts_from":       minPrice,
			"updated_at":              time.Now(),
		}).Error; err != nil {
			return err
		}
		return createAuditLog(tx, "newadmin.event.ticket_categories", adminID, adminEmail, ip, "PUT", "/api/admin/newadmin/events/"+eventID+"/ticket-categories", 200, map[string]interface{}{
			"event_id": eventID,
			"count":    len(categories),
		})
	})
	if err != nil {
		return EventInventory{}, err
	}
	InvalidateEntity("event")
	return GetEventInventory(eventID)
}

func ListEventGates(eventID string) ([]models.Gate, error) {
	event, err := LoadEvent(eventID)
	if err != nil {
		return nil, err
	}
	var gates []models.Gate
	err = config.DB.Where("organizer_id = ?", event.OrganizerID).Order("created_at desc").Find(&gates).Error
	return gates, err
}

func CreateEventGate(eventID, name, adminID, adminEmail, ip string) (models.Gate, error) {
	event, err := LoadEvent(eventID)
	if err != nil {
		return models.Gate{}, err
	}
	name = strings.TrimSpace(name)
	if name == "" {
		return models.Gate{}, errors.New("gate name is required")
	}
	gate := models.Gate{
		ID:          uuid.New().String(),
		OrganizerID: event.OrganizerID,
		Name:        name,
		CreatedAt:   time.Now(),
	}
	if err := config.DB.Create(&gate).Error; err != nil {
		return models.Gate{}, err
	}
	_ = createAuditLog(config.DB, "newadmin.event.gate.create", adminID, adminEmail, ip, "POST", "/api/admin/newadmin/events/"+eventID+"/gates", 200, map[string]interface{}{
		"event_id": eventID,
		"gate_id":  gate.ID,
		"name":     name,
	})
	return gate, nil
}

func DeleteEventGate(eventID, gateID, adminID, adminEmail, ip string) error {
	event, err := LoadEvent(eventID)
	if err != nil {
		return err
	}
	err = config.DB.Where("id = ? AND organizer_id = ?", gateID, event.OrganizerID).Delete(&models.Gate{}).Error
	if err == nil {
		_ = createAuditLog(config.DB, "newadmin.event.gate.delete", adminID, adminEmail, ip, "DELETE", "/api/admin/newadmin/events/"+eventID+"/gates/"+gateID, 200, map[string]interface{}{
			"event_id": eventID,
			"gate_id":  gateID,
		})
	}
	return err
}

func ListEventVerifiers(eventID string) ([]models.Verifier, error) {
	event, err := LoadEvent(eventID)
	if err != nil {
		return nil, err
	}
	var verifiers []models.Verifier
	err = config.DB.Where("organizer_id = ? OR event_id = ?", event.OrganizerID, eventID).Order("created_at desc").Find(&verifiers).Error
	return verifiers, err
}

func CreateEventVerifier(eventID, name, phone, gate, adminID, adminEmail, ip string) (models.Verifier, string, error) {
	event, err := LoadEvent(eventID)
	if err != nil {
		return models.Verifier{}, "", err
	}
	phone = otpService.NormalizePhone(phone)
	if phone == "" {
		return models.Verifier{}, "", errors.New("verifier phone is required")
	}
	if gate == "" {
		gate = "Main Gate"
	}

	tempKey := randomVerifierKey()
	verifier := models.Verifier{
		Phone:       phone,
		OrganizerID: event.OrganizerID,
		EventID:     eventID,
		Name:        name,
		Gate:        gate,
		Password:    tempKey,
		CreatedAt:   time.Now(),
	}
	if err := config.DB.Save(&verifier).Error; err != nil {
		return models.Verifier{}, "", err
	}
	_ = createAuditLog(config.DB, "newadmin.event.verifier.upsert", adminID, adminEmail, ip, "POST", "/api/admin/newadmin/events/"+eventID+"/verifiers", 200, map[string]interface{}{
		"event_id": eventID,
		"phone":    phone,
		"gate":     gate,
	})
	return verifier, tempKey, nil
}

func DeleteEventVerifier(eventID, phone, adminID, adminEmail, ip string) error {
	event, err := LoadEvent(eventID)
	if err != nil {
		return err
	}
	phone = otpService.NormalizePhone(phone)
	_ = config.DB.Where("phone = ? AND event_id = ?", phone, eventID).Delete(&models.VerifierEventAssignment{}).Error
	err = config.DB.Where("phone = ? AND (organizer_id = ? OR event_id = ?)", phone, event.OrganizerID, eventID).Delete(&models.Verifier{}).Error
	if err == nil {
		_ = createAuditLog(config.DB, "newadmin.event.verifier.delete", adminID, adminEmail, ip, "DELETE", "/api/admin/newadmin/events/"+eventID+"/verifiers/"+phone, 200, map[string]interface{}{
			"event_id": eventID,
			"phone":    phone,
		})
	}
	return err
}

func createAuditLog(tx *gorm.DB, eventType, userID, email, ip, method, path string, status int, details interface{}) error {
	return tx.Create(&models.AuditLog{
		ID:        uuid.New().String(),
		Timestamp: time.Now(),
		EventType: eventType,
		UserID:    userID,
		Email:     email,
		IP:        ip,
		Method:    method,
		Path:      path,
		Status:    status,
		Details:   details,
	}).Error
}

func randomVerifierKey() string {
	charset := "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	out := make([]byte, 6)
	for i := range out {
		n, err := rand.Int(rand.Reader, big.NewInt(int64(len(charset))))
		if err != nil {
			out[i] = charset[i%len(charset)]
			continue
		}
		out[i] = charset[n.Int64()]
	}
	return string(out)
}
