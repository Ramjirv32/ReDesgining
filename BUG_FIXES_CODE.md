# Critical Bug Fixes - Code Solutions

## 🔴 FIX #1: Add Redis Health Check

**File**: `Back/cache/cache.go`

**Current Code** (Lines 35-65):
```go
func InitRedis() {
    // ... connection code ...
    if err != nil {
        fmt.Printf("Redis connection failed: %v. Falling back to memory cache.\n", err)
        isRedisConnected = false
    } else {
        fmt.Println("Connected to Redis successfully.")
        isRedisConnected = true
    }
}
```

**Fixed Code**:
```go
func InitRedis() {
    // ... existing connection code ...
    
    // Add periodic health check after successful initial connection
    if isRedisConnected {
        go startRedisHealthCheck()
    }
}

func startRedisHealthCheck() {
    ticker := time.NewTicker(30 * time.Second)
    defer ticker.Stop()
    
    for range ticker.C {
        if !isRedisConnected {
            break // Exit if already disconnected
        }
        
        ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
        _, err := redisClient.Ping(ctx).Result()
        cancel()
        
        if err != nil {
            fmt.Printf("Redis health check failed: %v. Switching to memory cache.\n", err)
            isRedisConnected = false
            break
        }
    }
}
```

---

## 🔴 FIX #2: Validate Cookie Decoding in Middleware

**File**: `ticpin/src/middleware.ts`

**Current Code** (Lines 24-48):
```typescript
if (orgSession) {
    try {
        const raw = orgSession.value;
        const json = atob(raw);
        const session = JSON.parse(json);
        if (session.isAdmin === true) {
            return NextResponse.next();
        }
    } catch { /* ignore */ }
}
```

**Fixed Code**:
```typescript
if (orgSession) {
    try {
        const raw = orgSession.value;
        
        // Validate base64 format
        if (!/^[A-Za-z0-9+/=]+$/.test(raw)) {
            console.error('Invalid base64 in orgSession cookie');
            return NextResponse.redirect(new URL('/list-your-dining/Login', request.url));
        }
        
        const json = atob(raw);
        const session = JSON.parse(json);
        
        // Validate required fields
        if (!session.id || !session.isAdmin === undefined) {
            console.error('Invalid session structure:', Object.keys(session));
            return NextResponse.redirect(new URL('/list-your-dining/Login', request.url));
        }
        
        if (session.isAdmin === true) {
            return NextResponse.next();
        }
    } catch (error) {
        console.error('Cookie parsing error:', error);
        // Clear invalid cookie and redirect
        const response = NextResponse.redirect(new URL('/list-your-dining/Login', request.url));
        response.cookies.delete('ticpin_session');
        return response;
    }
}
```

---

## 🔴 FIX #3: Handle Slot Lock Promise Rejections

**File**: `ticpin/src/hooks/useSlotLock.ts`

**Current Code** (Lines 105-120):
```typescript
const unlockSlot = async (referenceId: string, date: string, slot: string) => {
    if (!lockKey) return false;
    try {
        // ... unlock code ...
    } catch (err) {
        console.error(err);
        throw err;  // ❌ Unhandled rejection
    }
};
```

**Fixed Code**:
```typescript
const unlockSlot = async (referenceId: string, date: string, slot: string) => {
    if (!lockKey) return false;
    try {
        const res = await fetch(`/backend/api/slot-lock/unlock`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
                lock_key: lockKey,
                reference_id: referenceId,
                date,
                slot,
                type,
            }),
        });

        if (!res.ok) {
            let errorMsg = 'Failed to unlock slot';
            try {
                const errorData = await res.json();
                errorMsg = errorData.message || errorMsg;
            } catch {
                // Use fallback message
            }
            throw new Error(errorMsg);
        }

        await fetchLocks();
        return true;
    } catch (err) {
        const errorMsg = err instanceof Error ? err.message : 'Unlock failed';
        console.error('Unlock error:', errorMsg);
        // Return false instead of throwing to allow graceful degradation
        return false;
    }
};
```

---

## 🔴 FIX #4: Validate Pass Data Before Setting State

**File**: `ticpin/src/app/my-pass/page.tsx`

**Current Code** (Lines 112-122):
```typescript
const confirmRenew = async (passId: string, paymentId: string) => {
    try {
        const res = await fetch(`/backend/api/pass/${passId}/renew`, {...});
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setPass(data);  // ❌ No validation
    } catch {
        toast.error('Renewal failed. Please try again.');
    }
};
```

**Fixed Code**:
```typescript
interface PassValidation {
    id?: string;
    price?: number;
    status?: 'active' | 'expired' | 'pending';
    expiresAt?: string;
}

const isValidPass = (data: any): data is PassValidation => {
    return (
        typeof data === 'object' &&
        data !== null &&
        typeof data.id === 'string' &&
        typeof data.status === 'string' &&
        ['active', 'expired', 'pending'].includes(data.status)
    );
};

const confirmRenew = async (passId: string, paymentId: string) => {
    try {
        const res = await fetch(`/backend/api/pass/${passId}/renew`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ payment_id: paymentId }),
        });
        
        const data = await res.json();
        
        if (!res.ok) {
            throw new Error(data.error || 'Renewal failed');
        }
        
        // Validate response structure
        if (!isValidPass(data)) {
            console.error('Invalid pass data returned:', data);
            throw new Error('Invalid pass data received from server');
        }
        
        setPass(data);
        setRenewSuccess(true);
        setTimeout(() => setRenewSuccess(false), 3000);
    } catch (err) {
        const message = err instanceof Error ? err.message : 'Renewal failed. Please try again.';
        toast.error(message);
        console.error('Renewal error:', err);
    } finally {
        setRenewLoading(false);
    }
};
```

