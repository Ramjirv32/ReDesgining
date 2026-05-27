package middleware

import (
	"context"
	"fmt"
	"ticpin-backend/config"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/rs/zerolog/log"
	"go.mongodb.org/mongo-driver/bson/primitive"
)

// AuditLog represents a security audit entry
type AuditLog struct {
	ID        primitive.ObjectID `bson:"_id,omitempty"`
	Timestamp time.Time          `bson:"timestamp"`
	EventType string             `bson:"event_type"`
	UserID    string             `bson:"user_id,omitempty"`
	Email     string             `bson:"email,omitempty"`
	IP        string             `bson:"ip"`
	Method    string             `bson:"method"`
	Path      string             `bson:"path"`
	Status    int                `bson:"status"`
	Error     string             `bson:"error,omitempty"`
	Details   interface{}        `bson:"details,omitempty"`
}

// SecurityAuditMiddleware logs security-sensitive operations
func SecurityAuditMiddleware(c *fiber.Ctx) error {
	path := c.Path()
	method := c.Method()

	// List of paths to audit
	criticalPaths := map[string]bool{
		"/api/organizer/send-otp":           true,
		"/api/organizer/verify-otp":         true,
		"/api/organizer/login":              true,
		"/api/admin/login":                  true,
		"/api/play/book":                    true,
		"/api/events/book":                  true,
		"/api/dining/book":                  true,
		"/api/organizer/profile":            true,
		"/api/organizer/upload-profile-photo": true,
		"/api/payment/razorpay-webhook":     true,
		"/api/admin":                        true,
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

		audit := AuditLog{
			ID:        primitive.NewObjectID(),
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

		// Save to database asynchronously
		go func() {
			ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()

			if col := config.GetDB().Collection("audit_logs"); col != nil {
				_, insertErr := col.InsertOne(ctx, audit)
				if insertErr != nil {
					log.Warn().Err(insertErr).Msg("Failed to write audit log")
				}
			}
		}()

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
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()

		audit := AuditLog{
			ID:        primitive.NewObjectID(),
			Timestamp: time.Now(),
			EventType: fmt.Sprintf("AUTH_%s", status),
			Email:     email,
			IP:        c.IP(),
			Method:    "POST",
			Path:      "/api/*/login",
			Status:    200,
			Error:     reason,
		}

		if col := config.GetDB().Collection("audit_logs"); col != nil {
			_, _ = col.InsertOne(ctx, audit)
		}
	}()
}

// LogPaymentEvent logs payment-related events
func LogPaymentEvent(userID, email, paymentID, eventType string, details interface{}) {
	log.Info().
		Str("event_type", eventType).
		Str("user_id", userID).
		Str("email", email).
		Str("payment_id", paymentID).
		Msg("Payment event")

	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()

		audit := AuditLog{
			ID:        primitive.NewObjectID(),
			Timestamp: time.Now(),
			EventType: fmt.Sprintf("PAYMENT_%s", eventType),
			UserID:    userID,
			Email:     email,
			Path:      "/api/payment/*",
			Details:   details,
		}

		if col := config.GetDB().Collection("audit_logs"); col != nil {
			_, _ = col.InsertOne(ctx, audit)
		}
	}()
}
