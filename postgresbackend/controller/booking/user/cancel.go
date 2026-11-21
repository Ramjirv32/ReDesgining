package bookinguser

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"ticpin-backend/config"
	"ticpin-backend/models"
	bookingsvc "ticpin-backend/services/booking"
	attendessvc "ticpin-backend/services/organizer/attendes"
	passsvc "ticpin-backend/services/pass"
	paymentsvc "ticpin-backend/services/payment"
	"time"

	"github.com/gofiber/fiber/v2"
	"gorm.io/gorm"
)

var istLoc = time.FixedZone("IST", 5*3600+1800)

func CancelBooking(c *fiber.Ctx) error {
	// Check if database is connected
	if config.DB == nil {
		return c.Status(503).JSON(fiber.Map{"error": "database not connected"})
	}

	id := c.Params("id")
	category := c.Query("category")

	fmt.Printf("DEBUG: CancelBooking called - ID: %s, Category: %s\n", id, category)

	var requestBody struct {
		Reason         string  `json:"reason"`
		CancelReason   string  `json:"cancel_reason"`
		DonationAmount float64 `json:"donationAmount"`
	}
	if err := c.BodyParser(&requestBody); err != nil {
		fmt.Printf("DEBUG: Failed to parse request body: %v\n", err)
	}

	cancellationReason := requestBody.Reason
	if cancellationReason == "" {
		cancellationReason = requestBody.CancelReason
	}

	if id == "" {
		return c.Status(400).JSON(fiber.Map{"error": "booking id is required"})
	}

	validCategories := map[string]bool{"events": true, "event": true, "play": true, "dining": true}
	if category != "" && !validCategories[category] {
		return c.Status(400).JSON(fiber.Map{"error": "invalid category: must be 'events', 'play', or 'dining'"})
	}

	authUserID, _ := c.Locals("userId").(string)
	isAdmin, _ := c.Locals("isAdmin").(bool)
	if authUserID == "" && !isAdmin {
		return c.Status(401).JSON(fiber.Map{"error": "unauthorized: user session not found"})
	}

	var bookingFound interface{}
	var bookingUserID, bookingStatus, bookingIDStr, bookingID string
	bookingLookup := func(db *gorm.DB) *gorm.DB {
		query := db.Where("(id = ? OR booking_id = ?)", id, id)
		if !isAdmin {
			query = query.Where("user_id = ?", authUserID)
		}
		return query
	}

	// Find the booking
	if category != "" {
		switch category {
		case "events", "event":
			var b models.Booking
			if err := bookingLookup(config.DB).First(&b).Error; err == nil {
				bookingFound = &b
				category = "events"
				bookingUserID = b.UserID
				bookingStatus = b.Status
				bookingID = b.ID
				bookingIDStr = b.BookingID
			}
		case "play":
			var b models.PlayBooking
			if err := bookingLookup(config.DB).First(&b).Error; err == nil {
				bookingFound = &b
				category = "play"
				bookingUserID = b.UserID
				bookingStatus = b.Status
				bookingID = b.ID
				bookingIDStr = b.BookingID
			}
		case "dining":
			var b models.DiningBooking
			if err := bookingLookup(config.DB).First(&b).Error; err == nil {
				bookingFound = &b
				category = "dining"
				bookingUserID = b.UserID
				bookingStatus = b.Status
				bookingID = b.ID
				bookingIDStr = b.BookingID
			}
		}
	} else {
		var bE models.Booking
		if err := bookingLookup(config.DB).First(&bE).Error; err == nil {
			bookingFound = &bE
			category = "events"
			bookingUserID = bE.UserID
			bookingStatus = bE.Status
			bookingID = bE.ID
			bookingIDStr = bE.BookingID
		} else {
			var bP models.PlayBooking
			if err := bookingLookup(config.DB).First(&bP).Error; err == nil {
				bookingFound = &bP
				category = "play"
				bookingUserID = bP.UserID
				bookingStatus = bP.Status
				bookingID = bP.ID
				bookingIDStr = bP.BookingID
			} else {
				var bD models.DiningBooking
				if err := bookingLookup(config.DB).First(&bD).Error; err == nil {
					bookingFound = &bD
					category = "dining"
					bookingUserID = bD.UserID
					bookingStatus = bD.Status
					bookingID = bD.ID
					bookingIDStr = bD.BookingID
				}
			}
		}
	}

	if bookingFound == nil {
		return c.Status(404).JSON(fiber.Map{"error": "booking not found"})
	}

	hasAccess := (authUserID != "" && authUserID == bookingUserID) || isAdmin

	if !hasAccess {
		return c.Status(403).JSON(fiber.Map{"error": "access denied: you do not own this booking"})
	}

	switch bookingStatus {
	case "pending":
		// Payment was never confirmed — nothing to refund. Block to avoid confusing state.
		return c.Status(400).JSON(fiber.Map{"error": "booking payment is not yet confirmed and cannot be cancelled. Please complete payment or wait for it to expire."})
	case "cancelled":
		return c.Status(400).JSON(fiber.Map{"error": "booking already cancelled"})
	case "refunded", "pending_refund", "refund_failed":
		return c.Status(400).JSON(fiber.Map{"error": "booking is already in refund processing or completed"})
	case "checked_in", "checked_out":
		return c.Status(400).JSON(fiber.Map{"error": "used tickets cannot be cancelled"})
	}

	var bTime time.Time
	switch b := bookingFound.(type) {
	case *models.Booking:
		var event models.Event
		if err := config.DB.Where("id = ?", b.EventID).First(&event).Error; err == nil {
			bTime = event.Date
		}
	case *models.PlayBooking:
		bookingDateStr := b.Date
		layouts := []string{"02 January, 2006", "2006-01-02", "January 02, 2006", "2006-01-02T15:04:05Z07:00"}
		for _, layout := range layouts {
			if t, err := time.Parse(layout, bookingDateStr); err == nil {
				bTime = t
				break
			}
		}
	case *models.DiningBooking:
		bookingDateStr := b.Date
		layouts := []string{"02 January, 2006", "2006-01-02", "January 02, 2006", "2006-01-02T15:04:05Z07:00"}
		for _, layout := range layouts {
			if t, err := time.Parse(layout, bookingDateStr); err == nil {
				bTime = t
				break
			}
		}
	}

	if bTime.IsZero() {
		return c.Status(400).JSON(fiber.Map{"error": "booking date is missing or invalid"})
	}

	nowLocal := time.Now()
	todayLocal := time.Date(nowLocal.Year(), nowLocal.Month(), nowLocal.Day(), 0, 0, 0, 0, nowLocal.Location())
	bTimeLocal := time.Date(bTime.Year(), bTime.Month(), bTime.Day(), 0, 0, 0, 0, nowLocal.Location())

	// Block cancellation on or after the event day — tickets are non-refundable at this point
	if !bTimeLocal.After(todayLocal) {
		return c.Status(400).JSON(fiber.Map{"error": "cannot cancel a booking on or after the event date"})
	}

	paymentID := ""
	orderID := ""
	paymentGateway := ""
	grandTotal := 0.0
	switch b := bookingFound.(type) {
	case *models.Booking:
		paymentID = b.PaymentID
		orderID = b.OrderID
		paymentGateway = b.PaymentGateway
		grandTotal = b.GrandTotal
	case *models.PlayBooking:
		paymentID = b.PaymentID
		orderID = b.OrderID
		paymentGateway = b.PaymentGateway
		grandTotal = b.GrandTotal
	case *models.DiningBooking:
		paymentID = b.PaymentID
		orderID = b.OrderID
		paymentGateway = b.PaymentGateway
		grandTotal = b.GrandTotal
	}
	paymentGateway = strings.ToLower(strings.TrimSpace(paymentGateway))

	now := time.Now()
	timeLeft := bTime.Sub(now)
	refundAmount := grandTotal
	penaltyAmount := 0.0

	donationAmount := 0.0
	/*
		donationAmount := requestBody.DonationAmount
		if donationAmount < 0 {
			return c.Status(400).JSON(fiber.Map{"error": "donation amount cannot be negative"})
		}
		if donationAmount > 0 {
			if grandTotal < 2 {
				return c.Status(400).JSON(fiber.Map{"error": "donation is not allowed for booking amount below ₹2"})
			}
			if donationAmount > grandTotal {
				return c.Status(400).JSON(fiber.Map{"error": "donation amount cannot exceed booking amount"})
			}
			refundAmount = grandTotal - donationAmount
		}
	*/

	fmt.Printf("DEBUG: Refund Calculation - Total: %.2f, Refund: %.2f, Penalty: %.2f, TimeLeft: %v\n",
		grandTotal, refundAmount, penaltyAmount, timeLeft)

	refundReference := paymentID
	if strings.EqualFold(paymentGateway, "cashfree") {
		refundReference = orderID
	}
	missingPaymentReference := grandTotal > 0 && refundAmount > 0 && strings.TrimSpace(refundReference) == ""
	if grandTotal == 0 {
		fmt.Printf("INFO: Free booking %s cancelled, skipping Razorpay refund.\n", bookingIDStr)
		refundAmount = 0
	} else if missingPaymentReference {
		fmt.Printf("ERROR: PaymentID missing for paid booking %s; refund requires support.\n", bookingIDStr)
	}

	updateTime := time.Now()
	updateFields := map[string]interface{}{
		"status":          "pending_refund",
		"cancelled_at":    updateTime,
		"refund_amount":   refundAmount,
		"donation_amount": donationAmount,
		"penalty_amount":  penaltyAmount,
		"refund_date":     &updateTime,
	}
	if cancellationReason != "" {
		updateFields["cancel_reason"] = cancellationReason
	}

	// Add 30-second timeout to transaction to prevent indefinite hangs
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	txErr := config.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var res *gorm.DB
		switch category {
		case "events":
			query := tx.Model(&models.Booking{}).Where("id = ? AND status NOT IN ?", bookingID, []string{"cancelled", "failed", "refunded", "pending_refund", "refund_failed", "checked_in", "checked_out"})
			if !isAdmin {
				query = query.Where("user_id = ?", authUserID)
			}
			res = query.Updates(updateFields)
		case "play":
			query := tx.Model(&models.PlayBooking{}).Where("id = ? AND status NOT IN ?", bookingID, []string{"cancelled", "failed", "refunded", "pending_refund", "refund_failed", "checked_in", "checked_out"})
			if !isAdmin {
				query = query.Where("user_id = ?", authUserID)
			}
			res = query.Updates(updateFields)
		case "dining":
			query := tx.Model(&models.DiningBooking{}).Where("id = ? AND status NOT IN ?", bookingID, []string{"cancelled", "failed", "refunded", "pending_refund", "refund_failed", "checked_in", "checked_out"})
			if !isAdmin {
				query = query.Where("user_id = ?", authUserID)
			}
			res = query.Updates(updateFields)
		}

		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return errors.New("booking already cancelled or unavailable")
		}

		if category == "play" {
			if b, ok := bookingFound.(*models.PlayBooking); ok && b.TicpassApplied {
				pass, err := passsvc.GetActiveByUserIDTx(tx, b.UserID)
				if err != nil {
					return err
				}
				_, err = passsvc.RefundTurfBookingTx(tx, pass.ID)
				if err != nil {
					return err
				}
			}
		} else if category == "dining" {
			if b, ok := bookingFound.(*models.DiningBooking); ok && b.TicpassApplied {
				pass, err := passsvc.GetActiveByUserIDTx(tx, b.UserID)
				if err != nil {
					return err
				}
				_, err = passsvc.RefundDiningVoucherTx(tx, pass.ID)
				if err != nil {
					return err
				}
			}
		}

		return nil
	})

	// Check for timeout
	if ctx.Err() == context.DeadlineExceeded {
		return c.Status(504).JSON(fiber.Map{"error": "booking cancellation timeout - please try again"})
	}

	if txErr != nil {
		return c.Status(400).JSON(fiber.Map{"error": txErr.Error()})
	}

	refundID := ""
	var refundErr error
	if missingPaymentReference {
		refundErr = errors.New("payment reference is missing; refund requires support")
	}
	if refundErr == nil && refundReference != "" && grandTotal > 0 && refundAmount > 0 {
		if refundAmount >= 1.0 {
			refundNotes := map[string]string{
				"booking_id":   bookingIDStr,
				"booking_type": category,
				"reason":       "booking_cancelled",
				"penalty":      fmt.Sprintf("%.2f", penaltyAmount),
				"cancelled_at": time.Now().Format(time.RFC3339),
			}

			refundID, refundErr = paymentsvc.CreateRefundForGateway(paymentGateway, refundReference, refundAmount, refundNotes)
		} else {
			refundErr = fmt.Errorf("refund amount %.2f is below Razorpay's minimum of ₹1.00", refundAmount)
			fmt.Printf("ERROR: %v for booking %s\n", refundErr, bookingIDStr)
		}
	}

	finalStatus := "cancelled"
	if refundErr != nil {
		finalStatus = "refund_failed"
		fmt.Printf("ERROR: Refund failed for booking %s: %v\n", bookingIDStr, refundErr)
	}

	finalUpdateFields := map[string]interface{}{
		"status":    finalStatus,
		"refund_id": refundID,
	}

	var updateRes *gorm.DB
	finalUpdate := func(db *gorm.DB, model interface{}) *gorm.DB {
		query := db.Model(model).Where("id = ?", bookingID)
		if !isAdmin {
			query = query.Where("user_id = ?", authUserID)
		}
		return query.Updates(finalUpdateFields)
	}
	switch category {
	case "events":
		updateRes = finalUpdate(config.DB, &models.Booking{})
	case "play":
		updateRes = finalUpdate(config.DB, &models.PlayBooking{})
	case "dining":
		updateRes = finalUpdate(config.DB, &models.DiningBooking{})
	}

	if updateRes == nil || updateRes.Error != nil || updateRes.RowsAffected == 0 {
		if updateRes == nil {
			fmt.Printf("ERROR: No final booking status update was issued for booking %s\n", bookingIDStr)
		} else {
			fmt.Printf("ERROR: Failed to update final booking status for booking %s: %v (rows=%d)\n", bookingIDStr, updateRes.Error, updateRes.RowsAffected)
		}
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{
			"error": "refund processing finished but the booking status could not be finalized; contact support",
		})
	}

	if refundErr != nil {
		return c.Status(500).JSON(fiber.Map{
			"error": "booking cancelled but refund failed: " + refundErr.Error(),
		})
	}

	if category == "play" || category == "dining" {
		go func() {
			if err := bookingsvc.DeletePlayLocks(bookingID); err != nil {
				fmt.Printf("ERROR: Failed to delete play locks for booking %s: %v\n", bookingIDStr, err)
			} else {
				fmt.Printf("DEBUG: Slot locks deleted for booking %s\n", bookingIDStr)
			}
		}()
	}

	go func() {
		var userEmail, venueName, dateStr, totalStr string
		switch b := bookingFound.(type) {
		case *models.Booking:
			userEmail = b.UserEmail
			venueName = b.EventName
			var event models.Event
			if err := config.DB.Where("id = ?", b.EventID).First(&event).Error; err == nil {
				dateStr = fmt.Sprintf("%s (%s)", event.Date.In(istLoc).Format("2006-01-02"), event.Time)
			} else {
				dateStr = b.BookedAt.In(istLoc).Format("2006-01-02")
			}
			totalStr = fmt.Sprintf("%.2f", b.GrandTotal)
		case *models.PlayBooking:
			userEmail = b.UserEmail
			venueName = b.VenueName
			dateStr = fmt.Sprintf("%s (%s)", b.Date, b.Slot)
			totalStr = fmt.Sprintf("%.2f", b.GrandTotal)
		case *models.DiningBooking:
			userEmail = b.UserEmail
			venueName = b.VenueName
			dateStr = fmt.Sprintf("%s (%s)", b.Date, b.TimeSlot)
			totalStr = fmt.Sprintf("%.2f", b.GrandTotal)
		}
		if userEmail != "" {
			err := config.SendCancellationEmail(userEmail, bookingIDStr, category, venueName, dateStr, totalStr)
			if err != nil {
				fmt.Printf("ERROR: Failed to send cancellation email to %s: %v\n", userEmail, err)
			} else {
				fmt.Printf("DEBUG: Cancellation email sent to %s for booking %s\n", userEmail, bookingIDStr)
			}
		}
	}()

	/*
		if donationAmount > 0 {
			go func() {
				var userID, userName, userEmail, userPhone string
				var orgID, eventID, eventName string
				switch b := bookingFound.(type) {
				case *models.Booking:
					userID = b.UserID
					userName = b.UserName
					userEmail = b.UserEmail
					userPhone = b.UserPhone
					orgID = b.OrganizerID
					eventID = b.EventID
					eventName = b.EventName
				case *models.PlayBooking:
					userID = b.UserID
					userName = b.UserName
					userEmail = b.UserEmail
					userPhone = b.UserPhone
					orgID = b.OrganizerID
					eventID = b.PlayID
					eventName = b.VenueName
				case *models.DiningBooking:
					userID = b.UserID
					userName = b.UserName
					userEmail = b.UserEmail
					userPhone = b.UserPhone
					orgID = b.OrganizerID
					eventID = b.DiningID
					eventName = b.VenueName
				}

				donation := models.Donation{
					ID:             uuid.New().String(),
					UserID:         userID,
					UserName:       userName,
					UserEmail:      userEmail,
					UserPhone:      userPhone,
					BookingID:      bookingIDStr,
					BookingType:    category,
					Type:           category,
					OrgID:          orgID,
					EventID:        eventID,
					EventName:      eventName,
					OriginalAmount: grandTotal,
					DonationAmount: donationAmount,
					RefundAmount:   refundAmount,
					CancelReason:   cancellationReason,
					CreatedAt:      time.Now(),
				}

				err := config.DB.Create(&donation).Error
				if err != nil {
					fmt.Printf("ERROR: Failed to store donation for booking %s: %v\n", bookingIDStr, err)
				} else {
					fmt.Printf("SUCCESS: Donation of ₹%.2f recorded for booking %s by user %s\n", donationAmount, bookingIDStr, userEmail)
				}
			}()
		}
	*/

	if category == "events" {
		if b, ok := bookingFound.(*models.Booking); ok {
			attendessvc.InvalidateOrganizerEventCaches(b.OrganizerID, b.EventID)
		}
	} else if category == "play" {
		if b, ok := bookingFound.(*models.PlayBooking); ok {
			attendessvc.InvalidateOrganizerEventCaches(b.OrganizerID, b.PlayID)
		}
	} else if category == "dining" {
		if b, ok := bookingFound.(*models.DiningBooking); ok {
			attendessvc.InvalidateOrganizerEventCaches(b.OrganizerID, b.DiningID)
		}
	}

	return c.JSON(fiber.Map{
		"message":      "booking cancelled successfully",
		"booking_id":   bookingIDStr,
		"status":       "cancelled",
		"cancelled_at": time.Now(),
	})
}
