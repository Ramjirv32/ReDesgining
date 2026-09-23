# Scanner App Backend Integration Plan

## Top-Level Overview

The Flutter scanner app (`scanner-app/`) is ~85% UI-complete but still uses **mock/hardcoded data**
for the attendee list, analytics, and QR scan simulation. The backend (`postgresbackend/`) is largely
ready but has **two API mismatches** the Flutter app expects that don't exist:

1. **`/api/scanner/login/verify-password-key`** — Flutter calls this; backend uses
   `/api/scanner/login/verify-otp` (handles both admin + verifier via `type` field).
2. **`/api/scanner/analytics`** — Flutter calls this; only `/api/organizer/analytics`
   exists, behind different (organizer) auth.

Additionally there is a **silent JSON mapping bug** in `ActiveEventResponse.fromJson()` — the backend
returns nested `{event:{...}, stats:{...}}` but Flutter reads flat fields, producing zeros everywhere.

**Confirmed scope:**
- Real camera QR scanning via `mobile_scanner` package **and** manual booking-ID entry (both)
- New `/api/scanner/attendees` endpoint on backend (scanner-auth proxy over existing attendee service)
- `EventAnalyticsScreen` converted to `StatefulWidget` with `FutureBuilder` for live data

---

## Sub-Task 1 — Fix Verifier Login API Mismatch

**Status:** `[ ] pending`

**Intent**
Flutter's `api_service.dart` posts `{phone, password_key}` to
`POST /api/scanner/login/verify-password-key`. That route does not exist — the backend only has
`/api/scanner/login/verify-otp` which accepts `{type, phone, otp}`. Add a thin dedicated handler
so the Flutter app (and any future client that uses this URL) works without changing either
existing caller.

**Expected Outcomes**
- `POST /api/scanner/login/verify-password-key` exists on backend
- Accepts `{phone, password_key}` and returns `{message, role, phone, id, name}` plus sets
  `ticpin_token` cookie
- Verifier login in Flutter successfully retrieves and stores JWT
- Original `/api/scanner/login/verify-otp` (used by Next.js web scanner) still works unchanged

**Todo List**
1. In [`postgresbackend/controller/scanner/scanner.go`](postgresbackend/controller/scanner/scanner.go),
   add `VerifyVerifierPasswordKey(c *fiber.Ctx) error` handler that:
   - Parses `{phone, password_key}` from body
   - Reuses the exact verifier-branch logic already in `VerifyScannerOTP` (lines 246–307)
   - Returns the same JSON shape: `{message, role, phone, id, name}` + sets cookie
2. Register the route in [`postgresbackend/routes/scanner/scanner.go`](postgresbackend/routes/scanner/scanner.go):
   ```
   app.Post("/api/scanner/login/verify-password-key", middleware.RateLimit("otp"), scannerctrl.VerifyVerifierPasswordKey)
   ```
3. No changes needed in Flutter — `verifyVerifierKey()` in `api_service.dart` already calls this
   URL with the correct body shape

**Relevant Context**
- Verifier branch to reuse: [`VerifyScannerOTP` line 246](postgresbackend/controller/scanner/scanner.go:246)
- Flutter service call: [`verifyVerifierKey`](scanner-app/lib/services/api_service.dart:83)
- Route registration file: [`routes/scanner/scanner.go`](postgresbackend/routes/scanner/scanner.go)

---

## Sub-Task 2 — Fix `ActiveEventResponse` JSON Mapping (Silent Bug)

**Status:** `[ ] pending`

**Intent**
`GetActiveEventAPI` returns `{event: {...}, stats: {...}, verifier_gate: "..."}` (nested). But
`ActiveEventResponse.fromJson()` reads flat keys like `json['total_booked']` and `json['venue']`
which don't exist at the top level — they silently produce `0`/`""`. This causes the home screen
metric cards to always show zeros even when the API succeeds.

**Expected Outcomes**
- `ActiveEventResponse.fromJson()` correctly maps from nested `event` and `stats` sub-objects
- Home screen shows real event name, venue, totalBooked, totalCheckedIn, totalCheckedOut
- `verifier_gate` stored in `extra` map for potential display on profile/scanner screen

**Todo List**
1. In [`scanner-app/lib/services/api_service.dart`](scanner-app/lib/services/api_service.dart),
   fix `ActiveEventResponse.fromJson()`:
   - `final ev = (json['event'] as Map<String,dynamic>?) ?? {}`
   - `final st = (json['stats'] as Map<String,dynamic>?) ?? {}`
   - `id` ← `ev['id']`, `name` ← `ev['name']`
   - `venue` ← `ev['venue_name']` (backend field is `venue_name`, not `venue`)
   - `status` ← `ev['status']`
   - `eventDate` ← `ev['date']`
   - `totalBooked` ← `st['totalBooked']`, `totalCheckedIn` ← `st['totalCheckedIn']`,
     `totalCheckedOut` ← `st['totalCheckedOut']`
   - Store full `json` in `extra` including `verifier_gate`
