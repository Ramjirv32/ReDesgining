# Localhost Login Issue - FIXED ✅

## Problem
After OTP verification on localhost, user is redirected back to login page instead of proceeding to setup.

## Root Cause
On localhost, the Next.js proxy at `localhost:3000` was forwarding requests to backend at `localhost:9000`, but the cookies weren't being persisted correctly because:

1. Backend was treating localhost as production (ENV not set)
2. Cookies were being set with `Secure=true` (requires HTTPS)
3. Browser rejects insecure cookies on HTTP
4. `Cfg.Env` was defaulting to "development" but not being checked properly

## Fixes Applied ✅

### 1. Added `ENV=development` to `.env`
**File**: `postgresbackend/.env`

```env
ENV=development
```

This ensures `IsProduction()` returns `false` on localhost, which sets:
- `Secure: false` (allows HTTP cookies)
- Cookie domain: `` (empty, works for localhost)

### 2. Improved `CookieDomain()` Function
**File**: `postgresbackend/config/jwt.go`

```go
func CookieDomain() string {
	env := Cfg.Env
	if env == "development" || env == "staging" {
		// For localhost: NO domain
		// Cookies tied to exact hostname (localhost)
		return ""
	}
	// For production: .ticpin.in
	return ".ticpin.in"
}
```

### 3. Improved Cookie Setting
**File**: `postgresbackend/config/jwt.go`

Now correctly sets:
- `Secure: IsProduction()` → `false` on localhost
- `Domain: CookieDomain()` → `""` on localhost
- `SameSite: "Lax"` → works for localhost proxy

---

## How Next.js Proxy Works

```
Browser at localhost:3000
    ↓
   Fetch /backend/api/organizer/events/verify
    ↓
   Next.js Rewrites to localhost:9000/api/organizer/events/verify
    ↓
   Backend Response with Set-Cookie headers
    ↓
   Cookies set for localhost:3000 (frontend origin)
    ✅ Cookies now accessible to frontend JavaScript
```

**Key Point**: The proxy makes the backend response appear to come from localhost:3000, so cookies must be set WITHOUT the `Secure` flag (which requires HTTPS).

---

## Testing Steps

### 1. Restart Backend
```bash
cd postgresbackend
# Make sure .env has ENV=development
go run main.go
```

You should see:
```
✓ PostgreSQL database connected (migrations disabled)
✓ Fiber app running on :9000
```

### 2. Start Frontend
```bash
cd organizer-event
npm run dev
```

### 3. Test Login Flow
1. Go to `http://localhost:3000/list-your-events/Login`
2. Enter email: `ramjih33@gmail.com`
3. Click "Verify" → Wait for OTP
4. Check DevTools → Application → Cookies
   - Should see `ticpin_token`, `ticpin_session`, `active_role`
   - **IMPORTANT**: Cookies should have `Domain=""` (empty/blank), not `.localhost` or `.ticpin.in`
5. Enter OTP from terminal (or use `999999` for dev bypass)
6. **Expected**: Redirects to `/list-your-events/setup` (not back to login) ✅
7. Refresh page → Should stay on setup page (session persists) ✅

---

## DevTools Checklist

### Network Tab
- `/backend/api/organizer/events/verify` - POST request
- Response Status: 200
- Response Headers include: `Set-Cookie: ticpin_token=...`
- Response Headers include: `Set-Cookie: ticpin_session=...`

### Application → Cookies
Look for these cookies with:
- **Name**: `ticpin_token`, `ticpin_session`, `active_role`
- **Domain**: (empty/blank or just `localhost`)
- **Path**: `/`
- **SameSite**: `Lax`
- **Secure**: `☐` (unchecked for localhost)
- **HttpOnly**: `☑` (checked for ticpin_token only)
- **Max-Age**: `604800` (7 days)

### Console
Should show:
- No CORS errors
- No cookie-related warnings
- Auth flow proceeds normally

---

## Environment Configuration

