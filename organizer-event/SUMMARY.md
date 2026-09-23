# Organizer Event Application - Complete File Overview

## Project Overview

This is a **Next.js 16.2.6** application for managing events, dining reservations, and play activities. It serves as the organizer portal for the Ticpin platform, allowing event organizers to create, manage, and publish events with ticket booking functionality.

**Tech Stack:**
- Next.js 16.2.6 (App Router)
- TypeScript
- Tailwind CSS 4.3.3
- React 19
- Firebase (authentication and database)
- Cloudflare Workers (deployment target via OpenNext.js)
- Zustand (state management)
- React Query 5.101.2
- Various UI libraries (Radix UI, Lucide Icons, etc.)

## Directory Structure

```
organizer-event/
├── app/                          # Next.js App Router pages
│   ├── page.tsx                  # Main dashboard (root)
│   ├── layout.tsx                # Root layout with global styles
│   ├── events/
│   │   ├── create/               # Event creation flow
│   │   │   └── page.tsx
│   │   ├── edit/[id]/            # Event editing
│   │   └── page.tsx              # Events listing
│   ├── list-your-events/         # Public-facing organizer area
│   │   ├── Login/                # Login page
│   │   ├── Signin/               # Sign up page
│   │   └── page.tsx              # Setup wizard
│   ├── organizer/                # Protected organizer area
│   │   ├── overview/             # Dashboard overview
│   │   ├── analytics/            # Analytics page
│   │   ├── tickets/              # Ticket management
│   │   ├── profile/              # Profile management
│   │   └── page.tsx
│   ├── loading.tsx               # Loading skeleton
│   └── error.tsx                 # Error boundary
├── components/                   # React components
│   ├── layout/                   # Layout components
│   │   └── NavbarWrapper         # Navigation header
│   ├── organizer/                # Organizer-specific components
│   │   ├── Overview/             # Dashboard widgets
│   │   ├── ListingsGrid/        # Event listings card grid
│   │   ├── OrganizerHeader/     # Header bar
│   │   └── OrganizerLayout/      # Layout wrapper
│   ├── events/                   # Event-related components
│   │   ├── InteractiveVenueMap/  # Venue map component
│   │   └── shared/               # Shared event components
│   ├── ui/                       # UI components (shadcn/ui)
│   │   ├── cards/
│   │   └── Toast/                # Toast notifications
│   ├── providers/                # React providers
│   ├── shared/                   # Shared components
│   └── auth/                     # Auth-related components
├── lib/                          # Core logic and utilities
│   ├── api/                      # API client layer
│   │   ├── admin.ts              # Admin API operations
│   │   ├── auth.ts               # Auth API client
│   │   ├── booking.ts            # Booking API
│   │   ├── cache.ts              # API response caching
│   │   ├── dining.ts             # Dining API
│   │   ├── events.ts             # Events API
│   │   ├── manualBooking.ts      # Manual booking API (NEW)
│   │   ├── organizer.ts          # Organizer profile API
│   │   ├── pass.ts               # Pass API
│   │   └── play.ts               # Play API
│   ├── auth/                     # Auth utilities
│   │   ├── admin.ts              # Admin auth helpers
│   │   ├── clearAll.ts           # Clear session helper
│   │   ├── organizer.ts          # Organizer session management
│   │   └── user.ts               # User auth helpers
│   ├── hooks/                    # Custom React hooks
│   │   ├── use-current-time.ts
│   │   ├── useDebounce.ts
│   │   ├── useIsMounted.ts
│   │   ├── use-mobile.ts
│   │   ├── useSlotLock.ts        # Time slot locking
│   │   ├── useStore.ts
│   │   └── useUserPass.ts
│   ├── store/                    # Zustand stores
│   │   ├── useCreateEventStore.ts
│   │   ├── useCreatePlayStore.ts
│   │   ├── useEventStore.ts
│   │   ├── useIdentityStore.ts
│   │   ├── useLocationStore.ts
│   │   ├── useReservationStore.ts
│   │   └── useCreatePlayStore.ts
│   ├── utils.ts                  # Utility functions
│   ├── firebase.ts               # Firebase configuration
│   ├── storage.ts                # Storage utilities
│   ├── cloudinary.ts             # Cloudinary configuration
│   ├── imageResize.ts            # Image resizing logic
│   ├── mediaValidation.ts        # Media file validation
│   ├── event-booking.ts          # Event booking calculation
│   ├── bookingFlow.ts            # Booking flow orchestration
│   ├── api.ts                    # Generic API wrapper
│   ├── validators/               # Form validators
│   └── data/                     # Static data
│       ├── constants.ts          # App constants
│       ├── venues.ts             # Venue data
│       ├── sports.ts             # Sports data
│       └── mockData.ts           # Mock data for UI
├── env files
│   ├── .env      # Local development config
│   └── .env.local # Production config
├── middleware.ts                    # Next.js middleware for auth
├── next.config.ts                  # Next.js configuration
├── wrangler.jsonc                  # Cloudflare Workers config
├── tsconfig.json                   # TypeScript config
├── components.json                  # UI component config
├── package.json                     # Dependencies and scripts
├── pnpm-lock.yaml                   # Dependency lock file
└── README.md                        # Project documentation
```

