# Ticpin Scanner and Event Lifecycle
## 15-Phase Implementation Record

This document records the Scanner, verifier, event-lifecycle, and related organizer/admin changes implemented in the Ticpin platform.

Repository root:

```text
/home/ramji/Desktop/FinalTickpinDesgin
```

## Scope

The implementation covers:

- Event approval status versus runtime lifecycle status.
- Automatic completion of events after their configured end date.
- Blocking public booking and manual booking for ended events.
- Scanner/verifier assignment to one or more events.
- Same-phone verifier access to multiple simultaneous events.
- WhatsApp OTP authentication.
- Event-scoped QR lookup, check-in, and check-out.
- Atomic ticket state transitions under concurrent scans.
- Organizer overview, analytics, payout, manual-booking, and admin lifecycle behavior.

## Phase summary

| Phase | Area | Status | Result |
|---|---|---|---|
| 1 | Event lifecycle model | Complete | Added a shared lifecycle resolver with `upcoming`, `live`, `completed`, and `cancelled`. |
| 2 | Public event visibility | Complete | Ended and cancelled events are excluded from public discovery and direct public access. |
| 3 | Manual-booking protection | Complete | Manual booking is rejected after the event lifecycle ends, including organizer/admin requests. |
| 4 | Organizer event display | Complete | Approved events whose end date has passed display as `Completed`. |
| 5 | Admin event display | Complete | Admin event cards and filters distinguish approval state from completed lifecycle state. |
| 6 | Scanner lifecycle protection | Complete | Scanner actions require a live event; ended events cannot be checked in or checked out. |
| 7 | Multi-event verifier assignments | Complete | Added additive event assignments so one normalized phone can be assigned to multiple events. |
| 8 | WhatsApp OTP migration | Complete with legacy compatibility | New verifier authentication uses durable, hashed WhatsApp OTPs. Existing password accounts retain a temporary migration fallback. |
| 9 | Scanner event selection | Complete | Scanner consumes assigned live events and provides an event selector when multiple events are available. |
| 10 | Event-scoped authorization | Complete | QR lookup, check-in, check-out, and scanner statistics require the selected authorized event. |
| 11 | Atomic scan transitions | Complete | Booking and ticket rows are locked in transactions to prevent concurrent over-admission and duplicate transitions. |
| 12 | Assignment/data migration | Complete | Legacy `Verifier.EventID` rows are backfilled additively; `(phone, event_id)` assignment scope is protected. |
| 13 | Scanner session hardening | Compatibility rollout | HttpOnly cookies are authoritative. Existing browser localStorage values remain only as migration/session-display compatibility. |
| 14 | Scanner UX and QR safety | Complete | Removed hardcoded fallback event screens, added no-live-event states, selected-event QR lookup, and server-authoritative action responses. |
| 15 | Validation and rollout readiness | Complete for current scope | Backend tests and production builds pass; production rollout should still be staged and monitored. |

## Backend files and changes

### Event lifecycle

- `postgresbackend/services/event/lifecycle.go`
  - Central lifecycle resolver.
  - Uses event timezone, start date, optional end date, and cancellation state.
  - Provides lifecycle status and bookability decisions.

- `postgresbackend/services/event/event.go`
  - Public event queries exclude cancelled and ended events.

- `postgresbackend/controller/event/event.go`
  - Direct public event and availability requests validate lifecycle/bookability.

- `postgresbackend/controller/manualbooking/public.go`
  - Public manual-booking event discovery excludes ended/cancelled events.

- `postgresbackend/services/manualbooking/manualbooking.go`
  - Server-side manual-booking creation rejects ended events for every caller.

### Scanner assignments and authentication

- `postgresbackend/models/verifier.go`
  - Added `VerifierEventAssignment`.
  - Stores phone, organizer, event, gate, role, active state, revocation timestamp, and audit timestamps.
  - Added scoped uniqueness for `(phone, event_id)`.

- `postgresbackend/controller/scanner/scanner.go`
  - Verifier creation validates organizer ownership of the event.
  - Existing phones can receive additional event assignments.
  - Duplicate active assignment creation is rejected.
  - Assignment list data is returned without password fields.
  - New verifier records do not generate password keys.
  - WhatsApp OTP login is the new verifier login path.
  - Legacy password verification remains only for pre-existing accounts during migration.
  - Added `GetScannerEvents`.
  - Added `AuthorizeScannerEvent`.
  - Scanner statistics are event-scoped.
  - Check-in/check-out validate assignment, organizer, lifecycle, and booking event.
  - Booking and ticket rows are locked within transactions.

- `postgresbackend/routes/scanner/scanner.go`
  - Added `GET /api/scanner/events`.
  - Retained scanner login, verifier management, QR, analytics, and gate routes.

- `postgresbackend/controller/booking/details.go`
  - Scanner QR lookup accepts `event_id`.
  - Verifier lookup requires an event.
  - Lookup validates assignment authorization and rejects tickets from another event.

### OTP and migration

- `postgresbackend/models/otp.go`
  - `OTPRecord` stores a bcrypt-hashed OTP, identifier, expiry, and send timestamp.

- `postgresbackend/services/otp/otp.go`
  - Stores OTP records in PostgreSQL rather than relying only on process memory.
  - Verifies hashed OTPs and deletes them after successful use.
  - Removes development master OTP bypasses from the primary verification path.
  - Reads Twilio-related configuration from environment variables instead of source-code credentials.

