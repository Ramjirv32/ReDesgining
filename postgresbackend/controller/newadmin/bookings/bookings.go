package bookings

import (
	"fmt"
	"strings"
	"time"
	"ticpin-backend/config"
	"ticpin-backend/models"
	bookingsvc "ticpin-backend/services/booking"

	"github.com/gofiber/fiber/v2"
	"gorm.io/gorm"
)

var istLocation = time.FixedZone("IST", 5*3600+30*60)

// mapBookingStatus maps database internal booking statuses to the status values expected by the admin dashboard UI ("Successful", "Cancelled", "Failed")
func mapBookingStatus(dbStatus string) string {
	normalized := strings.ToLower(strings.TrimSpace(dbStatus))
	switch normalized {
	case "booked", "confirmed", "completed", "checked_in", "checked_out":
		return "Successful"
	case "cancelled", "refunded", "pending_refund", "refund_failed":
		return "Cancelled"
	default:
		return "Failed"
	}
}

// expandStatusFilter maps a UI filter keyword to the corresponding DB status values.
// Returns nil if no filter should be applied (show all).
func expandStatusFilter(uiStatus string) []string {
	switch strings.ToLower(strings.TrimSpace(uiStatus)) {
	case "booked", "successful", "confirmed", "completed":
		return []string{"booked", "confirmed", "completed", "checked_in", "checked_out"}
	case "cancelled", "refunded":
		return []string{"cancelled", "refunded", "pending_refund", "refund_failed"}
	case "failed", "pending":
		return []string{"pending", "failed"}
	default:
		return nil
	}
}

// GetOrganizersByVertical returns organizers filtered by their category vertical
func GetOrganizersByVertical(c *fiber.Ctx) error {
	vertical := c.Query("vertical")
	if vertical == "" {
		return c.Status(400).JSON(fiber.Map{"error": "vertical parameter is required"})
	}

	var organizers []models.Organizer
	db := config.DB.Model(&models.Organizer{})

	// Filter by category status for the specific vertical
	switch vertical {
	case "events":
		db = db.Where("event_status IS NOT NULL AND event_status != '' AND event_status != 'not_applied'")
	case "play":
		db = db.Where("play_status IS NOT NULL AND play_status != '' AND play_status != 'not_applied'")
	case "dining":
		db = db.Where("dining_status IS NOT NULL AND dining_status != '' AND dining_status != 'not_applied'")
	default:
		db = db.Where("1=0")
	}

	if err := db.Order("created_at desc").Find(&organizers).Error; err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	// Transform to simplified response format
	result := make([]fiber.Map, 0, len(organizers))
	for _, org := range organizers {
		result = append(result, fiber.Map{
			"id":       org.ID,
			"name":     org.Name,
			"email":    org.Email,
			"phone":    org.Phone,
			"vertical": vertical,
		})
	}

	return c.JSON(result)
}

