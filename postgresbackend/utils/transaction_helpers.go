package utils

import (
	"context"
	"time"

	"gorm.io/gorm"
	"ticpin-backend/config"
)

// TransactionWithTimeout executes a transaction with a specified timeout
// Default timeout: 30 seconds for most operations
// Usage:
//   err := TransactionWithTimeout(30*time.Second, func(tx *gorm.DB) error {
//       return tx.Create(&record).Error
//   })
func TransactionWithTimeout(timeout time.Duration, fn func(tx *gorm.DB) error) error {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()

	return config.DB.WithContext(ctx).Transaction(fn)
}

// DefaultTransactionTimeout is the standard 30-second timeout for most operations
const DefaultTransactionTimeout = 30 * time.Second

// LongTransactionTimeout for complex multi-step operations (60 seconds)
const LongTransactionTimeout = 60 * time.Second

// QuickTransactionTimeout for simple queries (10 seconds)
const QuickTransactionTimeout = 10 * time.Second

// TransactionWithDefaultTimeout executes a transaction with 30-second timeout
func TransactionWithDefaultTimeout(fn func(tx *gorm.DB) error) error {
	return TransactionWithTimeout(DefaultTransactionTimeout, fn)
}

// TransactionWithLongTimeout executes a transaction with 60-second timeout
func TransactionWithLongTimeout(fn func(tx *gorm.DB) error) error {
	return TransactionWithTimeout(LongTransactionTimeout, fn)
}

// TransactionWithQuickTimeout executes a transaction with 10-second timeout
func TransactionWithQuickTimeout(fn func(tx *gorm.DB) error) error {
	return TransactionWithTimeout(QuickTransactionTimeout, fn)
}

// CheckContextDeadline checks if context deadline was exceeded
// Returns true if deadline exceeded, false otherwise
func CheckContextDeadline(ctx context.Context) bool {
	select {
	case <-ctx.Done():
		return true
	default:
		return false
	}
}
