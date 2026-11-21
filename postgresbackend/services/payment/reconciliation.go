package payment

import (
	"errors"
	"math"
	"strings"
	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	bookingsvc "ticpin-backend/services/booking"
	couponsvc "ticpin-backend/services/coupon"
	attendessvc "ticpin-backend/services/organizer/attendes"
	"time"

	"github.com/rs/zerolog/log"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// ReconcilePendingBookings checks Razorpay and Cashfree for pending bookings created in the last 2 hours
// and automatically confirms any bookings where money was debited but webhooks dropped.
func ReconcilePendingBookings() {
	if config.DB == nil {
		return
	}

	twoHoursAgo := time.Now().Add(-2 * time.Hour)
	// 1. Reconcile Event Bookings (models.Booking)
	var pendingBookings []models.Booking
	err := config.DB.Where("status = ? AND created_at >= ?", "pending", twoHoursAgo).Find(&pendingBookings).Error
	if err == nil && len(pendingBookings) > 0 {
		for _, b := range pendingBookings {
			orderID := b.OrderID
			if orderID == "" {
				orderID = b.PaymentID
			}
			if orderID == "" {
				continue
			}
			if paid, _, _ := ReconcileOrderByIDForUser(orderID, b.UserID); paid {
				log.Info().Msgf("[Auto-Reconciliation] Successfully confirmed event booking %s (#%s).", b.ID, b.BookingID)
			}
		}
	}

	// 2. Reconcile Play Bookings (models.PlayBooking)
	var pendingPlays []models.PlayBooking
	err = config.DB.Where("status = ? AND created_at >= ?", "pending", twoHoursAgo).Find(&pendingPlays).Error
	if err == nil && len(pendingPlays) > 0 {
		for _, pb := range pendingPlays {
			orderID := pb.OrderID
			if orderID == "" {
				orderID = pb.PaymentID
			}
			if orderID == "" {
				continue
			}
			if paid, _, _ := ReconcileOrderByIDForUser(orderID, pb.UserID); paid {
				log.Info().Msgf("[Auto-Reconciliation] Successfully confirmed play booking %s (#%s).", pb.ID, pb.BookingID)
			}
		}
	}

	// 3. Reconcile Dining Bookings (models.DiningBooking)
	var pendingDinings []models.DiningBooking
	err = config.DB.Where("status = ? AND created_at >= ?", "pending", twoHoursAgo).Find(&pendingDinings).Error
	if err == nil && len(pendingDinings) > 0 {
		for _, db := range pendingDinings {
			orderID := db.OrderID
			if orderID == "" {
				orderID = db.PaymentID
			}
			if orderID == "" {
				continue
			}
			if paid, _, _ := ReconcileOrderByIDForUser(orderID, db.UserID); paid {
				log.Info().Msgf("[Auto-Reconciliation] Successfully confirmed dining booking %s (#%s).", db.ID, db.BookingID)
			}
		}
	}

	// 4. Reconcile Manual Bookings (models.ManualBooking)
	var pendingManuals []models.ManualBooking
	err = config.DB.Where("status = ? AND created_at >= ?", "pending", twoHoursAgo).Find(&pendingManuals).Error
	if err == nil && len(pendingManuals) > 0 {
		for _, mb := range pendingManuals {
			searchID := mb.PaymentLinkID
			if searchID == "" {
				searchID = mb.QRCodeID
			}
			if searchID == "" {
				continue
			}

			capturedPaymentID, checkErr := GetCapturedPaymentForLink(searchID)
			if checkErr == nil && capturedPaymentID != "" {
				log.Info().Msgf("[Auto-Reconciliation] Found captured payment %s for pending manual booking %s! Confirming...", capturedPaymentID, mb.BookingID)

				txErr := config.DB.Transaction(func(tx *gorm.DB) error {
					if err := tx.Model(&models.Booking{}).Where("booking_id = ?", mb.BookingID).Updates(map[string]interface{}{
						"status":         "booked",
						"payment_id":     capturedPaymentID,
						"payment_status": "captured",
					}).Error; err != nil {
						return err
					}
					return tx.Model(&mb).Updates(map[string]interface{}{
						"status":     "booked",
						"payment_id": capturedPaymentID,
					}).Error
				})

				if txErr == nil {
					log.Info().Msgf("[Auto-Reconciliation] ✅ Successfully reconciled manual booking %s (#%s)!", mb.ID, mb.BookingID)

					go func(eventID string) {
						var ev models.Event
						if err := config.DB.Where("id = ?", eventID).First(&ev).Error; err == nil && ev.OrganizerID != "" {
							attendessvc.InvalidateOrganizerEventCaches(ev.OrganizerID, eventID)
						}
					}(mb.EventID)

					go func(bookingID string) {
						if err := bookingsvc.SendConfirmationEmail(bookingID, "events"); err != nil {
							log.Error().Err(err).Msgf("[Auto-Reconciliation] Failed to send manual booking confirmation (Email & WhatsApp) for %s", bookingID)
						} else {
							log.Info().Msgf("[Auto-Reconciliation] ✅ Sent manual booking confirmation (Email & WhatsApp) for %s", bookingID)
						}
					}(mb.BookingID)
				}
			}
		}
	}
}

// ReconcileOrderByID checks and reconciles a single order on-demand when requested by frontend polling or mobile return redirect.
func ReconcileOrderByID(orderID string) (bool, string, string) {
	orderID = strings.TrimSpace(orderID)
	if config.DB == nil || orderID == "" {
		return false, "", ""
	}
	identifierQuery := "(order_id = ? OR payment_id = ? OR booking_id = ?)"
	var eventBooking models.Booking
	err := config.DB.Where(identifierQuery, orderID, orderID, orderID).First(&eventBooking).Error
	if err == nil {
		return ReconcileOrderByIDForUser(orderID, eventBooking.UserID)
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		return false, "", ""
	}
	var playBooking models.PlayBooking
	err = config.DB.Where(identifierQuery, orderID, orderID, orderID).First(&playBooking).Error
	if err == nil {
		return ReconcileOrderByIDForUser(orderID, playBooking.UserID)
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		return false, "", ""
	}
	var diningBooking models.DiningBooking
	err = config.DB.Where(identifierQuery, orderID, orderID, orderID).First(&diningBooking).Error
	if err == nil {
		return ReconcileOrderByIDForUser(orderID, diningBooking.UserID)
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		return false, "", ""
	}

	// Web checkout can poll before its booking row is staged. In that case only
	// report the provider payment; never create or confirm a booking here.
	if paymentID, checkErr := GetCapturedPaymentForLink(orderID); checkErr == nil && paymentID != "" {
		return true, paymentID, ""
	}
	if paid, _ := VerifyPaymentWithCashfree(orderID); paid {
		return true, orderID, ""
	}
	return false, "", ""
}

// ReconcileOrderByIDForUser is the mobile-app reconciliation path. It only
// reads and confirms a booking owned by userID, verifies the exact provider
// order and amount, and applies the normal reservation/slot confirmation rules.
func ReconcileOrderByIDForUser(orderID, userID string) (bool, string, string) {
	orderID = strings.TrimSpace(orderID)
	userID = strings.TrimSpace(userID)
	if config.DB == nil || orderID == "" || userID == "" {
		return false, "", ""
	}
	identifierQuery := "(order_id = ? OR payment_id = ? OR booking_id = ?)"

	var eventBooking models.Booking
	err := config.DB.Where(identifierQuery, orderID, orderID, orderID).
		Where("user_id = ?", userID).First(&eventBooking).Error
	if err == nil {
		if eventBooking.Status == "booked" || eventBooking.Status == "confirmed" {
			return true, eventBooking.PaymentID, eventBooking.BookingID
		}
		if eventBooking.Status != "pending" {
			return false, "", ""
		}
		paymentID, verified := verifyPendingOrderForReconciliation(eventBooking.PaymentGateway, eventBooking.OrderID, eventBooking.PaymentID, eventBooking.GrandTotal)
		if !verified {
			return false, "", ""
		}
		now := time.Now()
		err = config.DB.Transaction(func(tx *gorm.DB) error {
			if err := tx.Exec("SELECT pg_advisory_xact_lock(hashtext(?))", "event_booking:"+eventBooking.EventID).Error; err != nil {
				return err
			}
			var locked models.Booking
			if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ? AND user_id = ? AND event_id = ? AND status = 'pending'", eventBooking.ID, userID, eventBooking.EventID).First(&locked).Error; err != nil {
				return err
			}
			var reservation models.EventReservation
			resErr := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where(
				"booking_id = ? AND event_id = ? AND user_id = ? AND status IN ('PENDING', 'PENDING_PAYMENT')",
				locked.ID, locked.EventID, userID,
			).First(&reservation).Error
			if resErr != nil {
				resErr = tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where(
					"booking_id = ? AND event_id = ? AND user_id = ? AND ((status = 'PENDING' AND expires_at > ?) OR (status = 'PENDING_PAYMENT' AND payment_expires_at > ?))",
					locked.ID, locked.EventID, userID, now, now,
				).First(&reservation).Error
			}
			updated := tx.Model(&models.Booking{}).Where("id = ? AND user_id = ? AND event_id = ? AND status = 'pending'", locked.ID, userID, locked.EventID).
				Updates(map[string]interface{}{"status": "booked", "payment_id": paymentID, "paid_at": now, "payment_status": "booked"})
			if updated.Error != nil {
				return updated.Error
			}
			if updated.RowsAffected == 0 {
				return gorm.ErrRecordNotFound
			}
			if resErr == nil {
				reservationUpdate := tx.Model(&reservation).Updates(map[string]interface{}{"booking_id": locked.ID, "status": "CONFIRMED"})
				if reservationUpdate.Error != nil {
					return reservationUpdate.Error
				}
			}
			if locked.CouponCode != "" {
				var coupon models.Coupon
				if err := tx.Where("code = ?", locked.CouponCode).First(&coupon).Error; err == nil {
					if err := couponsvc.IncrementUsageTx(tx, coupon.ID, coupon.MaxUses, userID, locked.UserEmail, locked.ID, locked.GrandTotal); err != nil {
						return err
					}
				}
			}
			return nil
		})
		if err != nil {
			return false, "", ""
		}
		cm := cache.NewCacheManager()
		cm.InvalidateEntityType("event")
		attendessvc.InvalidateOrganizerEventCaches(eventBooking.OrganizerID, eventBooking.EventID)
		go bookingsvc.SendConfirmationEmail(eventBooking.ID, "events")
		return true, paymentID, eventBooking.BookingID
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		return false, "", ""
	}

	var playBooking models.PlayBooking
	err = config.DB.Where(identifierQuery, orderID, orderID, orderID).Where("user_id = ?", userID).First(&playBooking).Error
	if err == nil {
		if playBooking.Status == "booked" || playBooking.Status == "confirmed" {
			return true, playBooking.PaymentID, playBooking.BookingID
		}
		if playBooking.Status != "pending" {
			return false, "", ""
		}
		paymentID, verified := verifyPendingOrderForReconciliation(playBooking.PaymentGateway, playBooking.OrderID, playBooking.PaymentID, playBooking.GrandTotal)
		if !verified {
			return false, "", ""
		}
		err = config.DB.Transaction(func(tx *gorm.DB) error {
			_, err := bookingsvc.ConfirmPlayBookingTx(tx, playBooking.ID, userID, playBooking.PlayID, paymentID, playBooking.PaymentGateway, false)
			return err
		})
		if err != nil {
			return false, "", ""
		}
		go bookingsvc.SendConfirmationEmail(playBooking.ID, "play")
		return true, paymentID, playBooking.BookingID
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		return false, "", ""
	}

	var diningBooking models.DiningBooking
	err = config.DB.Where(identifierQuery, orderID, orderID, orderID).Where("user_id = ?", userID).First(&diningBooking).Error
	if err == nil {
		if diningBooking.Status == "booked" || diningBooking.Status == "confirmed" {
			return true, diningBooking.PaymentID, diningBooking.BookingID
		}
		if diningBooking.Status != "pending" {
			return false, "", ""
		}
		paymentID, verified := verifyPendingOrderForReconciliation(diningBooking.PaymentGateway, diningBooking.OrderID, diningBooking.PaymentID, diningBooking.GrandTotal)
		if !verified {
			return false, "", ""
		}
		err = config.DB.Transaction(func(tx *gorm.DB) error {
			var locked models.DiningBooking
			if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ? AND user_id = ? AND status = 'pending'", diningBooking.ID, userID).First(&locked).Error; err != nil {
				return err
			}
			result := tx.Model(&models.DiningBooking{}).Where("id = ? AND user_id = ? AND status = 'pending'", locked.ID, userID).
				Updates(map[string]interface{}{"status": "booked", "payment_id": paymentID, "payment_gateway": diningBooking.PaymentGateway})
			if result.Error != nil {
				return result.Error
			}
			if result.RowsAffected == 0 {
				return gorm.ErrRecordNotFound
			}
			return nil
		})
		if err != nil {
			return false, "", ""
		}
		go bookingsvc.SendConfirmationEmail(diningBooking.ID, "dining")
		return true, paymentID, diningBooking.BookingID
	}
	return false, "", ""
}

