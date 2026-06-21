package payouts

import (
	"errors"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"
	"gorm.io/gorm"
)

// GetPayoutBookings fetches the bookings and their payout status
func GetPayoutBookings(organizerID, itemID, category string) (interface{}, error) {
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

	if category == "event" {
		var bookings []models.Booking
		err = config.DB.Where("organizer_id = ? AND event_id = ? AND status IN ('booked', 'checked_in', 'checked_out', 'completed')", organizerID, itemID).Order("booked_at DESC").Find(&bookings).Error
		for i := range bookings {
			bookings[i].UTRNumber = getUTR(bookings[i].SettlementID)
		}
		return bookings, err
	} else if category == "play" {
		var bookings []models.PlayBooking
		err = config.DB.Where("organizer_id = ? AND play_id = ? AND status IN ('booked', 'checked_in', 'checked_out', 'completed')", organizerID, itemID).Order("booked_at DESC").Find(&bookings).Error
		for i := range bookings {
			bookings[i].UTRNumber = getUTR(bookings[i].SettlementID)
		}
		return bookings, err
	} else if category == "dining" {
		var bookings []models.DiningBooking
		err = config.DB.Where("organizer_id = ? AND dining_id = ? AND status IN ('booked', 'checked_in', 'checked_out', 'completed')", organizerID, itemID).Order("booked_at DESC").Find(&bookings).Error
		for i := range bookings {
			bookings[i].UTRNumber = getUTR(bookings[i].SettlementID)
		}
		return bookings, err
	}
	return nil, errors.New("invalid category")
}

// TriggerInstantSettlement marks all 'none' payout bookings as 'pending_approval'
func TriggerInstantSettlement(organizerID, itemID, category string) error {
	now := time.Now()
	updates := map[string]interface{}{
		"payout_status":       "pending_approval",
		"payout_requested_at": now,
	}

	queryCond := "organizer_id = ? AND status IN ('booked', 'checked_in', 'checked_out', 'completed') AND (payout_status = 'none' OR payout_status = '')"

	var tx *gorm.DB
	if category == "event" {
		tx = config.DB.Model(&models.Booking{}).Where(queryCond+" AND event_id = ?", organizerID, itemID).Updates(updates)
	} else if category == "play" {
		tx = config.DB.Model(&models.PlayBooking{}).Where(queryCond+" AND play_id = ?", organizerID, itemID).Updates(updates)
	} else if category == "dining" {
		tx = config.DB.Model(&models.DiningBooking{}).Where(queryCond+" AND dining_id = ?", organizerID, itemID).Updates(updates)
	} else {
		return errors.New("invalid category")
	}

	if tx.Error != nil {
		return tx.Error
	}
	return nil
}
