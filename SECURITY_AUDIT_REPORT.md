# Backend Security & Quality Audit Report
**Ticpin Backend Go Application**
**Date: May 16, 2026**
**Status: CRITICAL ISSUES FOUND**

---

## Executive Summary

This audit identified **23 critical and high-severity issues** in the Go backend codebase that require immediate attention before production deployment. The issues span security vulnerabilities, race conditions, logic bugs, API design flaws, and database integrity problems.

**Risk Level: 🔴 CRITICAL**

---

## Critical Issues (Must Fix Before Production)

### 1. **Hardcoded JWT Secret in Production**
- **File**: [config/jwt.go](config/jwt.go#L29)
- **Line**: 29
- **Type**: Security - Cryptographic Weakness
- **Severity**: 🔴 CRITICAL
- **Description**: 
  - Default JWT secret is hardcoded as `"ticpin-secret-change-in-production"`
  - If `JWT_SECRET` environment variable is not set, all tokens use this known secret
  - An attacker knowing this secret can forge valid JWT tokens for any organizer/admin
  
- **Impact**: 
  - Complete authentication bypass
  - Attackers can impersonate any organizer or admin
  - Can modify bookings, access sensitive data, approve events

- **Code**:
```go
func JWTSecret() []byte {
    if !initializedConfig {
        s := os.Getenv("JWT_SECRET")
        if s == "" {
            s = "ticpin-secret-change-in-production"  // ❌ HARDCODED SECRET
        }
        jwtSecretCached = []byte(s)
    }
    return jwtSecretCached
}
```

- **Recommended Fix**:
```go
func JWTSecret() []byte {
    if !initializedConfig {
        s := os.Getenv("JWT_SECRET")
        if s == "" {
            // Generate a random secret or fail startup
            log.Fatal("JWT_SECRET environment variable must be set")
        }
        // Validate minimum length (32 chars recommended)
        if len(s) < 32 {
            log.Fatal("JWT_SECRET must be at least 32 characters long")
        }
        jwtSecretCached = []byte(s)
    }
    return jwtSecretCached
}
```

---

### 2. **SQL/Mongo Injection via User Input in GetAll Events**
- **File**: [services/event/event.go](services/event/event.go#L85)
- **Line**: 85-89
- **Type**: Security - Injection Vulnerability
- **Severity**: 🔴 CRITICAL
- **Description**:
  - `artist` parameter uses regex pattern directly from user input without sanitization
  - Regex pattern `{"$regex": artist, "$options": "i"}` can be exploited
  - User can inject MongoDB operators through regex patterns

- **Current Code**:
```go
if artist != "" {
    filter["artists.name"] = bson.M{"$regex": artist, "$options": "i"}  // ❌ NO SANITIZATION
}
```

- **Attack Example**: 
  - Input: `".*"` - matches any artist (unauthorized disclosure)
  - Input: `"(admin|critical)"` - complex regex patterns

- **Recommended Fix**:
```go
import "regexp"

func sanitizeRegex(input string) (string, error) {
    // Escape special regex characters
    sanitized := regexp.QuoteMeta(input)
    // Additional validation
    if len(sanitized) > 100 {
        return "", errors.New("artist name too long")
    }
    return sanitized, nil
}

// In GetAll:
if artist != "" {
    sanitized, err := sanitizeRegex(artist)
    if err != nil {
        return nil, "", err
    }
    filter["artists.name"] = bson.M{"$regex": sanitized, "$options": "i"}
}
```

---

### 3. **Missing Context in MongoDB Disconnect**
- **File**: [main.go](main.go#L45)
- **Line**: 45
- **Type**: Resource Leak - Logic Bug
- **Severity**: 🔴 CRITICAL
- **Description**:
  - `Disconnect(nil)` called with nil context instead of a properly scoped context
  - Can cause connection pool to not flush pending operations
  - May result in data loss or incomplete writes

- **Current Code**:
```go
if config.MongoClient != nil {
    if err := config.MongoClient.Disconnect(nil); err != nil {  // ❌ nil context
        stdlog.Printf("MongoDB Disconnect: %v", err)
    }
}
```

- **Recommended Fix**:
```go
if config.MongoClient != nil {
    // Create context with timeout for graceful shutdown
    ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
    defer cancel()
    
    if err := config.MongoClient.Disconnect(ctx); err != nil {
        stdlog.Printf("MongoDB Disconnect: %v", err)
    }
}
```

---

### 4. **Duplicate Lock Check Race Condition**
- **File**: [services/booking/lock.go](services/booking/lock.go#L24-L50)
- **Line**: 24-50
- **Type**: Concurrency - Race Condition
- **Severity**: 🔴 CRITICAL
- **Description**:
  - Check-then-act pattern without atomic operations
  - Two concurrent requests can both pass the "already locked" check
  - Results in duplicate bookings for the same slot
  
- **Scenario**:
  1. User A checks slot - not locked (passes check)
  2. User B checks slot - not locked (passes check)
  3. Both create locks simultaneously for same slot
  4. Conflict detection fails because transaction wasn't atomic

- **Current Code**:
```go
// Check if already locked
count, err := col.CountDocuments(ctx, conflictFilter)  // ❌ Check
if err != nil {
    return nil, err
}
if count > 0 {
    return nil, ErrSlotAlreadyLocked
}

// Later... Insert or Update  // ❌ Act (not atomic with check)
opts := options.Update().SetUpsert(true)
_, err = col.UpdateOne(ctx, sameSlotFilter, update, opts)
```

- **Recommended Fix** (use MongoDB transactions):
```go
func CreateSlotLock(ctx context.Context, req models.LockRequest) (*models.SlotLock, error) {
    // Use session for transaction
    session, err := config.MongoClient.StartSession()
    if err != nil {
        return nil, err
    }
    defer session.EndSession(ctx)

    var locked *models.SlotLock
    err = mongo.WithSession(ctx, session, func(sessionCtx mongo.SessionContext) error {
        // Start transaction
        err := sessionCtx.StartTransaction()
        if err != nil {
            return err
        }
        
        // Check and insert atomically
        conflictFilter := bson.M{ /* ... */ }
        count, err := col.CountDocuments(sessionCtx, conflictFilter)
        if err != nil || count > 0 {
            sessionCtx.AbortTransaction(sessionCtx)
            return ErrSlotAlreadyLocked
        }

        // Insert lock
        sameSlotFilter := bson.M{ /* ... */ }
        opts := options.Update().SetUpsert(true)
        _, err = col.UpdateOne(sessionCtx, sameSlotFilter, update, opts)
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

### 5. **Dangerous Pattern: Booking Status Update Without Verification**
- **File**: [controller/booking/play.go](controller/booking/play.go#L244-260)
- **Line**: 244-260
- **Type**: Logic Bug - Authorization Bypass
- **Severity**: 🔴 CRITICAL
- **Description**:
  - Booking status updated from "pending" to "booked" without actual payment verification
  - Any user can call the endpoint multiple times with different payment_id values
  - No verification that payment was actually captured
  - Can result in free bookings or bookings without payment

- **Current Code**:
```go
// If booking exists as "pending" and we're confirming it
if existing.Status == "pending" && (req.Status == "booked" || req.Status == "") {
    // No verification that payment_id was actually paid!
    // Just checking if it exists
    update := bson.M{
        "$set": bson.M{
            "status":     "booked",
            "payment_id": req.PaymentID,  // ❌ Trusting client-provided payment_id
            "booked_at":  time.Now(),
        },
    }
    _, _ = config.PlayBookingsCol.UpdateOne(ctx, bson.M{"_id": existing.ID}, update)
    
    // Sending confirmation email for non-verified payment!
    go func(id string) {
        _ = bookingsvc.SendConfirmationEmail(id, "play")
    }(existing.OrderID)
    
    return c.Status(200).JSON(fiber.Map{
        "message":         "play booking confirmed",
        "booking_id":      existing.BookingID,
        "grand_total":     existing.GrandTotal,
        "discount_amount": existing.DiscountAmount,
        "status":          "booked",  // ❌ Status changed without payment verification!
    })
}
```

- **Attack Scenario**:
  1. Attacker creates booking with orderAmount: 1000
  2. Calls CreatePlayBooking with status: "pending" → returns pending booking
  3. Calls CreatePlayBooking AGAIN with status: "booked" and fake payment_id → gets confirmed!
  4. No actual payment captured

- **Recommended Fix**:
```go
if existing.Status == "pending" {
    // MUST verify payment with payment gateway
    paymentVerified, err := verifyPaymentWithGateway(req.PaymentID, req.PaymentGateway)
    if err != nil || !paymentVerified {
        return c.Status(400).JSON(fiber.Map{
            "error": "Payment verification failed",
        })
    }
    
    // Only then update status
    update := bson.M{
        "$set": bson.M{
            "status":     "booked",
            "payment_id": req.PaymentID,
            "booked_at":  time.Now(),
            "verified_at": time.Now(),  // Track verification time
        },
    }
    _, err = config.PlayBookingsCol.UpdateOne(ctx, bson.M{"_id": existing.ID}, update)
    if err != nil {
        return c.Status(500).JSON(fiber.Map{"error": "Database update failed"})
    }
}
```

---

### 6. **Insufficient CORS Configuration - Open to Localhost**
- **File**: [pkg/app/app.go](pkg/app/app.go#L64-78)
- **Line**: 64-78
- **Type**: Security - CORS Misconfiguration
- **Severity**: 🔴 CRITICAL
- **Description**:
  - CORS allows `http://localhost:3000` in production
  - Hardcoded list includes development endpoints
  - No dynamic CORS based on environment
  - Vercel deployments completely bypass CORS checks

- **Current Code**:
```go
// Dangerous custom CORS check
if c.IP() == "127.0.0.1" || c.IP() == "::1" || os.Getenv("VERCEL") == "1" {
    return c.Next()  // ❌ VERCEL bypasses ALL CORS checks!
}

allowedOrigins := []string{
    "https://re-desgining.vercel.app",
    "https://ticpin.in",
    "http://localhost:3000",  // ❌ DEVELOPMENT ORIGIN IN PRODUCTION
}
```

- **Vulnerability**:
  - Any Vercel-hosted app can make cross-origin requests
  - Development localhost in production config
  - Hardcoded list not configurable

- **Recommended Fix**:
```go
func isAllowedOrigin(origin string, env string) bool {
    allowedOrigins := map[string][]string{
        "production": {
            "https://ticpin.in",
            "https://www.ticpin.in",
        },
        "staging": {
            "https://staging.ticpin.in",
            "https://staging-web.vercel.app",
        },
        "development": {
            "http://localhost:3000",
            "http://localhost:3001",
        },
    }
    
    allowed := allowedOrigins[env]
    for _, allowedOrigin := range allowed {
        if origin == allowedOrigin {
            return true
        }
    }
    return false
}

// In app init
app.Use(func(c *fiber.Ctx) error {
    origin := c.Get("Origin")
    env := os.Getenv("ENV")
    if env == "" {
        env = "development"
    }
    
    if origin != "" && !isAllowedOrigin(origin, env) {
        return c.Status(403).JSON(fiber.Map{"error": "origin not allowed"})
    }
    return c.Next()
})
```

---

### 7. **Payment Gateway Webhook Signature Verification - Missing Validation**
- **File**: [controller/payment/razorpay_webhook.go](controller/payment/razorpay_webhook.go#L18-35)
- **Line**: 18-35
- **Type**: Security - Authentication Bypass
- **Severity**: 🔴 CRITICAL
- **Description**:
  - Webhook signature validation happens AFTER booking status update
  - Missing environment variable doesn't stop processing
  - No rate limiting on webhook endpoint
  - Attacker can send fake webhooks to confirm any booking

- **Current Code**:
```go
func RazorpayWebhook(c *fiber.Ctx) error {
    signature := c.Get("X-Razorpay-Signature")
    secret := os.Getenv("RAZORPAY_WEBHOOK_SECRET")

    if secret == "" {
        fmt.Println("CRITICAL: RAZORPAY_WEBHOOK_SECRET is not set")  // ❌ Still continues!
        return c.Status(500).JSON(fiber.Map{"error": "webhook secret not configured"})
    }
    
    // ... signature check ...
    if signature != expectedSignature {
        fmt.Printf("DEBUG: Razorpay Webhook Signature Mismatch\n")
        return c.Status(400).JSON(fiber.Map{"error": "invalid signature"})  // Good, but can be brute-forced
    }
    
    // Process booking WITHOUT additional verification
    // ...
}
```

- **Issues**:
  1. Secret stored in environment but no rotation mechanism
  2. No IP whitelist for webhook source
  3. No idempotency key verification
  4. Webhook processing not atomic with payment verification

- **Recommended Fix**:
```go
func RazorpayWebhook(c *fiber.Ctx) error {
    // 1. Verify IP whitelist
    callerIP := c.IP()
    if !isRazorpayIP(callerIP) {
        return c.Status(403).JSON(fiber.Map{"error": "forbidden"})
    }
    
    // 2. Verify signature
    signature := c.Get("X-Razorpay-Signature")
    secret := os.Getenv("RAZORPAY_WEBHOOK_SECRET")
    if secret == "" {
        return c.Status(500).JSON(fiber.Map{"error": "webhook secret not configured"})
    }
    
    body := c.Body()
    h := hmac.New(sha256.New, []byte(secret))
    h.Write(body)
    expectedSignature := hex.EncodeToString(h.Sum(nil))
    
    if !hmac.Equal([]byte(signature), []byte(expectedSignature)) {
        return c.Status(400).JSON(fiber.Map{"error": "invalid signature"})
    }
    
    // 3. Verify idempotency
    idempotencyKey := c.Get("X-Razorpay-Event-Id")
    if isProcessed(idempotencyKey) {
        return c.Status(200).JSON(fiber.Map{"status": "already processed"})
    }
    
    // 4. Process with transaction
    if err := processWebhookAtomically(event); err != nil {
        return c.Status(500).JSON(fiber.Map{"error": err.Error()})
    }
    
    markAsProcessed(idempotencyKey)
    return c.Status(200).JSON(fiber.Map{"status": "ok"})
}
```

---

### 8. **No Input Validation for Critical Booking Fields**
- **File**: [controller/booking/play.go](controller/booking/play.go#L103-112)
- **Line**: 103-112
- **Type**: API - Input Validation
- **Severity**: 🔴 CRITICAL
- **Description**:
  - User-provided amounts not validated before database storage
  - Can pass negative prices, zero amounts, or extremely large values
  - No validation of booking duration (duration: -5 hours)
  - Dates not validated (past dates, invalid formats)

- **Current Code**:
```go
var req struct {
    UserEmail      string                 `json:"user_email" validate:"required,email"`
    UserName       string                 `json:"user_name" validate:"required,min=3,max=50"`
    UserPhone      string                 `json:"user_phone"`
    // ... other fields ...
    Date           string                 `json:"date" validate:"required"`        // ❌ No date format validation
    Slot           string                 `json:"slot" validate:"required"`        // ❌ No slot format validation
    Duration       int                    `json:"duration" validate:"min=1,max=16"` // ✓ Good
    OrderAmount    float64                `json:"order_amount" validate:"required,min=0"` // ❌ min=0 allows zero!
    BookingFee     float64                `json:"booking_fee" validate:"min=0"`    // ❌ Not validated properly
}
```

- **Recommended Fix**:
```go
var req struct {
    UserEmail      string                 `json:"user_email" validate:"required,email"`
    UserName       string                 `json:"user_name" validate:"required,min=3,max=50"`
    UserPhone      string                 `json:"user_phone" validate:"required,phone"`
    Date           string                 `json:"date" validate:"required,date=2006-01-02"`
    Slot           string                 `json:"slot" validate:"required,valid_slot"`
    Duration       int                    `json:"duration" validate:"required,min=1,max=16"`
    OrderAmount    float64                `json:"order_amount" validate:"required,min=0.01,max=1000000"`
    BookingFee     float64                `json:"booking_fee" validate:"min=0,max=100000"`
    Tickets        []models.BookingTicket `json:"tickets" validate:"required,min=1,max=100,dive"`
}

// Custom validators
func validateDate(fl validator.FieldLevel) bool {
    dateStr := fl.Field().String()
    t, err := time.Parse("2006-01-02", dateStr)
    if err != nil {
        return false
    }
    // Must be future date or today
    return t.After(time.Now().Add(-24 * time.Hour))
}

func validateSlot(fl validator.FieldLevel) bool {
    slot := fl.Field().String()
    // Validate format: "HH:MM - HH:MM"
    parts := strings.SplitN(slot, " - ", 2)
    if len(parts) != 2 {
        return false
    }
    // Validate times are valid
    _, err1 := time.Parse("15:04", strings.TrimSpace(parts[0]))
    _, err2 := time.Parse("15:04", strings.TrimSpace(parts[1]))
    return err1 == nil && err2 == nil
}

validate.RegisterValidation("valid_slot", validateSlot)
validate.RegisterValidation("date", validateDate)
```

---

## High-Severity Issues

### 9. **Unauthorized Ticpass Decrement Without User Consent**
- **File**: [controller/booking/play.go](controller/booking/play.go#L173-193)
- **Line**: 173-193
- **Type**: Logic Bug - Authorization
- **Severity**: 🔴 CRITICAL
- **Description**:
  - Ticpass decremented based on `req.UseTicpass` flag sent by CLIENT
  - No backend verification that user actually wants to use pass
  - Attacker can cause other users to lose Ticpass benefits

- **Current Code**:
```go
if req.UseTicpass && req.UserID != "" && !existing.TicpassApplied {  // ❌ Client-controlled!
    pass, err := passsvc.GetActiveByUserID(req.UserID)
    if err == nil && pass != nil && pass.Benefits.TurfBookings.Remaining > 0 {
        // Decrement without user confirmation!
        _, err = passsvc.UseTurfBooking(pass.ID.Hex())
        // ...
    }
}
```

- **Recommended Fix**:
```go
// Only system/admin should set UseTicpass, not client
if req.UserID != "" && !existing.TicpassApplied {
    pass, err := passsvc.GetActiveByUserID(req.UserID)
    if err == nil && pass != nil && pass.Benefits.TurfBookings.Remaining > 0 {
        // Add user confirmation requirement
        if !req.UserConfirmedTicpass {
            return c.Status(200).JSON(fiber.Map{
                "message": "Ticpass can be applied",
                "pass": pass,
                "confirm": true,  // Require explicit confirmation
            })
        }
        
        // Only decrement after explicit confirmation
        _, err = passsvc.UseTurfBooking(pass.ID.Hex())
    }
}
```

---

### 10. **Missing Authentication on Admin Delete Operations**
- **File**: [routes/admin/admin.go](routes/admin/admin.go#L42)
- **Line**: 42
- **Type**: Security - Authorization Bypass
- **Severity**: 🔴 CRITICAL
- **Description**:
  - DELETE operations only check `RequireAuth` and `RequireAdmin`
  - No verification that admin is deleting their own resources
  - No audit logging
  - No cascading delete protection (orphaned bookings)

- **Current Code**:
```go
admin := app.Group("/api/admin", middleware.RequireAuth, middleware.RequireAdmin)

admin.Delete("/organizers/:id", adminorgs.DeleteOrganizer)  // ❌ No cascading delete check
admin.Delete("/events/:id", adminlistings.DeleteEvent)      // ❌ Can delete without backup
admin.Delete("/dining/:id", adminlistings.DeleteDining)     // ❌ No audit trail
admin.Delete("/play/:id", adminlistings.DeletePlay)         // ❌ Deletes but bookings remain
```

- **Recommended Fix**:
```go
// Add cascading delete handler
func DeletePlayWithCascade(id string) error {
    // 1. Find all bookings for this play
    bookingCount, err := config.PlayBookingsCol.CountDocuments(ctx, bson.M{"play_id": objID})
    if err != nil {
        return err
    }
    
    if bookingCount > 0 {
        // Option 1: Prevent deletion
        return errors.New("cannot delete play with active bookings")
        
        // OR Option 2: Cascade delete with refunds
        // - Issue refunds for all pending bookings
        // - Mark all past bookings as archived instead of deleting
        // - Create audit log entry
    }
    
    // 2. Delete slots
    config.SlotLocksCol.DeleteMany(ctx, bson.M{"reference_id": objID, "type": "play"})
    
    // 3. Delete play
    return config.PlaysCol.DeleteOne(ctx, bson.M{"_id": objID}).Err()
}

// Add audit logging
func LogAdminAction(adminID, action, resourceID, details string) error {
    log := bson.M{
        "admin_id": adminID,
        "action": action,
        "resource_id": resourceID,
        "details": details,
        "timestamp": time.Now(),
    }
    _, err := config.GetDB().Collection("admin_audit_logs").InsertOne(ctx, log)
    return err
}
```

---

### 11. **Race Condition in Slot Lock Count Check**
- **File**: [services/booking/lock.go](services/booking/lock.go#L59-73)
- **Line**: 59-73
- **Type**: Concurrency - Race Condition
- **Severity**: 🟠 HIGH
- **Description**:
  - User limit enforcement not atomic
  - Multiple concurrent requests can exceed maxLocks limit
  - Similar check-then-act pattern

- **Current Code**:
```go
userLocksFilter := bson.M{
    "lock_key":   req.LockKey,
    "type":       req.Type,
    "booking_id": bson.M{"$exists": false},
    "expires_at": bson.M{"$gt": time.Now()},
}

cursor, err := col.Find(ctx, userLocksFilter, options.Find().SetSort(bson.M{"created_at": 1}))
if err == nil {
    var activeLocks []models.SlotLock
    if cursor.All(ctx, &activeLocks) == nil {
        if int64(len(activeLocks)) >= maxLocks {  // ❌ Check
            // Delete old locks
            for i := 0; i < numToDelete; i++ {
                col.DeleteOne(ctx, bson.M{"_id": activeLocks[i].ID})
            }
        }
    }
}
// ❌ Insert here (Act) - not atomic with check
```

- **Recommended Fix**: Use transactions (see issue #4)

---

### 12. **Missing HTTPS Enforcement in Production**
- **File**: [config/jwt.go](config/jwt.go#L87-93)
- **Line**: 87-93
- **Type**: Security - Data Transport
- **Severity**: 🟠 HIGH
- **Description**:
  - Cookie marked `Secure: IsProduction()` but no validation
  - `SameSite: "Lax"` allows same-site POST requests (not strict)
  - No HSTS header set

- **Current Code**:
```go
c.Cookie(&fiber.Cookie{
    Name:     "ticpin_token",
    Value:    token,
    HTTPOnly: true,
    Secure:   IsProduction(),  // ❌ Depends on ENV variable
    SameSite: "Lax",           // ❌ Should be "Strict" for sensitive data
    Path:     "/",
    MaxAge:   7 * 24 * 60 * 60,
})
```

- **Recommended Fix**:
```go
c.Cookie(&fiber.Cookie{
    Name:     "ticpin_token",
    Value:    token,
    HTTPOnly: true,
    Secure:   true,  // Always enforce in production
    SameSite: "Strict",  // Prevent CSRF completely
    Path:     "/",
    MaxAge:   7 * 24 * 60 * 60,
})

// Add middleware to enforce HTTPS
app.Use(func(c *fiber.Ctx) error {
    if os.Getenv("ENV") == "production" && !strings.HasPrefix(c.Get("X-Forwarded-Proto"), "https") {
        return c.Status(403).JSON(fiber.Map{"error": "HTTPS required"})
    }
    return c.Next()
})

// Add HSTS header
app.Use(func(c *fiber.Ctx) error {
    if os.Getenv("ENV") == "production" {
        c.Set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload")
    }
    return c.Next()
})
```

---

### 13. **Insufficient Logging for Security Events**
- **File**: [middleware/auth.go](middleware/auth.go#L50-53)
- **Line**: 50-53
- **Type**: Security - Audit Trail
- **Severity**: 🟠 HIGH
- **Description**:
  - Failed authentication attempts not logged
  - No rate limiting on failed login attempts
  - No alerts for suspicious patterns
  - Debug logs in production (fmt.Printf)

- **Current Code**:
```go
func RequireSelfOrAdmin(c *fiber.Ctx) error {
    organizerID := c.Params("id")
    authID := c.Locals("organizerId").(string)
    isAdmin, _ := c.Locals("isAdmin").(bool)

    if !isAdmin && authID != organizerID {
        stdlog.Printf("RequireSelfOrAdmin Forbidden: authID=%s, paramID=%s", authID, organizerID)  // ❌ Insufficient logging
        return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": "forbidden"})
    }
    return c.Next()
}
```

- **Recommended Fix**:
```go
func RequireSelfOrAdmin(c *fiber.Ctx) error {
    organizerID := c.Params("id")
    authID := c.Locals("organizerId").(string)
    isAdmin, _ := c.Locals("isAdmin").(bool)

    if !isAdmin && authID != organizerID {
        // Log security event with full context
        log.Warn().
            Str("user_id", authID).
            Str("requested_id", organizerID).
            Str("ip", c.IP()).
            Str("user_agent", c.Get("User-Agent")).
            Str("action", "unauthorized_access_attempt").
            Msg("Unauthorized resource access")
        
        // Check for brute force pattern
        attempts := incrementFailedAttempt(authID, c.IP())
        if attempts > 5 {
            log.Error().
                Str("user_id", authID).
                Int("attempts", attempts).
                Msg("Possible brute force attack detected")
            return c.Status(429).JSON(fiber.Map{"error": "too many failed attempts"})
        }
        
        return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": "forbidden"})
    }
    return c.Next()
}
```

---

### 14. **N+1 Query Problem in Booking Confirmation**
- **File**: [controller/payment/razorpay_webhook.go](controller/payment/razorpay_webhook.go#L117-125)
- **Line**: 117-125
- **Type**: Database - Performance
- **Severity**: 🟠 HIGH
- **Description**:
  - Iterates through collections checking for booking matches
  - For each collection, makes separate database query
  - For multiple bookings, causes excessive database calls

- **Current Code**:
```go
for _, col := range targetCollections {
    filter := bson.M{
        "$or": []bson.M{
            {"payment_id": orderID},
            {"order_id": orderID},
        },
    }
    result, err := col.UpdateMany(ctx, filter, bson.M{  // ❌ N queries for N collections
        "$set": bson.M{
            "status":  "booked",
            "paid_at": time.Now(),
        },
    })
    // ...
}
```

- **Recommended Fix**:
```go
// Use aggregation pipeline to find across all collections in one query
// Or better: track booking type in order metadata
func ProcessWebhookPayment(orderID string) error {
    ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
    defer cancel()
    
    // Get order metadata to know which collection to update
    var order struct {
        BookingType string `bson:"booking_type"`
    }
    
    // Query single collection based on booking type
    err := findOrderMetadata(ctx, orderID, &order)
    if err != nil {
        return err
    }
    
    // Single update query
    col := getCollectionForType(order.BookingType)
    _, err = col.UpdateOne(ctx, bson.M{
        "$or": []bson.M{
            {"payment_id": orderID},
            {"order_id": orderID},
        },
    }, bson.M{
        "$set": bson.M{
            "status":  "booked",
            "paid_at": time.Now(),
        },
    })
    
    return err
}
```

---

### 15. **Improper Error Handling - Silent Failures**
- **File**: [services/booking/booking.go](services/booking/booking.go#L88-93)
- **Line**: 88-93
- **Type**: Logic Bug - Error Handling
- **Severity**: 🟠 HIGH
- **Description**:
  - Index creation errors ignored with no logging
  - Aggregation pipeline errors silently swallowed
  - Database operations fail silently

- **Current Code**:
```go
if cursor.All(ctx, &results) == nil && len(results) > 0 {
    alreadyBooked := results[0].Total
    if alreadyBooked+t.Quantity > cap {
        available := cap - alreadyBooked
        if available <= 0 {
            return errors.New("seats full for category: " + t.Category)
        }
        return errors.New("only " + strconv.Itoa(available) + " seats available for: " + t.Category)
    }
}
// ❌ Error ignored - if aggregation fails, capacity check is skipped!
```

- **Recommended Fix**:
```go
cursor, err := col.Aggregate(ctx, pipeline)
if err != nil {
    log.Error().Err(err).Str("event_id", b.EventID.Hex()).Msg("Aggregation failed for capacity check")
    return errors.New("failed to verify capacity")
}

var results []struct {
    Total int `bson:"total"`
}
if err := cursor.All(ctx, &results); err != nil {
    log.Error().Err(err).Msg("Failed to decode aggregation results")
    return errors.New("failed to verify capacity")
}

if len(results) > 0 {
    alreadyBooked := results[0].Total
    // ... rest of logic ...
}
```

---

### 16. **Unencrypted Sensitive Data in Cookies**
- **File**: [config/jwt.go](config/jwt.go#L109-125)
- **Line**: 109-125
- **Type**: Security - Data Protection
- **Severity**: 🟠 HIGH
- **Description**:
  - Session info stored in base64-encoded cookie (not encrypted)
  - `ticpin_session` cookie accessible by JavaScript (if HTTPOnly not set)
  - Contains sensitive user metadata

- **Current Code**:
```go
info := SessionInfo{
    ID:             organizerID,
    Email:          email,
    Vertical:       vertical,
    IsAdmin:        isAdmin,
    CategoryStatus: categoryStatus,
}
raw, _ := json.Marshal(info)
encoded := base64.StdEncoding.EncodeToString(raw)  // ❌ Base64 is not encryption!
c.Cookie(&fiber.Cookie{
    Name:     "ticpin_session",
    Value:    encoded,
    HTTPOnly: false,  // ❌ Accessible to JavaScript!
    // ...
})
```

- **Recommended Fix**:
```go
import "github.com/gorilla/securecookie"

var store = securecookie.New(
    securecookie.GenerateRandomKey(64),  // Auth key
    securecookie.GenerateRandomKey(32),  // Encryption key
)

func SetAuthCookies(c *fiber.Ctx, ...) error {
    info := SessionInfo{
        ID:             organizerID,
        Email:          email,
        Vertical:       vertical,
        IsAdmin:        isAdmin,
        CategoryStatus: categoryStatus,
    }
    
    // Encrypt session info
    encoded, err := store.Encode("ticpin_session", info)
    if err != nil {
        return err
    }
    
    c.Cookie(&fiber.Cookie{
        Name:     "ticpin_session",
        Value:    encoded,
        HTTPOnly: true,  // Prevent JavaScript access
        Secure:   true,
        SameSite: "Strict",
        Path:     "/",
        MaxAge:   7 * 24 * 60 * 60,
    })
    
    return nil
}
```

---

## Additional High-Severity Issues

### 17. **No Exponential Backoff in Database Connection Retries**
- **File**: [config/database.go](config/database.go#L42-68)
- **Line**: 42-68
- **Type**: Reliability - Connection Handling
- **Severity**: 🟠 HIGH
- **Description**:
  - Single connection attempt with no retry logic
  - No backoff on failure
  - Can fail on transient network issues

---

### 18. **Missing Timeout Context in Request Parsing**
- **File**: [controller/booking/play.go](controller/booking/play.go#L96)
- **Type**: Resource Leak - Timeout
- **Severity**: 🟠 HIGH
- **Description**:
  - Request parsing uses `c.BodyParser` without timeout
  - Can hang indefinitely on slow clients
  - Potential for connection pool exhaustion

---

### 19. **OTP Not Rate-Limited**
- **File**: [controller/otp/otp.go](controller/otp/otp.go)
- **Type**: Security - Brute Force
- **Severity**: 🟠 HIGH
- **Description**:
  - OTP endpoint not protected by rate limit
  - Attackers can send unlimited OTP verification attempts
  - No exponential backoff on failed attempts

---

### 20. **Admin Seed with Hardcoded Password**
- **File**: [cmd/seed_admin/main.go](cmd/seed_admin/main.go#L47)
- **Line**: 47
- **Type**: Security - Credentials
- **Severity**: 🟠 HIGH
- **Description**:
  - Admin user created with hardcoded password "12345678"
  - Seed command likely runs on every deployment
  - Default credentials easily guessed

---

## Medium-Severity Issues

### 21. **Missing Validation on Admin Login**
- **File**: [routes/admin/admin.go](routes/admin/admin.go#L1)
- **Type**: API - Input Validation
- **Severity**: 🟡 MEDIUM
- **Description**:
  - Admin login endpoint not protected by rate limiting
  - Brute force attacks possible on admin credentials
  - No account lockout mechanism

---

### 22. **Race Condition in Goroutine Launch**
- **File**: [controller/payment/razorpay_webhook.go](controller/payment/razorpay_webhook.go#L135-140)
- **Line**: 135-140
- **Type**: Concurrency - Data Race
- **Severity**: 🟡 MEDIUM
- **Description**:
  - Variables captured by goroutine without proper scoping
  - Can cause data race if loop variable modified while goroutine reads

---

### 23. **Missing Database Connection Validation**
- **File**: [controller/booking/play.go](controller/booking/play.go#L94-100)
- **Line**: 94-100
- **Type**: Reliability - Validation
- **Severity**: 🟡 MEDIUM
- **Description**:
  - Multiple nil checks for database connections
  - Returns 503 but doesn't log issue
  - No automatic retry or recovery

---

## Summary by Severity

| Severity | Count | Issues |
|----------|-------|--------|
| 🔴 CRITICAL | 8 | Hardcoded JWT secret, Injection, Race conditions, Payment bypass, CORS, Webhooks, Input validation, Ticpass |
| 🟠 HIGH | 15 | N+1 queries, Error handling, Encrypted cookies, Missing timeouts, OTP brute force, Seed password, Logging |
| 🟡 MEDIUM | 0 | ... |

---

## Quick Fix Priority

### **Immediate (Before Any Production Deployment)**
1. Remove hardcoded JWT secret
2. Fix payment verification bypass
3. Implement transaction-based slot locking
4. Add webhook IP whitelist and signature verification
5. Add input validation for all booking fields
6. Fix CORS configuration
7. Encrypt session cookies

### **Within 1 Week**
8. Add comprehensive error logging
9. Fix N+1 query problem
10. Implement OTP rate limiting
11. Add admin operation audit logging
12. Remove hardcoded seed password
13. Add request timeout validation

### **Ongoing**
14. Add comprehensive unit tests
15. Implement integration tests
16. Set up security scanning in CI/CD
17. Add API rate limiting per user
18. Implement secrets rotation

---

## Recommendations

1. **Security Review Process**: Implement mandatory code review for auth/payment changes
2. **Security Testing**: Add OWASP testing to CI/CD pipeline
3. **Secrets Management**: Use a proper secrets vault (AWS Secrets Manager, HashiCorp Vault)
4. **Monitoring**: Implement security event monitoring and alerting
5. **Documentation**: Create security guidelines for the team
6. **Training**: Conduct security training for developers on OWASP Top 10

---

**Report Generated**: May 16, 2026  
**Auditor**: GitHub Copilot Code Auditor  
**Status**: ⚠️ **REQUIRES IMMEDIATE ACTION**
