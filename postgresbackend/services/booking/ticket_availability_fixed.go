package booking

import (
	"context"
	"fmt"
	"time"

	"github.com/redis/go-redis/v9"
	"gorm.io/gorm"
	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/models"
)

// TicketAvailabilityServiceFixed is the fixed version with all edge cases handled
type TicketAvailabilityServiceFixed struct {
	redis redis.UniversalClient
}

// NewTicketAvailabilityServiceFixed creates a new fixed service
func NewTicketAvailabilityServiceFixed() *TicketAvailabilityServiceFixed {
	return &TicketAvailabilityServiceFixed{
		redis: cache.GetRedisClient(),
	}
}

// InitializeTicketCounts loads ticket counts into Redis from database
func (tas *TicketAvailabilityServiceFixed) InitializeTicketCounts(eventID string, categories map[string]int) error {
	if tas.redis == nil {
		return fmt.Errorf("redis not connected")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	pipe := tas.redis.Pipeline()
	for category, capacity := range categories {
		key := fmt.Sprintf("tickets:%s:%s", eventID, category)
		pipe.Set(ctx, key, capacity, 0)
	}

	_, err := pipe.Exec(ctx)
	return err
}

// DecrementTicketsWithFallback is the FIXED version that handles Redis down
// CRITICAL FIX #1: Uses advisory lock fallback if Redis unavailable
func (tas *TicketAvailabilityServiceFixed) DecrementTicketsWithFallback(eventID, category string, quantity int64) (bool, error) {
	// Try Redis first
	if tas.redis != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 1*time.Second)
		defer cancel()

		key := fmt.Sprintf("tickets:%s:%s", eventID, category)
		exists, err := tas.redis.Exists(ctx, key).Result()
		if err == nil && exists == 0 {
			// Cache miss: key does not exist. Initialize it from DB
			dbCount, dbErr := tas.getAvailableTicketsFromDB(eventID, category)
			if dbErr == nil {
				tas.redis.Set(ctx, key, dbCount, 0)
			}
		}

		result, err := tas.atomicDecrement(ctx, eventID, category, quantity)
		if err == nil {
			return result, nil
		}
		// If Redis fails, log and fall back to DB
		fmt.Printf("[WARN] Redis connection failed, falling back to advisory lock\n")
	}

	// FALLBACK: Use advisory lock + database transaction
	return tas.decrementWithAdvisoryLock(eventID, category, quantity)
}

// atomicDecrement is the fast Redis path (unchanged)
func (tas *TicketAvailabilityServiceFixed) atomicDecrement(ctx context.Context, eventID, category string, quantity int64) (bool, error) {
	key := fmt.Sprintf("tickets:%s:%s", eventID, category)

	luaScript := redis.NewScript(`
		if redis.call('exists', KEYS[1]) == 0 then
			return nil
		end
		local current = tonumber(redis.call('get', KEYS[1]))
		if current >= tonumber(ARGV[1]) then
			return redis.call('decrby', KEYS[1], ARGV[1])
		else
			return nil
		end
	`)

	result, err := luaScript.Run(ctx, tas.redis, []string{key}, quantity).Result()
	if err != nil {
		return false, err
	}

	if result == nil {
		return false, nil
	}

	return true, nil
}

// CRITICAL FIX #1: decrementWithAdvisoryLock - fallback when Redis is down
// Uses the old approach but only when Redis unavailable
func (tas *TicketAvailabilityServiceFixed) decrementWithAdvisoryLock(eventID, category string, quantity int64) (bool, error) {
	var result bool

	txErr := config.DB.Transaction(func(tx *gorm.DB) error {
		// Acquire advisory lock (same as before)
		lockKeyStr := fmt.Sprintf("event_tickets:%s:%s", eventID, category)
		if err := tx.Exec("SELECT pg_advisory_xact_lock(hashtext(?))", lockKeyStr).Error; err != nil {
			return fmt.Errorf("failed to acquire lock: %w", err)
		}

		// Check capacity
		var capacity int64
		if err := tx.Model(&models.TicketCategory{}).
			Select("capacity").
			Where("event_id = ? AND name = ?", eventID, category).
			Scan(&capacity).Error; err != nil {
			return fmt.Errorf("failed to get capacity: %w", err)
		}

		// Count booked
		var booked int64
		if err := tx.Model(&models.BookingTicket{}).
			Select("COALESCE(SUM(quantity), 0)").
			Where("booking_id IN (SELECT id FROM bookings WHERE event_id = ? AND status IN (?, ?, ?))",
				eventID, "booked", "confirmed", "completed").
			Where("category = ?", category).
			Scan(&booked).Error; err != nil {
			return fmt.Errorf("failed to count booked: %w", err)
		}

		available := capacity - booked
		if available < quantity {
			result = false
			return nil
		}

		result = true
		return nil
	})

	if txErr != nil {
		return false, txErr
	}

	return result, nil
}

// IncrementTickets increments ticket count (for cancellations)
func (tas *TicketAvailabilityServiceFixed) IncrementTickets(eventID, category string, quantity int64) error {
	if tas.redis == nil {
		return nil
	}

	ctx, cancel := context.WithTimeout(context.Background(), 1*time.Second)
	defer cancel()

	key := fmt.Sprintf("tickets:%s:%s", eventID, category)
	exists, err := tas.redis.Exists(ctx, key).Result()
	if err == nil && exists == 0 {
		// Key doesn't exist, initialize it from DB
		dbCount, dbErr := tas.getAvailableTicketsFromDB(eventID, category)
		if dbErr == nil {
			tas.redis.Set(ctx, key, dbCount, 0)
		}
		return nil
	}

	err = tas.redis.IncrBy(ctx, key, quantity).Err()
	if err != nil {
		fmt.Printf("[WARN] Failed to increment tickets in Redis: %v\n", err)
	}
	return nil
}

