# Test Cookies with cURL

## Step 1: Test Backend Directly

Open terminal and run:

```bash
# Get the OTP first
curl -X POST http://127.0.0.1:9000/api/organizer/login \
  -H "Content-Type: application/json" \
  -d '{"email":"ramjib2311@gmail.com","vertical":"events"}' \
  -v

# Look at the response headers for OTP
# Backend will show: 🔑 [DEV] GENERATED OTP FOR ...: XXXXXX
```

You should see in terminal output:
```
🔑 [DEV] GENERATED OTP FOR ramjib2311@gmail.com: XXXXXX
```

Copy that OTP and run:

```bash
# Verify OTP - THIS is where cookies should be set
curl -X POST http://127.0.0.1:9000/api/organizer/verify-otp \
  -H "Content-Type: application/json" \
  -d '{"email":"ramjib2311@gmail.com","otp":"XXXXXX","vertical":"events"}' \
  -v 2>&1 | grep -i "set-cookie"
```

**Expected output**:
```
set-cookie: ticpin_token=...
set-cookie: ticpin_session=...
set-cookie: active_role=...
```

If you see these Set-Cookie headers, backend is working correctly.

## Step 2: Check What Backend Logs Show

When you run the curl command above, your backend terminal should show:

```
[AUTH DEBUG] SetAuthCookies called for ramjib2311@gmail.com (vertical: events, isAdmin: false)
[AUTH DEBUG] CategoryStatus: map[]
[AUTH DEBUG] Response will include: ticpin_token, ticpin_session, active_role cookies
```

## Step 3: If No Cookies

If `grep -i "set-cookie"` returns nothing, the backend isn't setting cookies properly. Check:

1. Is backend running?
2. Do you see the `[AUTH DEBUG]` log?
3. Is there an error before that?

## Step 4: Test Through Proxy

If backend works, test through the proxy:

```bash
curl -X POST http://192.168.1.5:3000/backend/api/organizer/verify-otp \
  -H "Content-Type: application/json" \
  -d '{"email":"ramjib2311@gmail.com","otp":"XXXXXX","vertical":"events"}' \
  -v 2>&1 | grep -i "set-cookie"
```

This should also show Set-Cookie headers if the proxy is forwarding them correctly.

## Summary

- If backend returns Set-Cookie ✅ → Backend is good, check frontend
- If backend doesn't return Set-Cookie ❌ → Backend problem, fix that first
- If proxy doesn't forward Set-Cookie ❌ → Next.js proxy issue, might need configuration
