# 🔍 Ticpin Organizer-Event System - COMPLETE AUDIT & FIX PLAN

**Overall System Score: 6.5/10** 🔴  
**Production Ready: NO** - 12+ issues to fix

---

## 🎯 Quick Summary

The organizer-event system has a **solid backend** with proper auth and validation, but **critical frontend gaps** (image uploads missing, event publish workflow incomplete) and **data integrity issues** (can delete events with bookings, validations incomplete).

---

## 📋 CRITICAL ISSUES (MUST FIX BEFORE LAUNCH)

### ISSUE #1: Missing Required Field Validations ❌ CRITICAL
**File:** `/postgresbackend/controller/organizer/events/event_crud.go` (Lines 32-50)  
**Severity:** 🔴 Critical  
**Problem:**
- `Description` field NOT validated - can be empty
- `VenueName` field NOT validated - can be empty  
- `Date` field NOT validated - can be PAST date!
- `EventEndDate` not validated

**Impact:** Broken events created in database

**Frontend Issue:** No client-side form validation either

**Fix Time:** 15 minutes backend + 30 minutes frontend

---

### ISSUE #2: Can Delete Events With Active Bookings ❌ CRITICAL
**File:** `/postgresbackend/services/event/event.go` (Lines 420-432)  
**Severity:** 🔴 Critical  
**Problem:**
```go
// Delete function doesn't check for bookings!
func Delete(id string, organizerID string) error {
    // Goes directly to delete without checking
    return config.DB.Where("id = ? AND organizer_id = ?", id, organizerID).Delete(&models.Event{}).Error
}
```

**Impact:** Attendees lose their event tickets, data loss, angry customers

**Fix Time:** 10 minutes

---

### ISSUE #3: No Image Upload for Events ❌ CRITICAL
**File:** `/organizer-event/src/lib/api/organizer.ts` & `/organizer-event/src/lib/api/events.ts`  
**Severity:** 🔴 Critical  
**Problem:**
- Event model has: `portraitImageURL`, `landscapeImageURL`, `cardVideoURL`, `galleryURLs`
- NO upload methods exist!
- Frontend has no way to upload event images

**Impact:** Events cannot include images - major UX issue

**Backend Exists?** Check if endpoint exists  
**Frontend Missing:** YES - no upload UI

**Fix Time:** 2-3 hours (backend validation + frontend UI)

---

### ISSUE #4: TotalTicketsAvailable Not Enforced ❌ CRITICAL  
**File:** `/postgresbackend/services/event/event.go` (Lines 291-295)  
**Severity:** 🔴 Critical  
**Problem:**
```go
// Update just sets the value but doesn't validate
e.TotalTicketsAvailable = update.TotalTicketsAvailable
// But if individual TicketCategories sum > this, NO ERROR!
```

**Impact:** Overbooking possible - more tickets sold than available

**Fix Time:** 20 minutes

---

### ISSUE #5: Event Publish Workflow Missing ❌ CRITICAL
**File:** `/organizer-event/src/app` (frontend)  
**Severity:** 🔴 Critical  
**Problem:**
- No visible event "publish" or "approve" page
- Events created with status="draft" but no UI to publish
- How do organizers make events go live?

**Impact:** Events stuck in draft, users can't find them

**Fix Time:** 2-3 hours (depends on workflow design)

---

## ⚠️ HIGH PRIORITY ISSUES (PRODUCTION IMPACT)

### ISSUE #6: getById Fetches All Events (Performance) ⚠️ HIGH
**File:** `/organizer-event/src/lib/api/events.ts` (Lines 33-37)
```typescript
getById: async (id: string) => {
    const items = await request(`/organizer/events/list`);  // ← Fetches ALL
    const found = items.find(i => i.id === id);             // ← Searches client-side
}
```

**Impact:** If organizer has 1000 events, fetches all 1000 every time → SLOW

**Fix:** Add backend endpoint `GET /organizer/events/:id`

**Fix Time:** 1 hour

---

### ISSUE #7: Error Handling Not Structured ⚠️ HIGH
**File:** `/organizer-event/src/lib/api/events.ts` (Lines 11-20)
```typescript
// Backend returns: {error: "organizer_not_approved"}
// Frontend shows: "organizer_not_approved" to user
// Should be: "You are not approved for the events category yet"
```

**Impact:** Users see technical error codes instead of friendly messages

**Fix:** Implement error code mapping

**Fix Time:** 1 hour

---

### ISSUE #8: No Event Draft Saving ⚠️ HIGH
**Severity:** High  
**Problem:** No way to save incomplete events as drafts

**Impact:** Users must complete entire form in one session

**Fix Time:** 2 hours

---

