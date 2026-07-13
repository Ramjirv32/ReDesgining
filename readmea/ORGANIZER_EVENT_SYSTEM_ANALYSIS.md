# Organizer Event System - Complete Architecture Analysis

## Executive Summary
The Tickpin organizer-event system is a full-stack event management platform with:
- **Backend**: Go/Fiber REST API with PostgreSQL database
- **Frontend**: Next.js React application with TypeScript
- **Auth**: JWT-based cookie authentication with OTP verification
- **Features**: Event CRUD, event publishing workflow, image upload, verification system

---

## 1. BACKEND ARCHITECTURE (PostgreSQL + Fiber)

### 1.1 Main Entry Point: `pkg/app/app.go`
**Purpose**: Initializes Fiber application, configures middleware, registers all routes

**Key Functions**:
- `InitApp()` - Main initialization function
  - Loads .env configuration
  - Connects to PostgreSQL database
  - Initializes Firebase Admin SDK
  - Initializes Redis cache (with fallback)
  - Sets up Fiber app with JSON encoder/decoder
  - Configures CORS with allowed origins from env var

**CORS Configuration**:
```
Allowed origins (CORS_ORIGINS env var):
- https://ticpin.in
- https://www.ticpin.in
- http://localhost:3000-3002
- https://re-desgining-fxox.vercel.app
- https://consoleadminticpin.ticpin.in
- https://consoleadmin.ticpin.in
```

**Security Middleware**:
- Direct API access restricted to authorized Ticpin clients
- Health check bypasses origin validation
- Public GET requests to listings bypass CORS validation
- X-Ticpin-Internal header allows backend-to-backend requests
- Origin header validation for all other requests

**Database Migrations** (Auto-migrated on startup):
- Scanner tables: Gate, Verifier, VerifiedBooking, GateControlLog
- OrganizerSetup (includes agreement_pdf_url field)
- Event tables: Event, FAQ, ContactPerson, SalesContact, EventGuide, Artist, TicketCategory, PaymentDetails
- Play tables: Play, Court, PlayGuide, PlayPricingPlan, etc.
- Dining tables: Dining, DiningGuide, DiningFAQ, etc.
- Coupon tables: Coupon, CouponUsage

**Route Registration**:
- Organizer routes: `/api/organizer/*`
- Event routes: `/api/events/*`
- Booking routes: `/api/bookings/*`
- User routes: `/api/users/*`
- Chat routes: `/api/chat/*`
- And many more...

---

### 1.2 Authentication Middleware: `middleware/auth.go`

**Authentication Functions**:

1. **`requireOrganizerClaims(c *fiber.Ctx, cookieName string) error`**
   - Validates JWT token from cookies or Authorization header
   - Extracts claims: organizerId, email, role, isAdmin, categoryStatus
   - Sets values in fiber context locals for downstream handlers

2. **`RequireAuth(c *fiber.Ctx) error`**
   - Middleware for organizer authentication
   - Uses "ticpin_token" cookie
   - Returns 401 if token missing/invalid

3. **`RequireAdminPanelAuth(c *fiber.Ctx) error`**
   - Admin panel specific authentication
   - Uses admin-specific cookie name from config

4. **`RequireAdmin(c *fiber.Ctx) error`**
   - Checks role == "admin"
   - Returns 403 if not admin

5. **`RequireSelfOrAdmin(c *fiber.Ctx) error`**
   - Authorization check for resource access
   - Allows access if:
     - User is accessing their own resource (authID == paramID)
     - User is admin
   - Returns 403 otherwise

**JWT Claims Structure**:
```go
type OrganizerClaims struct {
    OrganizerID   string              // UUID of organizer
    Email         string              // Email or phone
    Role          string              // "admin" or "organizer"
    IsAdmin       bool                // Admin flag
    CategoryStatus map[string]string  // Per-category: "pending"|"approved"|"rejected"
}
```

---

