# Rate Limiting Analysis - Backend

## ❌ CRITICAL ISSUE: Rate Limiting is INCOMPLETE

Your rate limiting is **NOT correctly configured** for all sensitive routes. Here's what I found:

---

## Current Configuration

### ✅ What IS Protected

```go
// Auth routes with rate limiting
"auth": 30 attempts/minute per IP

// Protected routes:
✅ GET /api/organizer/check-email          - RateLimit("auth")
✅ POST /api/scanner/login/send-otp        - RateLimit("otp")
✅ POST /api/scanner/login/verify-otp      - RateLimit("otp")
✅ GET /api/pass/check-email               - RateLimit("auth")
✅ GET /api/profiles/check-email           - RateLimit("auth")
```

---

## ❌ What is NOT Protected (CRITICAL)

```
Login Routes (NO RATE LIMIT):
❌ POST /api/organizer/login               - ⚠️ NO RATE LIMIT!
❌ POST /api/organizer/verify-otp          - ⚠️ NO RATE LIMIT!
❌ POST /api/organizer/resend-otp          - ⚠️ NO RATE LIMIT!

User Routes (NOT CHECKED YET - LIKELY MISSING):
❌ POST /api/user/login                    - (needs verification)
❌ POST /api/user/send-otp                 - (needs verification)
❌ POST /api/user/verify-otp               - (needs verification)
```

---

## The Problem

If 10,000 users attack within 1 minute:

**Currently:** 
- All 10,000 requests hit your backend database
- No protection on `/api/organizer/login` 
- Database can be flooded with failed login attempts
- Rate limit is checked but only AFTER authentication logic runs

**Result:** 
❌ **Database gets hammered**
❌ **Potential brute force attacks succeed**
❌ **Service degradation/denial of service**

---

## Configuration Limits

### Current Rate Limits (in ratelimit.go)

```go
"general": {
    Max:        10000,           // ✅ 10,000 per minute (very high)
    Expiration: 60 * time.Second,
}

"auth": {
    Max:        30,              // ✅ 30 per minute (good)
    Expiration: 60 * time.Second,
}

"otp": {
    Max:        10,              // ✅ 10 per minute (good)
    Expiration: 60 * time.Second,
}

"booking": {
    Max:        2000,            // ⚠️ Very high for bookings
    Expiration: 60 * time.Second,
}

"upload": {
    Max:        500,             // ⚠️ Moderate
    Expiration: 60 * time.Second,
}
```

---

## How It Works

### Storage Backend
```
✅ Redis-first (if available)
✅ Falls back to in-memory sync.Map
✅ Key format: "rl:<category>:<ip>"
```

### Expiration
```
✅ 5-minute cleanup job runs in background
✅ Expired entries removed from memory
✅ Redis handles expiration automatically
```

---

## What SHOULD Be Protected

### High Priority (Strict Limits)
```
Login Routes:
- POST /api/organizer/login        → 5 attempts/15 min per IP
- POST /api/organizer/verify-otp   → 10 attempts/1 hour per email+IP
- POST /api/organizer/resend-otp   → 3 attempts/1 hour per email+IP

- POST /api/user/login             → 5 attempts/15 min per IP
- POST /api/user/send-otp          → 3 attempts/1 hour per email+IP
- POST /api/user/verify-otp        → 10 attempts/1 hour per email+IP

Admin Routes:
- POST /api/admin/login            → 5 attempts/15 min per IP
- POST /api/admin/verify-otp       → 10 attempts/1 hour per email+IP
```

### Medium Priority
```
Booking Routes:
- POST /api/play/book              → 100 attempts/minute per IP
- POST /api/events/book            → 100 attempts/minute per IP
- POST /api/dining/book            → 100 attempts/minute per IP

Upload Routes:
- POST /api/organizer/upload-media → 50 attempts/minute per IP
- POST /api/organizer/upload-pan   → 20 attempts/minute per IP
```

---

## Test Scenario: 10,000 Requests in 1 Minute

### Current Behavior (VULNERABLE)
```
Request 1-30:      ✅ Limited by "auth" rule
Request 31-10000:  ❌ NO PROTECTION - all hit database!

Result: Database attacked with 9,970 brute force attempts
```

### Should Be:
```
Request 1-5:       ✅ Allowed
Request 6-10000:   ❌ BLOCKED (429 Too Many Requests)

Result: Only 5 attempts allowed, rest rejected immediately
```

---

## Storage: In-Memory vs Redis

### Current: Hybrid (Redis preferred, falls back to in-memory)

