# 🚀 BACKEND AUDIT - ACTION ITEMS & FIXES
**Priority**: CRITICAL → HIGH → MEDIUM → LOW  
**Estimated Time**: 2-4 hours total  

---

## 🔴 CRITICAL (Fix Immediately - 30 mins)

### #1 CORS Vercel Bypass
**File**: `Back/pkg/app/app.go`  
**Lines**: 96-120  
**Issue**: Production deployments on Vercel skip ALL CORS checks

**Current Code**:
```go
if c.IP() == "127.0.0.1" || c.IP() == "::1" || os.Getenv("VERCEL") == "1" {
    return c.Next()  // ❌ Allows any origin!
}
```

**Fixed Code**:
```go
// Security Middleware - CORS with Vercel support
app.Use(func(c *fiber.Ctx) error {
    origin := c.Get("Origin")
    
    // Allow no-origin requests (server-to-server)
    if origin == "" {
        return c.Next()
    }
    
    // Check if origin is allowed
    allowedOrigins := []string{
        "https://ticpin.in",
        "https://re-desgining.vercel.app",
    }
    
    // Check localhost in development
    if !IsProduction() {
        allowedOrigins = append(allowedOrigins, "http://localhost:3000")
    }
    
    allowed := false
    for _, allowedOrigin := range allowedOrigins {
        if origin == allowedOrigin {
            allowed = true
            break
        }
    }
    
    if !allowed {
        fmt.Printf("SECURITY: Rejected request from origin: %s\n", origin)
        return c.Status(403).JSON(fiber.Map{"error": "origin not allowed"})
    }
    
    return c.Next()
})
```

**Test**:
```bash
# Should be rejected
curl -H "Origin: https://evil.com" https://api.ticpin.in/api/test

# Should be accepted
curl -H "Origin: https://ticpin.in" https://api.ticpin.in/api/test
```

---

### #2 Admin Seed Password
**File**: `Back/cmd/seed_admin/main.go`  
**Issue**: Hardcoded weak password in code

**Current Code**:
```bash
# ❌ HARDCODED
ADMIN_EMAIL=23cs139@kpriet.ac.in
ADMIN_PASSWORD=12345678
```

**Fix Steps**:
1. Generate secure password:
```bash
openssl rand -base64 32
# Output: 8w7xK9pQ2m5nR3vL6jT1sF4bD9hZ8cW3kN7vM2qP5r=
```

2. Set as environment variable:
```bash
export ADMIN_PASSWORD="8w7xK9pQ2m5nR3vL6jT1sF4bD9hZ8cW3kN7vM2qP5r="
```

3. In code, read from env (already done - just verify):
```go
// ✅ GOOD - Already implemented correctly
adminPass := os.Getenv("ADMIN_PASSWORD")
if adminPass == "" {
    log.Fatal("ADMIN_PASSWORD must be set")
}
```

4. Never hardcode, always use:
```bash
# Local dev setup script
cat > .env.local << EOF
ADMIN_EMAIL=admin@ticpin.in
ADMIN_PASSWORD=$(openssl rand -base64 32)
JWT_SECRET=$(openssl rand -base64 32)
REDIS_PASSWORD=$(openssl rand -base64 16)
EOF

# Load before running
source .env.local
go run main.go
```

**Verification**:
```bash
# Verify password is NOT in code
grep -r "12345678" Back/cmd/
# Should return: No results

# Verify it's from env
echo $ADMIN_PASSWORD  # Should show secure string
```

---

## 🔴 HIGH (Fix Soon - 1 hour)

### #3 Silent Database Failures
**Files**: 
- `Back/controller/booking/play.go` (lines 192, 217, 266, 312, 494)
- `Back/controller/booking/dining.go` (similar pattern)

**Issue**: Database errors are silently ignored
```go
// ❌ BAD
_, _ = config.PlayBookingsCol.UpdateOne(ctx, bson.M{"_id": existing.ID}, update)
```

**Example Fix** (play.go line 192):
```go
// ✅ GOOD
result, err := config.PlayBookingsCol.UpdateOne(ctx, bson.M{"_id": existing.ID}, updateWithTicpass)
if err != nil {
    fmt.Printf("ERROR: Failed to update booking with ticpass: %v\n", err)
    // Continue anyway, booking is already created
    // But log it for monitoring
}
if result.ModifiedCount > 0 {
    fmt.Printf("Updated booking %s with ticpass\n", existing.ID.Hex())
}
```

**Script to Find All**:
```bash
cd Back
grep -n "_, _.*UpdateOne\|_, _.*UpdateMany\|_, _.*DeleteOne\|_, _.*DeleteMany" controller/**/*.go
```

**Fix Pattern**:
```go
// Replace this pattern everywhere:
_, _ = collection.UpdateOne(...)

// With this:
result, err := collection.UpdateOne(...)
if err != nil {
    fmt.Printf("ERROR in [function]: %v\n", err)
    // Handle appropriately
}
```

---

### #4 OTP Brute Force Protection
**File**: `Back/controller/organizer/organizer.go` (VerifyOTP function)  
**Issue**: No rate limiting on OTP verification attempts

