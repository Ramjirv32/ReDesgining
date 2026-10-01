# System Architecture & Verification Memory: Ticpin Suite & Postgresbackend

## Overview
All 4 core applications in the repository are synchronized, audited, and verified:
1. `ticpin` (User-facing web & mobile platform - Next.js 16)
2. `ticpin-admin` (Super admin dashboard - Next.js)
3. `organizer-event` (Organizer event portal & KYC - Next.js)
4. `postgresbackend` (Go Fiber REST API & PostgreSQL backend)

## Key Technical Learnings & Fixes

### 1. HTTP 431 (Request Header Fields Too Large) Root Cause & Fix
- **Root Cause**: Storing large session objects or redundant duplicate cookies (`ticpin_user_session` + `ticpin_user_session_info`, `ticpin_organizer_session` + `ticpin_session_info`, and base64 strings or `profilePhoto` URLs) caused the browser's `Cookie:` HTTP request header to exceed Node.js/Next.js max header size (~8KB-16KB).
- **Resolution**:
  - `saveUserSession` / `saveOrganizerSession`: Sanitized session payloads to store only minimal primitive fields (`id`, `phone`, `email`, `name`). Profile photos are omitted if they exceed 250 characters or are data URIs.
  - Legacy duplicate cookies are automatically deleted on read/write.
  - `profileApi` and `fetchWithAuth`: Added interceptors for HTTP 431 that purge bloated/duplicate cookies and fallback cleanly without throwing uncaught errors or flashing unnecessary UI toast errors.

### 2. Error & Server Crash Handling (500/502/503/504 Fallbacks)
- All client-side fetch wrappers (`fetchWithAuth`, `safeAuthFetch`, `authedAdminFetch`, `profileApi`, `eventsApi`, `organizerApi`) intercept HTML error responses from Nginx/Cloudflare/Vercel and convert them into user-friendly messages:
  - *"Backend server is currently offline. Please try again shortly."* / *"Service is temporarily unavailable. Please try again in a few moments."*
- UI components (Checkout Review, Ticket Selection, Manual Booking, KYC Approvals) display non-intrusive banner/toast alerts rather than crashing or throwing unhandled React exceptions.

### 3. Module Verification Summary
- **ticpin**: Verified Events, Dining, Play, Ticpass, Booking Flow, Payment Verification (Razorpay/Cashfree), and User Profile.
- **ticpin-admin**: Verified Master Bookings, KYC Approvals, Event/Venue Moderation, Manual Bookings, Payouts, Gate Scanners, and Receipt/Tax PDF downloads.
- **organizer-event**: Verified Organizer Login/OTP, KYC Setup, Event Create/Edit, Analytics Overview, Attendees, Gate Control, and Financials Ledger.
- **postgresbackend**: Relational models, 6% platform fees, seat lock/reservation TTLs, and role authentication verified. All Go code compiles cleanly (`go build -v ./...` - 0 errors).
- **Build Status**: All Next.js projects build cleanly (`npm run build` - 0 errors).