### 1.3 Event Routes: `routes/organizer/events/events.go`

**All Event Endpoints**:

| Method | Endpoint | Middleware | Handler | Purpose |
|--------|----------|-----------|---------|---------|
| POST | `/api/organizer/events/login` | - | EventsLogin | OTP login request |
| POST | `/api/organizer/events/verify` | - | VerifyOTP | Verify OTP and create session |
| POST | `/api/organizer/events/resend-otp` | - | ResendOTP | Resend OTP |
| POST | `/api/organizer/events/google-auth` | - | GoogleAuth | Google authentication |
| POST | `/api/organizer/events/setup` | RequireAuth | EventsSetup | Save organizer setup info |
| POST | `/api/organizer/events/submit-verification` | RequireAuth | SubmitVerification | Submit for verification |
| POST | `/api/organizer/events/create` | RequireAuth, RequireCategoryApproval("events") | CreateOrganizerEvent | Create new event |
| GET | `/api/organizer/events/list` | RequireAuth | GetOrganizerEvents | List organizer's events |
| GET | `/api/organizer/events/:id` | RequireAuth | GetOrganizerEventByID | Get single event |
| PUT | `/api/organizer/events/:id` | RequireAuth | UpdateOrganizerEvent | Update event |
| DELETE | `/api/organizer/events/:id` | RequireAuth | DeleteOrganizerEvent | Delete event |
| POST | `/api/organizer/events/:id/publish` | RequireAuth | PublishEvent | Publish event |
| POST | `/api/organizer/events/:id/unpublish` | RequireAuth | UnpublishEvent | Unpublish event |
| GET | `/api/organizer/events/:id/status` | RequireAuth | GetEventStatus | Get event status |
| POST | `/api/organizer/events/:id/upload-image` | RequireAuth | UploadEventImage | Upload event image |
| POST | `/api/organizer/events/:id/upload-gallery` | RequireAuth | UploadEventGalleryImages | Upload gallery images |

---

### 1.4 Event Controller: `controller/organizer/events/event_crud.go`

**CreateOrganizerEvent(c *fiber.Ctx) error**
```
1. Extract organizerId from context (auth middleware sets it)
2. Parse event payload from request body
3. Validate required fields:
   - Name (required, string)
   - Description (required, string)
   - Category (required, string)
   - City (required, string)
   - VenueName (required, string)
   - Date (required, must be today or future)
4. Set OrganizerID automatically to authenticated user
5. Call eventservice.Create(&event)
6. Return 201 with created event or error
```

**GetOrganizerEvents(c *fiber.Ctx) error**
```
1. Extract organizerId from context
2. Call eventservice.GetByOrganizer(authOrgID)
3. Return all events for this organizer
4. Auto-calculates minPrice from ticket categories
5. Handles availability calculations
```

**GetOrganizerEventByID(c *fiber.Ctx) error**
```
1. Extract organizerId from context
2. Get eventID from URL parameter
3. Fetch single event by ID
4. Verify ownership (event.OrganizerID == authOrgID)
5. Return 401 if not owner, 404 if not found
```

**UpdateOrganizerEvent(c *fiber.Ctx) error**
```
1. Extract organizerId from context
2. Get eventID from URL parameter
3. Parse updated event payload
4. Call eventservice.Update(eventID, authOrgID, &body)
5. Invalidate all event caches
6. Return success or error
```

**DeleteOrganizerEvent(c *fiber.Ctx) error**
```
1. Extract organizerId from context
2. Get eventID from URL parameter
3. Call eventservice.Delete(eventID, authOrgID)
4. Invalidate all event caches
5. Return success or error
```

---

### 1.5 Event Model: `models/event.go`

