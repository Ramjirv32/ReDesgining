package middleware

import (
	"fmt"
	"ticpin-backend/config"
	"ticpin-backend/models"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"
	"github.com/rs/zerolog/log"
)

var auditQueue = make(chan models.AuditLog, 1000)

func init() {
	// Start a single background worker to process audit logs sequentially and safely
	go func() {
		for audit := range auditQueue {
			if config.DB != nil {
				insertErr := config.DB.Create(&audit).Error
				if insertErr != nil {
					log.Warn().Err(insertErr).Msg("Failed to write audit log from queue")
				}
			}
		}
	}()
}

func queueAuditLog(audit models.AuditLog) {
	select {
	case auditQueue <- audit:
		// Log queued successfully
	default:
		// Queue is full, drop the log to save the server from crashing or running out of memory
		log.Warn().Str("event_type", audit.EventType).Msg("Audit queue full, dropping security log to prevent OOM panic")
	}
}

// SecurityAuditMiddleware logs security-sensitive operations
func SecurityAuditMiddleware(c *fiber.Ctx) error {
	path := c.Path()
	method := c.Method()

	// List of paths to audit
	criticalPaths := map[string]bool{
		"/api/organizer/send-otp":             true,
		"/api/organizer/verify-otp":           true,
		"/api/organizer/login":                true,
		"/api/admin/login":                    true,
		"/api/play/book":                      true,
		"/api/events/book":                    true,
		"/api/dining/book":                    true,
		"/api/organizer/profile":              true,
		"/api/organizer/upload-profile-photo": true,
		"/api/payment/razorpay-webhook":       true,
		"/api/admin":                          true,
		"/api/auth/switch/organizer":          true, // BUG FIX #6: Audit role switches
		"/api/auth/switch/user":               true, // BUG FIX #6: Audit role switches
	}

	// Check if this path should be audited
	shouldAudit := false
	for auditPath := range criticalPaths {
		if path == auditPath || (len(path) > len(auditPath) && path[:len(auditPath)] == auditPath) {
			shouldAudit = true
			break
		}
	}

	// Proceed with request
	err := c.Next()

	// Log audit event if applicable
	if shouldAudit {
		status := c.Response().StatusCode()

		// Extract user info from context if available
		userID, _ := c.Locals("organizerId").(string)
		if userID == "" {
			userID, _ = c.Locals("userId").(string)
		}

		eventType := "API_ACCESS"
		if status >= 400 {
			eventType = "API_ERROR"
		}
		if status >= 500 {
			eventType = "API_FAILURE"
		}

		audit := models.AuditLog{
			ID:        uuid.New().String(),
			Timestamp: time.Now(),
			EventType: eventType,
			UserID:    userID,
			IP:        c.IP(),
			Method:    method,
			Path:      path,
			Status:    status,
		}

		// Log critical errors
		if status >= 401 && status < 500 {
			audit.Error = "Unauthorized or forbidden access attempt"
		}

		// Save to database asynchronously via non-blocking queue
		queueAuditLog(audit)

		// Log to console for immediate visibility
		if status >= 400 {
			log.Warn().
				Str("event", eventType).
				Str("user", userID).
				Str("ip", c.IP()).
				Str("method", method).
				Str("path", path).
				Int("status", status).
				Msg("Security audit event")
		}
	}

	return err
}

// LogAuthAttempt logs authentication attempts
func LogAuthAttempt(c *fiber.Ctx, email string, success bool, reason string) {
	status := "success"
	if !success {
		status = "failed"
	}

	log.Info().
		Str("event_type", "AUTH_ATTEMPT").
		Str("status", status).
		Str("email", email).
		Str("ip", c.IP()).
		Str("reason", reason).
		Msg("Authentication attempt")

	// Also save to database
	audit := models.AuditLog{
		ID:        uuid.New().String(),
		Timestamp: time.Now(),
		EventType: fmt.Sprintf("AUTH_%s", status),
		Email:     email,
		IP:        c.IP(),
		Method:    "POST",
		Path:      "/api/*/login",
		Status:    200,
		Error:     reason,
	}

	queueAuditLog(audit)
}

// LogPaymentEvent logs payment-related events
func LogPaymentEvent(userID, email, paymentID, eventType string, details interface{}) {
	log.Info().
		Str("event_type", eventType).
		Str("user_id", userID).
		Str("email", email).
		Str("payment_id", paymentID).
		Msg("Payment event")

	audit := models.AuditLog{
		ID:        uuid.New().String(),
		Timestamp: time.Now(),
		EventType: fmt.Sprintf("PAYMENT_%s", eventType),
		UserID:    userID,
		Email:     email,
		Path:      "/api/payment/*",
		Details:   details,
	}

	queueAuditLog(audit)
}