## Core API Structure

### Main API Wrapper (`lib/api.ts`)
```typescript
// Base URL: '/backend/api' (rewrites to backend container)
const BASE = '/backend/api';

// Generic fetch wrapper with error handling
async function request<T>(path: string, options?: RequestInit): Promise<T>
```

### API Categories

#### 1. **Events API** (`lib/api/events.ts`)
- `/organizer/events/login` - Email login
- `/organizer/events/signin` - Sign up / create account
- `/organizer/events/google-auth` - Google authentication
- `/organizer/events/verify` - Verify OTP
- `/organizer/events/resend-otp` - Resend OTP
- `/organizer/events/setup` - Onboarding setup
- `/organizer/events/submit-verification` - Submit verification documents
- `/organizer/events/create` - Create event
- `/organizer/events/list` - List events
- `/organizer/events/{id}` - Get/Update/Delete event
- `/organizer/events/{id}/upload-image` - Upload event images
- `/organizer/events/{id}/upload-gallery` - Upload gallery images
- `/organizer/events/{id}/publish` - Publish event
- `/organizer/events/{id}/unpublish` - Unpublish event
- `/organizer/events/{id}/status` - Get event status
- `/events` - Public event listing

#### 2. **Organizer API** (`lib/api/organizer.ts`)
- `/organizer/me` - Get current organizer details
- `/organizer/me/status` - Get category status
- `/organizer/me/existing-setup` - Get existing vertical setup
- `/organizer/profile/{id}` - Get/Update organizer profile
- `/organizer/upload-pan` - Upload PAN card
- `/organizer/upload-profile-photo` - Upload profile photo
- `/organizer/upload-media` - Upload media files
- `/organizer/verification/verify-pan` - Verify PAN
- `/organizer/send-backup-otp` - Send backup OTP
- `/organizer/verify-backup-otp` - Verify backup OTP
- `/organizer/profile/change-email/*` - Email change flow
- `/organizer/profile/change-mobile/*` - Mobile number change flow

#### 3. **Booking API** (`lib/api/booking.ts`)
- `/payment/create-order` - Create payment order
- `/bookings/events` - Create event booking
- `/bookings/dining` - Create dining booking
- `/bookings/play` - Create play booking
- `/coupons/validate` - Validate coupon code
- `/events/{id}/offers` - Get event offers
- `/dining/{id}/offers` - Get dining offers
- `/play/{id}/offers` - Get play offers
- `/events/{id}/availability` - Get seat availability
- `/bookings/user/history` - Get user booking history
- `/bookings/{id}` - Get booking details
- `/mobile/bookings` - Mobile booking listing
- `/bookings/{id}/cancel` - Cancel booking
- `/bookings/events/active-reservation` - Check active reservation
- `/bookings/events/reserve` - Create reservation
- `/bookings/events/unlock-reservation` - Unlock reservation

#### 4. **Dining API** (`lib/api/dining.ts`)
- `/organizer/dining/login` - Login
- `/organizer/dining/signin` - Sign up
- `/organizer/dining/google-auth` - Google auth
- `/organizer/dining/verify` - Verify OTP
- `/organizer/dining/resend-otp` - Resend OTP
- `/organizer/dining/setup` - Setup dining
- `/organizer/dining/submit-verification` - Submit verification
- `/organizer/dining/create` - Create dining listing
- `/organizer/dining/list` - List dining
- `/organizer/dining/{id}` - Get/Update/Delete dining
- `/dining` - Public dining listing

#### 5. **Play API** (`lib/api/play.ts`)
- `/organizer/play/login` - Login
- `/organizer/play/signin` - Sign up
- `/organizer/play/google-auth` - Google auth
- `/organizer/play/verify` - Verify OTP
- `/organizer/play/resend-otp` - Resend OTP
- `/organizer/play/setup` - Setup play
- `/organizer/play/submit-verification` - Submit verification
- `/organizer/play/create` - Create play listing
- `/organizer/play/list` - List play
- `/organizer/play/{id}` - Get/Update/Delete play

#### 6. **Admin API** (`lib/api/admin.ts`)
- Admin-specific operations for managing organizers, reviews, and system-wide data
- Can access detailed organizer profiles, setups, and listings
- Handles approval/rejection workflows
- Manages platform statistics

