# Organizer Event System - Quick Reference Guide

## API Endpoints Quick Lookup

### Authentication Endpoints
```bash
POST   /api/organizer/events/login           → Send OTP
POST   /api/organizer/events/verify          → Verify OTP & create session
POST   /api/organizer/events/resend-otp      → Resend OTP
POST   /api/organizer/events/google-auth     → Google login
POST   /api/organizer/events/setup           → Save organizer setup info
POST   /api/organizer/events/submit-verification → Submit for verification
```

### Event Management Endpoints
```bash
POST   /api/organizer/events/create          → Create new event (requires approval)
GET    /api/organizer/events/list            → List all organizer's events
GET    /api/organizer/events/{id}            → Get single event by ID
PUT    /api/organizer/events/{id}            → Update event
DELETE /api/organizer/events/{id}            → Delete event
POST   /api/organizer/events/{id}/publish    → Publish event
POST   /api/organizer/events/{id}/unpublish  → Unpublish event
GET    /api/organizer/events/{id}/status     → Get event status
POST   /api/organizer/events/{id}/upload-image    → Upload event image
POST   /api/organizer/events/{id}/upload-gallery  → Upload gallery images
```

---

## Frontend API Usage Examples

### Login
```typescript
// Step 1: Request OTP
const response = await eventsApi.login(email, password);
// Response: { status: "otp_sent", organizerId: "..." }

// Step 2: Verify OTP
const session = await eventsApi.verifyOTP(email, otp);
// Response: { id, email, categoryStatus, isAdmin }
// Session saved to cookie automatically
```

### Create Event
```typescript
const event = await eventsApi.create({
  name: "Event Name",
  description: "...",
  category: "concert",
  date: new Date("2025-03-15"),
  time: "19:00",
  city: "Bangalore",
  venue_name: "Stadium Name",
  ticket_categories: [
    { name: "General", price: 500, capacity: 1000 }
  ]
});
```

### List Events
```typescript
const events = await eventsApi.list();
// Returns array of organizer's events with:
// - id, name, date, city, status
// - min_price, ticket_categories
// - portrait_image_url, etc.
```

### Update Event
```typescript
await eventsApi.update(eventId, {
  name: "Updated Name",
  description: "Updated description"
  // Only changed fields needed
});
```

### Delete Event
```typescript
await eventsApi.delete(eventId);
```

---

## Session Management

### Check if User is Logged In
```typescript
import { getOrganizerSession } from '@/lib/auth/organizer';

const session = getOrganizerSession();
if (session) {
  console.log(session.id);           // Organizer ID
  console.log(session.email);        // Email/Phone
  console.log(session.isAdmin);      // Is admin?
  console.log(session.categoryStatus); // {events: "approved", ...}
}
```

### Save Session (After Verification)
```typescript
import { saveOrganizerSession } from '@/lib/auth/organizer';

saveOrganizerSession({
  id: "org-123",
  email: "user@example.com",
  vertical: "events",
  isAdmin: false,
  categoryStatus: { events: "approved" }
});
// Automatically fires 'organizer-auth-change' event
```

### Logout
```typescript
import { clearOrganizerSession } from '@/lib/auth/organizer';

await clearOrganizerSession();
// Clears all cookies, sessionStorage, localStorage
// Calls backend logout endpoint
// Fires 'organizer-auth-change' event
```

### Listen to Auth Changes
```typescript
useEffect(() => {
  const handleAuthChange = () => {
    console.log("Session changed");
    // Re-render or redirect
  };
  
  window.addEventListener('organizer-auth-change', handleAuthChange);
  return () => window.removeEventListener('organizer-auth-change', handleAuthChange);
}, []);
```

---

## Backend Function Reference

### Key Go Files

**Main Entry** → `pkg/app/app.go`
- `InitApp()` - Initializes Fiber app with all middleware & routes

**Routes** → `routes/organizer/events/events.go`
- Defines all endpoints with middleware

**Controllers** → `controller/organizer/events/event_crud.go`
- `CreateOrganizerEvent()` - Event creation logic
- `GetOrganizerEvents()` - List events
- `GetOrganizerEventByID()` - Get single event
- `UpdateOrganizerEvent()` - Update event
- `DeleteOrganizerEvent()` - Delete event

**Auth** → `controller/organizer/auth/auth.go`
- `Login()` - Send OTP
- `VerifyOTP()` - Verify OTP & create session

**Middleware** → `middleware/auth.go`
- `RequireAuth()` - Check JWT token
- `RequireAdmin()` - Check admin role
- `RequireSelfOrAdmin()` - Check ownership or admin

**Service** → `services/event/event.go`
- `Create()` - Create event in DB
- `GetByOrganizer()` - Query events for organizer
- `Update()` - Update event
- `Delete()` - Delete event

**Models** → `models/event.go`
- `Event` - Main event table
- `TicketCategory` - Ticket types
- `ContactPerson` - Event contacts
- `EventGuide` - Event guidelines

---

