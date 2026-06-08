package booking

import (
	"context"
	"errors"
	"fmt"
	"time"

	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

var (
	ErrSlotAlreadyLocked = errors.New("slot is already locked by another user")
)

func CreateSlotLock(ctx context.Context, req models.LockRequest) (*models.SlotLock, error) {
	var lock models.SlotLock
	txErr := config.DB.Transaction(func(tx *gorm.DB) error {
		// 1. Acquire exclusive advisory lock for this slot
		lockKeyStr := fmt.Sprintf("slot_lock:%s:%s:%s:%s:%s", req.Type, req.ReferenceID, req.CourtName, req.Date, req.Slot)
		if err := tx.Exec("SELECT pg_advisory_xact_lock(hashtext(?))", lockKeyStr).Error; err != nil {
			return err
		}

		// 2. Check if this exact slot is already locked by SOMEONE ELSE
		query := tx.Model(&models.SlotLock{}).Where(
			"type = ? AND reference_id = ? AND date = ? AND slot = ? AND lock_key != ? AND (booking_id IS NULL OR booking_id = '') AND expires_at > ?",
			req.Type, req.ReferenceID, req.Date, req.Slot, req.LockKey, time.Now(),
		)
		if req.Type == "play" {
			query = query.Where("play_id = ?", req.ReferenceID)
			if req.CourtName != "" {
				query = query.Where("court_name = ?", req.CourtName)
			}
		}

		var conflictCount int64
		if err := query.Count(&conflictCount).Error; err != nil {
			return err
		}
		if conflictCount > 0 {
			return ErrSlotAlreadyLocked
		}

		// 3. Enforce limits for THIS user (lock_key)
		var maxLocks int64 = 1
		if req.Type == "play" {
			maxLocks = 2
		} else if req.Type == "event" {
			maxLocks = 10
		} else if req.Type == "dining" {
			maxLocks = 1
		}

		var activeLocks []models.SlotLock
		err := tx.Where(
			"lock_key = ? AND type = ? AND (booking_id IS NULL OR booking_id = '') AND expires_at > ?",
			req.LockKey, req.Type, time.Now(),
		).Order("created_at ASC").Find(&activeLocks).Error

		if err == nil && int64(len(activeLocks)) >= maxLocks {
			numToDelete := len(activeLocks) - int(maxLocks) + 1
			for i := 0; i < numToDelete; i++ {
				tx.Where("id = ?", activeLocks[i].ID).Delete(&models.SlotLock{})
			}
		}

		// 4. Insert or Update the current slot lock
		sameSlotQuery := tx.Where(
			"lock_key = ? AND type = ? AND reference_id = ? AND date = ? AND slot = ?",
			req.LockKey, req.Type, req.ReferenceID, req.Date, req.Slot,
		)
		if req.Type == "play" {
			sameSlotQuery = sameSlotQuery.Where("play_id = ?", req.ReferenceID)
			if req.CourtName != "" {
				sameSlotQuery = sameSlotQuery.Where("court_name = ?", req.CourtName)
			}
		}

		var existingLock models.SlotLock
		err = sameSlotQuery.First(&existingLock).Error
		now := time.Now()
		expiresAt := now.Add(10 * time.Minute)

		if err == nil {
			existingLock.ExpiresAt = expiresAt
			existingLock.CreatedAt = now
			if err := tx.Save(&existingLock).Error; err != nil {
				return err
			}
			lock = existingLock
			return nil
		}

		newLock := models.SlotLock{
			ID:          uuid.New().String(),
			LockKey:     req.LockKey,
			Type:        req.Type,
			ReferenceID: req.ReferenceID,
			Date:        req.Date,
			Slot:        req.Slot,
			ExpiresAt:   expiresAt,
			CreatedAt:   now,
		}
		if req.Type == "play" {
			newLock.PlayID = req.ReferenceID
			newLock.CourtName = req.CourtName
		}

		if err := tx.Create(&newLock).Error; err != nil {
			return err
		}
		lock = newLock
		return nil
	})

	if txErr != nil {
		return nil, txErr
	}
	return &lock, nil
}

func UnlockSlot(ctx context.Context, req models.UnlockRequest) error {
	query := config.DB.Where(
		"lock_key = ? AND type = ? AND reference_id = ? AND date = ? AND slot = ? AND (booking_id IS NULL OR booking_id = '')",
		req.LockKey, req.Type, req.ReferenceID, req.Date, req.Slot,
	)
	if req.Type == "play" {
		query = query.Where("play_id = ?", req.ReferenceID)
		if req.CourtName != "" {
			query = query.Where("court_name = ?", req.CourtName)
		}
	}

	return query.Delete(&models.SlotLock{}).Error
}

func GetUserActiveLocks(ctx context.Context, lockKey string, lockType string) ([]models.SlotLock, error) {
	var locks []models.SlotLock
	err := config.DB.Where(
		"lock_key = ? AND type = ? AND (booking_id IS NULL OR booking_id = '') AND expires_at > ?",
		lockKey, lockType, time.Now(),
	).Find(&locks).Error
	return locks, err
}

func UnlockAllSlots(ctx context.Context, lockKey string, lockType string) error {
	return config.DB.Where(
		"lock_key = ? AND type = ? AND (booking_id IS NULL OR booking_id = '')",
		lockKey, lockType,
	).Delete(&models.SlotLock{}).Error
}
