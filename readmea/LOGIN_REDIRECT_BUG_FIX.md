# Login Redirect Bug - Session Not Persisting

## Problem Description
After successful OTP verification, the user is shown the login page again instead of redirecting to setup/home. This is because `getOrganizerSession()` returns `null` immediately after redirect.

## Root Cause Analysis

### What Happens Currently:
1. User verifies OTP ✅
2. Backend sets cookies: `ticpin_token`, `ticpin_session` ✅
3. Frontend calls `saveOrganizerSession()` → sets `ticpin_session_info` ✅
4. Frontend redirects to `/list-your-events` ❌ Session not found
5. Page shows login button instead of redirecting to setup

### Why Session is Lost:
The issue is in cookie persistence across page navigation:

**Location**: `organizer-event/src/lib/auth/organizer.ts` - `getOrganizerSession()`
```typescript
export function getOrganizerSession(): OrganizerSession | null {
  const raw = getCookieRaw('ticpin_session_info') ?? getCookieRaw('ticpin_session');
  if (!raw) return null;
  try {
    const json = atob(raw);
    return JSON.parse(json) as OrganizerSession;
  } catch {
    return null;
  }
}
```

**The problems**:

1. **Cookie domain mismatch**: Backend sets cookies with domain `.ticpin.in` but frontend is checking localhost or different domain
2. **SameSite=Lax issue**: Cookies might not be sent on redirect depending on redirect type
3. **Race condition**: `saveOrganizerSession()` is async but redirect happens immediately
4. **Wrong redirect logic**: The page has a race condition - it redirects BEFORE session is saved

---

## Solution

### Step 1: Fix the Redirect Logic in OrganizerLoginForm.tsx
Change from immediate redirect to waiting for session to be saved.

**File**: `organizer-event/src/components/organizer/OrganizerLoginForm.tsx`

```typescript
const handleVerify = async () => {
    const code = otpArr.join('');
    if (code.length !== 6) { setError('Enter all 6 digits'); return; }
    setLoading(true); setError('');

    await new Promise(resolve => setTimeout(resolve, 1000));

    try {
        const res: any = await authApi.verifyOTP(identifier, code, vertical);
        const id = (res._id ?? res.id ?? '') as string;
        const catStatus = res.categoryStatus ?? {};
        const isAdmin = !!res.isAdmin;
        const session = { id, email: identifier, vertical, isAdmin, categoryStatus: catStatus };
        
        // CRITICAL: Wait for session to be saved BEFORE redirecting
        saveOrganizerSession(session);
        useIdentityStore.getState().loginOrganizer(session);
        
        // Add delay to ensure cookie is set
        await new Promise(resolve => setTimeout(resolve, 100));
        
        const { clearOTPSentAt } = await import('@/lib/utils/otp-state');
        clearOTPSentAt(identifier, vertical);

        if (isAdmin) {
            router.replace(redirect || '/admin');
        } else if (catStatus[vertical]) {
            router.replace(redirect || '/');
        } else {
            router.replace(redirect || setupPath);
        }
    } catch (e: any) {
        setError(e instanceof Error ? e.message : 'Invalid OTP');
    } finally {
        setLoading(false);
    }
};
```

### Step 2: Fix Cookie Domain in Backend
Ensure backend is setting correct cookie domain.

**File**: `postgresbackend/config/jwt.go` - Check `CookieDomain()` function

```go
func CookieDomain() string {
    // Get hostname from request or env
    // For localhost:3001, return "" (no domain)
    // For events.ticpin.in, return ".ticpin.in"
    // For mycompany.com, return ".mycompany.com"
    
    host := os.Getenv("COOKIE_DOMAIN")
    if host == "" {
        return "" // Use default (no domain)
    }
    
    // Add dot prefix for parent domain matching
    if !strings.HasPrefix(host, ".") {
        return "." + host
    }
    return host
}
```

### Step 3: Fix Frontend Cookie Reading Logic
Add fallback to read from backend-set cookie.

**File**: `organizer-event/src/lib/auth/organizer.ts`

