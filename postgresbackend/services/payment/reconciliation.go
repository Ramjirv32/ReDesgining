package payment

import (
	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
	bookingsvc "ticpin-backend/services/booking"
	couponsvc "ticpin-backend/services/coupon"
	attendessvc "ticpin-backend/services/organizer/attendes"
	"time"

	"github.com/rs/zerolog/log"
	"gorm.io/gorm"
)

// ReconcilePendingBookings checks Razorpay and Cashfree for pending bookings created in the last 2 hours
// and automatically confirms any bookings where money was debited but webhooks dropped.
func ReconcilePendingBookings() {
	if config.DB == nil {
		return
	}

	twoHoursAgo := time.Now().Add(-2 * time.Hour)
	now := time.Now()

	// 1. Reconcile Event Bookings (models.Booking)
	var pendingBookings []models.Booking
	err := config.DB.Where("status = ? AND created_at >= ?", "pending", twoHoursAgo).Find(&pendingBookings).Error
	if err == nil && len(pendingBookings) > 0 {
		for _, b := range pendingBookings {
			searchID := b.PaymentID
			if searchID == "" {
				searchID = b.OrderID
			}
			if searchID == "" {
				continue
			}

			// Check Razorpay / Cashfree status for this order
			capturedPaymentID, checkErr := GetCapturedPaymentForLink(searchID)
			if checkErr == nil && capturedPaymentID != "" {
				log.Info().Msgf("[Auto-Reconciliation] Found captured payment %s for pending booking %s! Confirming booking...", capturedPaymentID, b.BookingID)

				txErr := config.DB.Transaction(func(tx *gorm.DB) error {
					if err := tx.Model(&models.Booking{}).Where("id = ?", b.ID).Updates(map[string]interface{}{
						"status":         "booked",
						"paid_at":        now,
						"payment_id":     capturedPaymentID,
						"payment_status": "booked",
					}).Error; err != nil {
						return err
					}

					// Update reservation status to CONFIRMED
					tx.Model(&models.EventReservation{}).
						Where("event_id = ? AND user_id = ? AND (booking_id IS NULL OR booking_id = '' OR booking_id = ?) AND status IN ?", b.EventID, b.UserID, b.ID, []string{"PENDING", "PENDING_PAYMENT"}).
						Order("created_at desc").Limit(1).
						Updates(map[string]interface{}{"booking_id": b.ID, "status": "CONFIRMED"})

					if b.CouponCode != "" {
						var dbCoupon models.Coupon
						if err := tx.Where("code = ?", b.CouponCode).First(&dbCoupon).Error; err == nil {
							_ = couponsvc.IncrementUsageTx(tx, dbCoupon.ID, dbCoupon.MaxUses, b.UserID, b.UserEmail, b.ID, b.GrandTotal)
						}
					}

					return nil
				})

				if txErr == nil {
					log.Info().Msgf("[Auto-Reconciliation] ✅ Successfully reconciled booking %s (#%s)!", b.ID, b.BookingID)
					cm := cache.NewCacheManager()
					cm.InvalidateEntityType("event")
					attendessvc.InvalidateOrganizerEventCaches(b.OrganizerID, b.EventID)

					// Trigger Confirmation Email
					go func(id string) {
						if err := bookingsvc.SendConfirmationEmail(id, "events"); err != nil {
							log.Error().Err(err).Msgf("[Auto-Reconciliation] Failed to send email for booking %s", id)
						} else {
							log.Info().Msgf("[Auto-Reconciliation] Sent confirmation email for booking %s", id)
						}
					}(b.ID)
				}
			}
		}
	}

	// 2. Reconcile Manual Bookings (models.ManualBooking)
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
	if config.DB == nil || orderID == "" {
		return false, "", ""
	}

	now := time.Now()

	// 1. Check Event Booking
	var b models.Booking
	if err := config.DB.Where("order_id = ? OR payment_id = ? OR booking_id = ?", orderID, orderID, orderID).Order("created_at desc").First(&b).Error; err == nil {
		if b.Status == "booked" || b.Status == "confirmed" {
			return true, b.PaymentID, b.BookingID
		}

		if b.Status == "pending" {
			searchID := b.PaymentID
			if searchID == "" {
				searchID = b.OrderID
			}
			if searchID == "" {
				searchID = orderID
			}

			capturedPaymentID, checkErr := GetCapturedPaymentForLink(searchID)
			if checkErr == nil && capturedPaymentID != "" {
				txErr := config.DB.Transaction(func(tx *gorm.DB) error {
					if err := tx.Model(&models.Booking{}).Where("id = ?", b.ID).Updates(map[string]interface{}{
						"status":         "booked",
						"paid_at":        now,
						"payment_id":     capturedPaymentID,
						"payment_status": "booked",
					}).Error; err != nil {
						return err
					}

					tx.Model(&models.EventReservation{}).
						Where("event_id = ? AND user_id = ? AND (booking_id IS NULL OR booking_id = '' OR booking_id = ?) AND status IN ?", b.EventID, b.UserID, b.ID, []string{"PENDING", "PENDING_PAYMENT"}).
						Order("created_at desc").Limit(1).
						Updates(map[string]interface{}{"booking_id": b.ID, "status": "CONFIRMED"})

					if b.CouponCode != "" {
						var dbCoupon models.Coupon
						if err := tx.Where("code = ?", b.CouponCode).First(&dbCoupon).Error; err == nil {
							_ = couponsvc.IncrementUsageTx(tx, dbCoupon.ID, dbCoupon.MaxUses, b.UserID, b.UserEmail, b.ID, b.GrandTotal)
						}
					}
					return nil
				})

				if txErr == nil {
					cm := cache.NewCacheManager()
					cm.InvalidateEntityType("event")
					attendessvc.InvalidateOrganizerEventCaches(b.OrganizerID, b.EventID)
					go bookingsvc.SendConfirmationEmail(b.ID, "events")
					return true, capturedPaymentID, b.BookingID
				}
			}

			// Check Cashfree
			if ok, _ := VerifyPaymentWithCashfree(searchID); ok {
				txErr := config.DB.Transaction(func(tx *gorm.DB) error {
					if err := tx.Model(&models.Booking{}).Where("id = ?", b.ID).Updates(map[string]interface{}{
						"status":         "booked",
						"paid_at":        now,
						"payment_id":     searchID,
						"payment_status": "booked",
					}).Error; err != nil {
						return err
					}
					tx.Model(&models.EventReservation{}).
						Where("event_id = ? AND user_id = ? AND (booking_id IS NULL OR booking_id = '' OR booking_id = ?) AND status IN ?", b.EventID, b.UserID, b.ID, []string{"PENDING", "PENDING_PAYMENT"}).
						Order("created_at desc").Limit(1).
						Updates(map[string]interface{}{"booking_id": b.ID, "status": "CONFIRMED"})
					return nil
				})
				if txErr == nil {
					cm := cache.NewCacheManager()
					cm.InvalidateEntityType("event")
					attendessvc.InvalidateOrganizerEventCaches(b.OrganizerID, b.EventID)
					go bookingsvc.SendConfirmationEmail(b.ID, "events")
					return true, searchID, b.BookingID
				}
			}
		}
	}

	// 2. Check Play Booking
	var pb models.PlayBooking
	if err := config.DB.Where("order_id = ? OR payment_id = ? OR booking_id = ?", orderID, orderID, orderID).Order("created_at desc").First(&pb).Error; err == nil {
		if pb.Status == "booked" || pb.Status == "confirmed" {
			return true, pb.PaymentID, pb.BookingID
		}
		if pb.Status == "pending" {
			searchID := pb.PaymentID
			if searchID == "" {
				searchID = pb.OrderID
			}
			if searchID == "" {
				searchID = orderID
			}
			capturedPaymentID, checkErr := GetCapturedPaymentForLink(searchID)
			if checkErr == nil && capturedPaymentID != "" {
				config.DB.Model(&models.PlayBooking{}).Where("id = ?", pb.ID).Updates(map[string]interface{}{
					"status":     "booked",
					"payment_id": capturedPaymentID,
				})
				go bookingsvc.SendConfirmationEmail(pb.ID, "turf")
				return true, capturedPaymentID, pb.BookingID
			}
			if ok, _ := VerifyPaymentWithCashfree(searchID); ok {
				config.DB.Model(&models.PlayBooking{}).Where("id = ?", pb.ID).Updates(map[string]interface{}{
					"status": "booked",
				})
				go bookingsvc.SendConfirmationEmail(pb.ID, "turf")
				return true, searchID, pb.BookingID
			}
		}
	}

	// 3. Check Dining Booking
	var db models.DiningBooking
	if err := config.DB.Where("order_id = ? OR payment_id = ? OR booking_id = ?", orderID, orderID, orderID).Order("created_at desc").First(&db).Error; err == nil {
		if db.Status == "booked" || db.Status == "confirmed" {
			return true, db.PaymentID, db.BookingID
		}
		if db.Status == "pending" {
			searchID := db.PaymentID
			if searchID == "" {
				searchID = db.OrderID
			}
			if searchID == "" {
				searchID = orderID
			}
			capturedPaymentID, checkErr := GetCapturedPaymentForLink(searchID)
			if checkErr == nil && capturedPaymentID != "" {
				config.DB.Model(&models.DiningBooking{}).Where("id = ?", db.ID).Updates(map[string]interface{}{
					"status":     "booked",
					"payment_id": capturedPaymentID,
				})
				go bookingsvc.SendConfirmationEmail(db.ID, "dining")
				return true, capturedPaymentID, db.BookingID
			}
		}
	}

	// 4. Fallback check directly with Razorpay / Cashfree if order is in-flight
	if capturedPaymentID, checkErr := GetCapturedPaymentForLink(orderID); checkErr == nil && capturedPaymentID != "" {
		return true, capturedPaymentID, ""
	}
	if ok, _ := VerifyPaymentWithCashfree(orderID); ok {
		return true, orderID, ""
	}

	return false, "", ""
}

