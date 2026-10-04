package payouts

import (
	"errors"
	"gorm.io/gorm"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"ticpin-backend/services/bookingstatus"
	"time"
)

// GetPayoutBookings fetches the bookings and their payout status with pagination support
func GetPayoutBookings(organizerID, itemID, category string, limit, offset int) (interface{}, error) {
	var err error
	utrMap := make(map[string]string)

	getUTR := func(settlementID string) string {
		if settlementID == "" {
			return ""
		}
		if utr, ok := utrMap[settlementID]; ok {
			return utr
		}
		var s models.PayoutSettlement
		if err := config.DB.Where("settlement_id = ?", settlementID).First(&s).Error; err == nil {
			utrMap[settlementID] = s.UTRNumber
			return s.UTRNumber
		}
		utrMap[settlementID] = ""
		return ""
	}

	cat := category
	if cat == "events" {
		cat = "event"
	} else if cat == "plays" {
		cat = "play"
	} else if cat == "dinings" {
		cat = "dining"
	}

	if cat == "event" {
		var bookings []models.Booking
		query := config.DB.Where("organizer_id = ? AND status IN ?", organizerID, bookingstatus.PayoutEligibleStatuses())
		if itemID != "" {
			query = query.Where("event_id = ?", itemID)
		}
		if limit > 0 {
			query = query.Limit(limit).Offset(offset)
		}
		err = query.Order("created_at DESC").Find(&bookings).Error
		for i := range bookings {
			bookings[i].UTRNumber = getUTR(bookings[i].SettlementID)
			if bookings[i].NetPayout == 0 {
				if bookings[i].OrderAmount > 0 {
					bookings[i].NetPayout = bookings[i].OrderAmount
				} else if bookings[i].GrandTotal > 0 {
					bookings[i].NetPayout = bookings[i].GrandTotal / 1.06
				}
			}
		}
		return bookings, err
	} else if cat == "play" {
		var bookings []models.PlayBooking
		query := config.DB.Where("organizer_id = ? AND status IN ?", organizerID, bookingstatus.PayoutEligibleStatuses())
		if itemID != "" {
			query = query.Where("play_id = ?", itemID)
		}
		if limit > 0 {
			query = query.Limit(limit).Offset(offset)
		}
		err = query.Order("booked_at DESC").Find(&bookings).Error
		for i := range bookings {
			bookings[i].UTRNumber = getUTR(bookings[i].SettlementID)
			if bookings[i].NetPayout == 0 {
				if bookings[i].OrderAmount > 0 {
					bookings[i].NetPayout = bookings[i].OrderAmount
				} else if bookings[i].GrandTotal > 0 {
					bookings[i].NetPayout = bookings[i].GrandTotal / 1.06
				}
			}
		}
		return bookings, err
	} else if cat == "dining" {
		var bookings []models.DiningBooking
		query := config.DB.Where("organizer_id = ? AND status IN ?", organizerID, bookingstatus.PayoutEligibleStatuses())
		if itemID != "" {
			query = query.Where("dining_id = ?", itemID)
		}
		if limit > 0 {
			query = query.Limit(limit).Offset(offset)
		}
		err = query.Order("booked_at DESC").Find(&bookings).Error
		for i := range bookings {
			bookings[i].UTRNumber = getUTR(bookings[i].SettlementID)
			if bookings[i].NetPayout == 0 {
				if bookings[i].OrderAmount > 0 {
					bookings[i].NetPayout = bookings[i].OrderAmount
				} else if bookings[i].GrandTotal > 0 {
					bookings[i].NetPayout = bookings[i].GrandTotal / 1.06
				}
			}
		}
		return bookings, err
	}
	return nil, errors.New("invalid category")
}

// TriggerInstantSettlement marks 'none' payout bookings as 'pending_approval'
func TriggerInstantSettlement(organizerID, itemID, category string, bookingIDs []string) error {
	now := time.Now()
	updates := map[string]interface{}{
		"payout_status":       "pending_approval",
		"payout_requested_at": now,
	}

	cat := category
	if cat == "events" {
		cat = "event"
	} else if cat == "plays" {
		cat = "play"
	} else if cat == "dinings" {
		cat = "dining"
	}

	var tx *gorm.DB
	if cat == "event" {
		q := config.DB.Model(&models.Booking{}).Where("organizer_id = ? AND status IN ? AND (payout_status = 'none' OR payout_status = '' OR payout_status IS NULL)", organizerID, bookingstatus.PayoutEligibleStatuses())
		if itemID != "" {
			q = q.Where("event_id = ?", itemID)
		}
		if len(bookingIDs) > 0 {
			q = q.Where("id IN ?", bookingIDs)
		}
		tx = q.Updates(updates)
	} else if cat == "play" {
		q := config.DB.Model(&models.PlayBooking{}).Where("organizer_id = ? AND status IN ? AND (payout_status = 'none' OR payout_status = '' OR payout_status IS NULL)", organizerID, bookingstatus.PayoutEligibleStatuses())
		if itemID != "" {
			q = q.Where("play_id = ?", itemID)
		}
		if len(bookingIDs) > 0 {
			q = q.Where("id IN ?", bookingIDs)
		}
		tx = q.Updates(updates)
	} else if cat == "dining" {
		q := config.DB.Model(&models.DiningBooking{}).Where("organizer_id = ? AND status IN ? AND (payout_status = 'none' OR payout_status = '' OR payout_status IS NULL)", organizerID, bookingstatus.PayoutEligibleStatuses())
		if itemID != "" {
			q = q.Where("dining_id = ?", itemID)
		}
		if len(bookingIDs) > 0 {
			q = q.Where("id IN ?", bookingIDs)
		}
		tx = q.Updates(updates)
	} else {
		return errors.New("invalid category")
	}

	if tx.Error != nil {
		return tx.Error
	}
	return nil
}
