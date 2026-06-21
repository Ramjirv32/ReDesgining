package booking

import (
	"context"
	"errors"
	"strings"
	"time"

	"ticpin-backend/cache"
	"ticpin-backend/models"

	"github.com/google/uuid"
)

var (
	ErrSlotAlreadyLocked = errors.New("slot is already locked by another user")
)

func CreateSlotLock(ctx context.Context, req models.LockRequest) (*models.SlotLock, error) {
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
		ExpiresAt:   now.Add(cache.SlotLockTTL),
		CreatedAt:   now,
	}
	if req.Type == "play" {
		lock.PlayID = req.ReferenceID
	}

	return lock, nil
}

func UnlockSlot(ctx context.Context, req models.UnlockRequest) error {
	return cache.ReleaseSlotLock(ctx, req.Type, req.ReferenceID, req.Date, req.Slot, req.CourtName, req.LockKey)
}

func GetUserActiveLocks(ctx context.Context, lockKey string, lockType string) ([]models.SlotLock, error) {
	keys, err := cache.GetUserActiveLockKeys(ctx, lockKey, lockType)
	if err != nil {
		return nil, err
	}

	locks := make([]models.SlotLock, 0, len(keys))
	now := time.Now()
	for _, key := range keys {
		// Key format: "slot_lock:<type>:<referenceID>:<date>:<slot>[:<courtName>]"
		parts := strings.Split(key, ":")
		if len(parts) < 5 {
			continue
		}

		t := parts[1]
		refID := parts[2]
		date := parts[3]
		slot := parts[4]
		court := ""
		if len(parts) >= 6 {
			court = parts[5]
		}

		lockObj := models.SlotLock{
			ID:          uuid.New().String(),
			LockKey:     lockKey,
			Type:        t,
			ReferenceID: refID,
			Date:        date,
			Slot:        slot,
			CourtName:   court,
			ExpiresAt:   now.Add(cache.SlotLockTTL),
			CreatedAt:   now,
		}
		if t == "play" {
			lockObj.PlayID = refID
		}
		locks = append(locks, lockObj)
	}

	return locks, nil
}

func UnlockAllSlots(ctx context.Context, lockKey string, lockType string) error {
	return cache.ReleaseAllUserSlotLocks(ctx, lockKey, lockType)
}