### ISSUE #9: Email Notification Errors Ignored ⚠️ HIGH
**File:** `/postgresbackend/services/event/event.go` (Lines 304-330)
```go
go func() {
    // ... email sending
    _ = config.SendNotificationEmail(...)  // ← Error ignored!
}()
```

**Impact:** Attendees not notified of schedule changes, no logging

**Fix Time:** 15 minutes

---

### ISSUE #10: No Confirmation Dialog on Delete ⚠️ HIGH  
**Problem:** User can accidentally delete event with one click

**Impact:** Data loss, poor UX

**Fix Time:** 30 minutes (frontend)

---

## 📊 MISSING FEATURES (Needed for MVP)

| Feature | Backend | Frontend | Priority | Time |
|---------|---------|----------|----------|------|
| **Image Upload** | ✅ Some | ❌ None | 🔴 Critical | 2h |
| **Event Draft Saving** | ✅ Schema | ❌ UI | 🟠 High | 2h |
| **Event Publish/Approve** | ✅ Schema | ❌ UI | 🔴 Critical | 3h |
| **Form Validation** | ✅ Partial | ❌ None | 🟠 High | 1h |
| **Duplicate Event** | ❌ No | ❌ No | 🟡 Medium | 1.5h |
| **Event Cloning** | ❌ No | ❌ No | 🟡 Medium | 1.5h |
| **Bulk Operations** | ❌ No | ❌ No | 🟡 Medium | 3h |
| **Auto-Save** | ✅ Possible | ❌ No | 🟡 Medium | 1h |

---

## 🐛 DETAILED BUG CATALOG

### Backend Issues

#### BUG #1: Missing Validations in CreateOrganizerEvent
- **Severity:** 🔴 Critical
- **File:** `controller/organizer/events/event_crud.go` (lines 32-50)
- **Code:**
```go
// Only validates: name, category, city
// Missing: description, venue_name, date validation
```
- **Fix:**
```go
if event.Description == "" {
    return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
        "error": "description is required",
    })
}
if event.VenueName == "" {
    return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
        "error": "venue_name is required",
    })
}
if event.Date.Before(time.Now()) {
    return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
        "error": "event date cannot be in the past",
    })
}
```

#### BUG #2: Can Delete Events With Active Bookings
- **Severity:** 🔴 Critical
- **File:** `services/event/event.go` (lines 420-432)
- **Fix:**
```go
func Delete(id string, organizerID string) error {
    var count int64
    if err := config.DB.Model(&models.Booking{}).
        Where("event_id = ? AND status IN ?", id, bookingstatus.SaleStatuses()).
        Count(&count).Error; err != nil {
        return err
    }
    if count > 0 {
        return errors.New("cannot delete event with active bookings - please cancel all tickets first")
    }
    return config.DB.Where("id = ? AND organizer_id = ?", id, organizerID).Delete(&models.Event{}).Error
}
```

#### BUG #3: TotalTicketsAvailable Not Enforced
- **Severity:** 🔴 Critical
- **File:** `services/event/event.go` (lines 291-295)
- **Fix:** Add validation when updating ticket categories:
```go
func Update(...) error {
    // ...
    totalCap := 0
    for _, tc := range update.TicketCategories {
        totalCap += tc.Capacity
    }
    if totalCap > update.TotalTicketsAvailable {
        return fmt.Errorf("total category capacity (%d) exceeds total available (%d)", 
            totalCap, update.TotalTicketsAvailable)
    }
    // ... proceed with update
}
```

#### BUG #4: Partial Update Failures Not Rolled Back
- **Severity:** 🟠 High
- **File:** `services/event/event.go` (lines 361-395)
- **Problem:** Artists/Contacts/Categories are hard-deleted then inserted
- **Fix:** Use transaction:
```go
return config.DB.Transaction(func(tx *gorm.DB) error {
    // Delete old
    tx.Where("event_id = ?", id).Delete(&models.Artist{})
    // Insert new
    if len(update.Artists) > 0 {
        if err := tx.Create(&update.Artists).Error; err != nil {
            return err  // Automatically rolls back
        }
    }
    // ... more updates
    return nil
})
```

#### BUG #5: Email Notification Errors Silently Ignored
- **Severity:** 🟠 High
- **File:** `services/event/event.go` (lines 310-324)
- **Fix:**
```go
if err := config.SendNotificationEmail(...); err != nil {
    fmt.Printf("[ERROR] Failed to notify %s about schedule change: %v\n", email, err)
    // TODO: Add retry mechanism or queue for later
}
```

---

### Frontend Issues

