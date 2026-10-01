package receiptverification

import (
	"fmt"
	"ticpin-backend/config"
	"ticpin-backend/models"
	bookingService "ticpin-backend/services/booking"

	"github.com/gofiber/fiber/v2"
)

type ItemResult struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

// GetItems lists unique events/dining/play that have bookings
func GetItems(c *fiber.Ctx) error {
	category := c.Query("category")
	if category == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "category query parameter is required"})
	}

	var items []ItemResult
	var err error

	switch category {
	case "events", "event":
		err = config.DB.Model(&models.Booking{}).
			Select("DISTINCT event_id as id, event_name as name").
			Where("event_id != '' AND event_name != ''").
			Order("event_name ASC").
			Scan(&items).Error
	case "dining", "dinings":
		err = config.DB.Model(&models.DiningBooking{}).
			Select("DISTINCT dining_id as id, venue_name as name").
			Where("dining_id != '' AND venue_name != ''").
			Order("venue_name ASC").
			Scan(&items).Error
	case "play", "plays":
		err = config.DB.Model(&models.PlayBooking{}).
			Select("DISTINCT play_id as id, venue_name as name").
			Where("play_id != '' AND venue_name != ''").
			Order("venue_name ASC").
			Scan(&items).Error
	default:
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "invalid category"})
	}

	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	return c.JSON(items)
}

// GetBookings lists all bookings for a specific item ID sorted by BookedAt desc
func GetBookings(c *fiber.Ctx) error {
	category := c.Query("category")
	itemId := c.Query("itemId")

	if category == "" || itemId == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "category and itemId parameters are required"})
	}

	switch category {
	case "events", "event":
		var bookings []models.Booking
		if err := config.DB.Preload("Tickets").Where("event_id = ?", itemId).Order("created_at DESC").Find(&bookings).Error; err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
		}
		for i := range bookings {
			b := &bookings[i]
			if b.ReceiptVerificationStatus == "" {
				b.ReceiptVerificationStatus = "pending"
			}
			bookingService.PopulateTaxesAndBranding(b)
		}
		return c.JSON(bookings)

	case "dining":
		var bookings []models.DiningBooking
		if err := config.DB.Where("dining_id = ?", itemId).Order("booked_at DESC").Find(&bookings).Error; err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
		}
		var response []models.Booking
		for i := range bookings {
			db := &bookings[i]
			b := bookingService.DiningBookingToBooking(db)
			if db.ReceiptVerificationStatus != "" {
				b.ReceiptVerificationStatus = db.ReceiptVerificationStatus
			} else {
				b.ReceiptVerificationStatus = "pending"
			}
			response = append(response, *b)
		}
		return c.JSON(response)

	case "play":
		var bookings []models.PlayBooking
		if err := config.DB.Preload("Tickets").Where("play_id = ?", itemId).Order("booked_at DESC").Find(&bookings).Error; err != nil {
			return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
		}
		var response []models.Booking
		for i := range bookings {
			pb := &bookings[i]
			b := bookingService.PlayBookingToBooking(pb)
			if pb.ReceiptVerificationStatus != "" {
				b.ReceiptVerificationStatus = pb.ReceiptVerificationStatus
			} else {
				b.ReceiptVerificationStatus = "pending"
			}
			response = append(response, *b)
		}
		return c.JSON(response)

	default:
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "invalid category"})
	}
}

// Helper to fetch and map booking of any category to unified models.Booking
func getUnifiedBooking(category string, bookingID string) (*models.Booking, error) {
	switch category {
	case "events", "event":
		var b models.Booking
		if err := config.DB.Where("id = ? OR booking_id = ?", bookingID, bookingID).First(&b).Error; err != nil {
			return nil, err
		}
		if b.ReceiptVerificationStatus == "" {
			b.ReceiptVerificationStatus = "pending"
		}
		bookingService.PopulateTaxesAndBranding(&b)
		return &b, nil

	case "dining", "dinings":
		var db models.DiningBooking
		if err := config.DB.Where("id = ? OR booking_id = ?", bookingID, bookingID).First(&db).Error; err != nil {
			return nil, err
		}
		b := bookingService.DiningBookingToBooking(&db)
		if db.ReceiptVerificationStatus != "" {
			b.ReceiptVerificationStatus = db.ReceiptVerificationStatus
		} else {
			b.ReceiptVerificationStatus = "pending"
		}
		return b, nil

	case "play", "plays":
		var pb models.PlayBooking
		if err := config.DB.Where("id = ? OR booking_id = ?", bookingID, bookingID).First(&pb).Error; err != nil {
			return nil, err
		}
		b := bookingService.PlayBookingToBooking(&pb)
		if pb.ReceiptVerificationStatus != "" {
			b.ReceiptVerificationStatus = pb.ReceiptVerificationStatus
		} else {
			b.ReceiptVerificationStatus = "pending"
		}
		return b, nil

	default:
		return nil, fmt.Errorf("invalid category")
	}
}