#### 7. **Manual Booking API** (`lib/api/manualBooking.ts`) **[NEW]**
- `/manual-booking/events/{id}` - Get event details
- `/manual-booking/events/{id}/book` - Create manual booking
- `/manual-booking/bookings/{id}/status` - Check payment status
- `/manual-booking/bookings/{id}/send-whatsapp` - Send WhatsApp notification
- `/organizer/manual-booking/` - List bookings for event

#### 8. **Auth API** (`lib/api/auth.ts`)
- `/organizer/login` - General organizer login
- `/organizer/verify-otp` - Verify OTP
- `/admin/login` - Admin login
- `/admin/verify-otp` - Admin OTP verification
- `/organizer/resend-otp` - Resend OTP

## State Management

### Zustand Stores (`lib/store/`)
1. **useCreateEventStore** - Event creation state management
2. **useCreatePlayStore** - Play creation state management
3. **useEventStore** - Event state and operations
4. **useIdentityStore** - User identity and authentication state
5. **useLocationStore** - Location data for events
6. **useReservationStore** - Reservation management

### React Hooks (`lib/hooks/`)
- **useSlotLock** - Manage time slot locking for reservations
- **useIsMounted** - Avoid hydration mismatches
- **useDebounce** - Debounce input values
- **useMobile** - Mobile device detection
- **useCurrentTime** - Get current time in event timezone
- **useUserPass** - User password management

## Authentication Flow

### Cookie-Based Session Storage
- **ticpin_token** - HttpOnly JWT access token
- **ticpin_session** - Base64 JSON session mirror (backend)
- **ticpin_session_info** - Client-side session info (UI)
- **__Host-ticpin_session** - SameSite cookie for advanced features

### Session Management (`lib/auth/organizer.ts`)
```typescript
// Get session from cookies
export function getOrganizerSession(): OrganizerSession | null

// Save session to cookie
export function saveOrganizerSession(session: OrganizerSession): void

// Clear session (cookies + sessionStorage + localStorage)
export async function clearOrganizerSession(): Promise<void>

// Update category status
export function updateSessionCategoryStatus(category: string, status: string): void

// Hook for session tracking
export function useOrganizerSession()
```

## Middleware (`middleware.ts`)
- Protects routes by checking session cookies
- Redirects unauthenticated users to login
- Redirects logged-in users from login pages to dashboard
- URIs handled:
  - `/` - Root dashboard
  - `/organizer/*` - Organizer area
  - `/list-your-events/*` - Setup/login pages
  - `/events/create/*` - Event creation
  - `/events/edit/*` - Event editing
  - `/ticket-layout-editor/*` - Layout editor

## Configuration

### Environment Variables
```env
# Backend
BACKEND_URL=http://localhost:9000
NEXT_PUBLIC_BACKEND_URL=http://localhost:9000

# Firebase
NEXT_PUBLIC_FIREBASE_API_KEY=***
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=***
NEXT_PUBLIC_FIREBASE_PROJECT_ID=***
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=***
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=***
NEXT_PUBLIC_FIREBASE_APP_ID=***

# Google Maps
NEXT_PUBLIC_GOOGLE_MAPS_API_KEY=***

# Payment Gateways
NEXT_PUBLIC_RAZORPAY_KEY_ID=***
NEXT_PUBLIC_CASHFREE_ENV=production

# Cloudflare
CLOUDFLARE_API_TOKEN=***
CLOUDFLARE_ACCOUNT_ID=***
```

### Next.js Config (`next.config.ts`)
- Enables TypeScript ignore-build-errors
- Turbopack enabled for faster builds
- Rewrites `/backend/*` to backend container
- Caching configuration for static assets
- Image optimization with remote patterns

### Cloudflare Config (`wrangler.jsonc`)
- Main worker: `.open-next/worker.js`
- Assets: `.open-next/assets`
- Environment vars: `BACKEND_URL`
- Node.js compatibility enabled
- Image optimization binding

## Key Features

### 1. **Multi-Vertical Support**
- Events, Dining, and Play verticals
- Organizers can apply to multiple categories
- Category-specific status: `pending` | `approved` | `rejected`
- Separated API endpoints for each vertical

### 2. **Event Management**
- Create events with detailed information
- Ticket categories with pricing and capacity
- Venue mapping and address
- Image upload (portrait, landscape, gallery)
- Publish/unpublish workflow
- Event status checking

### 3. **Booking System**
- Seat availability tracking
- Reservation system with time slots
- Manual bookings (off-line payments)
- Payment integration (Cashfree, Razorpay)
- Coupon code and offer system
- Booking history and tracking

### 4. **Admin Dashboard**
- Organizer management
- Onboarding setup review
- Listing approval/rejection
- Statistics overview
- System-wide analytics

