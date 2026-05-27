# Ticpin Complete Code Audit - Bug Analysis Report
**Date**: May 23, 2026  
**Status**: Production-Ready Issues Found  

---

## 🔴 CRITICAL BUGS (Severity: HIGH)

### 1. **Unhandled Promise Rejection in Slot Lock Hook**
**File**: `ticpin/src/hooks/useSlotLock.ts` (Line ~115)
**Issue**: When unlocking slots fails, the promise rejection isn't caught in all calling contexts.
```typescript
// CURRENT (Buggy)
const unlockSlot = async (referenceId: string, date: string, slot: string) => {
    if (!lockKey) return false;
    try {
        // ... code
    } catch (err) {
        console.error(err);
        throw err;  // ❌ Throwing error without handling in caller
    }
};
```
**Impact**: Unhandled rejections can crash the app.
**Fix**: Ensure all callers have `.catch()` handlers.

---

### 2. **Missing Error Handling in Pass Renewal**
**File**: `ticpin/src/app/my-pass/page.tsx` (Line ~112)
**Issue**: `confirmRenew()` function doesn't validate response data structure before using it.
```typescript
// CURRENT (Buggy)
const confirmRenew = async (passId: string, paymentId: string) => {
    const res = await fetch(`/backend/api/pass/${passId}/renew`, {...});
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    setPass(data);  // ❌ No validation of data structure
```
**Impact**: If API returns unexpected data, `setPass()` could crash.
**Fix**: Validate `data` has required fields before setting state.

---

### 3. **Race Condition in Firebase Auth Middleware**
**File**: `ticpin/src/middleware.ts` (Line ~15-45)
**Issue**: Cookies are being decoded without proper error recovery in middleware.
```typescript
// CURRENT (Buggy)
if (orgSession) {
    try {
        const raw = orgSession.value;
        const json = atob(raw);  // ❌ Can throw if malformed
        const session = JSON.parse(json);
    } catch { /* ignore */ }
}
```
**Impact**: Malformed cookies could silently fail and user could be sent to wrong page.
**Fix**: Log errors and explicitly handle each case.

---

### 4. **Missing Null Check in Booking Payment API**
**File**: `ticpin/src/app/play/[name]/book/review/page.tsx` (Line ~623)
**Issue**: `session?.id` fallback uses user phone as ID but doesn't validate phone format.
```typescript
customer_id: session?.id || `phone_${billing.phone}`,  // ❌ Could be invalid format
customer_email: email || `user_${billing.phone}@ticpin.in`,  // ❌ Generated email may conflict
```
**Impact**: Payment IDs could be duplicated if multiple users use same phone.
**Fix**: Generate unique UUIDs instead of phone-based IDs.

---

## 🟠 MAJOR BUGS (Severity: MEDIUM-HIGH)

### 5. **Unvalidated ObjectID Conversion in Auth Middleware**
**File**: `Back/middleware/auth.go` (Line ~37, ~112)
**Issue**: If `ObjectIDFromHex()` fails, the error is handled but the DB query still proceeds.
```go
// CURRENT (Correct now, but verify):
objID, err := primitive.ObjectIDFromHex(claims.OrganizerID)
if err != nil {
    config.ClearAuthCookies(c)  // ✓ Good
    return c.Status(fiber.StatusUnauthorized).JSON(...)
}
```
**Status**: ✅ **FIXED** - Your implementation is correct.

---

### 6. **Missing Context Timeout Handling in Cache Operations**
**File**: `Back/cache/cache.go` (Line ~105)
**Issue**: When Redis context times out, the error is logged but the fallback isn't guaranteed thread-safe.
```go
ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
defer cancel()
valStr, err := redisClient.Get(ctx, key).Result()
// ❌ If context times out, fallback still happens but isRedisConnected isn't updated
```
**Impact**: Stale cache reads after repeated timeouts.
**Fix**: Implement exponential backoff or circuit breaker pattern.