## Common Code Patterns

### Adding Event Validation
```go
if event.Name == "" {
  return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
    "error": "event name is required",
  })
}
```

### Extracting Auth Context
```go
authOrgID, ok := c.Locals("organizerId").(string)
if !ok || authOrgID == "" {
  return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{
    "error": "unauthorized",
  })
}
```

### Cache Invalidation
```go
cm := cache.NewCacheManager()
cm.InvalidateEntityType("event")
fmt.Printf("[Cache] Invalidated all event caches\n")
```

### Database Query with Relations
```go
events, err := eventservice.GetByOrganizer(authOrgID)
// Automatically loads:
// - TicketCategories
// - FAQs
// - ContactPersons
// - Artists
// - Guide
// - PaymentDetails
```

---

## Middleware Chain

When a request comes to `POST /api/organizer/events/create`:

```
1. CORS middleware ✓
   → Validates Origin header

2. Logging middleware ✓
   → Logs request details

3. requireOrganizerClaims("ticpin_token") ✓
   → Reads JWT from cookie
   → Validates signature
   → Sets c.Locals("organizerId", ...)
   → Sets c.Locals("email", ...)
   → Sets c.Locals("role", ...)
   → Sets c.Locals("categoryStatus", ...)

4. RequireCategoryApproval("events") ✓
   → Checks categoryStatus["events"] == "approved"
   → Returns 403 if not approved

5. CreateOrganizerEvent() ✓
   → Handler executes
   → Database operations
   → Cache invalidation
   → Response sent
```

---

## Database Relationships

```
organizers (1) ──┬──> events (N)
                 ├──> organizer_setups
                 └──> organizer_verifications

events (1) ──┬──> ticket_categories (N)
             ├──> faqs (N)
             ├──> contact_people (N)
             ├──> sales_contacts (N)
             ├──> artists (N)
             ├──> payment_details (1)
             └──> event_guide (1)

bookings (N) ──┬──> events (1)
               └──> booking_tickets (N) ──> ticket_categories (1)
```

---

## Common Error Debugging

### "unauthorized: missing token"
**Cause**: No JWT in cookie or Authorization header
**Fix**: Call login/verify endpoint first

### "event date cannot be in the past"
**Cause**: Event date < today
**Fix**: Use a future date

### "forbidden: you can only access your own data"
**Cause**: Trying to access another organizer's event
**Fix**: Only access events you own (unless admin)

### "Forbidden: Direct API access is strictly restricted"
**Cause**: Origin header not in CORS_ORIGINS
**Fix**: Add your domain to CORS_ORIGINS env var

### "event not found"
**Cause**: Event ID doesn't exist in database
**Fix**: Verify event ID is correct

---

## Performance Tips

1. **Use event IDs for batch operations** instead of fetching all
2. **Cache event data** in Redis to reduce DB queries
3. **Deduplicate contacts/artists** before saving
4. **Use indexes** on organizer_id, event_id, date fields
5. **Pagination** for list endpoints when data grows

---

## Testing Checklist

- [ ] Login with email
- [ ] Verify OTP
- [ ] Check session is saved to cookie
- [ ] Create event with all required fields
- [ ] Verify error when required field missing
- [ ] List events (empty list for new organizer)
- [ ] Get single event
- [ ] Update event
- [ ] Delete event
- [ ] Verify cache invalidation after update
- [ ] Publish event
- [ ] Unpublish event
- [ ] Upload event image
- [ ] Check Authorization errors for non-owners
- [ ] Check Category Approval restrictions
- [ ] Logout and verify session cleared

---

## Important Configuration Files

**Backend**:
- `.env` - Environment variables
- `.env.example` - Template
- `docker-compose.yml` - Database setup
- `wrangler.toml` - Cloudflare workers config
- `main.go` - Application entry point

**Frontend**:
- `.env.local` - Environment variables
- `package.json` - Dependencies
- `tsconfig.json` - TypeScript config
- `next.config.ts` - Next.js config
- `wrangler.jsonc` - Cloudflare integration

---

## Useful Commands

```bash
# Backend
cd postgresbackend
go run main.go                 # Run server
go test ./...                  # Run tests
curl -X POST http://localhost:8080/api/health  # Health check

# Frontend
cd organizer-event
npm run dev                    # Development server
npm run build                  # Build for production
npm run lint                   # Linting

# Database
psql -U postgres              # Connect to PostgreSQL
\dt                           # List tables
SELECT * FROM events;         # Query events
```

---

## Key Security Headers

```
CORS_ORIGINS: Multiple domains configured
X-Ticpin-Internal: Backend-to-backend communication
SameSite=Lax: Cookie protection
HttpOnly: Prevents JavaScript access to JWT
Authorization: Bearer <JWT>
```

---

## Monitoring & Logs

**Server Logs** show:
- Database migrations
- Cache initialization
- Request logging
- Error details

**Frontend Logs** show:
- Auth flow steps
- API calls
- Session changes
- Cookie operations
