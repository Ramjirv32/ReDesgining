# Backend Security Remediation Guide
**Ticpin Backend - Technical Fix Implementation Guide**

---

## 1. CRITICAL: Fix Hardcoded JWT Secret

### Current Implementation ❌
```go
// config/jwt.go
func JWTSecret() []byte {
    if !initializedConfig {
        s := os.Getenv("JWT_SECRET")
        if s == "" {
            s = "ticpin-secret-change-in-production"  // HARDCODED!
        }
        jwtSecretCached = []byte(s)
    }
    return jwtSecretCached
}
```

### Fixed Implementation ✅
```go
// config/jwt.go
import (
    "log"
    "crypto/rand"
    "encoding/base64"
)

func JWTSecret() []byte {
    if !initializedConfig {
        s := os.Getenv("JWT_SECRET")
        
        // In development, generate random secret
        if s == "" && os.Getenv("ENV") != "production" {
            log.Println("WARNING: JWT_SECRET not set. Using random development secret.")
            secret := make([]byte, 32)
            if _, err := rand.Read(secret); err != nil {
                log.Fatal("Failed to generate random JWT secret")
            }
            s = base64.StdEncoding.EncodeToString(secret)
        }
        
        // In production, MUST be set
        if s == "" {
            log.Fatal("FATAL: JWT_SECRET environment variable must be set in production. " +
                "Generate a secure 32+ character random string.")
        }
        
        // Validate minimum length
        if len(s) < 32 {
            log.Fatal("FATAL: JWT_SECRET must be at least 32 characters long for security.")
        }
        
        jwtSecretCached = []byte(s)
        initializedConfig = true
    }
    return jwtSecretCached
}

// Add validation on startup
func ValidateJWTConfiguration() error {
    secret := JWTSecret()
    if len(secret) < 32 {
        return errors.New("JWT secret must be at least 32 characters")
    }
    // Test token generation
    _, err := GenerateOrganizerToken("test", "test@example.com", "admin", true, nil)
    return err
}
```

### Environment Setup
```bash
# Generate secure JWT secret
openssl rand -base64 32

# Set in .env or deployment config
JWT_SECRET=<paste_generated_value_here>
ENV=production
```

---

## 2. CRITICAL: Implement Transaction-Based Slot Locking

### Current Implementation ❌
```go
// Check and insert pattern - NOT ATOMIC
count, err := col.CountDocuments(ctx, conflictFilter)
if count > 0 {
    return nil, ErrSlotAlreadyLocked
}

// Another request can create lock here!

opts := options.Update().SetUpsert(true)
_, err = col.UpdateOne(ctx, sameSlotFilter, update, opts)
```