```typescript
export function getOrganizerSession(): OrganizerSession | null {
  // Try client-side saved session first
  let raw = getCookieRaw('ticpin_session_info');
  
  // Fallback to backend-set session cookie
  if (!raw) {
    raw = getCookieRaw('ticpin_session');
  }
  
  if (!raw) return null;
  
  try {
    const json = atob(raw);
    const session = JSON.parse(json) as OrganizerSession;
    
    // If we read from backend cookie, save it to client-side cookie
    if (!getCookieRaw('ticpin_session_info') && raw) {
      setCookieRaw('ticpin_session_info', raw, 6);
    }
    
    return session;
  } catch (err) {
    console.error('[Auth] Failed to parse session cookie:', err);
    return null;
  }
}
```

### Step 4: Fix Page Redirect Logic
**File**: `organizer-event/src/app/list-your-events/page.tsx`

The problem: Page redirects BEFORE session is available.

```typescript
export default function ListYourEventsPage() {
    const router = useRouter();
    const [hasCheckedSession, setHasCheckedSession] = useState(false);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        // Give browser time to set cookies from redirect
        const timer = setTimeout(() => {
            setHasCheckedSession(true);
            setIsLoading(false);
        }, 200); // 200ms delay for cookie persistence
        
        return () => clearTimeout(timer);
    }, []);

    useEffect(() => {
        if (!hasCheckedSession) return;

        const session = getOrganizerSession();
        if (session) {
            const status = session.categoryStatus?.events;
            if (status === 'approved' || status === 'pending' || status === 'rejected') {
                router.replace('/');
            } else {
                router.replace('/list-your-events/setup');
            }
        }
        // If no session, stay on this page (don't redirect to login)
        // User can click "Start journey" button
    }, [hasCheckedSession, router]);

    if (isLoading) {
        return <div>Loading...</div>; // Loading state
    }

    const handleStart = () => {
        const session = getOrganizerSession();
        if (session) {
            const status = session.categoryStatus?.events;
            if (status === 'approved' || status === 'pending' || status === 'rejected') {
                router.push('/');
            } else {
                router.push('/list-your-events/setup');
            }
        } else {
            router.push('/list-your-events/Login');
        }
    };

    return (
        <div className="overflow-hidden flex flex-col font-[family-name:var(--font-anek-latin)] h-[calc(100vh-80px)] bg-gradient-to-b from-[#F3EFFF] via-white to-white">
            <main className="flex-1 flex flex-col items-center justify-center px-4 md:px-14 py-5 overflow-hidden">
                {/* ... UI code ... */}
                <button
                    onClick={handleStart}
                    className="bg-black text-white px-8 h-[56px] rounded-[15px] flex items-center justify-center gap-2 text-[20px] font-medium transition-all group active:scale-95"
                >
                    Start your journey <div className="w-5 h-5 bg-white rounded-full flex items-center justify-center ml-2 border border-black"><ChevronRight size={14} className="text-black transition-transform" /></div>
                </button>
            </main>
        </div>
    );
}
```

### Step 5: Environment Configuration
**File**: `.env` (Backend)

```
# Cookie configuration - CRITICAL for multi-subdomain
COOKIE_DOMAIN=ticpin.in
# For localhost testing:
# COOKIE_DOMAIN=

# Other config
CORS_ORIGINS=https://ticpin.in,http://localhost:3000,http://localhost:3001,http://localhost:3002
```

---

## Testing Steps

1. Clear all cookies in browser dev tools
2. Go to `/list-your-events/Login`
3. Enter email → Click Verify
4. Enter OTP → Click Continue
5. **Expected**: Should redirect to `/list-your-events/setup` (or `/` if approved)
6. **Check**: Open DevTools → Application → Cookies → Verify `ticpin_session_info` is set
7. **Check**: Refresh page → Should stay on same page (not redirect to login)

---

## Files to Modify

1. ✅ `organizer-event/src/components/organizer/OrganizerLoginForm.tsx` - Add delay before redirect
2. ✅ `organizer-event/src/lib/auth/organizer.ts` - Fix cookie reading logic
3. ✅ `organizer-event/src/app/list-your-events/page.tsx` - Add delay and fix redirect logic
4. ✅ `postgresbackend/config/jwt.go` - Verify `CookieDomain()` is correct
5. ✅ `.env` - Set `COOKIE_DOMAIN` environment variable

---

## Expected Outcome

After fixes:
- ✅ User verifies OTP
- ✅ Session cookie is set on backend
- ✅ Session is saved to frontend
- ✅ Page waits for cookie to be ready
- ✅ Redirects to setup or home
- ✅ Session persists on page refresh
- ✅ No more login loop