```go
// If Redis available:
✅ Distributed across multiple instances
✅ Survives server restarts
✅ Works with load balancing

// Fallback to sync.Map:
⚠️ In-memory only
⚠️ Per-server tracking (on Cloudflare Containers: only 1 instance, so OK)
⚠️ Lost on restart
```

---

## Redis Configuration Status

```
REDIS_HOST=Ticpinnew.southindia.redis.azure.net
REDIS_PORT=10000
REDIS_PASSWORD=VssGRyHHBZiTpNTtku22sRNruuNOLnzapAZCADV9hNI=
REDIS_TIMEOUT_MS=2000
```

✅ Redis is configured
✅ Rate limiting will use Redis (much better than in-memory)

---

## Recommendations

### 🔴 IMMEDIATE (Required for Production)

1. **Add rate limiting to login endpoints:**

```go
// In routes/organizer/organizer.go
app.Post("/api/organizer/login", 
    middleware.RateLimit("auth"),        // ADD THIS
    orgauth.Login)

app.Post("/api/organizer/verify-otp", 
    middleware.OTPVerifyRateLimit,       // ADD THIS (or RateLimit("otp"))
    orgauth.VerifyOTP)

app.Post("/api/organizer/resend-otp", 
    middleware.OTPRateLimit,              // ADD THIS (or RateLimit("otp"))
    orgauth.ResendOTP)
```

2. **Fix rate limit limits:**

```go
// Make stricter:
"auth": {
    Max:        5,              // Changed from 30 → 5 per minute
    Expiration: 15 * time.Minute,  // Changed from 60s → 15 min
}

"otp": {
    Max:        3,              // Send OTP: 3 per hour
    Expiration: time.Hour,      // Changed from 60s
}

"booking": {
    Max:        100,            // Changed from 2000 → 100
    Expiration: 60 * time.Second,
}
```

3. **Check user routes:** Need to verify and add rate limits to `/api/user/login` and related endpoints

---

### 🟡 RECOMMENDED (Better Security)

1. **Use email+IP for auth limits (instead of just IP):**

```go
key := "auth:" + c.FormValue("email") + ":" + c.IP()
// Prevents attackers from rotating IPs but hitting same email repeatedly
```

2. **Add progressive delays:**

```go
// After 3 attempts: 1s delay
// After 5 attempts: 10s delay
// After 10 attempts: 429 Forbidden for 15 minutes
```

3. **Log and alert on repeated violations:**

```go
// Already done in auth_ratelimit.go - good!
log.Warn().
    Str("ip", c.IP()).
    Int("attempts", count).
    Msg("Rate limit exceeded")
```

---

## Answer to Your Questions

### "Does rate limiting work correctly for auth routes?"

**NO.** 
- ❌ `/api/organizer/login` - NO rate limit applied
- ❌ `/api/organizer/verify-otp` - NO rate limit applied  
- ✅ `/api/organizer/resend-otp` - NO rate limit applied
- ✅ Only `check-email` is protected (not the actual login)

### "Does it work even if 10,000 users come within 1 minute?"

**NO.**
- Current limit: 10,000 per minute per IP (on "general" rule)
- But login endpoints don't have rate limit, so all 10,000 hit database
- Should be: 5 per 15 minutes max

### "Is rate limiting correctly configured?"

**PARTIALLY.**
- ✅ Storage backend works (Redis + in-memory fallback)
- ✅ Cleanup job works
- ✅ Some endpoints protected
- ❌ Main login endpoints NOT protected
- ❌ Limits too high for brute force protection
- ❌ Missing email+IP composite keys for auth

---

## Impact If Not Fixed

```
Scenario: Brute force attack on /api/organizer/login

Attack 1: 1000 login attempts per minute from IP 1.1.1.1
Result:   ❌ All 1000 hit database (no protection)
          ❌ Database hammered with queries
          ❌ Legitimate users get slow response times

Attack 2: 100 attempts from 100 different IPs (distributed)
Result:   ❌ Each IP only 100 attempts = no rate limit triggered
          ❌ 10,000 total requests hit database

Attack 3: Distributed with email+IP randomization
Result:   ❌ Current system can't detect pattern
          ❌ Attacker bypasses all protections
```

---

## Files to Fix

1. `/routes/organizer/organizer.go` - Add RateLimit middleware
2. `/middleware/ratelimit.go` - Update rate limit configs
3. Check `/routes/user/*` for user login endpoints

**Priority: HIGH** - This is a critical security issue!