### Fixed Implementation ✅
```go
import (
    "go.mongodb.org/mongo-driver/mongo"
)

func CreateSlotLock(ctx context.Context, req models.LockRequest) (*models.SlotLock, error) {
    if config.SlotLocksCol == nil {
        return nil, errors.New("database not connected")
    }

    col := config.SlotLocksCol
    session, err := config.MongoClient.StartSession()
    if err != nil {
        return nil, err
    }
    defer session.EndSession(ctx)

    var locked *models.SlotLock
    err = mongo.WithSession(ctx, session, func(sessionCtx mongo.SessionContext) error {
        // Start transaction
        if err := sessionCtx.StartTransaction(); err != nil {
            return err
        }

        refID, err := primitive.ObjectIDFromHex(req.ReferenceID)
        if err != nil {
            sessionCtx.AbortTransaction(sessionCtx)
            return fmt.Errorf("invalid reference id: %w", err)
        }

        // ATOMIC: Check and lock in single transaction
        conflictFilter := bson.M{
            "type":         req.Type,
            "reference_id": refID,
            "date":         req.Date,
            "slot":         req.Slot,
            "lock_key":     bson.M{"$ne": req.LockKey},
            "booking_id":   bson.M{"$exists": false},
            "expires_at":   bson.M{"$gt": time.Now()},
        }
        
        count, err := col.CountDocuments(sessionCtx, conflictFilter)
        if err != nil {
            sessionCtx.AbortTransaction(sessionCtx)
            return err
        }
        if count > 0 {
            sessionCtx.AbortTransaction(sessionCtx)
            return ErrSlotAlreadyLocked
        }

        // Enforce user limits
        var maxLocks int64 = 1
        switch req.Type {
        case "play":
            maxLocks = 2
        case "event":
            maxLocks = 10
        case "dining":
            maxLocks = 1
        }

        userLocksFilter := bson.M{
            "lock_key":   req.LockKey,
            "type":       req.Type,
            "booking_id": bson.M{"$exists": false},
            "expires_at": bson.M{"$gt": time.Now()},
        }

        cursor, err := col.Find(sessionCtx, userLocksFilter, 
            options.Find().SetSort(bson.M{"created_at": 1}))
        if err != nil {
            sessionCtx.AbortTransaction(sessionCtx)
            return err
        }

        var activeLocks []models.SlotLock
        if err := cursor.All(sessionCtx, &activeLocks); err != nil {
            sessionCtx.AbortTransaction(sessionCtx)
            return err
        }

        if int64(len(activeLocks)) >= maxLocks {
            // Delete oldest locks
            numToDelete := len(activeLocks) - int(maxLocks) + 1
            for i := 0; i < numToDelete; i++ {
                _, _ = col.DeleteOne(sessionCtx, bson.M{"_id": activeLocks[i].ID})
            }
        }

        // Insert or update lock
        sameSlotFilter := bson.M{
            "lock_key":     req.LockKey,
            "type":         req.Type,
            "reference_id": refID,
            "date":         req.Date,
            "slot":         req.Slot,
        }

        now := time.Now()
        expiresAt := now.Add(5 * time.Minute)

        update := bson.M{
            "$set": bson.M{
                "type":         req.Type,
                "reference_id": refID,
                "date":         req.Date,
                "slot":         req.Slot,
                "lock_key":     req.LockKey,
                "expires_at":   expiresAt,
                "created_at":   now,
                "booking_id":   bson.M{"$exists": false},
            },
        }

        opts := options.Update().SetUpsert(true)
        _, err = col.UpdateOne(sessionCtx, sameSlotFilter, update, opts)
        if err != nil {
            sessionCtx.AbortTransaction(sessionCtx)
            return err
        }

        // Fetch to return
        err = col.FindOne(sessionCtx, sameSlotFilter).Decode(&locked)
        if err != nil {
            sessionCtx.AbortTransaction(sessionCtx)
            return err
        }

        // Commit transaction
        return sessionCtx.CommitTransaction(sessionCtx)
    })

    return locked, err
}
```

---

## 3. CRITICAL: Add Payment Verification Before Status Update

### Current Implementation ❌
```go
update := bson.M{
    "$set": bson.M{
        "status":     "booked",
        "payment_id": req.PaymentID,  // No verification!
        "booked_at":  time.Now(),
    },
}
_, _ = config.PlayBookingsCol.UpdateOne(ctx, bson.M{"_id": existing.ID}, update)
```