**Event Structure** (Main table):
```go
type Event struct {
    ID                  string        // UUID, primary key
    OrganizerID         string        // FK to Organizer
    Name                string        // Event name
    Description         string        // Long description
    Category            string        // e.g., "concert", "comedy", etc.
    SubCategory         string        // Subcategory
    Date                time.Time     // Event date
    Time                string        // Event time
    Duration            string        // Duration (e.g., "2 hours")
    City                string        // City
    VenueName           string        // Venue name
    VenueAddress        string        // Full address
    GoogleMapLink       string        // Google Maps link
    InstagramLink       string        // Instagram page link
    PortraitImageURL    string        // Portrait/thumbnail image
    LandscapeImageURL   string        // Landscape/banner image
    CardVideoURL        string        // Short video preview
    GalleryURLs         []string      // JSON array of gallery images
    Guide               EventGuide    // Nested relation
    EventInstructions   string        // What to bring, rules, etc.
    YoutubeVideoURL     string        // Full YouTube link
    ProhibitedItems     []string      // JSON array of banned items
    FAQs                []FAQ         // Nested array of FAQs
}
```

**Related Models** (Nested relations):
- `EventGuide` - Event guidelines (languages, audience type, facilities, etc.)
- `FAQ` - Question/answer pairs
- `ContactPerson` - Event contact details (name, email, phone)
- `SalesContact` - Sales contact (email, phone only)
- `Artist` - Performer info (name, image, description)
- `TicketCategory` - Ticket types (name, price, capacity, image)
- `PaymentDetails` - Payout account info (organizer name, GSTIN, account, IFSC)

---

### 1.6 Event Service: `services/event/event.go`

**Key Service Functions**:

1. **`calculateMinPrice(categories []models.TicketCategory) float64`**
   - Finds minimum price from all ticket categories
   - Returns 0 if no categories

2. **`dedupeContactPeople(contacts []models.ContactPerson) []models.ContactPerson`**
   - Removes duplicate contacts by normalized email/phone
   - Keeps first entry with name if duplicates have different names
   - Normalizes whitespace and case

3. **`dedupeSalesContacts(contacts []models.SalesContact) []models.SalesContact`**
   - Removes duplicate sales contacts by normalized email/phone

4. **`dedupeArtists(artists []models.Artist) []models.Artist`**
   - Removes duplicate artists by name (case-insensitive)

5. **`dedupeTicketCategories(categories []models.TicketCategory) []models.TicketCategory`**
   - Removes duplicate ticket categories by name

6. **`getLocalAvailability(eventID string) (map[string]int, error)`**
   - Calculates remaining ticket availability per category
   - Joins with bookings table
   - Sums quantities for all confirmed/completed bookings
   - Returns map of category → remaining_quantity

---

### 1.7 Authentication Flow: `controller/organizer/auth/auth.go`

**Login(c *fiber.Ctx) error**
```
1. Parse email/phone and verification_credential from request
2. Check if organizer exists:
   - If email provided: search by email or backup_identifier
   - If phone provided: search by phone or backup_identifier
3. If organizer exists:
   - If dynamic credential required, validate it
   - If credential missing, return status "phone_verification_required" or "email_verification_required"
4. If organizer doesn't exist: auto-signup via organizer.GetOrCreateByIdentifier()
5. Send OTP via organizer.SendOTP()
6. Return status "otp_sent" with organizerId
```

**VerifyOTP(c *fiber.Ctx) error**
```
1. Parse email and OTP from request
2. Call organizer.VerifyOTP(email, otp, vertical)
3. Determine role (admin or organizer)
4. Call config.SetAuthCookies() to create:
   - ticpin_token (HttpOnly JWT)
   - ticpin_session (Base64 JSON session)
   - ticpin_session_info (Client-readable session)
5. Return session data: id, email, categoryStatus, isAdmin
```

---

## 2. FRONTEND ARCHITECTURE (Next.js + React)

### 2.1 API Client: `organizer-event/src/lib/api.ts`