2. In [`scanner-app/lib/screens/home_screen.dart`](scanner-app/lib/screens/home_screen.dart),
   verify `_formatEventData()` field names match the corrected model (no changes expected,
   already uses `event.venue`, `event.name`, etc.)

**Relevant Context**
- Backend response: [`GetActiveEventAPI` line 883](postgresbackend/controller/scanner/scanner.go:883)
  — returns `{event: models.Event{...}, stats: fiber.Map{...}}`
- Flutter model: [`ActiveEventResponse.fromJson` line 207](scanner-app/lib/services/api_service.dart:207)
- `models.Event` fields used: `id`, `name`, `venue_name`, `status`, `date`

---

## Sub-Task 3 — Complete `_buildMetricCard()` in HomeScreen

**Status:** `[ ] pending`

**Intent**
`HomeScreen` calls `_buildMetricCard()` 4 times (lines 239–271) but the method body is never
defined — this is a **compile-time error** that prevents the app from running. The pattern exists
in `EventAnalyticsScreen._buildKpiCard()` and should be adapted (simpler version, no icon).

**Expected Outcomes**
- App compiles without error
- Home screen shows a 2×2 grid of colored metric cards: Total Booked, Checked In, Checked Out,
  Venue — each using the `bgColor`/`textColor` already passed at each call site

**Todo List**
1. In [`scanner-app/lib/screens/home_screen.dart`](scanner-app/lib/screens/home_screen.dart),
   add the `_buildMetricCard` method after `_buildActiveEventCard`:
   ```dart
   Widget _buildMetricCard(String label, String value, Color bgColor, Color textColor) {
     return Expanded(
       child: Container(
         padding: const EdgeInsets.all(14),
         decoration: BoxDecoration(
           color: bgColor,
           borderRadius: BorderRadius.circular(12),
         ),
         child: Column(
           crossAxisAlignment: CrossAxisAlignment.start,
           children: [
             Text(value, style: GoogleFonts.anekLatin(
               fontSize: 22, fontWeight: FontWeight.w800, color: textColor)),
             const SizedBox(height: 4),
             Text(label, style: GoogleFonts.anekLatin(
               fontSize: 11, fontWeight: FontWeight.w600,
               color: const Color(0xFF686868))),
           ],
         ),
       ),
     );
   }
   ```
2. The 4 call sites already pass `Expanded`-friendly siblings via `Row` → verify each Row wraps
   the two `_buildMetricCard()` calls with nothing else

**Relevant Context**
- Call sites: [`home_screen.dart:239`](scanner-app/lib/screens/home_screen.dart:239)
- Reference: [`_buildKpiCard` in event_analytics_screen.dart:358](scanner-app/lib/screens/event_analytics_screen.dart:358)

---

## Sub-Task 4 — Add `/api/scanner/analytics` Endpoint to Backend

**Status:** `[ ] pending`

**Intent**
Flutter calls `GET /api/scanner/analytics` in `getEventAnalytics()` to populate
`EventAnalyticsScreen`. This route doesn't exist. It needs to return:
- Overall summary (totalBooked, totalCheckedIn, totalCheckedOut)
- Per-category tier breakdown (name, total, checkedIn, checkedOut)
- Hourly check-in velocity (for the bar chart section)

**Expected Outcomes**
- `GET /api/scanner/analytics` requires scanner JWT, returns structured analytics JSON
- `EventAnalyticsScreen` will consume this in Sub-Task 5

**Todo List**
1. In [`postgresbackend/controller/scanner/scanner.go`](postgresbackend/controller/scanner/scanner.go),
   add `GetScannerAnalytics(c *fiber.Ctx) error`:
   - Authenticate scanner JWT via `AuthenticateScanner(c)`
   - Get active event via `GetActiveEvent()`
   - Query ticket category breakdown:
     ```sql
     SELECT bt.category, SUM(bt.quantity) as total
     FROM booking_tickets bt
     JOIN bookings b ON b.id = bt.booking_id
     WHERE b.event_id = ? AND b.status IN (sale_statuses)
     GROUP BY bt.category
     ```
     For each category repeat for status=`checked_in` and status=`checked_out`
   - Query hourly velocity from `verified_bookings` grouped by hour (Asia/Kolkata):
     ```sql
     SELECT EXTRACT(HOUR FROM check_in_time) as hour, COUNT(*) as count
     FROM verified_bookings
     WHERE event_id = ? AND status IN ('checked_in','checked_out')
     GROUP BY hour ORDER BY hour
     ```
   - Return: `{event: {id,name,date,venue_name}, summary: {totalBooked, totalCheckedIn, totalCheckedOut}, ticketTiers: [{name, total, checkedIn, checkedOut}], hourlyVelocity: [{hour, label, count}]}`