### Fixed Implementation ✅
```go
// services/payment/verification.go
package payment

import (
    "encoding/json"
    "fmt"
    "io"
    "net/http"
    "os"
)

type RazorpayPaymentStatus string

const (
    PaymentCaptured  RazorpayPaymentStatus = "captured"
    PaymentFailed    RazorpayPaymentStatus = "failed"
    PaymentAuthorized RazorpayPaymentStatus = "authorized"
)

func VerifyPaymentWithRazorpay(paymentID string) (bool, error) {
    apiKey := os.Getenv("RAZORPAY_KEY_ID")
    apiSecret := os.Getenv("RAZORPAY_KEY_SECRET")

    if apiKey == "" || apiSecret == "" {
        return false, errors.New("razorpay credentials not configured")
    }

    url := fmt.Sprintf("https://api.razorpay.com/v1/payments/%s", paymentID)
    
    req, err := http.NewRequest("GET", url, nil)
    if err != nil {
        return false, err
    }

    req.SetBasicAuth(apiKey, apiSecret)
    
    client := &http.Client{Timeout: 10 * time.Second}
    resp, err := client.Do(req)
    if err != nil {
        return false, fmt.Errorf("payment verification request failed: %w", err)
    }
    defer resp.Body.Close()

    if resp.StatusCode != 200 {
        return false, fmt.Errorf("payment verification returned status %d", resp.StatusCode)
    }

    body, err := io.ReadAll(resp.Body)
    if err != nil {
        return false, err
    }

    var payment struct {
        ID     string `json:"id"`
        Status string `json:"status"`
        Amount int    `json:"amount"`
    }

    if err := json.Unmarshal(body, &payment); err != nil {
        return false, fmt.Errorf("failed to parse payment response: %w", err)
    }

    // Verify payment status
    return payment.Status == string(PaymentCaptured), nil
}

// In controller:
if existing.Status == "pending" && (req.Status == "booked" || req.Status == "") {
    // CRITICAL: Verify payment before updating status
    verified, err := payment.VerifyPaymentWithRazorpay(req.PaymentID)
    if err != nil {
        log.Error().Err(err).Str("payment_id", req.PaymentID).Msg("Payment verification failed")
        return c.Status(400).JSON(fiber.Map{
            "error": "payment_verification_failed",
            "message": "Could not verify payment. Please contact support.",
        })
    }
    
    if !verified {
        log.Warn().Str("payment_id", req.PaymentID).Msg("Payment not captured")
        return c.Status(400).JSON(fiber.Map{
            "error": "payment_not_captured",
            "message": "Payment has not been captured yet",
        })
    }

    // Only update after verification
    update := bson.M{
        "$set": bson.M{
            "status":        "booked",
            "payment_id":    req.PaymentID,
            "booked_at":     time.Now(),
            "verified_at":   time.Now(),  // Track verification
            "payment_verified": true,
        },
    }
    
    _, err = config.PlayBookingsCol.UpdateOne(ctx, bson.M{"_id": existing.ID}, update)
    if err != nil {
        return c.Status(500).JSON(fiber.Map{"error": "database_update_failed"})
    }
}
```

---

## 4. CRITICAL: Fix Database Disconnect

### Current Implementation ❌
```go
if config.MongoClient != nil {
    if err := config.MongoClient.Disconnect(nil); err != nil {  // nil context!
        stdlog.Printf("MongoDB Disconnect: %v", err)
    }
}
```

### Fixed Implementation ✅
```go
if config.MongoClient != nil {
    // Create context with timeout for graceful shutdown
    ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
    defer cancel()
    
    if err := config.MongoClient.Disconnect(ctx); err != nil {
        stdlog.Printf("MongoDB Disconnect error: %v", err)
    } else {
        stdlog.Printf("MongoDB disconnected successfully")
    }
}
```

---

## 5. CRITICAL: Fix CORS Configuration

### Current Implementation ❌
```go
// Security middleware - DANGEROUS!
if c.IP() == "127.0.0.1" || c.IP() == "::1" || os.Getenv("VERCEL") == "1" {
    return c.Next()  // Vercel bypasses ALL checks!
}

allowedOrigins := []string{
    "https://re-desgining.vercel.app",
    "https://ticpin.in",
    "http://localhost:3000",  // Development in production!
}
```

