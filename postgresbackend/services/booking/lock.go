package booking

import (
	"context"
	"errors"
	"strings"
	"time"

	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

var (
	ErrSlotAlreadyLocked = errors.New("slot is already locked by another user")
)

func CreateSlotLock(ctx context.Context, req models.LockRequest) (*models.SlotLock, error) {
	if config.DB == nil {
		return nil, errors.New("database unavailable")
	}
	if req.Type != "event" && req.Type != "play" && req.Type != "dining" {
		return nil, errors.New("invalid lock type")
	}
	if req.Type == "play" && req.CourtName == "" {
		return nil, errors.New("court name is required for play slot locks")
	}

	// Enforce limits for THIS user (lock_key) of this type
	var maxLocks int64 = 1
	if req.Type == "play" {
		maxLocks = 2
	} else if req.Type == "event" {
		maxLocks = 10
	} else if req.Type == "dining" {
		maxLocks = 1
	}

	acquired, err := cache.AcquireSlotLock(ctx, req.Type, req.ReferenceID, req.Date, req.Slot, req.CourtName, req.LockKey, maxLocks)
	if err != nil {
		return nil, err
	}
	if !acquired {
		return nil, ErrSlotAlreadyLocked
	}

	now := time.Now()
	lock := &models.SlotLock{
		ID:          uuid.New().String(),
		LockKey:     req.LockKey,
		Type:        req.Type,
		ReferenceID: req.ReferenceID,
		Date:        req.Date,
		Slot:        req.Slot,
		CourtName:   req.CourtName,
		ExpiresAt:   now.Add(cache.SlotLockTTL - time.Second),
		CreatedAt:   now,
	}
	if req.Type == "play" {
		lock.PlayID = req.ReferenceID
	}

	// Redis provides the short-lived owner lock. Persist the same hold so booking
	// transactions can see it while checking availability and converting it.
	// If persistence fails, release Redis so the client can retry cleanly.
	var persistErr error
	if req.Type == "play" {
		persistErr = config.DB.Transaction(func(tx *gorm.DB) error {
			advisoryKey := playSlotAdvisoryKey(req.ReferenceID, req.Date, req.Slot, req.CourtName)
			if err := tx.Exec("SELECT pg_advisory_xact_lock(hashtext(?))", advisoryKey).Error; err != nil {
				return err
			}

			var play models.Play
			if err := tx.Preload("Courts").Preload("PricingPlans").Preload("CustomAvailabilities").Where("id = ?", req.ReferenceID).First(&play).Error; err != nil {
				return err
			}
			validCourt := false
			for _, court := range play.Courts {
				if court.Name == req.CourtName {
					validCourt = true
					break
				}
			}
			if !validCourt {
				return errors.New("court does not exist in this venue")
			}

			open, close := venueHoursForDate(&play, req.Date)
			venueSlots := generateSlots(open, close)
			startMin := slotLabelStartMin(req.Slot)
			startIdx := slotIndex(open, startMin)
			if startMin < 0 || startIdx < 0 || startIdx >= len(venueSlots) {
				return errors.New("slot is outside venue operating hours")
			}
			grid, err := buildOccupiedGrid(tx, ctx, req.ReferenceID, req.Date, open, close, venueSlots, req.LockKey)
			if err != nil {
				return err
			}
			if occupied := grid[req.CourtName]; startIdx < len(occupied) && occupied[startIdx] {
				return ErrSlotAlreadyLocked
			}

			var existing models.SlotLock
			err = tx.Where("play_id = ? AND date = ? AND slot = ? AND court_name = ?", req.ReferenceID, req.Date, req.Slot, req.CourtName).
				First(&existing).Error
			if err == nil {
				if existing.BookingID != "" || (existing.ExpiresAt.After(now) && existing.LockKey != req.LockKey) {
					return ErrSlotAlreadyLocked
				}
				if existing.ExpiresAt.After(now) && existing.LockKey == req.LockKey {
					lock.ID = existing.ID
					return tx.Model(&existing).Updates(map[string]interface{}{"expires_at": lock.ExpiresAt, "lock_key": lock.LockKey}).Error
				}
				if err := tx.Delete(&existing).Error; err != nil {
					return err
				}
			} else if !errors.Is(err, gorm.ErrRecordNotFound) {
				return err
			}
			return tx.Create(lock).Error
		})
	}
	if persistErr != nil {
		_ = cache.ReleaseSlotLock(ctx, req.Type, req.ReferenceID, req.Date, req.Slot, req.CourtName, req.LockKey)
		return nil, persistErr
	}

	return lock, nil
}

func UnlockSlot(ctx context.Context, req models.UnlockRequest) error {
	if config.DB != nil {
		if err := config.DB.Where(
			"lock_key = ? AND type = ? AND reference_id = ? AND date = ? AND slot = ? AND court_name = ? AND (booking_id IS NULL OR booking_id = '')",
			req.LockKey, req.Type, req.ReferenceID, req.Date, req.Slot, req.CourtName,
		).Delete(&models.SlotLock{}).Error; err != nil {
			return err
		}
	}
	return cache.ReleaseSlotLock(ctx, req.Type, req.ReferenceID, req.Date, req.Slot, req.CourtName, req.LockKey)
}

func GetUserActiveLocks(ctx context.Context, lockKey string, lockType string) ([]models.SlotLock, error) {
	if config.DB == nil {
		return nil, errors.New("database unavailable")
	}
	if lockType == "play" {
		var locks []models.SlotLock
		err := config.DB.Where("lock_key = ? AND type = ? AND expires_at > ? AND (booking_id IS NULL OR booking_id = '')", lockKey, lockType, time.Now()).
			Order("created_at ASC").Find(&locks).Error
		return locks, err
	}
	keys, err := cache.GetUserActiveLockKeys(ctx, lockKey, lockType)
	if err != nil {
		return nil, err
	}
	locks := make([]models.SlotLock, 0, len(keys))
	for _, key := range keys {
		parts := strings.SplitN(key, ":", 7)
		if len(parts) < 6 || parts[0] != "tt" || parts[1] != "slot_lock" || parts[2] != lockType {
			continue
		}
		lock := models.SlotLock{
			ID:          uuid.New().String(),
			LockKey:     lockKey,
			Type:        lockType,
			ReferenceID: parts[3],
			Date:        parts[4],
			Slot:        parts[5],
			ExpiresAt:   time.Now().Add(cache.SlotLockTTL),
			CreatedAt:   time.Now(),
		}
		if len(parts) == 7 {
			lock.CourtName = parts[6]
		}
		locks = append(locks, lock)
	}
	return locks, nil
}

func UnlockAllSlots(ctx context.Context, lockKey string, lockType string) error {
	if config.DB != nil {
		if err := config.DB.Where("lock_key = ? AND type = ? AND (booking_id IS NULL OR booking_id = '')", lockKey, lockType).Delete(&models.SlotLock{}).Error; err != nil {
			return err
		}
	}
	return cache.ReleaseAllUserSlotLocks(ctx, lockKey, lockType)
}

// HasConvertiblePlayLocks reports whether lockKey still owns live play slot
// locks that a booking for this date/slot/court could redeem. Only unlinked,
// unexpired holds count: those are the rows the availability grid treats as
// occupied and that CreatePlayTx converts into the booking.
func HasConvertiblePlayLocks(lockKey, playID, date, slot string, courtNames []string) (bool, error) {
	if lockKey == "" || playID == "" || date == "" || slot == "" {
		return false, nil
	}
	if config.DB == nil {
		return false, errors.New("database unavailable")
	}

	query := config.DB.Model(&models.SlotLock{}).Where(
		"lock_key = ? AND type = ? AND play_id = ? AND date = ? AND slot = ? AND (booking_id IS NULL OR booking_id = '') AND expires_at > ?",
		lockKey, "play", playID, date, slot, time.Now(),
	)
	if len(courtNames) > 0 {
		query = query.Where("court_name = '' OR court_name IN ?", courtNames)
	}

	var count int64
	if err := query.Limit(1).Count(&count).Error; err != nil {
		return false, err
	}
	return count > 0, nil
}

// CleanupExpiredSlotLocks deletes slot_locks rows that can never be converted
// into a booking: unlinked holds whose expiry has already passed, plus unlinked
// rows older than 24h regardless of expires_at (safety net for skewed clocks).
// Linked rows (booking_id set) are left untouched so booking history keeps its
// lock trail.
func CleanupExpiredSlotLocks(ctx context.Context) (int64, error) {
	if config.DB == nil {
		return 0, errors.New("database unavailable")
	}

	now := time.Now()
	res := config.DB.WithContext(ctx).Where(
		"(booking_id IS NULL OR booking_id = '') AND (expires_at < ? OR created_at < ?)",
		now, now.Add(-24*time.Hour),
	).Delete(&models.SlotLock{})
	if res.Error != nil {
		return 0, res.Error
	}
	return res.RowsAffected, nil
}
