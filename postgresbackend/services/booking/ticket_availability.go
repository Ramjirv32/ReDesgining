package booking

import (
	"context"
	"fmt"
	"time"

	"github.com/redis/go-redis/v9"
	"ticpin-backend/cache"
	"ticpin-backend/config"
	"ticpin-backend/services/bookingstatus"
)

// TicketAvailabilityService manages ticket availability using Redis
type TicketAvailabilityService struct {
	redis redis.UniversalClient
}

// NewTicketAvailabilityService creates a new ticket availability service
func NewTicketAvailabilityService() *TicketAvailabilityService {
	return &TicketAvailabilityService{
		redis: cache.GetRedisClient(),
	}
}

// InitializeTicketCounts loads ticket counts into Redis from database
// Call this when an event is created or updated
func (tas *TicketAvailabilityService) InitializeTicketCounts(eventID string, categories map[string]int) error {
	if tas.redis == nil {
		return fmt.Errorf("redis not connected")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	pipe := tas.redis.Pipeline()
	for category, capacity := range categories {
		key := fmt.Sprintf("tickets:%s:%s", eventID, category)
		pipe.Set(ctx, key, capacity, 0) // No expiration
	}

	_, err := pipe.Exec(ctx)
	return err
}

// GetAvailableTickets returns the number of available tickets for a category
// FAST: O(1) Redis GET operation
func (tas *TicketAvailabilityService) GetAvailableTickets(eventID, category string) (int64, error) {
	if tas.redis == nil {
		// Fallback to DB if Redis not available
		return tas.getAvailableTicketsFromDB(eventID, category)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 1*time.Second)
	defer cancel()

	key := fmt.Sprintf("tickets:%s:%s", eventID, category)
	count, err := tas.redis.Get(ctx, key).Int64()
	if err == redis.Nil {
		// Key doesn't exist, fallback to DB and initialize
		dbCount, dbErr := tas.getAvailableTicketsFromDB(eventID, category)
		if dbErr == nil {
			// Update Redis with DB value
			tas.redis.Set(ctx, key, dbCount, 0)
		}
		return dbCount, dbErr
	}
	return count, err
}

// DecrementTickets atomically decrements ticket count and returns true if successful
// Uses Redis Lua script for atomic operation - prevents race conditions
// ATOMIC: Guaranteed thread-safe, prevents overbooking
func (tas *TicketAvailabilityService) DecrementTickets(eventID, category string, quantity int64) (bool, error) {
	if tas.redis == nil {
		// If Redis not available, use DB transaction
		return false, fmt.Errorf("redis not connected")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 1*time.Second)
	defer cancel()

	key := fmt.Sprintf("tickets:%s:%s", eventID, category)

	// Lua script for atomic decrement
	// Returns the new count if successful, nil if insufficient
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

	// nil result means insufficient tickets
	if result == nil {
		return false, nil
	}

	return true, nil
}

// IncrementTickets atomically increments ticket count (for cancellations)
// Used when a booking is cancelled
func (tas *TicketAvailabilityService) IncrementTickets(eventID, category string, quantity int64) error {
	if tas.redis == nil {
		return fmt.Errorf("redis not connected")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 1*time.Second)
	defer cancel()

	key := fmt.Sprintf("tickets:%s:%s", eventID, category)
	return tas.redis.IncrBy(ctx, key, quantity).Err()
}

// GetAllCategoryAvailability returns available tickets for all categories of an event
// Returns map[category]availableCount
func (tas *TicketAvailabilityService) GetAllCategoryAvailability(eventID string) (map[string]int64, error) {
	if tas.redis == nil {
		return nil, fmt.Errorf("redis not connected")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	// Scan for all ticket keys for this event
	pattern := fmt.Sprintf("tickets:%s:*", eventID)
	keys, err := tas.redis.Keys(ctx, pattern).Result()
	if err != nil {
		return nil, err
	}

	if len(keys) == 0 {
		return make(map[string]int64), nil
	}

	// Get all values
	values, err := tas.redis.MGet(ctx, keys...).Result()
	if err != nil {
		return nil, err
	}

	result := make(map[string]int64)
	for i, key := range keys {
		if values[i] != nil {
			// Extract category from key (format: tickets:eventID:category)
			category := key[len("tickets:"+eventID+":") :]
			if count, ok := values[i].(string); ok {
				var countInt int64
				_, _ = fmt.Sscanf(count, "%d", &countInt)
				result[category] = countInt
			}
		}
	}

	return result, nil
}

// InvalidateTicketCache clears all ticket cache for an event
// Call this when ticket categories change
func (tas *TicketAvailabilityService) InvalidateTicketCache(eventID string) error {
	if tas.redis == nil {
		return nil // No cache to invalidate
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	pattern := fmt.Sprintf("tickets:%s:*", eventID)
	keys, err := tas.redis.Keys(ctx, pattern).Result()
	if err != nil {
		return err
	}

	if len(keys) == 0 {
		return nil
	}

	return tas.redis.Del(ctx, keys...).Err()
}

// ============ FALLBACK DATABASE METHODS ============

// getAvailableTicketsFromDB queries database for available ticket count
// Slow operation - used only as fallback when Redis unavailable
func (tas *TicketAvailabilityService) getAvailableTicketsFromDB(eventID, category string) (int64, error) {
	var totalBooked int64
	var capacity int64

	// Get capacity from ticket_categories
	err := config.DB.
		Model(&struct{}{}).
		Select("capacity").
		Where("event_id = ? AND name = ?", eventID, category).
		Scan(&capacity).
		Error
	if err != nil {
		return 0, fmt.Errorf("failed to get ticket capacity: %w", err)
	}

	// Count booked tickets — use the same statuses as the rest of the system
	// (SaleStatuses: booked, confirmed, completed, checked_in, checked_out)
	// so Redis fallback and DB path are consistent.
	err = config.DB.
		Model(&struct{}{}).
		Table("booking_tickets").
		Select("COALESCE(SUM(quantity), 0)").
		Where("booking_id IN (SELECT id FROM bookings WHERE event_id = ? AND status IN ?)",
			eventID, bookingstatus.SaleStatuses()).
		Where("category = ?", category).
		Scan(&totalBooked).
		Error
	if err != nil {
		return 0, fmt.Errorf("failed to count booked tickets: %w", err)
	}

	available := capacity - totalBooked
	if available < 0 {
		available = 0
	}

	return available, nil
}
