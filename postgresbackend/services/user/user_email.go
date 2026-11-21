package user

import (
	"fmt"
	"ticpin-backend/config"
)

// The users table gained an optional `email` column after the original schema
// (see migrations/006_add_user_email.sql). It is deliberately NOT mapped on
// models.User: an unmapped column cannot break existing SELECTs if a deployment
// has not run the migration yet. These helpers degrade to "no email" instead.

// GetEmail returns the stored email, or "" when unset or unavailable.
func GetEmail(userID string) string {
	if config.DB == nil || userID == "" {
		return ""
	}
	var email string
	if err := config.DB.Raw("SELECT COALESCE(email, '') FROM users WHERE id = ?", userID).Scan(&email).Error; err != nil {
		return ""
	}
	return email
}

// SetEmail stores the email for a user.
func SetEmail(userID, email string) error {
	if config.DB == nil {
		return fmt.Errorf("database not connected")
	}
	return config.DB.Exec("UPDATE users SET email = ?, updated_at = NOW() WHERE id = ?", email, userID).Error
}

// EmailTaken reports whether another account already uses this email.
func EmailTaken(email, exceptUserID string) (bool, error) {
	if config.DB == nil {
		return false, fmt.Errorf("database not connected")
	}
	var count int64
	err := config.DB.Raw(
		"SELECT COUNT(*) FROM users WHERE LOWER(email) = LOWER(?) AND id <> ?",
		email, exceptUserID,
	).Scan(&count).Error
	if err != nil {
		return false, err
	}
	return count > 0, nil
}

// EnsureUserEmailColumn is an idempotent, best-effort schema upgrade so the
// email helpers work without a manual migration step. Failures are non-fatal.
func EnsureUserEmailColumn() error {
	if config.DB == nil {
		return fmt.Errorf("database not connected")
	}
	if err := config.DB.Exec(
		"ALTER TABLE users ADD COLUMN IF NOT EXISTS email character varying(255)",
	).Error; err != nil {
		return err
	}
	return config.DB.Exec(
		`CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_key
		 ON users (LOWER(email))
		 WHERE email IS NOT NULL AND email <> ''`,
	).Error
}