// GetListingsByOrganizer returns items (events, play, dining) for a specific organizer
func GetListingsByOrganizer(c *fiber.Ctx) error {
	organizerID := c.Query("organizer_id")
	vertical := c.Query("vertical")

	if organizerID == "" || vertical == "" {
		return c.Status(400).JSON(fiber.Map{"error": "organizer_id and vertical parameters are required"})
	}

	var items []fiber.Map
	var err error

	switch vertical {
	case "events":
		var events []models.Event
		err = config.DB.Where("organizer_id = ?", organizerID).Find(&events).Error
		for _, e := range events {
			items = append(items, fiber.Map{
				"id":          e.ID,
				"name":        e.Name,
				"venue":       e.VenueName,
				"organizerId": e.OrganizerID,
				"vertical":    "events",
			})
		}
	case "play":
		var plays []models.Play
		err = config.DB.Where("organizer_id = ?", organizerID).Find(&plays).Error
		for _, p := range plays {
			items = append(items, fiber.Map{
				"id":          p.ID,
				"name":        p.Name,
				"venue":       p.Name,
				"organizerId": p.OrganizerID,
				"vertical":    "play",
			})
		}
	case "dining":
		var dinings []models.Dining
		err = config.DB.Where("organizer_id = ?", organizerID).Find(&dinings).Error
		for _, d := range dinings {
			items = append(items, fiber.Map{
				"id":          d.ID,
				"name":        d.Name,
				"venue":       d.VenueAddress,
				"organizerId": d.OrganizerID,
				"vertical":    "dining",
			})
		}
	default:
		return c.Status(400).JSON(fiber.Map{"error": "invalid vertical parameter"})
	}

	if err != nil {
		return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	return c.JSON(items)
}

// GetBookingsByItem returns bookings for a specific item (event, play, or dining)
func GetBookingsByItem(c *fiber.Ctx) error {
	itemID := c.Query("item_id")
	vertical := c.Query("vertical")
	page := c.QueryInt("page", 1)
	limit := c.QueryInt("limit", 50)
	search := c.Query("search", "")
	status := c.Query("status", "")

	if itemID == "" || vertical == "" {
		return c.Status(400).JSON(fiber.Map{"error": "item_id and vertical parameters are required"})
	}

	offset := (page - 1) * limit
	var total int64
	var bookings []fiber.Map

	switch vertical {
	case "events":
		var eventBookings []models.Booking

		// Build filter conditions without Preload for accurate COUNT
		countDB := config.DB.Model(&models.Booking{}).Where("event_id = ?", itemID)
		if statusList := expandStatusFilter(status); len(statusList) > 0 {
			countDB = countDB.Where("status IN ?", statusList)
		}
		if search != "" {
			like := "%" + search + "%"
			countDB = countDB.Where("booking_id ILIKE ? OR user_name ILIKE ? OR user_email ILIKE ? OR user_phone ILIKE ?", like, like, like, like)
		}
		countDB.Count(&total)

		// Build find query with Preload for ticket data
		findDB := config.DB.Preload("Tickets").Model(&models.Booking{}).Where("event_id = ?", itemID)
		if statusList := expandStatusFilter(status); len(statusList) > 0 {
			findDB = findDB.Where("status IN ?", statusList)
		}
		if search != "" {
			like := "%" + search + "%"
			findDB = findDB.Where("booking_id ILIKE ? OR user_name ILIKE ? OR user_email ILIKE ? OR user_phone ILIKE ?", like, like, like, like)
		}
		if err := findDB.Order("created_at desc").Limit(limit).Offset(offset).Find(&eventBookings).Error; err != nil {
			return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
		}

		for i := range eventBookings {
			b := &eventBookings[i]
			bookingsvc.PopulateTaxesAndBranding(b)
			mappedStatus := mapBookingStatus(b.Status)

			bookings = append(bookings, fiber.Map{
				"id":                        b.ID,
				"bookingId":                 b.BookingID,
				"itemId":                    b.EventID,
				"userName":                  b.UserName,
				"userEmail":                 b.UserEmail,
				"userPhone":                 b.UserPhone,
				"isEmailSent":               b.IsEmailSent,
				"grandTotal":                b.GrandTotal,
				"status":                    mappedStatus,
				"bookedAt":                  b.BookedAt,
				"date":                      b.BookedAt.In(istLocation).Format("2006-01-02 03:04 PM"),
				"tickets":                   b.Tickets,
				"refundAmount":              b.RefundAmount,
				"penaltyAmount":             b.PenaltyAmount,
				"vertical":                  "events",
				"paymentMethod":             b.PaymentGateway,
				"paymentStatus":             b.PaymentStatus,
				"settlementId":              b.SettlementID,
				"payoutStatus":              b.PayoutStatus,
				"payoutRequestedAt":         b.PayoutRequestedAt,
				"ticketPrice":               b.TicketPrice,
				"platformFee":               b.PlatformFee,
				"totalGST":                  b.TotalGST,
				"totalGst":                  b.TotalGST,
				"discountAmount":            b.DiscountAmount,
				"orderAmount":               b.OrderAmount,
				"bookingFee":                b.BookingFee,
				"couponCode":                b.CouponCode,
				"paymentId":                 b.PaymentID,
				"paymentGateway":            b.PaymentGateway,
				"orderId":                   b.OrderID,
				"transactionId":             b.TransactionID,
				"commissionRate":            b.CommissionRate,
				"netPayout":                 b.NetPayout,
				"address":                   b.Address,
				"city":                      b.City,
				"state":                     b.State,
				"pincode":                   b.Pincode,
				"nationality":               b.Nationality,
			})
		}

		// Also include any manual bookings created directly for this event that are not yet in bookings
		var manualBookings []models.ManualBooking
		if err := config.DB.Preload("Tickets").Where("event_id = ? AND (booking_id IS NULL OR booking_id = '')", itemID).Find(&manualBookings).Error; err == nil {
			for _, mb := range manualBookings {
				ticketMaps := make([]fiber.Map, 0, len(mb.Tickets))
				for _, t := range mb.Tickets {
					ticketMaps = append(ticketMaps, fiber.Map{
						"category": t.Category,
						"quantity": t.Quantity,
						"price":    t.Price,
					})
				}
				bookings = append(bookings, fiber.Map{
					"id":              mb.ID,
					"bookingId":       mb.ID,
					"itemId":          mb.EventID,
					"userName":        mb.CustomerName,
					"userEmail":       "",
					"userPhone":       mb.CustomerPhone,
					"isEmailSent":     true,
					"grandTotal":      mb.GrandTotal,
					"status":          mapBookingStatus(mb.Status),
					"bookedAt":        mb.CreatedAt,
					"date":            mb.CreatedAt.In(istLocation).Format("2006-01-02 03:04 PM"),
					"tickets":         ticketMaps,
					"vertical":        "events",
					"paymentMethod":   "Manual",
					"paymentStatus":   mb.Status,
					"orderAmount":     mb.OrderAmount,
					"bookingFee":      mb.BookingFee,
					"address":         mb.CustomerAddress,
				})
			}
		}

	case "play":
		var playBookings []models.PlayBooking

		// Build filter conditions without Preload for accurate COUNT
		countDB := config.DB.Model(&models.PlayBooking{}).Where("play_id = ?", itemID)
		if statusList := expandStatusFilter(status); len(statusList) > 0 {
			countDB = countDB.Where("status IN ?", statusList)
		}
		if search != "" {
			like := "%" + search + "%"
			countDB = countDB.Where("booking_id ILIKE ? OR user_name ILIKE ? OR user_email ILIKE ? OR user_phone ILIKE ?", like, like, like, like)
		}
		countDB.Count(&total)

		// Build find query with Preload for ticket data
		findDB := config.DB.Preload("Tickets").Model(&models.PlayBooking{}).Where("play_id = ?", itemID)
		if statusList := expandStatusFilter(status); len(statusList) > 0 {
			findDB = findDB.Where("status IN ?", statusList)
		}
		if search != "" {
			like := "%" + search + "%"
			findDB = findDB.Where("booking_id ILIKE ? OR user_name ILIKE ? OR user_email ILIKE ? OR user_phone ILIKE ?", like, like, like, like)
		}
		if err := findDB.Order("booked_at desc").Limit(limit).Offset(offset).Find(&playBookings).Error; err != nil {
			return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
		}

		for _, b := range playBookings {
			mappedStatus := mapBookingStatus(b.Status)
			bookings = append(bookings, fiber.Map{
				"id":                b.ID,
				"bookingId":         b.BookingID,
				"itemId":            b.PlayID,
				"userName":          b.UserName,
				"userEmail":         b.UserEmail,
				"userPhone":         b.UserPhone,
				"isEmailSent":       b.IsEmailSent,
				"grandTotal":        b.GrandTotal,
				"status":            mappedStatus,
				"bookedAt":          b.BookedAt,
				"bookedAtDisplay":   b.BookedAt.In(istLocation).Format("2006-01-02 03:04 PM"),
				"tickets":           b.Tickets,
				"refundAmount":      b.RefundAmount,
				"penaltyAmount":     b.PenaltyAmount,
				"date":              b.Date,
				"slot":              b.Slot,
				"duration":          b.Duration,
				"vertical":          "play",
				"paymentMethod":     b.PaymentGateway,
				"paymentStatus":     b.ReceiptVerificationStatus,
				"settlementId":      b.SettlementID,
				"payoutStatus":      b.PayoutStatus,
				"payoutRequestedAt": b.PayoutRequestedAt,
				"totalGST":          b.TotalGST,
				"totalGst":          b.TotalGST,
				"discountAmount":    b.DiscountAmount,
				"netPayout":         b.NetPayout,
				"orderAmount":       b.OrderAmount,
				"bookingFee":        b.BookingFee,
				"couponCode":        b.CouponCode,
				"paymentId":         b.PaymentID,
				"paymentGateway":    b.PaymentGateway,
				"orderId":           b.OrderID,
				"transactionId":     b.PaymentID,
				"platformFee":       b.BookingFee,
				"ticketPrice":       b.OrderAmount,
				"commissionRate":    b.CommissionRate,
				"address":           b.Address,
				"city":              b.City,
				"state":             b.State,
				"pincode":           b.Pincode,
				"nationality":       b.Nationality,
			})
		}

	case "dining":
		var diningBookings []models.DiningBooking
		db := config.DB.Model(&models.DiningBooking{}).Where("dining_id = ?", itemID)

		if statusList := expandStatusFilter(status); len(statusList) > 0 {
			db = db.Where("status IN ?", statusList)
		}
		if search != "" {
			like := "%" + search + "%"
			db = db.Where("booking_id ILIKE ? OR user_name ILIKE ? OR user_email ILIKE ? OR user_phone ILIKE ?", like, like, like, like)
		}

		db.Session(&gorm.Session{}).Count(&total)

		if err := db.Order("booked_at desc").Limit(limit).Offset(offset).Find(&diningBookings).Error; err != nil {
			return c.Status(500).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
		}

		for _, b := range diningBookings {
			mappedStatus := mapBookingStatus(b.Status)
			bookings = append(bookings, fiber.Map{
				"id":                b.ID,
				"bookingId":         b.BookingID,
				"itemId":            b.DiningID,
				"userName":          b.UserName,
				"userEmail":         b.UserEmail,
				"userPhone":         b.UserPhone,
				"isEmailSent":       b.IsEmailSent,
				"grandTotal":        b.GrandTotal,
				"status":            mappedStatus,
				"bookedAt":          b.BookedAt,
				"bookedAtDisplay":   b.BookedAt.In(istLocation).Format("2006-01-02 03:04 PM"),
				"refundAmount":      b.RefundAmount,
				"penaltyAmount":     b.PenaltyAmount,
				"date":              b.Date,
				"timeSlot":          b.TimeSlot,
				"guests":            b.Guests,
				"vertical":          "dining",
				"paymentMethod":     b.PaymentGateway,
				"paymentStatus":     b.ReceiptVerificationStatus,
				"settlementId":      b.SettlementID,
				"payoutStatus":      b.PayoutStatus,
				"payoutRequestedAt": b.PayoutRequestedAt,
				"totalGST":          b.TotalGST,
				"totalGst":          b.TotalGST,
				"discountAmount":    b.DiscountAmount,
				"netPayout":         b.NetPayout,
				"orderAmount":       b.OrderAmount,
				"bookingFee":        b.BookingFee,
				"couponCode":        b.CouponCode,
				"paymentId":         b.PaymentID,
				"paymentGateway":    b.PaymentGateway,
				"orderId":           b.OrderID,
				"transactionId":     b.PaymentID,
				"platformFee":       b.BookingFee,
				"ticketPrice":       b.OrderAmount,
				"commissionRate":    b.CommissionRate,
				"address":           b.Address,
				"city":              b.City,
				"state":             b.State,
				"pincode":           b.Pincode,
				"nationality":       b.Nationality,
				"tickets": []fiber.Map{
					{
						"category": fmt.Sprintf("Dining - %d Guests", b.Guests),
						"price":    b.OrderAmount,
						"quantity": 1,
					},
				},
			})
		}

	default:
		return c.Status(400).JSON(fiber.Map{"error": "invalid vertical parameter"})
	}

	return c.JSON(fiber.Map{
		"data":  bookings,
		"total": total,
		"page":  page,
		"limit": limit,
	})
}

// GetBookingDetails returns detailed information for a specific booking
func GetBookingDetails(c *fiber.Ctx) error {
	bookingID := c.Params("id")
	vertical := c.Query("vertical")

	if bookingID == "" || vertical == "" {
		return c.Status(400).JSON(fiber.Map{"error": "booking_id and vertical parameters are required"})
	}

	switch vertical {
	case "events":
		var booking models.Booking
		if err := config.DB.Preload("Tickets").Where("id = ?", bookingID).First(&booking).Error; err != nil {
			return c.Status(404).JSON(fiber.Map{"error": "booking not found"})
		}
		bookingsvc.PopulateTaxesAndBranding(&booking)
		return c.JSON(booking)

	case "play":
		var booking models.PlayBooking
		if err := config.DB.Preload("Tickets").Where("id = ?", bookingID).First(&booking).Error; err != nil {
			return c.Status(404).JSON(fiber.Map{"error": "booking not found"})
		}
		return c.JSON(booking)

	case "dining":
		var booking models.DiningBooking
		if err := config.DB.Where("id = ?", bookingID).First(&booking).Error; err != nil {
			return c.Status(404).JSON(fiber.Map{"error": "booking not found"})
		}
		return c.JSON(booking)

	default:
		return c.Status(400).JSON(fiber.Map{"error": "invalid vertical parameter"})
	}
}

// UpdateContactReq represents request body to update booking contact info
type UpdateContactReq struct {
	UserName  string `json:"user_name"`
	UserEmail string `json:"user_email"`
	UserPhone string `json:"user_phone"`
	Vertical  string `json:"vertical"`
}

// UpdateBookingContact updates user contact info for a specific booking
func UpdateBookingContact(c *fiber.Ctx) error {
	bookingID := strings.TrimSpace(c.Params("id"))
	if bookingID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "booking id is required"})
	}

	var req UpdateContactReq
	if err := c.BodyParser(&req); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Invalid request body"})
	}

	name := strings.TrimSpace(req.UserName)
	email := strings.TrimSpace(req.UserEmail)
	phone := strings.TrimSpace(req.UserPhone)

	if name == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Customer name cannot be empty"})
	}
	if email != "" && !strings.Contains(email, "@") {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Please provide a valid email address"})
	}

	vertical := strings.ToLower(strings.TrimSpace(req.Vertical))

	// Attempt updating in events (models.Booking)
	if vertical == "" || vertical == "events" {
		var b models.Booking
		if err := config.DB.Where("id = ? OR booking_id = ?", bookingID, bookingID).First(&b).Error; err == nil {
			updates := map[string]interface{}{
				"user_name":  name,
				"user_phone": phone,
			}
			if email != "" {
				updates["user_email"] = email
			}
			if err := config.DB.Model(&b).Updates(updates).Error; err == nil {
				return c.JSON(fiber.Map{
					"success": true,
					"message": "Booking contact updated successfully",
					"data": fiber.Map{
						"id":        b.ID,
						"userName":  name,
						"userEmail": email,
						"userPhone": phone,
					},
				})
			}
		}

		// Also check manual bookings
		var mb models.ManualBooking
		if err := config.DB.Where("id = ? OR booking_id = ?", bookingID, bookingID).First(&mb).Error; err == nil {
			if err := config.DB.Model(&mb).Updates(map[string]interface{}{
				"customer_name":  name,
				"customer_phone": phone,
			}).Error; err == nil {
				return c.JSON(fiber.Map{
					"success": true,
					"message": "Manual booking contact updated successfully",
					"data": fiber.Map{
						"id":        mb.ID,
						"userName":  name,
						"userEmail": email,
						"userPhone": phone,
					},
				})
			}
		}
	}

	// Attempt updating in play (models.PlayBooking)
	if vertical == "" || vertical == "play" {
		var pb models.PlayBooking
		if err := config.DB.Where("id = ? OR booking_id = ?", bookingID, bookingID).First(&pb).Error; err == nil {
			updates := map[string]interface{}{
				"user_name":  name,
				"user_phone": phone,
			}
			if email != "" {
				updates["user_email"] = email
			}
			if err := config.DB.Model(&pb).Updates(updates).Error; err == nil {
				return c.JSON(fiber.Map{
					"success": true,
					"message": "Play booking contact updated successfully",
					"data": fiber.Map{
						"id":        pb.ID,
						"userName":  name,
						"userEmail": email,
						"userPhone": phone,
					},
				})
			}
		}
	}

	// Attempt updating in dining (models.DiningBooking)
	if vertical == "" || vertical == "dining" {
		var db models.DiningBooking
		if err := config.DB.Where("id = ? OR booking_id = ?", bookingID, bookingID).First(&db).Error; err == nil {
			updates := map[string]interface{}{
				"user_name":  name,
				"user_phone": phone,
			}
			if email != "" {
				updates["user_email"] = email
			}
			if err := config.DB.Model(&db).Updates(updates).Error; err == nil {
				return c.JSON(fiber.Map{
					"success": true,
					"message": "Dining booking contact updated successfully",
					"data": fiber.Map{
						"id":        db.ID,
						"userName":  name,
						"userEmail": email,
						"userPhone": phone,
					},
				})
			}
		}
	}

	return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"error": "Booking not found to update"})
}