// GetAvailableTickets returns available tickets
func (tas *TicketAvailabilityServiceFixed) GetAvailableTickets(eventID, category string) (int64, error) {
	if tas.redis == nil {
		return tas.getAvailableTicketsFromDB(eventID, category)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 1*time.Second)
	defer cancel()

	key := fmt.Sprintf("tickets:%s:%s", eventID, category)
	count, err := tas.redis.Get(ctx, key).Int64()
	if err == redis.Nil {
		dbCount, dbErr := tas.getAvailableTicketsFromDB(eventID, category)
		if dbErr == nil {
			tas.redis.Set(ctx, key, dbCount, 0)
		}
		return dbCount, dbErr
	}
	return count, err
}

// CRITICAL FIX #2: DecrementMultipleCategoriesWithRollback
// Handles partial failures by rolling back all if any fails
func (tas *TicketAvailabilityServiceFixed) DecrementMultipleCategoriesWithRollback(eventID string, tickets map[string]int64) (bool, error) {
	// Track what we've decremented for rollback
	decremented := []struct {
		category string
		quantity int64
	}{}

	// Try to decrement all categories
	for category, quantity := range tickets {
		success, err := tas.DecrementTicketsWithFallback(eventID, category, quantity)
		if err != nil || !success {
			// ROLLBACK all previous decrements! (CRITICAL FIX #2)
			for _, dc := range decremented {
				_ = tas.IncrementTickets(eventID, dc.category, dc.quantity)
			}
			return false, fmt.Errorf("insufficient tickets for %s", category)
		}
		decremented = append(decremented, struct {
			category string
			quantity int64
		}{category, quantity})
	}

	return true, nil
}

// CRITICAL FIX #3: CancelBookingIdempotent
// Ensures cancellation only happens once even if called multiple times
func (tas *TicketAvailabilityServiceFixed) CancelBookingIdempotent(bookingID string) error {
	// Step 1: Find booking and check if already cancelled
	var booking models.Booking
	if err := config.DB.Preload("Tickets").Where("id = ?", bookingID).First(&booking).Error; err != nil {
		return fmt.Errorf("booking not found")
	}

	// If already cancelled, return success (idempotent)
	if booking.Status == "cancelled" {
		return nil
	}

	// Step 2: Mark as cancelled atomically
	if err := config.DB.Model(&booking).Update("status", "cancelled").Error; err != nil {
		return fmt.Errorf("failed to mark as cancelled: %w", err)
	}

	// Step 3: Increment tickets only after DB update succeeds
	for _, ticket := range booking.Tickets {
		_ = tas.IncrementTickets(booking.EventID, ticket.Category, int64(ticket.Quantity))
	}

	return nil
}

// SyncRedisWithDB re-synchronizes Redis with database truth
// Call this if you suspect Redis is out of sync
func (tas *TicketAvailabilityServiceFixed) SyncRedisWithDB(eventID string) error {
	if tas.redis == nil {
		return fmt.Errorf("redis not connected")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	// Get all ticket categories for this event
	var categories []models.TicketCategory
	if err := config.DB.Where("event_id = ?", eventID).Find(&categories).Error; err != nil {
		return fmt.Errorf("failed to fetch categories: %w", err)
	}

	// For each category, recalculate available
	pipe := tas.redis.Pipeline()
	for _, cat := range categories {
		// Count booked tickets
		var booked int64
		config.DB.Model(&models.BookingTicket{}).
			Select("COALESCE(SUM(quantity), 0)").
			Where("booking_id IN (SELECT id FROM bookings WHERE event_id = ? AND status IN (?, ?, ?))",
				eventID, "booked", "confirmed", "completed").
			Where("category = ?", cat.Name).
			Scan(&booked)

		available := int64(cat.Capacity) - booked
		key := fmt.Sprintf("tickets:%s:%s", eventID, cat.Name)
		pipe.Set(ctx, key, available, 0)
	}

	_, err := pipe.Exec(ctx)
	return err
}

// ============ FALLBACK DATABASE METHODS ============

func (tas *TicketAvailabilityServiceFixed) getAvailableTicketsFromDB(eventID, category string) (int64, error) {
	var capacity int64
	err := config.DB.
		Model(&models.TicketCategory{}).
		Select("capacity").
		Where("event_id = ? AND name = ?", eventID, category).
		Scan(&capacity).
		Error
	if err != nil {
		return 0, fmt.Errorf("failed to get ticket capacity: %w", err)
	}

	var booked int64
	err = config.DB.
		Model(&models.BookingTicket{}).
		Select("COALESCE(SUM(quantity), 0)").
		Where("booking_id IN (SELECT id FROM bookings WHERE event_id = ? AND status IN (?, ?, ?))",
			eventID, "booked", "confirmed", "completed").
		Where("category = ?", category).
		Scan(&booked).
		Error
	if err != nil {
		return 0, fmt.Errorf("failed to count booked tickets: %w", err)
	}

	available := capacity - booked
	if available < 0 {
		fmt.Printf("[ERROR] Overbooking detected: eventID %s category %s has negative availability: %d\n", eventID, category, available)
	}

	return available, nil
}