2. Register route in [`postgresbackend/routes/scanner/scanner.go`](postgresbackend/routes/scanner/scanner.go):
   ```
   app.Get("/api/scanner/analytics", scannerctrl.GetScannerAnalytics)
   ```
3. Update `getEventAnalytics()` return type in `api_service.dart` — it already returns
   `Map<String,dynamic>` so no type change needed, just verify the parse in Sub-Task 5

**Relevant Context**
- Backend stats query pattern: [`GetActiveEventAPI` line 853](postgresbackend/controller/scanner/scanner.go:853)
- `bookingstatus.SaleStatuses()`: [`status.go`](postgresbackend/services/bookingstatus/status.go)

---

## Sub-Task 5 — Wire `EventAnalyticsScreen` to Live Data

**Status:** `[ ] pending`

**Intent**
`EventAnalyticsScreen` is a `StatelessWidget` with all data hardcoded (1,240 booked, 850 checked
in, etc.). Convert to `StatefulWidget` with a `FutureBuilder` that calls `getEventAnalytics()`
from Sub-Task 4, and render the live tier breakdown and velocity bars.

**Expected Outcomes**
- Screen shows real total booked, checked-in, checked-out figures from backend
- Tier breakdown (FAN PIT / VIP / GENERAL) uses actual category names and counts from API
- Hourly velocity bars use actual hour-by-hour data
- Loading spinner shown while fetching; error state with retry if request fails

**Todo List**
1. Convert `EventAnalyticsScreen` from `StatelessWidget` → `StatefulWidget` in
   [`scanner-app/lib/screens/event_analytics_screen.dart`](scanner-app/lib/screens/event_analytics_screen.dart)
2. Add `final ApiService _apiService = ApiService()` and
   `late Future<Map<String,dynamic>> _analyticsFuture`
3. In `initState()`, set `_analyticsFuture = _apiService.getEventAnalytics()`
4. Replace hardcoded 2×2 KPI grid with `FutureBuilder` that reads
   `summary.totalBooked`, `summary.totalCheckedIn`, `summary.totalCheckedOut`
5. Replace hardcoded tier rows with a dynamic loop over `ticketTiers` list from API response
6. Replace hardcoded hourly bars with a dynamic loop over `hourlyVelocity` list — scale bar
   width relative to the max count in the list
7. Show `CircularProgressIndicator` while loading; `Column(retry button + error text)` on error

**Relevant Context**
- Current screen: [`event_analytics_screen.dart:19`](scanner-app/lib/screens/event_analytics_screen.dart:19)
- `_buildKpiCard`: [`event_analytics_screen.dart:358`](scanner-app/lib/screens/event_analytics_screen.dart:358)
- `_buildTierProgressRow`: [`event_analytics_screen.dart:413`](scanner-app/lib/screens/event_analytics_screen.dart:413)
- `ApiService.getEventAnalytics`: [`api_service.dart:153`](scanner-app/lib/services/api_service.dart:153)

---

## Sub-Task 6 — Wire ScannerScreen to Real API (Camera + Manual Entry + Check-in/out)

**Status:** `[ ] pending`

**Intent**
`ScannerScreen` currently uses a "SIMULATE SCAN" button with a hardcoded `sampleAttendee` and
local-only state updates for check-in/check-out. It needs:
1. `mobile_scanner` package for real camera QR scanning
2. Manual booking-ID text entry as a fallback (keep both modes)
3. `GET /api/bookings/public/:id` to fetch ticket details after a scan
4. `POST /api/bookings/public/:id/checkin` wired to the confirm check-in button
5. `POST /api/bookings/public/:id/checkout` wired to the confirm check-out button

The `GetPublicBookingDetails` backend handler already exists and:
- Requires scanner JWT
- Handles raw booking IDs, QR JWT tokens (`eyJ...`), and numeric QR tokens
- Returns `{booking_id, user_name, user_email, user_phone, event_name, venue_name, date, tickets, status, verified_status, check_in_time_str, check_out_time_str, verified_gate}`
- `tickets` field is `[]BookingTicket{category, quantity, price}` — maps to `TicketCategory`

