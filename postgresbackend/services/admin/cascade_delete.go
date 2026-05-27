package admin

import (
	"fmt"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"

	"github.com/google/uuid"
	"github.com/rs/zerolog/log"
	"gorm.io/gorm"
)

// CascadeDeleteOrganizer safely deletes an organizer and all related records
func CascadeDeleteOrganizer(orgID string) error {
	return config.DB.Transaction(func(tx *gorm.DB) error {
		var organizer models.Organizer
		if err := tx.Where("id = ?", orgID).First(&organizer).Error; err != nil {
			if err == gorm.ErrRecordNotFound {
				return nil
			}
			return err
		}

		deletionLog := map[string]interface{}{
			"organizer_id":      orgID,
			"organizer_name":    organizer.Name,
			"deletion_timestamp": time.Now(),
		}

		// 1. Get all events created by this organizer
		var eventIDs []string
		tx.Model(&models.Event{}).Where("organizer_id = ?", orgID).Pluck("id", &eventIDs)

		// For each event, delete associated bookings
		if len(eventIDs) > 0 {
			res := tx.Where("event_id IN ?", eventIDs).Delete(&models.Booking{})
			if res.Error != nil {
				log.Warn().Err(res.Error).Msg("Failed to delete event bookings")
			} else {
				deletionLog["event_bookings_deleted"] = res.RowsAffected
			}
		}

		// 2. Get all plays created by this organizer
		var playIDs []string
		tx.Model(&models.Play{}).Where("organizer_id = ?", orgID).Pluck("id", &playIDs)

		// For each play, delete associated bookings
		if len(playIDs) > 0 {
			res := tx.Where("play_id IN ?", playIDs).Delete(&models.PlayBooking{})
			if res.Error != nil {
				log.Warn().Err(res.Error).Msg("Failed to delete play bookings")
			} else {
				deletionLog["play_bookings_deleted"] = res.RowsAffected
			}
		}

		// 3. Get all dining venues created by this organizer
		var diningIDs []string
		tx.Model(&models.Dining{}).Where("organizer_id = ?", orgID).Pluck("id", &diningIDs)

		// For each dining venue, delete associated bookings
		if len(diningIDs) > 0 {
			res := tx.Where("dining_id IN ?", diningIDs).Delete(&models.DiningBooking{})
			if res.Error != nil {
				log.Warn().Err(res.Error).Msg("Failed to delete dining bookings")
			} else {
				deletionLog["dining_bookings_deleted"] = res.RowsAffected
			}
		}

		// 4. Delete all events
		if len(eventIDs) > 0 {
			res := tx.Where("id IN ?", eventIDs).Delete(&models.Event{})
			if res.Error != nil {
				log.Warn().Err(res.Error).Msg("Failed to delete events")
			} else {
				deletionLog["events_deleted"] = res.RowsAffected
			}
		}

		// 5. Delete all plays
		if len(playIDs) > 0 {
			res := tx.Where("id IN ?", playIDs).Delete(&models.Play{})
			if res.Error != nil {
				log.Warn().Err(res.Error).Msg("Failed to delete plays")
			} else {
				deletionLog["plays_deleted"] = res.RowsAffected
			}
		}

		// 6. Delete all dining venues
		if len(diningIDs) > 0 {
			res := tx.Where("id IN ?", diningIDs).Delete(&models.Dining{})
			if res.Error != nil {
				log.Warn().Err(res.Error).Msg("Failed to delete dining venues")
			} else {
				deletionLog["dining_deleted"] = res.RowsAffected
			}
		}

		// 7. Delete slot locks
		var locksDeleted int64
		if len(eventIDs) > 0 {
			res := tx.Where("reference_id IN ? AND type = ?", eventIDs, "event").Delete(&models.SlotLock{})
			if res.Error == nil {
				locksDeleted += res.RowsAffected
			}
		}
		if len(playIDs) > 0 {
			res := tx.Where("play_id IN ? AND type = ?", playIDs, "play").Delete(&models.SlotLock{})
			if res.Error == nil {
				locksDeleted += res.RowsAffected
			}
		}
		if len(diningIDs) > 0 {
			res := tx.Where("reference_id IN ? AND type = ?", diningIDs, "dining").Delete(&models.SlotLock{})
			if res.Error == nil {
				locksDeleted += res.RowsAffected
			}
		}
		deletionLog["slot_locks_deleted"] = locksDeleted

		// 8. Delete organizer profile
		resProfile := tx.Where("organizer_id = ?", orgID).Delete(&models.OrganizerProfile{})
		if resProfile.Error != nil {
			log.Warn().Err(resProfile.Error).Msg("Failed to delete organizer profile")
		} else {
			deletionLog["profiles_deleted"] = resProfile.RowsAffected
		}

		// 9. Delete organizer setups
		resSetups := tx.Where("organizer_id = ?", orgID).Delete(&models.OrganizerSetup{})
		if resSetups.Error != nil {
			log.Warn().Err(resSetups.Error).Msg("Failed to delete organizer setups")
		} else {
			deletionLog["organizer_setups_deleted"] = resSetups.RowsAffected
		}

		// 10. Delete organizer (must be last)
		resOrg := tx.Where("id = ?", orgID).Delete(&models.Organizer{})
		if resOrg.Error != nil {
			return fmt.Errorf("failed to delete organizer: %v", resOrg.Error)
		}
		deletionLog["organizer_deleted"] = resOrg.RowsAffected

		// 11. Log deletion to audit trail
		audit := models.AuditLog{
			ID:        uuid.New().String(),
			Timestamp: time.Now(),
			EventType: "organizer_deletion",
			Email:     organizer.Email,
			Details:   deletionLog,
		}
		tx.Create(&audit)

		log.Info().
			Str("organizer_id", orgID).
			Interface("deletion_summary", deletionLog).
			Msg("Organizer cascade deletion completed")

		return nil
	})
}

// CascadeDeleteUser safely soft-deletes a user and orphans their bookings
func CascadeDeleteUser(userID string) error {
	return config.DB.Transaction(func(tx *gorm.DB) error {
		var profile models.Profile
		err := tx.Where("id = ? OR user_id = ?", userID, userID).First(&profile).Error
		if err != nil {
			return fmt.Errorf("user profile not found")
		}

		now := time.Now()
		err = tx.Model(&profile).Updates(map[string]interface{}{
			"deleted":       true,
			"deleted_at":    &now,
			"active_pass":   nil,
			"profile_photo": "",
		}).Error
		if err != nil {
			return fmt.Errorf("failed to soft-delete user: %v", err)
		}

		// Log to deletion audit trail
		audit := models.AuditLog{
			ID:        uuid.New().String(),
			Timestamp: time.Now(),
			EventType: "user_deletion",
			UserID:    profile.UserID,
			Email:     profile.Email,
			Details: map[string]interface{}{
				"type":               "user_deletion",
				"user_id":            profile.UserID,
				"deletion_time":      time.Now(),
				"bookings_preserved": true,
			},
		}
		tx.Create(&audit)

		log.Info().
			Str("user_id", profile.UserID).
			Msg("User soft-deleted - bookings preserved")

		return nil
	})
}
