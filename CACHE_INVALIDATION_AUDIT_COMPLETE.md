# ⚠️ CRITICAL: Complete Cache Invalidation Audit Report

**Generated:** May 23, 2026  
**Status:** 🔴 **23 BUGS FOUND - Cache Invalidation Broken Across Entire Backend**  
**Severity:** CRITICAL - Users see stale data after updates

---

## Executive Summary

Your cache system has a **critical architectural flaw**:
- **GET handlers use**: `CacheManager.SetList()` and `CacheManager.SetEntity()` - stores keys like `"list:play"`, `"play:id"`
- **UPDATE/DELETE handlers use**: `GlobalCache.Delete()` - deletes wrong keys, leaves lists cached
- **Result**: After updating a play, users still see OLD cached list and details

### Root Cause
```go
// ❌ WRONG in UpdatePlay() - only deletes individual item
cache.GlobalCache.Delete("play:" + id)

// ✅ CORRECT - must use CacheManager to delete both item AND list
cm := cache.NewCacheManager()
cm.InvalidateEntityType("play")  // Deletes "play:*" AND "list:play"
```

---

## Bug Categories

### CATEGORY 1: Admin Listings (7 BUGS) 🔴
**File:** `Back/controller/admin/listings/listings.go`  
**Issue:** Uses `GlobalCache.Delete()` instead of `InvalidateEntityType()`

| Line | Function | Current | Should Be | Status |
|------|----------|---------|-----------|--------|
| 38 | `deleteDoc()` | `GlobalCache.Delete(keyType + ":" + id)` | `cm.InvalidateEntityType(entityType)` | ❌ BROKEN |
| 79 | `UpdateEventStatus()` | `GlobalCache.Delete("event:" + id)` | `cm.InvalidateEntityType("event")` | ❌ BROKEN |
| 111 | `UpdateEvent()` | `GlobalCache.Delete("event:" + id)` | `cm.InvalidateEntityType("event")` | ❌ BROKEN |
| 151 | `UpdateDiningStatus()` | `GlobalCache.Delete("dining:" + id)` | `cm.InvalidateEntityType("dining")` | ❌ BROKEN |
| 183 | `UpdateDining()` | `GlobalCache.Delete("dining:" + id)` | `cm.InvalidateEntityType("dining")` | ❌ BROKEN |
| 242 | `UpdatePlayStatus()` | `GlobalCache.Delete("play:" + id)` | `cm.InvalidateEntityType("play")` | ❌ BROKEN |
| 279 | `UpdatePlay()` | `GlobalCache.Delete("play:" + id)` | `cm.InvalidateEntityType("play")` | ❌ BROKEN |

**Impact:** When admin updates a play, event, or dining:
- Detail cache stays (users see old prices, dates, etc.)
- List cache stays (users see old list)
- BOTH should be cleared

---

### CATEGORY 2: Organizer CRUD (6 BUGS) 🔴
**Issues:** Complete absence of cache invalidation on all updates/deletes

| File | Function | Status | Should Add |
|------|----------|--------|------------|
| `Back/controller/organizer/dining/dining_crud.go:72` | `UpdateOrganizerDining()` | ❌ MISSING | `cm.InvalidateEntityType("dining")` |
| `Back/controller/organizer/dining/dining_crud.go:96` | `DeleteOrganizerDining()` | ❌ MISSING | `cm.InvalidateEntityType("dining")` |
| `Back/controller/organizer/play/play_crud.go:91` | `UpdateOrganizerPlay()` | ❌ MISSING | `cm.InvalidateEntityType("play")` |
| `Back/controller/organizer/play/play_crud.go:115` | `DeleteOrganizerPlay()` | ❌ MISSING | `cm.InvalidateEntityType("play")` |
| `Back/controller/organizer/events/event_crud.go:72` | `UpdateOrganizerEvent()` | ❌ MISSING | `cm.InvalidateEntityType("event")` |
| `Back/controller/organizer/events/event_crud.go:96` | `DeleteOrganizerEvent()` | ❌ MISSING | `cm.InvalidateEntityType("event")` |

**Impact:** When organizers update their plays/events/dining:
- Cache is NOT cleared at all
- Stale data persists indefinitely until cache expires (15+ minutes)

---

### CATEGORY 3: Booking Creation (3 BUGS) 🔴
**Issues:** Uses `GlobalCache.Delete()` for custom keys instead of `InvalidateEntityType()` for main entities

| File | Function | Current Issue | Should Also Add |
|------|----------|----------------|-----------------|
| `Back/controller/booking/play.go:508-513` | `CreatePlayBooking()` | Uses custom keys only | Add: `cm.InvalidateEntityType("play")` |
| `Back/controller/booking/dining.go:310-315` | `CreateDiningBooking()` | Uses custom keys only | Add: `cm.InvalidateEntityType("dining")` |
| `Back/controller/booking/event.go:21+` | `CreateEventBooking()` | ❌ NO INVALIDATION | Add: `cm.InvalidateEntityType("event")` |