### For Localhost Development
**File**: `postgresbackend/.env`
```env
ENV=development              # CRITICAL: Must be set!
PORT=9000
CORS_ORIGINS=http://localhost:3000,http://localhost:3001,...
```

**File**: `organizer-event/.env` / `.env.local`
```env
BACKEND_URL=http://localhost:9000
NEXT_PUBLIC_BACKEND_URL=http://localhost:9000
```

### For Production (events.ticpin.in)
**File**: `postgresbackend/.env` or vercel env
```env
ENV=production
CORS_ORIGINS=https://events.ticpin.in,https://ticpin.in,...
```

No `ENV` should default to `production` in deployed environments.

---

## Troubleshooting

### Issue: Still redirected to login after OTP
**Solution**: 
1. Check `.env` has `ENV=development`
2. Restart backend: `go run main.go`
3. Hard refresh browser (Cmd+Shift+R or Ctrl+Shift+F5)
4. Clear cookies first: DevTools → Application → Clear Site Data

### Issue: CORS error
**Solution**: 
1. Add `http://localhost:3000` to `CORS_ORIGINS` in `.env`
2. Restart backend
3. Check if backend is running on `:9000`

### Issue: Cookies not set
**Solution**:
1. Check DevTools → Network → Response Headers for `Set-Cookie`
2. If not present, backend likely returned an error
3. Check backend logs for OTP sending errors
4. Use `999999` as OTP for dev bypass

### Issue: Cookies set but not persisted
**Solution**:
1. Check `Domain` and `Secure` flags in DevTools
2. On localhost, `Domain` should be empty, `Secure` should be unchecked
3. If `Secure=true` on HTTP localhost, browser rejects cookie
4. This happens when `Cfg.Env != "development"` - check `.env` file

---

## Files Modified

✅ `postgresbackend/.env` - Added `ENV=development`
✅ `postgresbackend/config/jwt.go` - Improved `CookieDomain()` logic
✅ `organizer-event/src/lib/auth/organizer.ts` - Added comments
✅ `organizer-event/src/lib/api/organizer.ts` - Already uses `/backend` proxy correctly

---

## How to Debug Further

### Enable Detailed Logging
Add this to backend code:
```go
fmt.Printf("[DEBUG] CookieDomain() returning: '%s'\n", domain)
fmt.Printf("[DEBUG] IsProduction: %v\n", IsProduction())
fmt.Printf("[DEBUG] Cfg.Env: %s\n", config.Cfg.Env)
```

### Check Backend Logs
```bash
# Terminal where backend is running should show:
# ✓ Fiber app running on :9000
# ✓ Database connected
# [OTP] Sent to ramjih33@gmail.com: XXXXXX (or 999999 for dev)
```

### Check Network Requests
1. DevTools → Network Tab
2. Look for `/backend/api/organizer/events/verify` request
3. Right-click → Copy as cURL
4. Check response headers for cookies

---

## Success Indicators

✅ OTP verification returns 200
✅ Response includes `Set-Cookie` headers
✅ Cookies appear in DevTools → Application
✅ Cookies have correct domain/secure/samesite values
✅ After redirect, `/list-your-events/setup` loads
✅ Refreshing setup page keeps you on setup (session persists)
✅ Logging out clears cookies
✅ No console errors or warnings

---

## Next: Production Deployment

When deploying to production (events.ticpin.in):
1. Set `ENV=production` in Vercel env vars
2. Update `CORS_ORIGINS` to include actual domain
3. Backend will automatically:
   - Set `Secure=true` (requires HTTPS)
   - Set `Domain=.ticpin.in` (works for all subdomains)
   - Use production JWT secret
4. Test on production domain

---

## Summary

The issue was that on localhost development, the backend wasn't being configured for development mode. Adding `ENV=development` to `.env` fixes this by:
1. Setting cookies with `Secure=false` (allows HTTP)
2. Setting cookies with empty domain (works for localhost)
3. Not requiring HTTPS for cookie transmission
4. Allowing the Next.js proxy to work correctly

This is a common development gotcha - cookies need different configuration for HTTP localhost vs HTTPS production.