**Expected Outcomes**
- Camera launches automatically in scanner view; scans QR and triggers ticket lookup
- Manual "Enter Booking ID" text field + "VERIFY" button remain visible as fallback
- After scan/entry, fetches real booking from backend, populates `_currentAttendee` from response
- Check-in calls backend, updates `_currentAttendee` with confirmed gate/time from `verified`
- Check-out calls backend, updates state from response
- Error SnackBars for: not found, already checked in, wrong event, event not started

**Todo List**
1. Add `mobile_scanner: ^6.0.2` and `permission_handler: ^11.3.1` to
   [`scanner-app/pubspec.yaml`](scanner-app/pubspec.yaml)
2. Add Android camera permissions to `android/app/src/main/AndroidManifest.xml`:
   `<uses-permission android:name="android.permission.CAMERA" />`
3. Add iOS camera permission to `ios/Runner/Info.plist`:
   `NSCameraUsageDescription` key
4. In [`scanner-app/lib/services/api_service.dart`](scanner-app/lib/services/api_service.dart):
   - Add `getPublicBooking(String bookingId)` → returns `Map<String,dynamic>` (calls
     `GET /api/bookings/public/$bookingId`)
   - Add `Attendee attendeeFromBookingResponse(Map<String,dynamic> resp)` helper that maps:
     - `name` ← `user_name`
     - `bookingId` ← `booking_id`
     - `orderId` ← `booking_id` (no separate orderId in response)
     - `event` ← `event_name`
     - `date` ← `date`
     - `venue` ← `venue_name`
     - `categories` ← from `tickets` list: `TicketCategory(name: t['category'], totalCount: t['quantity'])`
     - `checkInTimestamp` ← `check_in_time_str` if `verified_status == 'checked_in'` else null
5. In [`scanner-app/lib/screens/scanner_screen.dart`](scanner-app/lib/screens/scanner_screen.dart):
   - Import `mobile_scanner`
   - Add `MobileScannerController _cameraController` (initialised lazily, disposed in `dispose()`)
   - Add `TextEditingController _manualIdController` for manual entry
   - Add `bool _cameraActive = true` state toggle
   - Replace animated scan frame with `MobileScanner(controller: _cameraController, onDetect: _onQRDetected)`
     inside the existing scanner frame widget
   - Keep the manual entry text field + "VERIFY" button below the camera frame
   - Add `_onQRDetected(BarcodeCapture capture)` method — extracts code string, calls
     `_handleVerifyTicket(code)`
   - Replace `_handleSimulateScan()` with `_handleVerifyTicket(String bookingId)`:
     - Sets `_isCheckingIn = true`
     - Calls `_apiService.getPublicBooking(bookingId)`
     - On success: maps response to `Attendee` via the helper, sets `_currentAttendee`, sets
       `_isScanned = true`
     - On error: shows `SnackBar` with cleaned error message, resets `_isCheckingIn = false`
   - Replace `_handleConfirmCheckIn()` local logic:
     - Calls `_apiService.checkInBooking(bookingId: ..., ticketCategoryCounts: {...}, gateId: "main")`
     - On success: updates `_currentAttendee.checkInTimestamp` from `verified.check_in_time_str`
     - On error: shows `SnackBar`
   - Replace `_handleConfirmCheckOut()` local logic similarly with `checkOutBooking()`
   - Flash toggle: use `_cameraController.toggleTorch()` (replaces the SnackBar-only stub)
   - The existing `_isCheckingIn` flag already drives loading state on the confirm buttons

**Relevant Context**
- Backend handler: [`GetPublicBookingDetails` line 217](postgresbackend/controller/booking/details.go:217)
  — accepts booking_id, JWT token (`eyJ...`), or numeric QR token
- Backend check-in response shape: [`PublicCheckIn` line 687](postgresbackend/controller/scanner/scanner.go:687)
  `{message, booking, verified: {check_in_time_str, gate, day, status}}`
- Flutter screen: [`scanner_screen.dart`](scanner-app/lib/screens/scanner_screen.dart)
- Attendee model: [`attendee.dart`](scanner-app/lib/models/attendee.dart)
- `checkInBooking` / `checkOutBooking`: [`api_service.dart:107`](scanner-app/lib/services/api_service.dart:107)

---

## Sub-Task 7 — Add `/api/scanner/attendees` Backend Endpoint + Wire AttendeeListScreen

**Status:** `[ ] pending`

**Intent**
`AttendeeListScreen` uses 15 hardcoded mock attendees. The existing attendee service
(`GetAttendeesList` in `attendes` package) is fully-featured with search, category filter,
pagination, and caching — but it's behind **organizer auth**. Add a scanner-auth wrapper endpoint
so the Flutter scanner can access live attendee data without needing organizer credentials.