**Request Wrapper**:
```typescript
function request<T>(path: string, options?: RequestInit): Promise<T>
- Base URL: '/backend' (proxied by Next.js)
- Default headers: 'Content-Type: application/json'
- Credentials: 'include' (sends cookies automatically)
- Error handling: Throws if status >= 400
```

**Events API Methods**:

```typescript
export const eventsApi = {
  login: (email: string, password: string) 
    → POST /organizer/events/login
    
  verifyOTP: (email: string, otp: string) 
    → POST /organizer/events/verify
    
  submitVerification: (payload: Record<string, unknown>) 
    → POST /organizer/events/submit-verification
    
  create: (payload: Record<string, unknown>) 
    → POST /organizer/events/create
    
  list: () 
    → GET /organizer/events/list
    
  update: (id: string, payload: Record<string, unknown>) 
    → PUT /organizer/events/{id}
    
  delete: (id: string) 
    → DELETE /organizer/events/{id}
}
```

---

### 2.2 Authentication System: `organizer-event/src/lib/auth/organizer.ts`

**Session Interface**:
```typescript
interface OrganizerSession {
  id: string              // Organizer UUID
  email: string           // Email or phone
  vertical: string        // 'dining'|'events'|'play'|'admin'
  isAdmin: boolean        // Admin flag
  categoryStatus?: Record<string, string>  // Per-category status
}
```

**Session Management Functions**:

1. **`getCookieRaw(name: string): string | null`**
   - Reads raw cookie value from document.cookie
   - Handles SSR by checking if document exists
   - Returns null if cookie not found

2. **`setCookieRaw(name: string, value: string, days: number)`**
   - Sets cookie with max age in seconds
   - Handles multi-subdomain by setting parent domain
   - Uses SameSite=Lax
   - Never sets domain for localhost/IP addresses

3. **`deleteCookie(name: string)`**
   - Attempts deletion with various domain/SameSite combinations
   - Handles multi-subdomain scenarios
   - Sets expires to epoch (Jan 1, 1970)

4. **`getOrganizerSession(): OrganizerSession | null`**
   - Reads from ticpin_session_info or ticpin_session cookie
   - Decodes base64 JSON
   - Returns parsed session or null

5. **`saveOrganizerSession(session: OrganizerSession): void`**
   - Encodes session to base64 JSON
   - Sets ticpin_session_info cookie
   - Fires 'organizer-auth-change' event for UI updates

6. **`clearOrganizerSession(): Promise<void>`**
   - Clears all sessionStorage keys
   - Clears all localStorage organizer data
   - Deletes ticpin_session_info, ticpin_session, active_role cookies
   - Calls DELETE /backend/api/organizer/logout
   - Fires 'organizer-auth-change' event

7. **`updateSessionCategoryStatus(category: string, status: string): void`**
   - Updates categoryStatus for specific category
   - Re-saves session to cookie

8. **`updateSessionEmail(newEmail: string): void`**
   - Updates email in session
   - Re-saves session to cookie

**Session Storage Cleanup** (on logout):
- sessionStorage keys: setup_events, setup_dining, setup_play, ticpin_cart, ticpin_billing_data, ticpin_pending_payment, ticpin_pending_renew, otp_pending_email, otp_pending_type
- booking keys: event_cart, dining_cart, play_cart, payment_attempt, reservation_timer, event_booking_pending, dining_booking_pending, play_booking_pending
- localStorage: ticpin_lock_key (prevents lock key replay attacks), organizer_preferences

---

### 2.3 List Events Page: `organizer-event/src/app/list-your-events/page.tsx`

**Component**: `ListYourEventsPage`
```
Flow:
1. On mount, set hasCheckedSession = true
2. On hasCheckedSession change:
   - Get organizer session from cookie
   - Check categoryStatus.events value:
     - If "approved"/"pending"/"rejected" → Redirect to home (/)
     - Otherwise → Redirect to setup (/list-your-events/setup)
   - If not logged in → Show page with login/start button
3. Button click handler:
   - If logged in and status approved/pending/rejected → Go to home
   - If logged in and needs setup → Go to setup
   - If not logged in → Go to login
```