### Fixed Implementation ✅
```go
// config/cors.go
package config

import (
    "os"
    "strings"
)

type CORSConfig struct {
    AllowedOrigins []string
    AllowedMethods []string
    AllowedHeaders []string
}

func GetCORSConfig() CORSConfig {
    env := os.Getenv("ENV")
    if env == "" {
        env = "development"
    }

    corsConfigs := map[string]CORSConfig{
        "production": {
            AllowedOrigins: []string{
                "https://ticpin.in",
                "https://www.ticpin.in",
            },
            AllowedMethods: []string{"GET", "POST", "PUT", "DELETE", "OPTIONS"},
            AllowedHeaders: []string{"Content-Type", "Authorization"},
        },
        "staging": {
            AllowedOrigins: []string{
                "https://staging.ticpin.in",
                "https://staging-web.vercel.app",
            },
            AllowedMethods: []string{"GET", "POST", "PUT", "DELETE", "OPTIONS"},
            AllowedHeaders: []string{"Content-Type", "Authorization"},
        },
        "development": {
            AllowedOrigins: []string{
                "http://localhost:3000",
                "http://localhost:3001",
                "http://127.0.0.1:3000",
            },
            AllowedMethods: []string{"GET", "POST", "PUT", "DELETE", "OPTIONS"},
            AllowedHeaders: []string{"Content-Type", "Authorization"},
        },
    }

    config, exists := corsConfigs[env]
    if !exists {
        config = corsConfigs["development"]
    }
    return config
}

// In pkg/app/app.go
func InitApp() *fiber.App {
    // ... existing code ...

    // Remove custom CORS check, use proper middleware
    corsConfig := config.GetCORSConfig()
    
    app.Use(cors.New(cors.Config{
        AllowOrigins:     strings.Join(corsConfig.AllowedOrigins, ","),
        AllowHeaders:     strings.Join(corsConfig.AllowedHeaders, ","),
        AllowMethods:     strings.Join(corsConfig.AllowedMethods, ","),
        AllowCredentials: true,
        ExposeHeaders:    "Content-Length",
        MaxAge:           600,
    }))

    // Add security headers
    app.Use(func(c *fiber.Ctx) error {
        c.Set("X-Content-Type-Options", "nosniff")
        c.Set("X-Frame-Options", "DENY")
        c.Set("X-XSS-Protection", "1; mode=block")
        c.Set("Referrer-Policy", "strict-origin-when-cross-origin")
        
        if os.Getenv("ENV") == "production" {
            c.Set("Strict-Transport-Security", 
                "max-age=31536000; includeSubDomains; preload")
        }
        
        return c.Next()
    })

    return app
}
```

---

## 6. CRITICAL: Secure Webhook Processing

### Current Implementation ❌
```go
func RazorpayWebhook(c *fiber.Ctx) error {
    signature := c.Get("X-Razorpay-Signature")
    secret := os.Getenv("RAZORPAY_WEBHOOK_SECRET")

    if secret == "" {
        // Missing secret but still processes!
        return c.Status(500).JSON(...)
    }

    // No IP verification
    // No idempotency check
    // Processes without transaction
}
```

### Fixed Implementation ✅
```go
// config/webhook.go
package config

var RazorpayIPAddresses = []string{
    "49.206.1.0/24",
    "49.206.2.0/24",
    "49.206.3.0/24",
    "49.206.4.0/24",
}

func IsRazorpayIP(ip string) bool {
    for _, cidr := range RazorpayIPAddresses {
        _, network, err := net.ParseCIDR(cidr)
        if err != nil {
            continue
        }
        if network.Contains(net.ParseIP(ip)) {
            return true
        }
    }
    return false
}

// controller/payment/webhook.go
import (
    "context"
    "crypto/hmac"
    "encoding/hex"
    "sync"
)

var processedWebhooks = sync.Map{}

func RazorpayWebhook(c *fiber.Ctx) error {
    // 1. Verify IP
    if !config.IsRazorpayIP(c.IP()) {
        log.Warn().Str("ip", c.IP()).Msg("Webhook from unauthorized IP")
        return c.Status(403).JSON(fiber.Map{"error": "forbidden"})
    }

    // 2. Verify secret is configured
    secret := os.Getenv("RAZORPAY_WEBHOOK_SECRET")
    if secret == "" {
        log.Error().Msg("RAZORPAY_WEBHOOK_SECRET not configured")
        return c.Status(500).JSON(fiber.Map{"error": "webhook secret not configured"})
    }

    // 3. Verify signature
    signature := c.Get("X-Razorpay-Signature")
    body := c.Body()
    
    h := hmac.New(sha256.New, []byte(secret))
    h.Write(body)
    expectedSignature := hex.EncodeToString(h.Sum(nil))

    if !hmac.Equal([]byte(signature), []byte(expectedSignature)) {
        log.Warn().Str("received", signature).Msg("Invalid webhook signature")
        return c.Status(400).JSON(fiber.Map{"error": "invalid signature"})
    }

    // 4. Parse webhook
    var event struct {
        Event   string                 `json:"event"`
        Payload map[string]interface{} `json:"payload"`
    }
    
    if err := c.BodyParser(&event); err != nil {
        return c.Status(400).JSON(fiber.Map{"error": "invalid payload"})
    }

    // 5. Check idempotency
    eventID := c.Get("X-Razorpay-Event-Id")
    if eventID == "" {
        return c.Status(400).JSON(fiber.Map{"error": "missing event id"})
    }

    if _, exists := processedWebhooks.LoadOrStore(eventID, true); exists {
        log.Info().Str("event_id", eventID).Msg("Webhook already processed")
        return c.Status(200).JSON(fiber.Map{"status": "already processed"})
    }

    // Clean up old events (keep for 24 hours)
    go func() {
        time.Sleep(24 * time.Hour)
        processedWebhooks.Delete(eventID)
    }()

    // 6. Process with transaction
    ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
    defer cancel()

    if err := processWebhookAtomically(ctx, event); err != nil {
        log.Error().Err(err).Str("event_id", eventID).Msg("Failed to process webhook")
        return c.Status(500).JSON(fiber.Map{"error": "processing failed"})
    }

    log.Info().Str("event_id", eventID).Str("type", event.Event).Msg("Webhook processed")
    return c.Status(200).JSON(fiber.Map{"status": "received"})
}

func processWebhookAtomically(ctx context.Context, event interface{}) error {
    session, err := config.MongoClient.StartSession()
    if err != nil {
        return err
    }
    defer session.EndSession(ctx)

    return mongo.WithSession(ctx, session, func(sessionCtx mongo.SessionContext) error {
        if err := sessionCtx.StartTransaction(); err != nil {
            return err
        }

        // Process event atomically
        // ... existing logic ...

        return sessionCtx.CommitTransaction(sessionCtx)
    })
}
```