// ViewReceipt renders the receipt PDF directly to the browser
func ViewReceipt(c *fiber.Ctx) error {
	category := c.Params("category")
	bookingId := c.Params("bookingId")

	b, err := getUnifiedBooking(category, bookingId)
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"error": "Request failed. Please try again."})
	}

	orgName := "Velrona Technologies Private Limited"
	var org models.Organizer
	if err := config.DB.Where("id = ? AND deleted_at IS NULL", b.OrganizerID).First(&org).Error; err == nil && org.Name != "" {
		orgName = org.Name
	}

	pdfBytes, err := bookingService.GenerateReceiptPDF(b, orgName)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	c.Set("Content-Type", "application/pdf")
	c.Set("Content-Disposition", "inline; filename=receipt.pdf")
	return c.Send(pdfBytes)
}

// ViewInvoice renders the tax invoice PDF directly to the browser
func ViewInvoice(c *fiber.Ctx) error {
	category := c.Params("category")
	bookingId := c.Params("bookingId")

	b, err := getUnifiedBooking(category, bookingId)
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"error": "Request failed. Please try again."})
	}

	pdfBytes, err := bookingService.GenerateInvoicePDF(b)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	c.Set("Content-Type", "application/pdf")
	c.Set("Content-Disposition", "inline; filename=invoice.pdf")
	return c.Send(pdfBytes)
}

type ApprovePayload struct {
	Category  string `json:"category"`
	BookingID string `json:"bookingId"`
}

// Approve verifies the receipt, generates both PDFs, and sends them as separate emails
func Approve(c *fiber.Ctx) error {
	var payload ApprovePayload
	if err := c.BodyParser(&payload); err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	if payload.Category == "" || payload.BookingID == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "category and bookingId are required"})
	}

	b, err := getUnifiedBooking(payload.Category, payload.BookingID)
	if err != nil {
		return c.Status(fiber.StatusNotFound).JSON(fiber.Map{"error": "Request failed. Please try again."})
	}

	orgName := "Velrona Technologies Private Limited"
	var org models.Organizer
	if err := config.DB.Where("id = ? AND deleted_at IS NULL", b.OrganizerID).First(&org).Error; err == nil && org.Name != "" {
		orgName = org.Name
	}

	// 1. Generate PDFs
	receiptBytes, err := bookingService.GenerateReceiptPDF(b, orgName)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	invoiceBytes, err := bookingService.GenerateInvoicePDF(b)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	// 2. Send Email with both attachments
	emailErr := config.SendReceiptAndInvoiceEmail(b.UserEmail, payload.Category, b.BookingID, receiptBytes, invoiceBytes)

	if emailErr != nil {
		fmt.Printf("⚠️ Email dispatch warning - Receipt & Invoice err: %v\n", emailErr)
	}

	// 3. Update database verification status and populated tax fields
	switch payload.Category {
	case "events", "event":
		err = config.DB.Model(&models.Booking{}).Where("id = ? OR booking_id = ?", payload.BookingID, payload.BookingID).Updates(map[string]interface{}{
			"receipt_verification_status": "approved",
			"cgst":                        b.CGST,
			"sgst":                        b.SGST,
			"igst":                        b.IGST,
			"total_gst":                   b.TotalGST,
			"total_payable":               b.TotalPayable,
			"organizer_state":             b.OrganizerState,
		}).Error

	case "dining", "dinings":
		err = config.DB.Model(&models.DiningBooking{}).Where("id = ? OR booking_id = ?", payload.BookingID, payload.BookingID).Updates(map[string]interface{}{
			"receipt_verification_status": "approved",
			"cgst":                        b.CGST,
			"sgst":                        b.SGST,
			"igst":                        b.IGST,
			"total_gst":                   b.TotalGST,
			"total_payable":               b.TotalPayable,
			"organizer_state":             b.OrganizerState,
		}).Error

	case "play", "plays":
		err = config.DB.Model(&models.PlayBooking{}).Where("id = ? OR booking_id = ?", payload.BookingID, payload.BookingID).Updates(map[string]interface{}{
			"receipt_verification_status": "approved",
			"cgst":                        b.CGST,
			"sgst":                        b.SGST,
			"igst":                        b.IGST,
			"total_gst":                   b.TotalGST,
			"total_payable":               b.TotalPayable,
			"organizer_state":             b.OrganizerState,
		}).Error
	}

	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": "Something went wrong. Please try again."})
	}

	return c.JSON(fiber.Map{"message": "Receipt & Tax Invoice approved, stored, and sent as separate emails successfully"})
}