**Fix**: Add rate limiting cache
```go
// In cache/cache.go - add OTP tracking
type OTPAttempt struct {
    Email        string
    FailedCount  int
    LastAttempt  time.Time
    LockedUntil  time.Time
}

// In VerifyOTP
func VerifyOTP(c *fiber.Ctx) error {
    var req struct {
        Email string `json:"email"`
        OTP   string `json:"otp"`
    }
    
    if err := c.BodyParser(&req); err != nil {
        return c.Status(400).JSON(fiber.Map{"error": err.Error()})
    }
    
    // ✅ NEW: Check if locked
    lockKey := "otp:locked:" + req.Email
    if locked, _ := cache.GlobalCache.Get(lockKey); locked != nil {
        lockedUntil := locked.(time.Time)
        if time.Now().Before(lockedUntil) {
            minutesLeft := int(time.Until(lockedUntil).Minutes())
            return c.Status(429).JSON(fiber.Map{
                "error": fmt.Sprintf("Too many failed attempts. Try again in %d minutes", minutesLeft),
            })
        }
    }
    
    org, err := organizersvc.VerifyOTP(req.Email, req.OTP)
    if err != nil {
        // ✅ NEW: Track failed attempt
        attemptsKey := "otp:attempts:" + req.Email
        attempts := 1
        if existing, _ := cache.GlobalCache.Get(attemptsKey); existing != nil {
            attempts = existing.(int) + 1
        }
        
        if attempts >= 5 {
            // Lock for 15 minutes
            cache.GlobalCache.Set(lockKey, time.Now().Add(15*time.Minute), 15*time.Minute)
            return c.Status(429).JSON(fiber.Map{
                "error": "Too many failed attempts. Account locked for 15 minutes",
            })
        }
        
        cache.GlobalCache.Set(attemptsKey, attempts, 30*time.Minute)
        return c.Status(400).JSON(fiber.Map{"error": "invalid otp"})
    }
    
    // ✅ NEW: Clear on success
    cache.GlobalCache.Delete("otp:attempts:" + req.Email)
    cache.GlobalCache.Delete("otp:locked:" + req.Email)
    
    // ... rest of code
}
```

---

## 🟡 MEDIUM (Next Sprint - 1-2 hours)

### #5 Session Cookie HTTPOnly Flag
**File**: `Back/config/jwt.go:146-150`  
**Issue**: Session cookie accessible via JavaScript

**Current**:
```go
c.Cookie(&fiber.Cookie{
    Name:     "ticpin_session",
    Value:    encoded,
    HTTPOnly: false,  // ❌ Accessible to JS
    ...
})
```

**Decision**: 
- If frontend NEEDS session info → keep `HTTPOnly: false` (current setup)
- If frontend can use `/api/auth/session` endpoint → set `HTTPOnly: true`

**Recommended Fix** (add secure endpoint):
```go
// In middleware/auth.go
func GetSessionInfo(c *fiber.Ctx) error {
    organizerId, _ := c.Locals("organizerId").(string)
    email, _ := c.Locals("email").(string)
    isAdmin, _ := c.Locals("isAdmin").(bool)
    
    return c.JSON(fiber.Map{
        "id":      organizerId,
        "email":   email,
        "isAdmin": isAdmin,
    })
}

// In routes/organizer/organizer.go
router.Get("/session", middleware.RequireAuth, GetSessionInfo)
```

Then set `HTTPOnly: true` in jwt.go:
```go
c.Cookie(&fiber.Cookie{
    Name:     "ticpin_session",
    Value:    encoded,
    HTTPOnly: true,  // ✅ More secure
    ...
})
```

---

### #6 Comprehensive Input Validation
**Issue**: Not all endpoints validate input thoroughly

**Areas to Add Validation**:

1. **Search Endpoints**:
```go
// ❌ BEFORE
artist := c.Query("artist", "")
filter["artists.name"] = bson.M{"$regex": artist}

// ✅ AFTER
artist := c.Query("artist", "")
if len(artist) > 100 {
    return c.Status(400).JSON(fiber.Map{"error": "search term too long"})
}

sanitized := regexp.QuoteMeta(artist)
filter["artists.name"] = bson.M{"$regex": "^" + sanitized, "$options": "i"}
```

2. **Number Ranges**:
```go
// ✅ ADD
price, _ := strconv.ParseFloat(c.Query("price"), 64)
if price < 0 || price > 100000 {
    return c.Status(400).JSON(fiber.Map{"error": "invalid price range"})
}

capacity, _ := strconv.Atoi(c.Query("capacity"))
if capacity < 1 || capacity > 1000 {
    return c.Status(400).JSON(fiber.Map{"error": "invalid capacity"})
}
```

3. **Date Validation**:
```go
// ✅ ADD
dateStr := c.Query("date")
date, err := time.Parse("2006-01-02", dateStr)
if err != nil {
    return c.Status(400).JSON(fiber.Map{"error": "invalid date format (YYYY-MM-DD)"})
}
if date.Before(time.Now()) {
    return c.Status(400).JSON(fiber.Map{"error": "date must be in future"})
}
```