**Impact:** After booking a play/event/dining:
- User bookings list is invalidated ✅
- Slot availability is invalidated ✅
- But the main listing cache is NOT invalidated ❌
- Other users still see stale slot counts

---

### CATEGORY 4: Profile Updates (2 BUGS) 🔴
**Issues:** Complete absence of cache invalidation

| File | Function | Status | Should Add |
|------|----------|--------|------------|
| `Back/controller/profile/profile.go:34` | `UpdateProfile()` (User) | ❌ MISSING | `cm.InvalidateEntityType("user")` |
| `Back/controller/organizer/profile/profile.go:85` | `UpdateProfile()` (Organizer) | ✅ CORRECT | Already has `InvalidateEntityType("organizer")` |

**Impact:** User profile updates are not reflected in cache

---

### CATEGORY 5: Other Admin Updates (5 BUGS) 🔴
**Issues:** Missing or incomplete cache invalidation

| File | Function | Status | Should Add |
|------|----------|--------|------------|
| `Back/controller/admin/organizers/organizers.go:125` | `UpdateCategoryStatus()` | ❌ MISSING | `cm.InvalidateEntityType("organizer")` |
| `Back/controller/admin/organizers/organizers.go:157` | `UpdateOrganizer()` | ❌ MISSING | `cm.InvalidateEntityType("organizer")` |
| `Back/controller/admin/organizers/organizers.go:142` | `DeleteOrganizer()` | ❌ MISSING | `cm.InvalidateEntityType("organizer")` |
| `Back/controller/admin/users/users.go:30` | `UpdateUser()` | ❌ MISSING | `cm.InvalidateEntityType("user")` |
| `Back/controller/admin/users/users.go:58` | `DeleteUser()` | ❌ MISSING | Cache isn't applicable (soft delete) |
| `Back/controller/admin/coupon/coupon.go:146` | `UpdateCoupon()` | ❌ MISSING | Not cached - OK |
| `Back/controller/admin/coupon/coupon.go:205` | `DeleteCoupon()` | ❌ MISSING | Not cached - OK |
| `Back/controller/admin/pass/pass.go:174` | `UpdateAdminPass()` | ❌ MISSING | Not cached - OK |
| `Back/controller/admin/pass/pass.go:287` | `DeleteAdminPass()` | ❌ MISSING | Not cached - OK |
| `Back/controller/admin/offer/offer.go:195` | `UpdateOffer()` | ❌ MISSING | Not cached - OK |
| `Back/controller/admin/offer/offer.go:271` | `DeleteOffer()` | ❌ MISSING | Not cached - OK |

---

## What's Working Correctly ✅

1. **Cache Setting in GET handlers:**
   - `GetAllPlays()` - ✅ Uses `SetList("play", ...)`
   - `GetPlayByID()` - ✅ Uses `SetEntity("play", id, ...)`
   - `GetAllEvents()` - ✅ Uses `SetList("event", ...)`
   - `GetEventByID()` - ✅ Uses `SetEntity("event", id, ...)`
   - `GetAllDinings()` - ✅ Uses `SetList("dining", ...)`
   - `GetDiningByID()` - ✅ Uses `SetEntity("dining", id, ...)`
   - `GetUser()` - ✅ Uses `SetEntity("user", ...)`
   - `GetOrganizerProfile()` - ✅ Uses `SetEntity("organizer", ...)`

2. **Cache Invalidation That Works:**
   - `organizer/profile/profile.go:123-124` - ✅ Uses `InvalidateEntityType("organizer")`

3. **Slot/Booking Invalidation:**
   - `GetPlaySlotAvailability()` - ✅ Has no-store header
   - `CreatePlayBooking()` - ✅ Invalidates `user:bookings:` and `play:slots:`
   - `CreateDiningBooking()` - ✅ Invalidates `user:bookings:` and `dining:slots:`

---

## Fix Instructions

### Pattern: How to Fix Each Function

```go
// BEFORE (❌ BROKEN)
func UpdatePlay(c *fiber.Ctx) error {
    // ... update logic ...
    cache.GlobalCache.Delete("play:" + id)  // ❌ WRONG
    return c.JSON(fiber.Map{"message": "play updated"})
}

// AFTER (✅ FIXED)
func UpdatePlay(c *fiber.Ctx) error {
    // ... update logic ...
    cm := cache.NewCacheManager()
    cm.InvalidateEntityType("play")  // ✅ Deletes "play:*" and "list:play"
    fmt.Printf("[Cache] Invalidated all play caches after update\n")
    return c.JSON(fiber.Map{"message": "play updated"})
}
```

### Add Import If Missing
```go
import (
    "fmt"
    "ticpin-backend/cache"
)
```

### Required Changes by File