**UI Elements**:
- Large headline: "Earn more as you grow with the right audience"
- CreatorSteps component (shows setup progress)
- "Start your journey" button with chevron icon

---

## 3. DATA FLOW DIAGRAMS

### 3.1 Login Flow

```
┌─────────────────────────────────────────────────────────────────┐
│                     ORGANIZER LOGIN FLOW                        │
└─────────────────────────────────────────────────────────────────┘

FRONTEND (organizer-event)
└─ Call eventsApi.login(email, password)
   └─ POST /backend/api/organizer/events/login
      │
      BACKEND (postgresbackend)
      └─ organizer.auth.Login()
         ├─ Parse email/phone + verification_credential
         ├─ Query database for existing organizer
         ├─ If exists: validate credential if required
         ├─ If not exists: create new organizer (auto-signup)
         └─ organizer.SendOTP(email, vertical="events")
            │
            ├─ Generate OTP
            ├─ Store OTP in Redis cache (5 min TTL)
            ├─ Send email via SMTP
            └─ Return status "otp_sent"

FRONTEND receives response:
└─ Store organizerId in sessionStorage
└─ Show OTP input page
└─ User enters OTP
└─ Call eventsApi.verifyOTP(email, otp)
   └─ POST /backend/api/organizer/events/verify
      │
      BACKEND
      └─ organizer.auth.VerifyOTP()
         ├─ Parse email + OTP
         ├─ Retrieve organizer from database
         ├─ Validate OTP against cache
         ├─ Create JWT with claims:
         │  ├─ organizerId
         │  ├─ email
         │  ├─ role ("admin" or "organizer")
         │  ├─ isAdmin
         │  └─ categoryStatus (per-vertical approval status)
         └─ config.SetAuthCookies()
            ├─ Set ticpin_token (HttpOnly JWT)
            ├─ Set ticpin_session (Base64 JSON)
            └─ Set ticpin_session_info (Client-readable)

FRONTEND receives response:
└─ Save session to ticpin_session_info cookie (local)
└─ Fire 'organizer-auth-change' event
└─ Redirect based on categoryStatus.events:
   ├─ "approved" → /
   ├─ "pending" → /
   ├─ "rejected" → /
   └─ Not set → /list-your-events/setup
```

### 3.2 Create Event Flow
```
┌─────────────────────────────────────────────────────────────────┐
│                   CREATE EVENT FLOW                             │
└─────────────────────────────────────────────────────────────────┘

FRONTEND (organizer-event)
└─ Fill event form with:
   ├─ Name
   ├─ Description
   ├─ Category
   ├─ Date
   ├─ City
   ├─ VenueName
   ├─ Images (Portrait, Landscape, Gallery)
   ├─ Ticket Categories (with prices & capacity)
   ├─ Contact Persons
   ├─ Sales Contacts
   ├─ Artists
   └─ Event Guide (languages, facilities, rules, etc.)

└─ Call eventsApi.create(eventPayload)
   └─ POST /backend/api/organizer/events/create
      │
      BACKEND
      └─ middleware.RequireAuth
         ├─ Extract organizerId from JWT cookie
         └─ Set c.Locals("organizerId")
      
      └─ middleware.RequireCategoryApproval("events")
         ├─ Check categoryStatus["events"] == "approved"
         └─ Return 403 if not approved
      
      └─ event_crud.CreateOrganizerEvent()
         ├─ Parse event payload
         ├─ Validate required fields:
         │  ├─ Name
         │  ├─ Description
         │  ├─ Category
         │  ├─ City
         │  ├─ VenueName
         │  └─ Date (not in past)
         ├─ Set OrganizerID = authenticated organizerId
         ├─ Generate UUID for event.ID
         ├─ Call eventservice.Create(&event)
         │  ├─ Dedup contacts/artists/categories
         │  ├─ Calculate min price
         │  └─ Insert into PostgreSQL with relations
         └─ Return 201 + created event

FRONTEND receives response:
└─ Store eventId in session/localStorage
└─ Redirect to event detail page
└─ Show success toast
```