**Expected Outcomes**
- `GET /api/scanner/attendees` requires scanner JWT, returns same `AttendeesResponse` shape as
  the organizer endpoint
- `AttendeeListScreen` fetches real attendees on mount
- Search input (400ms debounce) sends `query` param to backend
- Status filter maps: "CHECKED IN" → only show `checkedIn` list, "PENDING" → only `unverified`
- Category filter sends `category` param
- Scroll-to-bottom pagination loads next page
- Detail modal shows real `check_in_time_str` and `gate_entered`

**Todo List**

**Backend:**
1. In [`postgresbackend/controller/scanner/scanner.go`](postgresbackend/controller/scanner/scanner.go),
   add `GetScannerAttendees(c *fiber.Ctx) error`:
   - Authenticate scanner JWT → get `claims.ID`, `claims.Role`
   - Get active event via `GetActiveEvent()` → need `event.OrganizerID` and `event.ID`
   - Read query params: `query`, `category`, `page`, `limit` (default 50)
   - Call `attendes.GetAttendeesList(event.OrganizerID, event.ID, query, category, "", "", "", "", "", "", 0, 0, page, limit)`
   - Return `c.JSON(result)`
2. Register route: `app.Get("/api/scanner/attendees", scannerctrl.GetScannerAttendees)`

**Flutter:**
3. In [`scanner-app/lib/services/api_service.dart`](scanner-app/lib/services/api_service.dart),
   update `getAttendees()`:
   - Add parameters: `String query = ""`, `String category = ""`, `String statusFilter = "ALL"`,
     `int page = 1`, `int limit = 50`
   - Build query string and call `GET /api/scanner/attendees?query=...&category=...&page=...&limit=...`
   - Return `Map<String,dynamic>` (the full `AttendeesResponse` JSON)
4. In [`scanner-app/lib/screens/attendee_list_screen.dart`](scanner-app/lib/screens/attendee_list_screen.dart):
   - Add `final ApiService _apiService = ApiService()` and `int _currentPage = 1`
   - Replace `_allAttendeesMaster` list with:
     `List<Map<String,dynamic>> _liveCheckedIn = []`
     `List<Map<String,dynamic>> _liveUnverified = []`
     `bool _isInitialLoading = true`, `int _totalRecords = 0`
   - Add `_fetchAttendees({int page = 1, bool refresh = false})` async method that calls
     `_apiService.getAttendees(...)` and appends/replaces list based on `page`
   - Call `_fetchAttendees()` in `initState()`
   - Wire `_searchController.onChanged` → debounce 400ms → `_fetchAttendees(refresh: true)`
   - Wire filter chips → `_fetchAttendees(refresh: true)`
   - Wire scroll near-bottom → `_fetchAttendees(page: _currentPage + 1)` (only if more pages)
   - Merge `_liveCheckedIn` and `_liveUnverified` based on `_selectedFilter` before rendering
   - Show `CircularProgressIndicator` when `_isInitialLoading == true`
   - Status summary bar reads from `_liveCheckedIn.length` and total record counts

**Relevant Context**
- Attendee service: [`GetAttendeesList`](postgresbackend/services/organizer/attendes/attendes.go:124)
  — `organizerID`, `eventID` required; all other params optional
- Service response type: [`AttendeesResponse`](postgresbackend/services/organizer/attendes/attendes.go:48)
  — `{totalCheckedIn, checkedIn: [{booking_id, user_name, booking_category, gate_entered, check_in_time_str}], unverified: [{booking_id, user_name, booking_category, status}]}`
- Flutter screen: [`attendee_list_screen.dart`](scanner-app/lib/screens/attendee_list_screen.dart)
- Flutter service: [`getAttendees`](scanner-app/lib/services/api_service.dart:142)

---

## Implementation Order

```
1 (verifier login route)  ─┐
2 (JSON mapping fix)       ├─→  3 (metric card compile fix)  →  5 (analytics screen live data)
4 (analytics endpoint)    ─┘
                                6 (scanner screen + camera)
                                7 (attendee list live data)
```

- Sub-tasks 1, 2, and 4 are **pure backend** — no Flutter dependency between them
- Sub-task 3 is **pure Flutter**, only depends on Sub-task 2 being done first (so home screen shows real data once wired)
- Sub-task 5 depends on Sub-task 4 (analytics endpoint must exist first)
- Sub-tasks 6 and 7 are independent of each other

Recommended sequential order for agent implementation: **1 → 2 → 3 → 4 → 5 → 6 → 7**