// AdminResendReq represents optional request body for single confirmation
type AdminResendReq struct {
	Vertical string `json:"vertical"`
}

// AdminResendConfirmation triggers confirmation email/whatsapp from Admin Panel
func AdminResendConfirmation(c *fiber.Ctx) error {
	bookingID := strings.TrimSpace(c.Params("id"))
	if bookingID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "booking ID is required"})
	}

	var req AdminResendReq
	_ = c.BodyParser(&req)
	vertical := strings.ToLower(strings.TrimSpace(req.Vertical))
	if vertical == "" {
		vertical = strings.ToLower(strings.TrimSpace(c.Query("vertical", "events")))
	}

	// Find the booking and send
	var targetID string
	var resolvedVertical string

	if vertical == "play" {
		var pb models.PlayBooking
		if err := config.DB.Where("id = ? OR booking_id = ?", bookingID, bookingID).First(&pb).Error; err != nil {
			return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"error": "Play booking not found"})
		}
		targetID = pb.ID
		resolvedVertical = "play"
	} else if vertical == "dining" {
		var db models.DiningBooking
		if err := config.DB.Where("id = ? OR booking_id = ?", bookingID, bookingID).First(&db).Error; err != nil {
			return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"error": "Dining booking not found"})
		}
		targetID = db.ID
		resolvedVertical = "dining"
	} else {
		var b models.Booking
		if err := config.DB.Where("id = ? OR booking_id = ?", bookingID, bookingID).First(&b).Error; err == nil {
			targetID = b.ID
			resolvedVertical = "events"
		} else {
			// Check manual bookings
			var mb models.ManualBooking
			if err := config.DB.Where("id = ? OR booking_id = ?", bookingID, bookingID).First(&mb).Error; err == nil && mb.BookingID != "" {
				targetID = mb.BookingID
				resolvedVertical = "events"
			} else {
				// Fallback to checking play/dining if vertical was defaulted
				var pb models.PlayBooking
				if err := config.DB.Where("id = ? OR booking_id = ?", bookingID, bookingID).First(&pb).Error; err == nil {
					targetID = pb.ID
					resolvedVertical = "play"
				} else {
					var db models.DiningBooking
					if err := config.DB.Where("id = ? OR booking_id = ?", bookingID, bookingID).First(&db).Error; err == nil {
						targetID = db.ID
						resolvedVertical = "dining"
					} else {
						return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"error": "Booking not found"})
					}
				}
			}
		}
	}

	if err := bookingsvc.SendConfirmationEmail(targetID, resolvedVertical, true); err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
			"error": fmt.Sprintf("Failed to send confirmation: %v", err),
		})
	}

	// Update is_email_sent in DB
	if resolvedVertical == "events" {
		config.DB.Model(&models.Booking{}).Where("id = ?", targetID).Update("is_email_sent", true)
	} else if resolvedVertical == "play" {
		config.DB.Model(&models.PlayBooking{}).Where("id = ?", targetID).Update("is_email_sent", true)
	} else if resolvedVertical == "dining" {
		config.DB.Model(&models.DiningBooking{}).Where("id = ?", targetID).Update("is_email_sent", true)
	}

	return c.JSON(fiber.Map{
		"success": true,
		"message": "Confirmation sent successfully",
	})
}