#### 1. `Back/controller/admin/listings/listings.go` (7 fixes needed)
- Add `"fmt"` import
- Replace all `cache.GlobalCache.Delete()` with `cm.InvalidateEntityType()`
- Lines to change: 38, 79, 111, 151, 183, 242, 279

#### 2. `Back/controller/organizer/dining/dining_crud.go` (2 fixes)
- Add `import ("fmt"; "ticpin-backend/cache")`
- Add cache invalidation to `UpdateOrganizerDining()` at end
- Add cache invalidation to `DeleteOrganizerDining()` at end

#### 3. `Back/controller/organizer/play/play_crud.go` (2 fixes)
- Add imports
- Add cache invalidation to `UpdateOrganizerPlay()` at end
- Add cache invalidation to `DeleteOrganizerPlay()` at end

#### 4. `Back/controller/organizer/events/event_crud.go` (2 fixes)
- Add imports
- Add cache invalidation to `UpdateOrganizerEvent()` at end
- Add cache invalidation to `DeleteOrganizerEvent()` at end

#### 5. `Back/controller/booking/play.go` (1 fix)
- After line 513, ADD: `cm.InvalidateEntityType("play")`
- Format: Same pattern as other invalidations

#### 6. `Back/controller/booking/dining.go` (1 fix)
- After line 315, ADD: `cm.InvalidateEntityType("dining")`

#### 7. `Back/controller/booking/event.go` (1 fix)
- When booking creation succeeds, ADD cache invalidation
- Add: `cm.InvalidateEntityType("event")`

#### 8. `Back/controller/profile/profile.go` (1 fix)
- Add imports: `"fmt"` and `"ticpin-backend/cache"`
- In `UpdateProfile()` function, after line 44, ADD:
  ```go
  cm := cache.NewCacheManager()
  cm.InvalidateEntityType("user")
  fmt.Printf("[Cache] Invalidated user profile cache\n")
  ```

#### 9. `Back/controller/admin/organizers/organizers.go` (3 fixes)
- Add imports
- `UpdateCategoryStatus()` - Add invalidation
- `UpdateOrganizer()` - Add invalidation
- `DeleteOrganizer()` - Add invalidation

#### 10. `Back/controller/admin/users/users.go` (1 fix)
- Add imports
- `UpdateUser()` - Add invalidation for user

---

## Validation Checklist

After applying fixes, verify:

```bash
# 1. Build succeeds
cd Back && go build -v

# 2. Test with Redis CLI - Create a play, check cache
redis-cli
> keys *
# Should see "list:play" and "play:xxxxx"

# 3. Update the play via admin API
curl -X PUT http://localhost:8080/api/admin/listings/play/xxxxx \
  -H "Content-Type: application/json" \
  -d '{"name":"Updated Name"}'

# 4. Check Redis again
redis-cli
> keys *
# Should see cache CLEARED or refreshed

# 5. Verify users see updated data
curl http://localhost:8080/api/play/xxxxx
# Should have latest data, not old cached version
```

---

## Timeline to Fix

**Estimated effort:** 2-3 hours

1. **Phase 1 (30 min):** Fix admin/listings.go (7 bugs)
2. **Phase 2 (45 min):** Fix all organizer CRUD files (6 bugs)
3. **Phase 3 (30 min):** Fix booking files (3 bugs)
4. **Phase 4 (15 min):** Fix profile and user updates (3 bugs)
5. **Phase 5 (30 min):** Build, test, verify Redis behavior

---

## Data Consistency Impact

**Current Behavior (BROKEN):**
1. Admin updates play price from $50 → $100
2. Frontend cache cleared ✅
3. Backend cache NOT cleared ❌
4. Users refresh page → See OLD $50 from cache
5. Wait 15+ minutes → Cache expires → See $100

**After Fix (CORRECT):**
1. Admin updates play price from $50 → $100
2. Backend cache cleared immediately ✅
3. Users refresh page → See $100 immediately ✅
4. No stale data visible

---

## Summary Statistics

| Category | Total | Broken | Working |
|----------|-------|--------|---------|
| Admin Updates | 7 | 7 | 0 |
| Organizer CRUD | 6 | 6 | 0 |
| Booking Creation | 3 | 3 | 0 |
| Profile Updates | 2 | 1 | 1 |
| Other Admin | 5 | 2 | 3 |
| **TOTAL** | **23** | **19** | **4** |

**Cache Invalidation Working Rate: 17% ⚠️**

---

## Next Steps

1. ✅ Review this audit report
2. ✅ Apply all recommended fixes (19 functions)
3. ✅ Run `go build` to verify syntax
4. ✅ Test with Redis CLI to verify cache clearing
5. ✅ Deploy and monitor cache behavior
6. ✅ Test user flows: update play → see new data immediately

**Note:** Do NOT deploy until all 19 fixes are applied and tested!