### 3.3 List Events Flow
```
┌─────────────────────────────────────────────────────────────────┐
│                   LIST EVENTS FLOW                              │
└─────────────────────────────────────────────────────────────────┘

FRONTEND (organizer-event)
└─ On ListYourEventsPage component mount:
   └─ Call eventsApi.list()
      └─ GET /backend/api/organizer/events/list
         │
         BACKEND
         └─ middleware.RequireAuth
            └─ Extract organizerId from JWT
         
         └─ event_crud.GetOrganizerEvents()
            ├─ Query: SELECT * FROM events WHERE organizer_id = ?
            ├─ For each event:
            │  ├─ Load related: Guide, FAQs, ContactPersons, Artists, TicketCategories
            │  ├─ Calculate minPrice from TicketCategories
            │  ├─ Calculate availability (remaining capacity)
            │  └─ Load PaymentDetails
            └─ Return []Event

FRONTEND receives response:
└─ For each event returned:
   ├─ Display event card with:
   │  ├─ Thumbnail image
   │  ├─ Event name
   │  ├─ Date
   │  ├─ Location (City + VenueName)
   │  ├─ Min price
   │  ├─ Status (draft/published/archived)
   │  └─ Action buttons (Edit, Delete, Publish, View)
   └─ Show empty state if no events
```

---

## 4. REQUEST/RESPONSE EXAMPLES

### 4.1 Create Event Request
```json
{
  "name": "Coldplay Concert",
  "description": "Experience the magic of Coldplay live",
  "category": "concert",
  "sub_category": "live_music",
  "date": "2025-03-15T00:00:00Z",
  "time": "19:00",
  "duration": "2.5 hours",
  "city": "Bangalore",
  "venue_name": "Arun Jaitley Stadium",
  "venue_address": "1, India Gate, New Delhi 110002",
  "google_map_link": "https://maps.google.com/?q=Arun+Jaitley+Stadium",
  "instagram_link": "https://instagram.com/coldplay",
  "portrait_image_url": "https://cloudinary.com/...",
  "landscape_image_url": "https://cloudinary.com/...",
  "gallery_urls": ["https://...", "https://..."],
  "event_instructions": "Bring valid ID, no outside food",
  "prohibited_items": ["weapons", "recording devices", "outside food"],
  "guide": {
    "languages": ["english", "hindi"],
    "min_age": 10,
    "venue_type": "stadium",
    "audience_type": "all_ages",
    "is_kid_friendly": true,
    "is_pet_friendly": false,
    "facilities": ["parking", "food_court", "restroom", "first_aid"],
    "gates_open_before": true,
    "gates_open_before_value": 2,
    "gates_open_before_unit": "hours"
  },
  "faqs": [
    {
      "question": "What time should I arrive?",
      "answer": "Please arrive 2 hours before event start"
    }
  ],
  "contact_people": [
    {
      "name": "John Doe",
      "email": "john@example.com",
      "mobile": "+91-9999999999"
    }
  ],
  "sales_contacts": [
    {
      "email": "sales@example.com",
      "mobile": "+91-8888888888"
    }
  ],
  "artists": [
    {
      "name": "Coldplay",
      "image_url": "https://...",
      "description": "British rock band"
    }
  ],
  "ticket_categories": [
    {
      "name": "General Admission",
      "price": 2500,
      "capacity": 5000,
      "image_url": "https://..."
    },
    {
      "name": "VIP",
      "price": 7500,
      "capacity": 1000,
      "image_url": "https://..."
    }
  ],
  "payment_details": {
    "organizer_name": "ABC Entertainments",
    "gstin": "27AAAA1234A1Z5",
    "account_number": "1234567890",
    "ifsc": "HDFC0000001",
    "account_type": "business"
  }
}
```

