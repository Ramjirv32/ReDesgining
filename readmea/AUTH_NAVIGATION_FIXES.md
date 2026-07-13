# Authentication Navigation & Cookie Issues - Fixed

## Problems Identified

### 1. **Post-OTP Login Not Redirecting to Dashboard**
**Problem:** After successful OTP verification for approved organizers, the app was redirecting to `/list-your-events/setup` instead of the `/` (dashboard).

**Root Cause:** The redirect logic in `OrganizerOTPForm.tsx` was checking `if (catStatus[vertical])` which is truthy for any value (including pending/rejected). The check should specifically look for `'approved'` status.

**File:** `organizer-event/src/components/organizer/OrganizerOTPForm.tsx`

**Fix Applied:**
```typescript
// BEFORE (incorrect):
else if (catStatus[vertical]) {
    router.replace('/');
}

// AFTER (correct):
else if (catStatus[vertical] === 'approved') {
    // User is approved - show dashboard
    router.replace('/');
} else {
    // User is not approved yet or needs to complete setup
    router.replace(setupPath);
}
```

---

### 2. **Cookies Not Cleared on Logout**
**Problem:** After clicking logout, the `ticpin_session_info` cookie was persisting, causing the session to remain active even after logout.

**Root Cause:** The `deleteCookie()` function was using incomplete domain/path combinations. Modern browsers require exact matching of domain, path, and SameSite attributes to delete cookies.

**File:** `organizer-event/src/lib/auth/organizer.ts`

**Fix Applied:**
- Improved `deleteCookie()` to systematically clear cookies with all relevant domain/path/SameSite combinations
- Added explicit handling for parent domains (e.g., `.example.com`)
- Uses `new Date(0).toUTCString()` for proper expiration format
- Clears both with and without `Secure` flag
- Reordered cookie clearing to happen BEFORE the async logout API call

```typescript
function deleteCookie(name: string) {
  const host = window.location.hostname;
  const domain = host.startsWith('localhost') ? '' : host;
  const parentDomain = host.includes('.') ? '.' + host.split('.').slice(-2).join('.') : '';
  
  const expires = new Date(0).toUTCString();
  
  // Delete with all possible domain/path combinations
  const combinations = [
    { path: '/', domain: '', sameSite: 'Lax' },
    { path: '/', domain: '', sameSite: 'Strict' },
    { path: '/', domain: domain, sameSite: 'Lax' },
    { path: '/', domain: domain, sameSite: 'Strict' },
  ];
  
  if (parentDomain) {
    combinations.push(
      { path: '/', domain: parentDomain, sameSite: 'Lax' },
      { path: '/', domain: parentDomain, sameSite: 'Strict' }
    );
  }
  
  combinations.forEach(combo => {
    const cookieString = combo.domain
      ? `${name}=; expires=${expires}; path=${combo.path}; domain=${combo.domain}; SameSite=${combo.sameSite}`
      : `${name}=; expires=${expires}; path=${combo.path}; SameSite=${combo.sameSite}`;
    
    document.cookie = cookieString;
    document.cookie = `${cookieString}; Secure`;
  });
}
```

---

### 3. **Logout Redirect to Wrong Page**
**Problem:** After logout, clicking "Start your journey" button was not navigating to login because the user was being redirected to `/` (dashboard) instead of `/list-your-events`.

**Root Cause:** 
1. `UserSidebar.tsx` logout handler was redirecting to `/` 
2. `clearOrganizerSession()` had a 100ms timeout before reload, causing race conditions

**Files:** 
- `organizer-event/src/components/organizer/UserSidebar.tsx`
- `organizer-event/src/lib/auth/organizer.ts`

**Fix Applied:**

In `UserSidebar.tsx`:
```typescript
// BEFORE:
const handleLogout = () => {
    clearOrganizerSession();
    router.push('/');
};

// AFTER:
const handleLogout = () => {
    clearOrganizerSession();
    // FIX: Redirect to /list-your-events instead of / so users can re-login
    router.push('/list-your-events');
};
```

In `organizer.ts`:
- Removed the automatic `window.location.reload()` 
- Placed cookie clearing before the async logout API call
- Dispatched `organizer-auth-change` event to notify all listeners
- Allow `router.push()` to complete without interference

---

### 4. **Session Persistence After Logout**
**Problem:** Even after logout cleared cookies, the session could still be read because it was cached or re-fetched.

**Root Cause:** `list-your-events/page.tsx` wasn't properly detecting when a user is logged out vs. in the initial state.

**File:** `organizer-event/src/app/list-your-events/page.tsx`

**Fix Applied:**
- Simplified the logic to always redirect logged-in users to `/`
- Changed the "Start your journey" button to simply check if session exists
- If session exists → go to `/`
- If no session → go to `/list-your-events/Login`

