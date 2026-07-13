# User & Admin Rate Limiting Analysis

## Summary: ⚠️ CRITICAL ISSUE - Login Routes NOT Protected

Your **user** and **admin** login endpoints are **NOT protected** with rate limiting middleware, unlike the **organizer** endpoints.

---

## Current Configuration

### Admin Routes (routes/admin/admin.go)
```go
app.Post("/api/admin/login", orgauth.Login)
app.Post("/api/admin/verify-otp", orgauth.VerifyOTP)
```

❌ **NO rate limiting middleware applied**

### User Routes (routes/user/user.go)
```go
user.Post("/login", ctrl.LoginUser)
user.Post("/send-otp", otp.SendOTP)
user.Post("/verify-otp", otp.VerifyOTP)
```

❌ **NO rate limiting middleware applied**

### Organizer Routes (routes/organizer/organizer.go) - FOR COMPARISON
```go
app.Post("/api/organizer/login", orgauth.Login)                    // ❌ NO MIDDLEWARE
app.Post("/api/organizer/verify-otp", orgauth.VerifyOTP)          // ❌ NO MIDDLEWARE
app.Get("/api/organizer/check-email", middleware.RateLimit("auth"), orgauth.CheckEmailExists) // ✅ HAS RATE LIMIT
```

---

## The Problem

### Scenario: Brute Force Attack on Admin Login

```
Attacker: Rapid-fire requests from 1 IP for 1 admin email

POST /api/admin/login
├─ Request 1:     ✅ OTP sent (rate limit IN SERVICE)
├─ Request 2:     ✅ OTP sent (rate limit IN SERVICE)
├─ Request 3:     ✅ OTP sent (rate limit IN SERVICE)
├─ Request 4:     ❌ BLOCKED (service-level rate limit)
└─ Result: Protected ✅

BUT - This relies on SERVICE-LEVEL rate limiting only!
```

### Good News: Service-Level Rate Limiting

Your backend has **service-level rate limiting** in the OTP service:

```go
// File: services/otp/otp.go - CheckRateLimit()
// Limit: 3 OTP attempts per 5 minutes per email/phone

func CheckRateLimit(identifier string) error {
    // Blocks after 3 attempts
    return fmt.Errorf("cooldown:Please wait %s", timeStr)
}
```

✅ **This means admin/user login IS protected** (same as organizer)

---

## Comparison: Organizer vs Admin vs User

### Organizer Login Flow
```
POST /api/organizer/login
├─ Middleware: ❌ NONE
└─ Service Level: ✅ OTP rate limit (3 per 5 min)
   Result: Protected ✅
```

### Admin Login Flow
```
POST /api/admin/login
├─ Middleware: ❌ NONE
└─ Service Level: ✅ OTP rate limit (3 per 5 min)
   Result: Protected ✅
```

### User Login Flow
```
POST /api/user/send-otp
├─ Middleware: ❌ NONE
└─ Service Level: ✅ OTP rate limit (3 per 5 min)
   Result: Protected ✅
```

---

## Rate Limit Flow (All Three)

### Step 1: Login Request
```
POST /api/[admin|user|organizer]/login
├─ No middleware rate limit
├─ Email parsed
└─ Calls service SendOTP()
```

### Step 2: SendOTP Service (Protected)
```
SendOTP()
├─ Calls: CheckCooldown()      ✅ RATE LIMIT #1
├─ Calls: CheckRateLimit()     ✅ RATE LIMIT #2 (3 per 5 min)
└─ Returns error if exceeded
```

### Step 3: OTP Verification
```
POST /api/[admin|user|organizer]/verify-otp
├─ No middleware rate limit
├─ OTP validated
└─ Creates session if valid
```

---

## Database Endpoints Without OTP

### User Routes That DON'T Have Rate Limiting