---

## 🟢 LOW (Polish - 30 mins)

### #7 Better Error Messages with Logging
**Current**:
```go
// ❌ BAD - Leaks details
return c.Status(500).JSON(fiber.Map{
    "error": "Failed to decode existing booking: " + err.Error(),
})
```

**Better**:
```go
// ✅ GOOD - Generic message + detailed log
if err != nil {
    log.Printf("ERROR in CreatePlayBooking at line 156: %v", err)
    return c.Status(500).JSON(fiber.Map{
        "error": "Failed to process booking request",
    })
}
```

---

### #8 Context Timeout Safety
**Pattern**: Ensure context is properly used

```go
// ✅ GOOD PATTERN
ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
defer cancel()

resultChan := make(chan interface{})
go func() {
    // Do work
    resultChan <- result
}()

select {
case <-ctx.Done():
    return ctx.Err()  // ✅ Respects timeout
case result := <-resultChan:
    return result
}
```

---

## 📋 IMPLEMENTATION CHECKLIST

### Phase 1: Critical Fixes (Now)
- [ ] Fix CORS Vercel bypass
  - [ ] Test with `https://evil.com`
  - [ ] Test with `https://ticpin.in`
  - [ ] Deploy and verify
  
- [ ] Remove hardcoded admin password
  - [ ] Generate secure password
  - [ ] Store in `.env.local`
  - [ ] Verify code doesn't contain password
  
- [ ] Fix silent database failures
  - [ ] Search for all `_, _` patterns
  - [ ] Add error handling
  - [ ] Test by breaking DB connection

### Phase 2: High Priority (This Week)
- [ ] Add OTP brute force protection
  - [ ] Implement attempt tracking
  - [ ] Test with 10 failed attempts
  - [ ] Verify lock works for 15 minutes
  
- [ ] Replace error message pattern
  - [ ] Search for all detailed error messages
  - [ ] Replace with generic + logging
  - [ ] Test error logging works

### Phase 3: Medium Priority (Next Sprint)
- [ ] Make session cookie HTTPOnly
  - [ ] Create `/api/auth/session` endpoint
  - [ ] Update frontend to use endpoint
  - [ ] Enable HTTPOnly flag
  
- [ ] Add comprehensive input validation
  - [ ] Add length checks
  - [ ] Add range checks
  - [ ] Add format checks
  - [ ] Update API docs

### Phase 4: Testing
- [ ] Unit tests for new validation
- [ ] Integration tests for CORS
- [ ] Security tests for brute force protection
- [ ] Load tests to verify performance

---

## 🧪 TESTING COMMANDS

### Test CORS Fix
```bash
# Should be rejected (403)
curl -X OPTIONS https://api.ticpin.in/api/plays \
  -H "Origin: https://evil.com" \
  -v

# Should be accepted (200)
curl -X OPTIONS https://api.ticpin.in/api/plays \
  -H "Origin: https://ticpin.in" \
  -v
```

### Test OTP Protection
```bash
# Attempt 1-4: Should succeed
for i in {1..4}; do
  curl -X POST http://localhost:9000/api/organizer/dining/verify \
    -H "Content-Type: application/json" \
    -d '{"email":"test@example.com","otp":"000000"}'
done

# Attempt 5: Should be locked
curl -X POST http://localhost:9000/api/organizer/dining/verify \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","otp":"000000"}'
# Should return 429 with lock message
```

### Test Error Handling
```bash
# Kill MongoDB temporarily
sudo systemctl stop mongod

# Make API request - should handle gracefully
curl http://localhost:9000/api/plays

# Restart MongoDB
sudo systemctl start mongod
```

---

## 📊 RISK ASSESSMENT

### Before Fixes
| Area | Risk | Impact |
|------|------|--------|
| CORS | 🔴 HIGH | Any origin can access API |
| Auth | 🟢 LOW | Proper token validation |
| Cache | ✅ FIXED | All working correctly |
| Validation | 🟡 MEDIUM | Some bypasses possible |
| Errors | 🟡 MEDIUM | Information leakage |

### After Fixes
| Area | Risk | Impact |
|------|------|--------|
| CORS | 🟢 LOW | Only whitelisted origins |
| Auth | 🟢 LOW | Protected properly |
| Cache | ✅ FIXED | All working correctly |
| Validation | 🟢 LOW | Comprehensive checks |
| Errors | 🟢 LOW | No info leakage |

---

## 📝 COMMIT MESSAGE TEMPLATE

```
backend: Fix critical security issues

BREAKING: CORS configuration now validates origins properly

- Fix: CORS Vercel bypass allowing any origin (CRITICAL)
- Fix: Admin seed password no longer hardcoded (HIGH)
- Fix: Silent database failures now handled (HIGH)
- Add: OTP brute force protection (HIGH)
- Add: Comprehensive input validation (MEDIUM)
- Improve: Error messages without leaking details (LOW)

Fixes #123, #124, #125
```

---

**Total Estimated Time**: 2-4 hours  
**Difficulty**: Easy to Medium  
**Testing Time**: 1 hour  
**Deployment**: Low risk if tested properly