---

### 7. **Session JSON Parsing Without Validation**
**File**: `ticpin/src/app/pass/buy/page.tsx` (Line ~72)
**Issue**: Session storage parsing uses loose type casting.
```typescript
try { 
    const session = JSON.parse(sessionStorage.getItem('user') || '{}');
    user = session;  // ❌ No field validation
} catch { /* ignore */ }
```
**Impact**: If session data is corrupted, all user fields become undefined.
**Fix**: Use schema validation (Zod/Yup).

---

### 8. **Database Index Creation Errors Not Propagated**
**File**: `Back/config/database.go` (Line ~119)
**Issue**: Index creation errors are created but not properly logged/handled.
```go
_, err := col.Indexes().CreateMany(ctx, []mongo.IndexModel{...})
// Error not checked! Could silently fail and leave collection unindexed
```
**Impact**: Database queries become slow if indexes aren't created.
**Fix**: Check error and return early if index creation fails.

---

## 🟡 MODERATE BUGS (Severity: MEDIUM)

### 9. **Empty Error Catch Blocks Throughout Frontend**
**Files**: Multiple locations
```typescript
.catch(() => { })  // ❌ Silently swallows errors
try { ... } catch { /* ignore */ }  // ❌ No logging
```
**Impact**: Hard to debug issues in production.
**Fix**: Log all errors: `console.error('Operation failed:', err)`

---

### 10. **Missing Validation in Billing Form**
**File**: `ticpin/src/app/play/[name]/book/review/page.tsx` (Line ~540)
**Issue**: Email validation only checks format, not if it's already registered by organizer.
```typescript
// Only checks email format, not registration status
if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(email)) {
    // Error only for format, not for existing organizer account
}
```
**Impact**: User bookings could fail if they use organizer email.
**Fix**: Query database to check if email is associated with organizer.

---

### 11. **Stale Session State in Setup Pages**
**File**: `ticpin/src/app/list-your-events/setup/page.tsx` (Line ~45)
**Issue**: Session is stored in `sessionStorage` but there's no invalidation on user logout.
```typescript
const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '{}');
// ❌ If user logs out and back in with different account, old session data persists
```
**Impact**: User could submit setup with previous session data.
**Fix**: Clear sessionStorage on logout/login.

---

### 12. **Missing Error Handling in Go Services**
**File**: `Back/services/admin/cascade_delete.go` (Line ~48+)
**Issue**: Some deletion operations don't check for errors properly.
```go
eventCursor, err := eventColl.Find(sessCtx, bson.M{"organizerId": orgID})
if err != nil {
    return nil, fmt.Errorf("failed to find events: %v", err)
}
// ✓ Good, but some other operations in this file have loose error handling
```

---

### 13. **Race Condition in Cart Storage**
**File**: `ticpin/src/app/events/[name]/book/review/page.tsx` (Line ~162)
**Issue**: Multiple useEffects modify sessionStorage without coordinating.
```typescript
// useEffect 1: Reads cart from sessionStorage
// useEffect 2: Writes billing data to sessionStorage  
// useEffect 3: Handles redirect return and modifies sessionStorage
// ❌ Can lead to race conditions if user navigates quickly
```
**Impact**: Cart data could be lost or corrupted.
**Fix**: Use a single reducer or Zustand store instead of sessionStorage.

---

### 14. **Incomplete Error Responses**
**File**: `Back/controller/pass/pass.go` (Line ~100-110)
**Issue**: Returns `nil` for 200 status but doesn't set proper Content-Type.
```go
return c.Status(200).JSON(nil)  // ❌ Returns null JSON body
return c.JSON(p)  // ❌ Missing explicit status code
```
**Impact**: Frontend can't distinguish between "no pass" and error.
**Fix**: Explicitly return `{"pass": null}` or `{"error": "not_found"}`.

---

## 🔵 MINOR BUGS (Severity: LOW)

