# Complete Localhost Testing Guide

## Status: All Fixes Applied ✅

All code changes have been applied to fix the login loop on localhost.

---

## Setup Steps (One Time)

### Step 1: Backend Environment
**Verify**: `postgresbackend/.env`

Should contain (near top):
```
TZ="Asia/Kolkata"
ENV=development
```

✅ **Status**: Already added

### Step 2: Backend Code
**Verify**: `postgresbackend/config/jwt.go`

`CookieDomain()` function should return:
- Empty string `""` for development/staging
- `.ticpin.in` for production

✅ **Status**: Already updated

### Step 3: Frontend Code
**Verify**: `organizer-event/src/lib/auth/organizer.ts`

`getOrganizerSession()` should:
- Try `ticpin_session_info` first
- Fallback to `ticpin_session`
- Auto-sync backend cookie to client cookie

✅ **Status**: Already updated

### Step 4: Page Redirect Logic
**Verify**: `organizer-event/src/app/list-your-events/page.tsx`

Should:
- Wait 300ms before checking session
- Show loading state
- Redirect based on session status

✅ **Status**: Already updated

---

## Running Locally

### Terminal 1: Backend
```bash
cd postgresbackend

# Verify .env has ENV=development
cat .env | grep ENV

# Run backend
go run main.go
```

Expected output:
```
✓ PostgreSQL database connected
✓ OTP service initialized
✓ Fiber app running on :9000
```

### Terminal 2: Frontend (Keep Terminal 1 Open)
```bash
cd organizer-event

# Start dev server
npm run dev
```

Expected output:
```
➜ Local: http://localhost:3000
```

---

## Testing Login Flow

### Step 1: Go to Login Page
```
Browser: http://localhost:3000/list-your-events/Login
```

You should see:
- Heading: "Set up your Ticpin account"
- Subheading: "Log in Business account"
- Email input field

### Step 2: Enter Email
```
Email: ramjih33@gmail.com
Click: Verify button
```

Expected in Terminal 1 (Backend):
```
🔑 [DEV] GENERATED OTP FOR ramjih33@gmail.com: XXXXXX (Bypass code: 999999)
```

Expected in Browser:
- OTP input fields appear (6 digits)
- "Resend OTP" link shown
- Timer showing cooldown (120 seconds)

### Step 3: Verify OTP
```
Option A: Use generated OTP from backend terminal
Option B: Use development bypass: 999999

Browser: Enter 6-digit OTP and press Enter or click Continue
```

Expected in Browser:
- Loading spinner (brief, 300ms)
- **THEN**: Redirect to `http://localhost:3000/list-your-events/setup`
- **NOT**: Redirect back to login ❌

### Step 4: Verify Session Persists
```
Browser DevTools (F12):
- Go to Application tab
- Expand Cookies
- Look for http://localhost:3000
- Check for: ticpin_token, ticpin_session, active_role
```

Expected Cookie Properties:
```
Name: ticpin_token
Domain: (blank/empty)
Path: /
Secure: ☐ (unchecked)
HttpOnly: ☑ (checked)
SameSite: Lax
Max-Age: 604800

Name: ticpin_session  
Domain: (blank/empty)
Path: /
Secure: ☐ (unchecked)
HttpOnly: ☐ (unchecked)
SameSite: Lax

Name: active_role
Domain: (blank/empty)
Path: /
Secure: ☐ (unchecked)
HttpOnly: ☐ (unchecked)
SameSite: Lax
```

### Step 5: Test Session Persistence
```
Action: Refresh page (F5 or Cmd+R)

Expected: 
✅ Stay on http://localhost:3000/list-your-events/setup
❌ NOT redirect to login page
```

### Step 6: Test Logout
```
Action: Click logout/sign out (if available)
OR: Manual logout via DevTools

Expected:
- All ticpin_* cookies deleted
- Redirect to login page
```

---

## Verification Checklist

### Network Tab (DevTools)
```
□ Find /backend/api/organizer/events/verify request
□ Method: POST
□ Status: 200
□ Response Headers include:
  - set-cookie: ticpin_token=...
  - set-cookie: ticpin_session=...
  - set-cookie: active_role=...
```

### Application → Cookies
```
□ ticpin_token present
□ ticpin_session present
□ active_role present
□ All have Domain: (blank/empty)
□ All have SameSite: Lax
□ ticpin_token has Secure: ☐ (unchecked)
```

### Console (DevTools)
```
□ No CORS errors
□ No cookie warnings
□ No redirect loop errors
```

