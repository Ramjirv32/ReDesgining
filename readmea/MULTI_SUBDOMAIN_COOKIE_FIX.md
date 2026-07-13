# Multi-Subdomain Cookie Clearing Fix - DEPLOYED ✅

**Date:** July 12, 2026  
**Status:** ✅ DEPLOYED TO PRODUCTION  
**Websites Fixed:**
- events.ticpin.in
- play.ticpin.in
- (ticpin.in - uses shared backend cookies)

---

## Problem Explained

You have **3 subdomains** all sharing the same authentication:

```
├─ ticpin.in (main)
├─ events.ticpin.in (events organizer)
└─ play.ticpin.in (play organizer)
```

**The Issue:**
- Backend sets cookies with domain `.ticpin.in` (works on ALL subdomains)
- When logging out from `events.ticpin.in`, cookies weren't being deleted from parent domain
- Result: User remained logged in across other subdomains ❌

---

## The Fix

### Before (Broken)
```typescript
// Only tried to delete from current subdomain
setCookieRaw(name, value, days) {
  document.cookie = `${name}=${value}; path=/; SameSite=Lax; Max-Age=${maxAge}`;
  // No domain specified - doesn't share across subdomains
}

deleteCookie(name) {
  // Only tried current host (events.ticpin.in)
  // Missed parent domain (.ticpin.in) where cookie was actually stored
  document.cookie = `${name}=...; domain=events.ticpin.in; ...`;
}
```

### After (Fixed) ✅
```typescript
// Explicitly set parent domain so ALL subdomains can share
setCookieRaw(name, value, days) {
  const host = window.location.hostname; // events.ticpin.in
  const parentDomain = '.' + host.split('.').slice(-2).join('.'); // .ticpin.in
  document.cookie = `${name}=${value}; path=/; domain=${parentDomain}; SameSite=Lax; Max-Age=${maxAge}`;
  // Now cookie is shared across events.ticpin.in, play.ticpin.in, etc.
}

deleteCookie(name) {
  // Tries all domain combinations including parent
  combinations = [
    { domain: '' },                  // no domain
    { domain: 'events.ticpin.in' },  // current subdomain
    { domain: '.ticpin.in' },        // PARENT DOMAIN - THIS DELETES THE ACTUAL COOKIE ✅
  ];
  // Cookie set on .ticpin.in is now deleted from ANY subdomain
}
```

---

## What Changed

### Files Modified:

1. **organizer-event/src/lib/auth/organizer.ts**
   - `setCookieRaw()`: Now sets parent domain `.ticpin.in`
   - `deleteCookie()`: Explicitly tries parent domain `.ticpin.in`
   - ✅ Deployed

2. **organizer-play/src/lib/auth/organizer.ts**
   - Same changes as organizer-event
   - ✅ Deployed

---

## How It Works Now

### Login Flow (No Change)
```
events.ticpin.in → Login → OTP → Backend sets cookie with domain .ticpin.in ✓
                                  → Cookie accessible from all subdomains ✓
```

### Logout Flow (Now Fixed!) ✅
```
events.ticpin.in → Click Logout
    ↓
deleteCookie() called
    ↓
Tries deleting from:
  1. No domain
  2. events.ticpin.in (current subdomain)
  3. .ticpin.in (PARENT DOMAIN) ← FINDS AND DELETES THE COOKIE ✅
    ↓
Cookie deleted across ALL subdomains
    ↓
User can see login page immediately
    ↓
Can login again from any subdomain
```

---

## Testing Verification

### Test Case 1: Login on one subdomain, verify across all
```
1. Go to events.ticpin.in
2. Login with OTP
3. Go to play.ticpin.in (refresh page)
4. ✅ Should see dashboard (session shared)
5. Go to ticpin.in (if applicable)
6. ✅ Should see session there too
```

### Test Case 2: Logout works from any subdomain
```
1. Login on events.ticpin.in
2. Click Logout
3. Browser DevTools → Application → Cookies
4. ✅ ticpin_session_info should be GONE
5. Go to play.ticpin.in (refresh)
6. ✅ Should see login page (session cleared)
7. Login again
8. ✅ Should work fine
```

### Test Case 3: "Start your journey" works after logout
```
1. Login on events.ticpin.in → See dashboard
2. Logout → Redirected to landing page
3. Click "Start your journey"
4. ✅ Should go to login page (not stuck)
5. Login again successfully
6. ✅ See dashboard
```

---

## Browser DevTools Verification

After logout on events.ticpin.in, check Application → Cookies for `ticpin_session_info`:

### Before Fix ❌
```
ticpin_session_info = [base64 value]    ← COOKIE STILL THERE!
Domain: .ticpin.in
Path: /
SameSite: Lax
```

### After Fix ✅
```
ticpin_session_info = (DELETED)         ← GONE!
[No entry in cookies list]
```

---

## Deployment Summary

| App | Worker | Status |
|-----|--------|--------|
| organizer-event | organizer-event.ticpin-org.workers.dev | ✅ Deployed v9b1e9205 |
| organizer-play | organizer-play.ticpin-org.workers.dev | ✅ Deployed v720f862e |

**What was deployed:**
- ✅ Improved `setCookieRaw()` to use parent domain
- ✅ Improved `deleteCookie()` to delete from parent domain
- ✅ Proper multi-subdomain cookie handling

---

## Why This Works

Modern browsers handle cookies based on the **exact domain match**:

```
Cookie set with: domain=.ticpin.in
Can be accessed from: events.ticpin.in, play.ticpin.in, ticpin.in ✓
Can be deleted from: events.ticpin.in (if we specify domain=.ticpin.in) ✓

Cookie set with: domain=events.ticpin.in
Can be accessed from: events.ticpin.in only ✗
Cannot be accessed from: play.ticpin.in ✗
```

By always using `.ticpin.in` (parent domain):
- ✅ Cookie is accessible from all subdomains
- ✅ Cookie can be deleted from any subdomain
- ✅ Session management works seamlessly

---

## Next Steps

1. ✅ **Deployment complete** - No further action needed
2. **Test on live domain** - Try logging in/out on events.ticpin.in
3. **Verify across subdomains** - Test that session works on play.ticpin.in too
4. **Monitor** - Watch for any cookie-related errors in browser console

---

## Success Indicators

When working correctly, you should see:

✅ Login → Immediately see dashboard  
✅ Logout → Cookies cleared, redirected to landing page  
✅ "Start your journey" → Goes to login page (doesn't get stuck)  
✅ Re-login → Works immediately  
✅ Cross-subdomain → Sessions work when visiting other subdomains  
✅ DevTools → `ticpin_session_info` cookie gone after logout  

---

**All fixes deployed and ready!** 🚀