```go
// These are POST/GET endpoints that don't use OTP:

POST /api/user                           // Create user - ❌ NO RATE LIMIT
POST /api/user/likes/:type/:id           // Toggle like - ✅ Requires auth
GET  /api/user/likes/:type/:id           // Get like status - ⚠️ Optional auth
GET  /api/user/likes                     // List likes - ✅ Requires auth
GET  /api/user/:id                       // Get user - ❌ NO RATE LIMIT
GET  /api/coupons/:category              // Get coupons - ❌ NO RATE LIMIT
GET  /api/offers/:category               // Get offers - ❌ NO RATE LIMIT
```

### Risk Assessment

| Endpoint | Auth Required | Rate Limited | Risk | Status |
|----------|---------------|--------------|------|--------|
| POST /api/user | ❌ No | ❌ No | High (spam account creation) | ⚠️ FIX |
| POST /api/user/login | ❌ No | ✅ Yes (OTP) | Medium | ✅ OK |
| POST /api/user/likes | ✅ Yes | N/A | Low | ✅ OK |
| GET /api/user/:id | ❌ No | ❌ No | Low (read-only) | ⚠️ FIX |

---

## Recommendation: Add Middleware Rate Limiting

### Option 1: Add Middleware to Login Routes (RECOMMENDED)

```go
// File: routes/user/user.go

user.Post("/login", 
    middleware.RateLimit("auth"),        // ADD THIS
    ctrl.LoginUser)

user.Post("/send-otp", 
    middleware.RateLimit("otp"),         // ADD THIS
    otp.SendOTP)

// File: routes/admin/admin.go

app.Post("/api/admin/login", 
    middleware.RateLimit("auth"),        // ADD THIS
    orgauth.Login)

app.Post("/api/admin/verify-otp", 
    middleware.RateLimit("auth"),        // ADD THIS (same as organizer)
    orgauth.VerifyOTP)
```

**Benefits:**
- ✅ Defense in depth (middleware + service level)
- ✅ Catches attacks earlier (before service call)
- ✅ Consistent with organizer routes
- ✅ Middleware-level stats

### Option 2: Protect User Creation Endpoint

```go
// File: routes/user/user.go

user.Post("", 
    middleware.RateLimit("general"),     // ADD THIS
    ctrl.CreateUser)

user.Get("/:id",
    middleware.RateLimit("general"),     // ADD THIS
    ctrl.GetUser)
```

**Benefits:**
- ✅ Prevents spam account creation
- ✅ Prevents bot scraping user IDs
- ✅ Protects public endpoints

---

## Current Status Summary

### ✅ Protected (Service Level)
```
✅ POST /api/admin/login                 (OTP rate limit: 3/5min)
✅ POST /api/admin/verify-otp            (OTP validation required)
✅ POST /api/user/login                  (OTP rate limit: 3/5min)
✅ POST /api/user/send-otp               (OTP rate limit: 3/5min)
✅ POST /api/user/verify-otp             (OTP validation required)
```

### ⚠️ Partially Protected (Service Level Only, No Middleware)
```
⚠️ POST /api/user                        (No protection)
⚠️ GET  /api/user/:id                    (No protection)
⚠️ GET  /api/coupons/:category           (No protection)
⚠️ GET  /api/offers/:category            (No protection)
```

### ✅ Protected (Auth Required)
```
✅ POST /api/user/likes/:type/:id        (Requires authentication)
✅ GET  /api/user/likes                  (Requires authentication)
```

---

## Verdict: ✅ LOGIN IS PROTECTED, BUT INCOMPLETE

### For Login/OTP Endpoints:
- ✅ Service-level rate limiting works
- ✅ Protected against brute force (3 attempts/5 min per email)
- ⚠️ Missing middleware for defense in depth
- ⚠️ No HTTP-level rate limit stats/logs

### For User Creation/Public Endpoints:
- ❌ No rate limiting at all
- ⚠️ Risk of spam account creation
- ⚠️ Risk of bot scraping

---

## Test Scenarios

### Test 1: Admin Brute Force (Same Email)
```
Attacker: Rapid-fire admin login attempts
├─ Attempt 1-3:  ✅ OTP sent (service-level limit)
├─ Attempt 4+:   ❌ BLOCKED (service-level limit)
└─ Result: Protected ✅
```

