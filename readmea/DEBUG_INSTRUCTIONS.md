# Debugging Instructions

## Step 1: Open Browser DevTools
```
F12 or Right-click → Inspect → Console tab
```

## Step 2: Go to Login Page
```
http://192.168.1.5:3000/list-your-events/Login
```

## Step 3: Clear Console
```
Click clear button in DevTools console
```

## Step 4: Test Login
1. Enter email: `ramjib2311@gmail.com`
2. Click "Verify"
3. **Copy console output** - look for logs starting with `[Auth]`

## Step 5: Enter OTP
1. Enter the OTP (from email or terminal)
2. Click "Continue"
3. **Copy all console output** - look for:
   - `[Auth] OTP Verified:`
   - `[Auth] Redirecting to:`
   - `[ListYourEvents] Session check:`
   - `[Auth] No session cookies found` (if problem persists)

## Step 6: Share Output
Copy ALL console output and share with me. It will tell us:
- If cookies are being found
- What session data is available
- Where the redirect is going
- Why it might be redirecting back to login

## Example Good Output:
```
[Auth] OTP Verified: { id: "...", email: "...", categoryStatus: {} }
[Auth] Redirecting to: /list-your-events/setup
[ListYourEvents] Session check: { session: {...} }
[ListYourEvents] Redirecting to setup
```

## Example Bad Output:
```
[Auth] OTP Verified: { id: "...", email: "..." }
[Auth] Redirecting to: /list-your-events/setup
[Auth] No session cookies found
[ListYourEvents] Session check: { session: null }
[ListYourEvents] No session found, staying on page
```

If you see "No session cookies found", the problem is cookies not persisting through the proxy.