### 4.2 Create Event Response (Success)
```json
{
  "message": "event created successfully",
  "event": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "organizer_id": "org-001",
    "name": "Coldplay Concert",
    "description": "Experience the magic of Coldplay live",
    "category": "concert",
    "date": "2025-03-15T00:00:00Z",
    "status": "draft",
    "min_price": 2500,
    "ticket_categories": [
      {
        "name": "General Admission",
        "price": 2500,
        "capacity": 5000,
        "remaining": 5000
      },
      {
        "name": "VIP",
        "price": 7500,
        "capacity": 1000,
        "remaining": 1000
      }
    ]
  }
}
```

### 4.3 Verify OTP Response
```json
{
  "id": "org-001",
  "email": "organizer@example.com",
  "categoryStatus": {
    "events": "approved",
    "dining": "pending",
    "play": "rejected"
  },
  "isAdmin": false
}
```

### 4.4 Get Organizer Events Response
```json
[
  {
    "id": "event-001",
    "name": "Coldplay Concert",
    "city": "Bangalore",
    "venue_name": "Arun Jaitley Stadium",
    "date": "2025-03-15T00:00:00Z",
    "status": "published",
    "min_price": 2500,
    "portrait_image_url": "https://...",
    "ticket_categories": [
      {
        "name": "General Admission",
        "price": 2500,
        "capacity": 5000,
        "remaining": 4750
      }
    ],
    "created_at": "2025-01-10T10:30:00Z"
  }
]
```

---

## 5. KEY FEATURES & VALIDATIONS

### 5.1 Event Creation Validations
- ✅ Name: Required, non-empty string
- ✅ Description: Required, non-empty string
- ✅ Category: Required, must exist in system
- ✅ City: Required, non-empty string
- ✅ VenueName: Required, non-empty string
- ✅ Date: Required, must be today or future date (not past)
- ✅ At least one ticket category required
- ✅ Ticket prices must be positive
- ✅ Ticket capacity must be non-negative
- ✅ Contact people deduplicated by email/phone
- ✅ Artists deduplicated by name

### 5.2 Authorization Checks
- ✅ User must be authenticated (JWT token present)
- ✅ User's category must be "approved" to create/edit events
- ✅ User can only access/modify their own events
- ✅ Admin can access any organizer's events

### 5.3 Cache Invalidation
- On event update: Invalidate all event-type caches
- On event delete: Invalidate all event-type caches
- Prevents stale data in Redis

### 5.4 Multi-Subdomain Support
- Frontend handles multi-subdomain cookie setting
- Automatically detects parent domain
- Handles localhost/IP addresses correctly
- Sets SameSite=Lax for cross-site cookies

---

## 6. SECURITY FEATURES

### 6.1 Authentication
- OTP-based (no password stored)
- JWT tokens with short expiration
- HttpOnly cookies prevent XSS access
- SameSite=Lax prevents CSRF

### 6.2 Authorization
- CORS validation for all requests
- Origin header verification
- X-Ticpin-Internal header for backend-to-backend
- RequireAuth middleware on all protected endpoints
- RequireCategoryApproval middleware for category-specific features
- RequireSelfOrAdmin for resource ownership

### 6.3 Data Protection
- Organizer ID automatically set (not user-provided)
- Event ownership verification before operations
- PAN duplicate checking
- Lock key management to prevent replay attacks

---

## 7. DATABASE SCHEMA (Key Tables)