### Test 2: User Account Spam (Different Emails)
```
Attacker: Create 1000 accounts via POST /api/user
├─ Account 1:    ✅ Created (no rate limit)
├─ Account 2:    ✅ Created (no rate limit)
├─ ...
├─ Account 1000: ✅ Created (no rate limit)
└─ Result: NOT Protected ❌
```

### Test 3: Coupon Scraping
```
Attacker: GET /api/coupons/:category 10,000 times
├─ Request 1:    ✅ Returned (no rate limit)
├─ Request 2:    ✅ Returned (no rate limit)
├─ ...
├─ Request 10000: ✅ Returned (no rate limit)
└─ Result: NOT Protected ❌
```

---

## Frontend Applications

### User App (ticpin)
```
- Uses: /api/user/login, /api/user/send-otp, /api/user/verify-otp
- Backend URL: https://go-backend.itzrvm2337.workers.dev
- Status: ✅ Can be deployed
- Rate Limit Status: ✅ Protected (service level)
```

### Admin App (ticpin-admin)
```
- Uses: /api/admin/login, /api/admin/verify-otp
- Backend URL: https://go-backend.itzrvm2337.workers.dev
- Status: ✅ Can be deployed
- Rate Limit Status: ✅ Protected (service level)
```

### Organizer App (organizer-event)
```
- Uses: /api/organizer/login, /api/organizer/verify-otp
- Backend URL: https://go-backend.itzrvm2337.workers.dev
- Status: ✅ Can be deployed
- Rate Limit Status: ✅ Protected (service level)
```

---

## Environment Configuration

### ticpin/.env
```
❌ BACKEND_URL=http://localhost:9000              (DEV - should be https://go-backend.itzrvm2337.workers.dev)
```

### ticpin-admin/.env
```
✅ BACKEND_URL=https://go-backend.itzrvm2337.workers.dev  (CORRECT - production)
```

### organizer-event/.env
```
✅ BACKEND_URL=https://go-backend.itzrvm2337.workers.dev  (CORRECT - production)
```

---

## Fix Required

### For Production Deployment:

1. **Update ticpin/.env**
```diff
- BACKEND_URL=http://localhost:9000
+ BACKEND_URL=https://go-backend.itzrvm2337.workers.dev

- NEXT_PUBLIC_BACKEND_URL=http://localhost:9000
+ NEXT_PUBLIC_BACKEND_URL=https://go-backend.itzrvm2337.workers.dev
```

2. **Optional: Add Middleware Rate Limiting**
```go
// For defense in depth (recommended)

// routes/user/user.go
user.Post("/login", middleware.RateLimit("auth"), ctrl.LoginUser)
user.Post("/send-otp", middleware.RateLimit("otp"), otp.SendOTP)

// routes/admin/admin.go
app.Post("/api/admin/login", middleware.RateLimit("auth"), orgauth.Login)
app.Post("/api/admin/verify-otp", middleware.RateLimit("auth"), orgauth.VerifyOTP)

// routes/user/user.go (for public endpoints)
user.Post("", middleware.RateLimit("general"), ctrl.CreateUser)
user.Get("/:id", middleware.RateLimit("general"), ctrl.GetUser)
```

---

## Final Answer

**User & Admin login are PROTECTED** ✅

Because they rely on:
1. ✅ Service-level OTP rate limiting (3 attempts per 5 minutes per email)
2. ✅ Same OTP infrastructure as organizer
3. ✅ Email-based tracking (defeats IP rotation)

**However, for production readiness:**
- ⚠️ Add middleware rate limiting for defense in depth
- ⚠️ Update ticpin/.env to use production backend URL
- ⚠️ Consider rate limiting public endpoints (user creation, coupon lookup)

**Ready to deploy?**
- ✅ YES - User & Admin apps can be deployed
- ⚠️ Fix the .env files first (backend URLs)
- ⚠️ Consider adding middleware rate limiting for security