---

## 🟠 FIX #5: Check Database Index Creation Errors

**File**: `Back/config/database.go`

**Current Code** (Lines 119-125):
```go
_, err := col.Indexes().CreateMany(ctx, []mongo.IndexModel{...})
// ❌ Error not checked!
```

**Fixed Code**:
```go
func CreateIndexes() error {
    ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
    defer cancel()

    db := GetDB()

    // Create user indexes
    usersCol := db.Collection("users")
    _, err := usersCol.Indexes().CreateMany(ctx, []mongo.IndexModel{
        {
            Keys: bson.D{{Key: "email", Value: 1}},
            Options: options.Index().SetUnique(true),
        },
        {
            Keys: bson.D{{Key: "phone", Value: 1}},
            Options: options.Index().SetUnique(true),
        },
    })
    if err != nil {
        return fmt.Errorf("failed to create users indexes: %v", err)
    }

    // Create organizers indexes
    orgsCol := db.Collection("organizers")
    _, err = orgsCol.Indexes().CreateMany(ctx, []mongo.IndexModel{
        {
            Keys: bson.D{{Key: "email", Value: 1}},
            Options: options.Index().SetUnique(true),
        },
    })
    if err != nil {
        return fmt.Errorf("failed to create organizers indexes: %v", err)
    }

    // Create events indexes
    eventsCol := db.Collection("events")
    _, err = eventsCol.Indexes().CreateMany(ctx, []mongo.IndexModel{
        {
            Keys: bson.D{{Key: "organizerId", Value: 1}},
        },
        {
            Keys: bson.D{{Key: "status", Value: 1}},
        },
    })
    if err != nil {
        return fmt.Errorf("failed to create events indexes: %v", err)
    }

    log.Info().Msg("All database indexes created successfully")
    return nil
}
```

**Then call in main.go** (after ConnectDB()):
```go
if err := config.CreateIndexes(); err != nil {
    stdlog.Fatalf("Index Creation Error: %v", err)
}
```

---

## 🟠 FIX #6: Remove Silent Error Catch Blocks

**File**: `ticpin/src/app/pass/page.tsx`

**Current Code** (Line 202, 276):
```typescript
.catch(() => setInitialLoading(false));  // ❌ Silent error
.catch(() => { });  // ❌ Silent error
```

**Fixed Code**:
```typescript
.catch((err) => {
    console.error('Failed to fetch latest pass:', err);
    setInitialLoading(false);
});

// Or using Promise.all with proper error handling
Promise.all([
    userApi.getMe().catch(err => {
        console.error('getMe failed:', err);
        return null;
    }),
    passApi.getLatestPass(user.id).catch(err => {
        console.error('getLatestPass failed:', err);
        return null;
    })
]).then(([user, pass]) => {
    if (user) setUser(user);
    if (pass) setLatestPass(pass);
});
```

---

## 🟡 FIX #7: Clear SessionStorage on Logout

**File**: `ticpin/src/lib/auth/organizer.ts`

**Current Code**:
```typescript
export function clearOrganizerSession() {
    // ... only clears cookies
}
```

**Fixed Code**:
```typescript
export function clearOrganizerSession() {
    // Clear cookies
    document.cookie = 'ticpin_session=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC';
    document.cookie = 'ticpin_token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 UTC';
    
    // Clear ALL setup-related sessionStorage
    const keysToRemove = [
        'setup_events',
        'setup_dining',
        'setup_play',
        'ticpin_organizer_session',
        'ticpin_cart',
        'ticpin_billing_data',
        'ticpin_pending_payment'
    ];
    
    keysToRemove.forEach(key => {
        sessionStorage.removeItem(key);
    });
    
    // Clear localStorage for persistent data
    localStorage.removeItem('organizer_preferences');
}
```

---

## 📝 Testing These Fixes

```bash
# Backend
cd Back
go build  # Should complete without errors
go test ./... -v  # Run all tests

# Frontend  
cd ticpin
pnpm build  # Should complete without errors
pnpm test  # Run tests

# Manual Testing Scenarios
1. Test cookie parsing with malformed base64
2. Test Redis disconnection and reconnection
3. Test pass renewal with invalid response
4. Test logout and data clearing
5. Test slot lock during network failure
```

---

## Timeline for Fixes

- **Hour 1**: Implement FIX #1 (Redis health check) + FIX #2 (Cookie validation)
- **Hour 2**: Implement FIX #3 (Slot lock promises) + FIX #4 (Pass validation)
- **Hour 3**: Implement FIX #5 (Index creation) + FIX #6 (Error handling)
- **Hour 4**: Implement FIX #7 (SessionStorage cleanup) + Testing

**Total Estimated Time**: 3-4 hours