---

## 7. Add Comprehensive Input Validation

### Create Validation Utilities
```go
// utils/booking_validation.go
package utils

import (
    "errors"
    "time"
)

func ValidateBookingDate(dateStr string) error {
    t, err := time.Parse("2006-01-02", dateStr)
    if err != nil {
        return errors.New("invalid date format, use YYYY-MM-DD")
    }
    
    // Must be today or future
    now := time.Now()
    today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
    
    if t.Before(today) {
        return errors.New("booking date must be today or in the future")
    }
    
    // Must not be more than 1 year in future
    maxDate := today.AddDate(1, 0, 0)
    if t.After(maxDate) {
        return errors.New("booking date must be within 1 year")
    }
    
    return nil
}

func ValidateSlotFormat(slot string) error {
    parts := strings.SplitN(slot, " - ", 2)
    if len(parts) != 2 {
        return errors.New("slot must be in format 'HH:MM - HH:MM'")
    }
    
    startStr := strings.TrimSpace(parts[0])
    endStr := strings.TrimSpace(parts[1])
    
    start, err := time.Parse("15:04", startStr)
    if err != nil {
        return errors.New("invalid start time in slot")
    }
    
    end, err := time.Parse("15:04", endStr)
    if err != nil {
        return errors.New("invalid end time in slot")
    }
    
    if start.After(end) || start.Equal(end) {
        return errors.New("start time must be before end time")
    }
    
    return nil
}

func ValidateAmount(amount float64, minAmount float64, maxAmount float64) error {
    if amount < minAmount {
        return fmt.Errorf("amount must be at least %.2f", minAmount)
    }
    
    if amount > maxAmount {
        return fmt.Errorf("amount must not exceed %.2f", maxAmount)
    }
    
    return nil
}

func ValidateDuration(duration int) error {
    if duration < 1 {
        return errors.New("duration must be at least 1 hour")
    }
    
    if duration > 24 {
        return errors.New("duration must not exceed 24 hours")
    }
    
    return nil
}

// In controller:
if err := utils.ValidateBookingDate(req.Date); err != nil {
    return c.Status(400).JSON(fiber.Map{"error": err.Error()})
}

if err := utils.ValidateSlotFormat(req.Slot); err != nil {
    return c.Status(400).JSON(fiber.Map{"error": err.Error()})
}

if err := utils.ValidateAmount(req.OrderAmount, 1, 1000000); err != nil {
    return c.Status(400).JSON(fiber.Map{"error": err.Error()})
}

if err := utils.ValidateDuration(req.Duration); err != nil {
    return c.Status(400).JSON(fiber.Map{"error": err.Error()})
}
```

---

## 8. Implement Security Logging