### 5. **Security Features**
- Session-based authentication
- OTP verification for new accounts
- HttpOnly cookies for security
- CSRF protection via SameSite cookies
- Authorization checks on API calls
- Error code mapping for user-friendly messages

### 6. **User Experience**
- Responsive design
- Loading skeletons
- Toast notifications
- Search functionality
- Dark/light mode support
- Multiple languages (Anek Latin, Tamil fonts)

## Deployment

### Development
```bash
# Install dependencies
pnpm install

# Run development server
pnpm dev  # Runs on http://localhost:3000
```

### Cloudflare Deployment
```bash
# Build for Cloudflare
pnpm preview  # or pnpm deploy

# Wrangler commands
npx wrangler deploy
```

### Production Environment
- Backend URL: `https://postgresbackend.vercel.app`
- Production backend container on Vercel
- Frontend deployed to Cloudflare Workers

## API Caching Strategy

```typescript
// API response caching (lib/api/events.ts)
if (isGet) {
  const cached = apiCache.get<T>(path);
  if (cached !== null) {
    return cached; // Return cached response
  }
}

// On GET: Store response in cache
if (isGet) {
  apiCache.set(path, data);
}

// On POST/PUT/DELETE: Clear cache
} else {
  apiCache.clear();
}
```

## Error Handling

### Error Code Mapping
```typescript
const errorCodeMap: Record<string, string> = {
  'organizer_not_verified': 'Your account is not verified yet...',
  'organizer_not_approved': 'You are not approved for the events category...',
  'event_not_found': 'This event does not exist or was deleted.',
  'unauthorized': 'You do not have permission to perform this action.',
  // ... more error codes
};
```

### 401 Handling
```typescript
if (res.status === 401) {
  if (typeof window !== 'undefined') {
    const { clearOrganizerSession } = await import('@/lib/auth/organizer');
    await clearOrganizerSession();
    window.location.replace('/list-your-events/Login');
  }
}
```

## Data Flow

### 1. **Authentication Flow**
```
User enters email → Check if user exists → Send OTP → 
User enters OTP → Verify → Set session cookies → Redirect to dashboard
```

### 2. **Event Creation Flow**
```
Organizer navigates to /events/create → Login check → 
Fill form fields → Upload images → Save draft → 
Select categories → Configure tickets → Submit → 
Backend validates → Publish event → Event appears on public listing
```

### 3. **Booking Flow**
```
User finds event → Select ticket → Add to cart → 
Enter details → Apply coupon → 
Create payment order → Redirect to payment gateway → 
Complete payment → Create booking → Send confirmation
```

## Database Schema (PostgreSQL)

### Tables (presumed based on API)
- **organizers** - Organizer profiles and auth
- **events** - Event details
- **dining** - Dining listings
- **play** - Play/activities
- **bookings** - Booking records
- **categories** - Location categories
- **venues** - Venue locations

## Performance Optimizations

1. **API Response Caching** - GET requests cached for 5 minutes
2. **Image Optimization** - Cloudflare images binding
3. **Font Optimization** - Next.js font optimization
4. **Code Splitting** - Automatic code splitting by Next.js
5. **Server Components** - Where possible, using server components
6. **Client-side Hydration** - Smart conditional rendering

## Tools & Libraries Used

- **Next.js 16.2.6** - React framework
- **React 19** - UI library
- **Tailwind CSS 4.3.3** - Styling
- **TypeScript** - Type safety
- **Zustand** - State management
- **React Query** - Data fetching and caching
- **Firebase** - Authentication
- **Radix UI** - Accessible UI components
- **Lucide React** - Icons
- **Cloudinary** - Image storage
- **Wrangler** - Cloudflare deployment CLI
- **OpenNext.js** - Next.js to Cloudflare adapter

## Recent Updates

- ✅ Manual booking API Added (`manualBooking.ts`)
- ✅ API response caching implemented
- ✅ Backend rewrite configuration for development
- ✅ Google Maps integration
- ✅ Image upload and gallery management
- ✅ Payment gateway integration (Cashfree, Razorpay)
- ✅ Multi-vertical support (Events, Dining, Play)
- ✅ Verification and approval workflow
- ✅ Admin dashboard

## Note on File Types

This application uses a **modern Next.js App Router** architecture. While some files are client components (`'use client'`), many pages and components can be server components that automatically handle data fetching on the server.

**Key Developer Instructions:**
1. All API calls proxy through `/backend/api` to backend container
2. Session cookies are managed via `getOrganizerSession()`, `saveOrganizerSession()`, `clearOrganizerSession()`
3. Use React Query for data fetching in client components
4. Use Zustand stores for complex form state
5. Input validation is handled via validation utilities
6. Authentication checks are enforced via middleware

---

*This summary was auto-generated based on reading the organizer-event directory structure and key files.*