func verifyPendingOrderForReconciliation(gateway, orderID, existingPaymentID string, amount float64) (string, bool) {
	gateway = strings.ToLower(strings.TrimSpace(gateway))
	orderID = strings.TrimSpace(orderID)
	existingPaymentID = strings.TrimSpace(existingPaymentID)
	if amount <= 0 {
		return "", false
	}
	if gateway == "razorpay" {
		if orderID == "" && strings.HasPrefix(existingPaymentID, "order_") {
			orderID, existingPaymentID = existingPaymentID, ""
		}
		paymentID := existingPaymentID
		if paymentID == "" || strings.HasPrefix(paymentID, "order_") {
			capturedPaymentID, err := GetCapturedPaymentForLink(orderID)
			if err != nil || capturedPaymentID == "" {
				return "", false
			}
			paymentID = capturedPaymentID
		}
		verified, err := VerifyRazorpayPaymentForOrder(paymentID, orderID, int64(math.Round(amount*100)))
		return paymentID, err == nil && verified
	}
	if gateway == "cashfree" {
		if orderID == "" {
			orderID = existingPaymentID
		}
		paid, err := VerifyPaymentWithCashfree(orderID)
		if err != nil || !paid {
			return "", false
		}
		amountMatches, err := VerifyCashfreePaymentAmount(orderID, amount)
		if err != nil || !amountMatches {
			return "", false
		}
		if existingPaymentID == "" {
			existingPaymentID = orderID
		}
		return existingPaymentID, true
	}
	return "", false
}