### Create Logging Service
```go
// services/audit/audit.go
package audit

import (
    "context"
    "time"
    
    "github.com/rs/zerolog/log"
    "go.mongodb.org/mongo-driver/bson"
    "ticpin-backend/config"
)

type AuditEvent struct {
    Timestamp   time.Time              `bson:"timestamp"`
    EventType   string                 `bson:"event_type"`
    UserID      string                 `bson:"user_id"`
    IPAddress   string                 `bson:"ip_address"`
    UserAgent   string                 `bson:"user_agent"`
    Action      string                 `bson:"action"`
    ResourceID  string                 `bson:"resource_id"`
    ResourceType string                `bson:"resource_type"`
    Details     map[string]interface{} `bson:"details"`
    Success     bool                   `bson:"success"`
}

func LogSecurityEvent(ctx context.Context, event AuditEvent) error {
    // Log to application logs
    logLevel := log.Info()
    if !event.Success {
        logLevel = log.Warn()
    }
    
    logLevel.
        Str("event_type", event.EventType).
        Str("user_id", event.UserID).
        Str("ip", event.IPAddress).
        Str("action", event.Action).
        Str("resource", event.ResourceType).
        Bool("success", event.Success).
        Msg("Security event")
    
    // Store in database for audit trail
    col := config.GetDB().Collection("audit_logs")
    _, err := col.InsertOne(ctx, event)
    return err
}

// In controller/booking/play.go
func CreatePlayBooking(c *fiber.Ctx) error {
    userID := extractUserID(c)
    
    // ... validation ...
    
    if !authorized {
        // Log failed authorization attempt
        _ = audit.LogSecurityEvent(c.Context(), audit.AuditEvent{
            Timestamp:   time.Now(),
            EventType:   "unauthorized_booking_attempt",
            UserID:      userID,
            IPAddress:   c.IP(),
            UserAgent:   c.Get("User-Agent"),
            Action:      "create_booking",
            ResourceType: "play_booking",
            Success:     false,
            Details: map[string]interface{}{
                "reason": "authorization_failed",
            },
        })
        return c.Status(403).JSON(fiber.Map{"error": "forbidden"})
    }
    
    // ... create booking ...
    
    // Log successful booking
    _ = audit.LogSecurityEvent(c.Context(), audit.AuditEvent{
        Timestamp:   time.Now(),
        EventType:   "booking_created",
        UserID:      userID,
        IPAddress:   c.IP(),
        UserAgent:   c.Get("User-Agent"),
        Action:      "create_booking",
        ResourceID:  booking.ID.Hex(),
        ResourceType: "play_booking",
        Success:     true,
        Details: map[string]interface{}{
            "play_id": req.PlayID,
            "amount":  req.OrderAmount,
        },
    })
    
    return c.JSON(booking)
}
```

---

## 9. Implement Secure Session Handling

### Fixed Cookie Implementation
```go
// config/jwt.go - Updated SetAuthCookies
import (
    "github.com/gorilla/securecookie"
)

var sessionStore *securecookie.SecureCookie

func InitSessionStore() {
    authKey := os.Getenv("SESSION_AUTH_KEY")
    encKey := os.Getenv("SESSION_ENC_KEY")
    
    if authKey == "" || encKey == "" {
        log.Fatal("SESSION_AUTH_KEY and SESSION_ENC_KEY must be set")
    }
    
    sessionStore = securecookie.New(
        []byte(authKey),
        []byte(encKey),
    )
    
    // Reject on decode errors
    sessionStore.SetSerializer(securecookie.JSONEncoder{})
}

func SetAuthCookies(c *fiber.Ctx, organizerID, email, role, vertical string, 
    isAdmin bool, categoryStatus map[string]string) error {
    
    token, err := GenerateOrganizerToken(organizerID, email, role, isAdmin, categoryStatus)
    if err != nil {
        return err
    }
    
    // Set secure auth token
    c.Cookie(&fiber.Cookie{
        Name:     "ticpin_token",
        Value:    token,
        HTTPOnly: true,
        Secure:   true,  // Always HTTPS
        SameSite: "Strict",  // Prevent CSRF
        Path:     "/",
        MaxAge:   7 * 24 * 60 * 60,
    })

    // Encrypt session info
    if categoryStatus == nil {
        categoryStatus = map[string]string{}
    }

    info := SessionInfo{
        ID:             organizerID,
        Email:          email,
        Vertical:       vertical,
        IsAdmin:        isAdmin,
        CategoryStatus: categoryStatus,
    }

    encoded, err := sessionStore.Encode("ticpin_session", info)
    if err != nil {
        return err
    }

    // Set encrypted session cookie
    c.Cookie(&fiber.Cookie{
        Name:     "ticpin_session",
        Value:    encoded,
        HTTPOnly: true,  // JavaScript cannot access
        Secure:   true,
        SameSite: "Strict",
        Path:     "/",
        MaxAge:   7 * 24 * 60 * 60,
    })

    return nil
}

func GetSessionInfo(c *fiber.Ctx) (*SessionInfo, error) {
    sessionCookie := c.Cookies("ticpin_session")
    if sessionCookie == "" {
        return nil, errors.New("session not found")
    }

    var info SessionInfo
    if err := sessionStore.Decode("ticpin_session", sessionCookie, &info); err != nil {
        return nil, fmt.Errorf("session decode failed: %w", err)
    }

    return &info, nil
}
```