// AdminBulkResendReq represents request for bulk confirmation sending
type AdminBulkResendReq struct {
	BookingIDs []string `json:"booking_ids"`
	Vertical   string   `json:"vertical"`
}

// AdminBulkResendConfirmation sends confirmations in bulk for selected bookings
func AdminBulkResendConfirmation(c *fiber.Ctx) error {
	var req AdminBulkResendReq
	if err := c.BodyParser(&req); err != nil || len(req.BookingIDs) == 0 {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "booking_ids list is required and cannot be empty"})
	}

	vertical := strings.ToLower(strings.TrimSpace(req.Vertical))
	if vertical == "" {
		vertical = "events"
	}

	// Cap at 100 to prevent timeouts
	ids := req.BookingIDs
	if len(ids) > 100 {
		ids = ids[:100]
	}

	sentCount := 0
	failedCount := 0
	type FailedItem struct {
		ID     string `json:"id"`
		Reason string `json:"reason"`
	}
	failedItems := []FailedItem{}

	for _, idStr := range ids {
		idStr = strings.TrimSpace(idStr)
		if idStr == "" {
			continue
		}

		err := bookingsvc.SendConfirmationEmail(idStr, vertical, true)
		if err != nil {
			failedCount++
			failedItems = append(failedItems, FailedItem{ID: idStr, Reason: err.Error()})
		} else {
			sentCount++
			if vertical == "events" {
				config.DB.Model(&models.Booking{}).Where("id = ? OR booking_id = ?", idStr, idStr).Update("is_email_sent", true)
			} else if vertical == "play" {
				config.DB.Model(&models.PlayBooking{}).Where("id = ? OR booking_id = ?", idStr, idStr).Update("is_email_sent", true)
			} else if vertical == "dining" {
				config.DB.Model(&models.DiningBooking{}).Where("id = ? OR booking_id = ?", idStr, idStr).Update("is_email_sent", true)
			}
		}
	}

	return c.JSON(fiber.Map{
		"success": true,
		"total":   len(ids),
		"sent":    sentCount,
		"failed":  failedCount,
		"errors":  failedItems,
	})
}