### Page Behavior
```
□ Login succeeds
□ OTP page shows
□ After OTP → Redirects to /setup
□ Refresh → Stays on /setup
□ Logout → Returns to /login
```

---

## Troubleshooting

### ❌ Still Redirected to Login After OTP

**Check 1: Backend ENV**
```bash
# In postgresbackend terminal, kill process (Ctrl+C)
cat .env | grep ENV
# Should show: ENV=development

# If not present or says production:
# Edit .env and add: ENV=development
# Then restart: go run main.go
```

**Check 2: Backend Restarted**
```
Stop backend: Ctrl+C
Verify output shows: ✓ Fiber app running on :9000
(If shows "port already in use", kill on port 9000)
```

**Check 3: Frontend Hard Refresh**
```
Hard refresh: Cmd+Shift+R (Mac) or Ctrl+Shift+F5 (Windows)
Or: DevTools → Application → Clear Site Data
```

### ❌ Cookies Not Showing

**Check 1: Response Headers**
DevTools → Network → `/backend/api/organizer/events/verify`
→ Response Headers → Look for `set-cookie`

If NO `set-cookie` headers:
- Backend returned error
- Check backend terminal for error message
- Try OTP: 999999 (dev bypass)

**Check 2: Cookie Domain Issue**
```
If cookies show Domain: .localhost or other wrong value:
- ENV is not "development"
- Restart backend with ENV=development
- Clear site data and try again
```

### ❌ CORS Error

Backend logs show CORS error:
```
Error: Forbidden: Direct API access is restricted
```

**Fix**:
```
1. Edit postgresbackend/.env
2. Add to CORS_ORIGINS: http://localhost:3000
3. Restart backend
```

### ❌ OTP Not Received

Backend not printing OTP:
```
1. Check backend terminal for error messages
2. Try using bypass OTP: 999999
3. If that works, email configuration issue (not critical for dev)
```

### ❌ "Port 9000 already in use"

Another process on port 9000:
```bash
# Kill it
lsof -i :9000 | grep LISTEN | awk '{print $2}' | xargs kill -9

# Or use different port (edit .env)
PORT=9001
```

---

## Debug Commands

### Check Backend Config
```bash
# In postgresbackend folder
cat .env | head -20

# Should show:
# TZ="Asia/Kolkata"
# ENV=development
```

### Check Frontend API
```bash
# In organizer-event folder
cat .env.local | grep BACKEND

# Should show:
# BACKEND_URL=http://localhost:9000
# NEXT_PUBLIC_BACKEND_URL=http://localhost:9000
```

### Check Cookies in Console
```javascript
// Run in browser DevTools Console
document.cookie
// Should show: ticpin_token=...; ticpin_session=...; ...
```

### Check Session Object
```javascript
// Run in browser DevTools Console
// After importing getOrganizerSession from auth module
getOrganizerSession()
// Should return: {id, email, vertical, isAdmin, categoryStatus}
```

### Check Network Request
```bash
# In another terminal (while running test)
curl -v http://localhost:9000/api/organizer/events/verify \
  -X POST \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","otp":"999999","vertical":"events"}'

# Should see Set-Cookie headers in response
```

---

## Success Criteria

✅ **All of These Should Be True**:

1. Backend starts without errors
2. Frontend starts without errors
3. Can enter email and click Verify
4. OTP page appears
5. OTP appears in backend terminal (or can use 999999)
6. After OTP → Redirects to /setup
7. Cookies appear in DevTools
8. Refresh page → Still on /setup (not login)
9. No console errors
10. No network errors (all 2xx status codes)

---

## Next Steps After Testing

### If Everything Works ✅
Congratulations! The login flow is fixed. You can now:
1. Continue testing other features
2. Proceed with frontend development
3. Deploy to production when ready

### If Something Still Broken ❌
1. Follow troubleshooting steps above
2. Check all verification points
3. Restart both services completely
4. Clear all browser cache/cookies
5. Try from fresh incognito window

---

## Summary

The fix involved 4 key changes:
1. ✅ Added `ENV=development` to backend config
2. ✅ Fixed `CookieDomain()` to check ENV properly
3. ✅ Added delay in list-your-events page (300ms)
4. ✅ Improved session fallback logic in frontend

On localhost with `ENV=development`:
- Backend sets cookies with `Secure=false` (allows HTTP)
- Backend sets cookies with empty domain (works for localhost)
- Next.js proxy works correctly
- Session persists across page navigation
- **No more login loop!** ✅