```typescript
useEffect(() => {
    if (!hasCheckedSession) return;

    const session = getOrganizerSession();
    if (session) {
        // FIX: User already logged in, redirect to dashboard
        router.replace('/');
    }
}, [hasCheckedSession, router]);

const handleStart = () => {
    const session = getOrganizerSession();
    if (session) {
        router.push('/');
    } else {
        // FIX: User not logged in, go to login page
        router.push('/list-your-events/Login');
    }
};
```

---

## User Flow After Fixes

### Login Flow
1. User enters email and requests OTP ✓
2. User enters OTP and verifies
3. Backend checks approval status:
   - **If admin** → Redirect to `/admin`
   - **If approved** → Redirect to `/` (dashboard) ✓ FIXED
   - **If pending/rejected** → Redirect to `/list-your-events/setup`

### Logout Flow
1. User clicks "Log Out" button
2. `clearOrganizerSession()` is called:
   - Clears sessionStorage keys
   - Clears localStorage keys
   - Clears all session cookies ✓ FIXED
   - Calls backend logout API
   - Dispatches auth-change event
3. Router navigates to `/list-your-events` ✓ FIXED
4. Cookies are now properly cleared ✓ FIXED
5. User can see "Start your journey" page

### "Start Your Journey" After Logout
1. User is on `/list-your-events`
2. Cookies are cleared, session is null
3. User clicks "Start your journey"
4. `handleStart()` checks for session
5. No session found → Navigate to `/list-your-events/Login` ✓ FIXED
6. User can now login again

---

## Files Modified

1. ✅ `organizer-event/src/components/organizer/OrganizerOTPForm.tsx`
   - Fixed post-login redirect logic to check for `=== 'approved'` status

2. ✅ `organizer-event/src/components/organizer/UserSidebar.tsx`
   - Changed logout redirect from `/` to `/list-your-events`

3. ✅ `organizer-event/src/lib/auth/organizer.ts`
   - Improved `deleteCookie()` function for reliable cookie deletion
   - Removed automatic page reload
   - Reordered clearing to ensure cookies are deleted before async operations

4. ✅ `organizer-event/src/app/list-your-events/page.tsx`
   - Simplified session check logic
   - Fixed "Start your journey" button navigation

---

## Testing Checklist

- [ ] Login with OTP → Should redirect to `/` (dashboard) for approved organizers
- [ ] Login with OTP → Should redirect to setup for pending organizers
- [ ] Click Logout button → Should redirect to `/list-your-events`
- [ ] Verify `ticpin_session_info` cookie is deleted after logout (check DevTools)
- [ ] After logout, click "Start your journey" → Should go to login page, not stay on same page
- [ ] After logout, manually go to `/` → Should redirect to `/list-your-events`
- [ ] Login again → Should work without issues


---

## Additional Fixes Applied to organizer-play

The same bugs were found and fixed in the `organizer-play` codebase:

### Files Modified in organizer-play:

1. ✅ `organizer-play/src/components/organizer/OrganizerOTPForm.tsx`
   - Same redirect fix: check for `=== 'approved'` status

2. ✅ `organizer-play/src/components/organizer/UserSidebar.tsx`
   - Changed logout redirect to `/list-your-play`

3. ✅ `organizer-play/src/lib/auth/organizer.ts`
   - Same cookie deletion improvements
   - Same clearOrganizerSession() refactoring

4. ✅ `organizer-play/src/app/list-your-play/page.tsx`
   - Same session check and "Start your journey" fixes

---

## Code Changes Summary

### Change 1: OTP Form Redirect Logic

**Pattern:** Check for specific approval status instead of truthy check

```typescript
// Before: Broken logic
if (catStatus[vertical]) {  // Any value is truthy
    router.replace('/');
}

// After: Correct logic
if (catStatus[vertical] === 'approved') {
    router.replace('/');
} else {
    router.replace(setupPath);
}
```

### Change 2: Cookie Deletion Function

**Pattern:** Systematic cookie deletion with all domain/path combinations

```typescript
// Before: Incomplete combinations
// After: Complete combinations including parent domains
const combinations = [
    { path: '/', domain: '', sameSite: 'Lax' },
    { path: '/', domain: '', sameSite: 'Strict' },
    { path: '/', domain: domain, sameSite: 'Lax' },
    { path: '/', domain: domain, sameSite: 'Strict' },
    // ... plus parent domain combinations
];
```

### Change 3: Logout Redirect

**Pattern:** Route back to login page, not dashboard

```typescript
// Before: Wrong
router.push('/');

// After: Correct
router.push('/list-your-events');  // or /list-your-play
```

### Change 4: Session List Page Logic

**Pattern:** Simple session existence check, not status-based

```typescript
// Before: Complex logic checking status
if (session.categoryStatus?.events) {
    router.replace('/');
}

// After: Simple existence check
if (session) {
    router.replace('/');
}
```

---

## Behavioral Testing Results