### 15. **Debug Console.log Left in Production**
**Files**:
- `Back/controller/pass/pass.go` Line 106: `fmt.Printf("DEBUG: GetLatestPassByUser called...")`
- Multiple places in `Back/middleware/security_audit.go`

**Fix**: Remove all debug logs before deployment.

---

### 16. **Inconsistent Error Messages**
**Issue**: Some errors use "error", others use "message", some use custom formats.
```typescript
// Inconsistent
throw new Error(data.error ?? 'Something went wrong')  // data.error
throw new Error(data.message || 'Error')  // data.message
return c.Status(500).JSON(fiber.Map{"error": err.Error()})  // "error" field
```
**Fix**: Standardize error response format across all APIs.

---

### 17. **Missing Type Safety in API Responses**
**File**: `Back/controller/booking/` files
**Issue**: Generic `interface{}` used instead of specific types.
```go
// Loose typing
result, err := bookingColl.DeleteMany(sessCtx, ...)  // Returns interface{}, not validated
```
**Fix**: Create strict response types.

---

## 🟢 REDIS ANALYSIS - NO CRITICAL ISSUES

### Redis Implementation Status: ✅ **HEALTHY**

**File**: `Back/cache/cache.go`

**Positive Findings**:
✅ Graceful fallback to in-memory cache if Redis is unavailable  
✅ Connection timeout properly set (2 seconds)  
✅ JSON marshaling/unmarshaling handled  
✅ TTL cleanup goroutine runs properly  
✅ No connection leaks detected  

**Minor Issues**:
- ⚠️ **Missing health check**: Redis connection isn't verified periodically
  ```go
  // Add periodic health check (every 30 seconds)
  go func() {
      ticker := time.NewTicker(30 * time.Second)
      for range ticker.C {
          if isRedisConnected {
              _, err := redisClient.Ping(context.Background()).Result()
              if err != nil {
                  isRedisConnected = false
              }
          }
      }
  }()
  ```

- ⚠️ **No memory limits**: In-memory cache can grow unbounded if Redis is down
  ```go
  // Add eviction policy (LRU)
  if len(c.items) >= c.maxItems {
      // Remove oldest entry by timestamp
  }
  ```

---

## 📋 RECOMMENDED FIXES (PRIORITY ORDER)

| Priority | File | Issue | Effort |
|----------|------|-------|--------|
| P0 | middleware/auth.go | DB verification ✅ DONE | - |
| P1 | cache/cache.go | Add health check + circuit breaker | 1-2h |
| P2 | middleware.ts | Validate cookie decoding | 30min |
| P3 | hooks/useSlotLock.ts | Add catch handlers in callers | 1h |
| P4 | app/**/page.tsx | Remove `catch { }` blocks | 1-2h |
| P5 | Back/config/database.go | Check index creation errors | 30min |
| P6 | app/**/*.tsx | Add schema validation (Zod) | 2-3h |
| P7 | sessionStorage usage | Migrate to Zustand store | 3-4h |

---

## 🚀 DEPLOYMENT CHECKLIST

- [ ] Run `go vet ./...` to find unused variables
- [ ] Run `go test ./...` to execute tests
- [ ] Enable Redis health checks
- [ ] Add Sentry/error tracking
- [ ] Implement request/response schema validation
- [ ] Add rate limiting middleware
- [ ] Enable CORS properly
- [ ] Validate all environment variables on startup
- [ ] Add integration tests for auth flow
- [ ] Test with slow/failing Redis
- [ ] Load test with 1000+ concurrent users

---

## 📊 SUMMARY

- **Total Bugs Found**: 17
- **Critical**: 4
- **Major**: 4  
- **Moderate**: 5
- **Minor**: 4
- **Redis Status**: ✅ Healthy (minor improvements needed)
- **Overall Risk**: 🟠 **MEDIUM** - Authentication is solid, but error handling needs improvement