---

## 10. Fix Admin Seeding

### Current Implementation ❌
```go
// cmd/seed_admin/main.go
fmt.Println("Password: 12345678")  // Hardcoded!
hashed, _ := bcrypt.GenerateFromPassword([]byte("12345678"), bcrypt.DefaultCost)
```

### Fixed Implementation ✅
```go
// cmd/seed_admin/main.go
package main

import (
    "crypto/rand"
    "encoding/base64"
    "flag"
    "fmt"
    "log"
    "os"
    
    adminservice "ticpin-backend/services/admin"
)

func main() {
    email := flag.String("email", "", "Admin email")
    name := flag.String("name", "", "Admin name")
    phone := flag.String("phone", "", "Admin phone")
    flag.Parse()

    if *email == "" || *name == "" {
        log.Fatal("email and name are required")
    }

    // Generate secure random password
    password, err := generateSecurePassword(16)
    if err != nil {
        log.Fatalf("Failed to generate password: %v", err)
    }

    admin, err := adminservice.Create(*email, password, *name, *phone)
    if err != nil {
        log.Fatalf("Failed to create admin: %v", err)
    }

    // Output password only once during creation
    fmt.Println("=== ADMIN CREATED ===")
    fmt.Printf("Email: %s\n", admin.Email)
    fmt.Printf("Name: %s\n", admin.Name)
    fmt.Printf("Phone: %s\n", admin.Phone)
    fmt.Printf("TEMPORARY PASSWORD: %s\n", password)
    fmt.Println("")
    fmt.Println("⚠️  IMPORTANT: Change this password immediately after first login!")
    fmt.Println("⚠️  This password is displayed only once.")
    fmt.Println("⚠️  Do not share or commit this output.")
}

func generateSecurePassword(length int) (string, error) {
    bytes := make([]byte, length)
    if _, err := rand.Read(bytes); err != nil {
        return "", err
    }
    return base64.URLEncoding.EncodeToString(bytes), nil
}
```

---

## Deployment Checklist

- [ ] Generate and set `JWT_SECRET` environment variable
- [ ] Set `RAZORPAY_WEBHOOK_SECRET` from Razorpay dashboard
- [ ] Configure `ENV=production` 
- [ ] Set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`
- [ ] Set `SESSION_AUTH_KEY` and `SESSION_ENC_KEY` (32 bytes each)
- [ ] Update CORS allowed origins for production domains
- [ ] Remove all hardcoded development URLs
- [ ] Enable HTTPS/TLS for all endpoints
- [ ] Set up monitoring and alerting for security events
- [ ] Configure rate limiting appropriately for production
- [ ] Enable audit logging
- [ ] Test payment webhook signature verification
- [ ] Test slot locking with concurrent requests
- [ ] Verify all database indexes are created
- [ ] Run security scanning on CI/CD pipeline
- [ ] Set up secrets rotation policy

---

**Implementation Priority**: All CRITICAL issues must be fixed before any production deployment.