### events table
```sql
CREATE TABLE events (
  id VARCHAR(36) PRIMARY KEY,
  organizer_id VARCHAR(36) INDEX,
  name VARCHAR(255),
  description TEXT,
  category VARCHAR(100),
  sub_category VARCHAR(100),
  date DATETIME,
  time VARCHAR(50),
  duration VARCHAR(50),
  city VARCHAR(100),
  venue_name VARCHAR(255),
  venue_address TEXT,
  google_map_link TEXT,
  instagram_link TEXT,
  portrait_image_url TEXT,
  landscape_image_url TEXT,
  card_video_url TEXT,
  gallery_urls JSON,
  event_instructions TEXT,
  youtube_video_url TEXT,
  prohibited_items JSON,
  artist_name VARCHAR(255),
  artist_image_url TEXT,
  created_at DATETIME,
  updated_at DATETIME,
  FOREIGN KEY (organizer_id) REFERENCES organizers(id)
);

CREATE TABLE ticket_categories (
  id INT PRIMARY KEY AUTO_INCREMENT,
  event_id VARCHAR(36),
  name VARCHAR(255),
  price NUMERIC(10,2),
  capacity INT,
  image_url TEXT,
  has_image BOOLEAN,
  FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
);

CREATE TABLE contact_people (
  id INT PRIMARY KEY AUTO_INCREMENT,
  event_id VARCHAR(36),
  name VARCHAR(255),
  email VARCHAR(255),
  mobile VARCHAR(50),
  FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
);
```

---

## 8. ERROR HANDLING

### Common Error Responses

| Status | Error | Cause |
|--------|-------|-------|
| 400 | "event name is required" | Missing name field |
| 400 | "event description is required" | Missing description |
| 400 | "event date cannot be in the past" | Date < today |
| 401 | "unauthorized: missing token" | No JWT token in cookies/header |
| 401 | "unauthorized: invalid or expired token" | Token expired or invalid signature |
| 403 | "forbidden: admin access required" | Required role is admin |
| 403 | "Forbidden: Direct API access is strictly restricted" | Origin not in CORS_ORIGINS |
| 404 | "event not found" | Event ID doesn't exist |
| 500 | Database error | DB connection issue |

---

## 9. ENVIRONMENT VARIABLES

### Backend (.env)
- `CORS_ORIGINS` - Comma-separated allowed domains
- `POSTGRES_DSN` - PostgreSQL connection string
- `JWT_SECRET` - Secret key for JWT signing
- `CLOUDINARY_API_KEY` - Image upload service
- `CLOUDINARY_API_SECRET` - Image upload service
- `CLOUDINARY_CLOUD_NAME` - Image upload service
- `REDIS_URL` - Cache server connection
- `FIREBASE_* ` - Firebase Admin SDK credentials
- `SMTP_*` - Email configuration for OTP sending

### Frontend (.env.local)
- `NEXT_PUBLIC_API_BASE_URL` - Backend API URL (e.g., /backend)
- `NEXT_PUBLIC_APP_NAME` - Application branding

---

## 10. INTEGRATION POINTS

### 10.1 Internal APIs Used by Events Module
- `/api/organizer/check-email` - Check if email exists
- `/api/profiles/lookup-public` - Get organizer profile
- `/api/bookings/public/:eventId` - Get event booking info
- `/api/coupons/:eventId` - Get coupons for event

### 10.2 External Services
- **Cloudinary** - Image storage and optimization
- **Firebase** - User authentication (optional)
- **Stripe/Razorpay** - Payment processing
- **SMTP** - Email for OTP delivery

---

## SUMMARY

The organizer-event system is a production-ready event management platform with:
- **Robust authentication** via OTP and JWT tokens
- **Granular authorization** with category-specific approvals
- **Complete event lifecycle** management (CRUD + publish workflow)
- **Multi-relational data** (FAQs, artists, contacts, ticket categories)
- **Performance optimizations** (caching, deduplication, index strategies)
- **Security hardening** (CORS validation, HttpOnly cookies, origin checks)
- **Scalable architecture** (Fiber framework, PostgreSQL, Redis)

All endpoints follow REST conventions and are fully documented in the route files.