- `postgresbackend/pkg/app/app.go`
  - Auto-migrates `OTPRecord` and `VerifierEventAssignment`.
  - Performs an additive compatibility backfill from legacy verifier event columns.
  - Does not delete existing verifier or booking records.

## Scanner frontend files and changes

- `Scanner/src/app/page.tsx`
  - WhatsApp OTP login wording and flow.
  - Loads assigned live events.
  - Shows an event selector for multiple assignments.
  - Clears scanned-ticket state when changing events.
  - Sends selected `event_id` on QR lookup, check-in, and check-out.
  - Uses the HttpOnly session cookie for authorization.
  - Displays no-live-event behavior instead of a fabricated event.
  - Preserves only temporary localStorage compatibility for migrated browser sessions and display metadata.

- `Scanner/src/app/home/page.tsx`
  - Removed the fabricated fallback event.
  - Shows an explicit “no live event assigned” state.

- `Scanner/src/app/profile/page.tsx`
  - Uses the cookie-backed session check and no longer requires a localStorage token to decide whether a session exists.

## Organizer and admin files

### Organizer event portal

- `organizer-event/components/organizer/ListingCard.tsx`
  - Shows `Completed` for approved events after their end boundary.

- `organizer-event/components/organizer/overview/ManualBookingTab.tsx`
  - Responsive interactive venue layout.
  - White venue canvas and disabled ended-event booking behavior.

- `organizer-event/components/organizer/overview/OverviewTab.tsx`
  - Custom revenue date range.
  - White KPI cards.
  - Wrapped location text.
  - Hover-based weekly statistics and scanner staff details.

- `organizer-event/components/organizer/overview/FinancialsTab.tsx`
  - Separate customer name, phone, email, and booking date columns.
  - Corrected search icon positioning and payout table responsiveness.

- `organizer-event/components/organizer/AnalyticsClient.tsx`
  - Custom analytics start/end date filters.

- `organizer-event/components/organizer/overview/index.tsx`
  - Scoped GRE/Ticpin theme to the organizer overview shell.
  - The organizer listing page keeps its previous styling.

- `organizer-event/app/globals.css`
  - Scoped overview theme, typography, responsive controls, card styles, venue layout styles, and navbar fixes.

### Admin dashboard

- `ticpin-admin/components/newadminpanel/panels/Events.tsx`
  - Derives completed lifecycle status from event dates.
  - Keeps approval actions separate from lifecycle display.
  - Adds a Completed filter and badge.

## API behavior

### Scanner event list

```http
GET /api/scanner/events
```

Returns currently live events assigned to the authenticated verifier. Admins and organizers receive their own live events.

### Scanner statistics

```http
GET /api/scanner/active-event?event_id=<event-id>
```

Verifier requests must include an authorized event. Requests without an event return `EVENT_SELECTION_REQUIRED`.

### QR lookup

```http
GET /api/bookings/public/<ticket-or-booking-id>?event_id=<event-id>
```

Verifier lookup is event-scoped. A ticket belonging to another event is rejected.

### Check-in and check-out

```http
POST /api/bookings/public/<booking-id>/checkin
POST /api/bookings/public/<booking-id>/checkout
```

The request body must include:

```json
{
  "event_id": "event-uuid"
}
```

The backend validates:

1. Scanner authentication.
2. Event existence and organizer ownership.
3. Verifier assignment and revocation state.
4. Event lifecycle.
5. Booking event ownership.
6. Ticket quantities and current verification state.
7. Transactional row locks before updating counts and status.

## Data compatibility and rollout notes

- Existing `Verifier.EventID` data is preserved and copied into `VerifierEventAssignment`.
- Existing bookings, tickets, verification logs, and event records are not deleted.
- Existing password-based verifier accounts may continue using the temporary fallback while users migrate to WhatsApp OTP.
- New verifier accounts do not receive password keys.
- The legacy compatibility path should be removed after production usage confirms all verifier clients use OTP.
- The assignment unique index requires duplicate `(phone, event_id)` data to be audited before a production migration where duplicates already exist.
- Upcoming events remain lifecycle-visible where appropriate, but scanner mutations require `live`.
- Completed events remain available for historical organizer/admin reporting while public booking, manual booking, check-in, and check-out are blocked.

## Validation completed

The following commands passed after the final audit:

```bash
cd postgresbackend
go test ./...

cd ../Scanner
npm run build

cd ../organizer-event
npm run build

cd ../ticpin-admin
npm run build
```

`git diff --check` passed for the final audited files.

Build warnings about multiple lockfiles and the deprecated Next.js middleware convention are non-blocking repository warnings; they do not prevent compilation.

## Recommended production rollout order

1. Back up PostgreSQL.
2. Deploy the backend migration and verify `verifier_event_assignments` and `otp_records`.
3. Confirm legacy verifier rows were backfilled.
4. Deploy Scanner frontend and verify one-phone/multiple-event selection.
5. Test wrong-event QR, completed-event QR, duplicate scan, concurrent scan, and logout behavior.
6. Monitor OTP delivery, assignment authorization failures, and scanner lifecycle errors.
7. Remove the legacy password fallback only after all deployed scanner clients have migrated.