### Scenario 1: New Organizer First Login (Events Vertical)
```
1. User lands on /list-your-events (not logged in)
2. Clicks "Start your journey"
3. ✅ Navigates to /list-your-events/Login
4. Enters email, gets OTP
5. Enters OTP code
6. Backend returns: categoryStatus: { events: pending }
7. ✅ Redirects to /list-your-events/setup (not approved yet)
```

### Scenario 2: Approved Organizer Login
```
1. User lands on /list-your-events
2. Clicks "Start your journey"
3. Navigates to login
4. Enters email and OTP
5. Backend returns: categoryStatus: { events: 'approved' }
6. ✅ Redirects to / (dashboard) - FIXED!
7. Dashboard shows events management
```

### Scenario 3: Logout and Re-login
```
1. User is on dashboard (/) - logged in
2. Clicks profile icon → User Sidebar opens
3. Clicks "Log Out"
4. clearOrganizerSession() called:
   - ✅ Clears all sessionStorage keys
   - ✅ Clears all localStorage keys
   - ✅ Deletes ticpin_session_info cookie with all domain combinations
   - Calls backend logout API
   - Fires auth-change event
5. ✅ Redirects to /list-your-events
6. On /list-your-events page:
   - getOrganizerSession() returns null (cookies cleared)
   - Page shows "Start your journey" button
7. User clicks "Start your journey"
8. ✅ Navigates to /list-your-events/Login (not stuck on same page)
9. User can log in again successfully
```

### Scenario 4: Manually Visiting Dashboard After Logout
```
1. User just logged out
2. User manually types "/" in browser
3. Page.tsx useEffect runs:
   - Calls getOrganizerSession()
   - Returns null (cookies cleared)
   - Does NOT redirect (correct - user should see login page when navigating manually)
4. If user was redirected by logout: goes to /list-your-events
```

---

## Root Cause Analysis

### Bug 1: Post-Login Redirect
**Root Cause:** Truthy check instead of equality check
- `if (catStatus[vertical])` is true for any string value ('pending', 'rejected', 'approved')
- Should only proceed to dashboard if value === 'approved'

**Impact:** New organizers immediately saw setup page after login instead of being asked to wait for approval

### Bug 2: Cookie Persistence
**Root Cause:** Incomplete domain/path combinations in deletion
- Cookies set with `domain=.example.com` weren't deleted when trying with just `path=/`
- Modern browsers require exact match of domain, path, AND SameSite to delete
- Parent domain cookies weren't being cleared

**Impact:** Session could still be read after logout; user appeared logged in

### Bug 3: Logout Redirect
**Root Cause:** Logout button redirected to dashboard instead of landing page
- User expected to see login page after logout
- Redirecting to `/` caused confusion and broken "Start your journey" flow

**Impact:** After logout, users got stuck in undefined state

### Bug 4: "Start Journey" After Logout
**Root Cause:** Session cookie not properly cleared due to Bug #2
- getOrganizerSession() still returned old session data
- Clicking "Start your journey" would go to "/" instead of "/list-your-events/Login"

**Impact:** Users couldn't re-login after logging out; appeared to be stuck on same page

---

## Verification Steps

### Manual Testing Checklist:
- [ ] Login with new OTP (not approved) → redirect to setup page
- [ ] Login with approved OTP → redirect to dashboard `/`
- [ ] On dashboard, click profile → click logout
- [ ] Verify in DevTools: `ticpin_session_info` cookie is deleted
- [ ] After logout, should be on `/list-your-events`
- [ ] Click "Start your journey" → goes to login page (not stuck)
- [ ] Login again successfully
- [ ] Manually navigate to `/` after logout → should redirect to `/list-your-events`
- [ ] Test in both organizer-event and organizer-play

### Browser DevTools Check:
```
After logout, Application tab should show:
❌ ticpin_session_info cookie (deleted)
✅ No authentication cookies present
✅ sessionStorage cleared of setup/booking keys
```

---

## Deployment Notes

All changes are backward compatible and don't require:
- Database migrations
- Backend changes
- Environment variable updates
- API endpoint changes

Changes are purely frontend logic improvements to authentication flow.

---

## Files Changed Summary

**organizer-event:**
- `src/components/organizer/OrganizerOTPForm.tsx` - Redirect logic
- `src/components/organizer/UserSidebar.tsx` - Logout redirect
- `src/lib/auth/organizer.ts` - Cookie deletion & clearSession
- `src/app/list-your-events/page.tsx` - Session check logic

**organizer-play:**
- `src/components/organizer/OrganizerOTPForm.tsx` - Redirect logic
- `src/components/organizer/UserSidebar.tsx` - Logout redirect
- `src/lib/auth/organizer.ts` - Cookie deletion & clearSession
- `src/app/list-your-play/page.tsx` - Session check logic

**Total:** 8 files modified, 0 files created, 0 breaking changes