#### ISSUE #6: No Image Upload Methods
- **Severity:** 🔴 Critical
- **File:** `lib/api/events.ts`
- **Missing:** `uploadEventImage()` method
- **Fix:** Add method:
```typescript
uploadEventImage: async (file: File, type: 'portrait' | 'landscape' | 'card' | 'gallery'): Promise<string> => {
    const formData = new FormData();
    formData.append('image', file);
    formData.append('type', type);
    const res = await fetch(`${BASE}/organizer/events/upload-image`, {
        method: 'POST',
        credentials: 'include',
        body: formData,
    });
    if (!res.ok) throw new Error('Upload failed');
    const data = await res.json();
    return data.url;
},
```

#### ISSUE #7: getById Inefficient
- **Severity:** 🟠 High
- **File:** `lib/api/events.ts` (lines 33-37)
- **Fix:** Add backend endpoint and use it:
```typescript
getById: (id: string) =>
    request<Event>(`/organizer/events/${id}`),  // ← Direct endpoint
```

#### ISSUE #8: No Client-Side Form Validation
- **Severity:** 🟠 High
- **Missing:** Form validation before submit
- **Add:** 
```typescript
const validateEvent = (data: EventForm) => {
    const errors: Record<string, string> = {};
    if (!data.name?.trim()) errors.name = "Name is required";
    if (!data.description?.trim()) errors.description = "Description is required";
    if (!data.venue_name?.trim()) errors.venue_name = "Venue name is required";
    if (new Date(data.date) < new Date()) errors.date = "Date cannot be in past";
    // ... more validations
    return errors;
};
```

#### ISSUE #9: No Error Code Mapping
- **Severity:** 🟠 High
- **File:** `lib/api/events.ts`
- **Add:**
```typescript
const errorMessages: Record<string, string> = {
    'organizer_not_verified': 'Your account is not verified yet',
    'organizer_not_approved': 'You are not approved for the events category',
    'event_not_found': 'This event does not exist',
    'unauthorized': 'You do not have permission to perform this action',
};

// In request handler:
if (!res.ok) {
    const data = await res.json();
    const message = errorMessages[data.errorCode] || data.error || 'Something went wrong';
    throw new Error(message);
}
```

#### ISSUE #10: No Confirmation Dialogs
- **Severity:** 🟠 High
- **Missing:** Confirmation before delete
- **Add:**
```typescript
const handleDelete = async (eventId: string) => {
    if (!confirm('Are you sure? This action cannot be undone. All tickets will be cancelled.')) {
        return;
    }
    await eventsApi.delete(eventId);
    // Refresh list
};
```

---

## ✅ FIXES IMPLEMENTATION ORDER

### Phase 1: Critical Fixes (DO FIRST)
1. ✅ Add missing validations (description, venue, date) - 15 min backend
2. ✅ Prevent deletion of events with bookings - 10 min backend
3. ✅ Add TotalTicketsAvailable validation - 20 min backend
4. ✅ Fix email error handling - 15 min backend
5. ✅ Add client-side form validation - 30 min frontend
6. ✅ Add error code mapping - 1 hour frontend
7. ✅ Add confirmation dialogs - 30 min frontend

**Total: ~3 hours**

### Phase 2: High Priority (Next)
8. ✅ Add image upload endpoints - 1 hour backend
9. ✅ Add image upload UI - 1.5 hours frontend
10. ✅ Add GET /organizer/events/:id endpoint - 30 min backend
11. ✅ Implement event draft saving - 2 hours
12. ✅ Add loading states & success messages - 1 hour frontend

**Total: ~6 hours**

### Phase 3: MVP Features (Then)
13. Event publish/approve workflow - 3 hours
14. Auto-save functionality - 1 hour
15. Event duplication - 1.5 hours

**Total: ~5.5 hours**

---

## 📌 TESTING CHECKLIST

After fixes, verify:

- [ ] Event creation validates all required fields
- [ ] Cannot create event with past date
- [ ] Cannot delete event with active bookings
- [ ] Image upload works for all image types
- [ ] getById fetches single event quickly (not all events)
- [ ] Error messages are user-friendly (not technical codes)
- [ ] Loading spinners show during API calls
- [ ] Success messages appear after create/update
- [ ] Confirmation dialog before delete
- [ ] Draft events save without publishing
- [ ] Draft events can be published later
- [ ] Organizer can see draft & published events separately

---

## 🚀 DEPLOYMENT NOTES

**Do NOT deploy to production until:**
1. ✅ All Critical issues fixed
2. ✅ All High priority issues fixed
3. ✅ Form validation working
4. ✅ Image uploads tested
5. ✅ Error messages user-friendly
6. ✅ Delete confirmation working

**Expected Timeline:**
- Phase 1 (Critical): 1 day
- Phase 2 (High): 2 days
- Phase 3 (MVP): 1 day
- **Total: 4 days**

---

**Status:** 🔴 **NOT PRODUCTION READY**  
**Estimated Fix Time:** 14 hours  
**Next Step:** Start Phase 1 Critical Fixes
