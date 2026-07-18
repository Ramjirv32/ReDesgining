# QR Token Display Fix - Bugfix Design

## Overview

The bug manifests when a user views their booking details on the Ticpin platform. The QR code displayed on the booking ticket and in the PDF download encodes the booking_id instead of the actual qr_token stored in the database. This causes QR scanner systems to receive generic booking IDs instead of unique, secure tokens specifically generated for verification purposes.

The root cause is in the data flow between backend and frontend: while the backend correctly generates and returns a unique `qr_token` in the API response, the frontend PDF generation uses `qr_payload` (which is always set to `booking_id`) instead of the `qr_token`. Additionally, on the main booking details page, the displayed QR code also uses the booking_id rather than the secure token.

The fix involves:
1. Modifying the backend to set `qr_payload` to the actual `qr_token` instead of `booking_id`
2. Updating the frontend to use the correct payload value for QR code generation in both the main display and PDF

## Glossary

- **Bug_Condition (C)**: The condition where a QR code should encode a unique security token but instead encodes the booking_id
- **Property (P)**: The desired behavior - when displaying a QR code for a booking with a valid qr_token, the QR should encode that token
- **Preservation**: All other booking details, payment information, and UI behavior must remain unchanged
- **qr_token**: A cryptographically secure 10-digit random token stored in the TicketQRToken table, unique per booking
- **qr_payload**: The value that gets encoded in the QR code; currently set to booking_id but should be qr_token
- **booking_id**: The human-readable booking reference (e.g., "TICPIN-ABC123"); currently incorrectly used as QR payload
- **GetBookingDetails()**: Backend function in `/postgresbackend/controller/booking/details.go` that retrieves booking information and returns qr_token and qr_payload
- **BookingDetailsClient**: React component in `/ticpin/src/components/bookings/BookingDetailsClient.tsx` that displays booking details and generates QR codes
- **TicketQRToken**: Database model storing unique tokens mapped to bookings for secure verification

## Bug Details

### Bug Condition

The bug manifests when a user views a confirmed event booking and the system needs to generate a QR code. The booking does have a valid `qr_token` stored in the database, but both the frontend UI and PDF generation display a QR code that encodes the `booking_id` (human-readable reference) instead of the secure `qr_token`.

The flow is:
1. User views booking details page
2. Backend API (`GetBookingDetails`) retrieves the booking and looks up the corresponding `TicketQRToken`
3. Backend generates a unique 10-digit token if one doesn't exist
4. Backend returns `qr_token` and `qr_payload` in the response
5. **BUG**: `qr_payload` is hardcoded to `booking_id` instead of `qr_token`
6. Frontend uses this `qr_payload` to generate the QR code
7. **Result**: QR code encodes `booking_id` instead of the secure `qr_token`

This affects event bookings only (Play and Dining bookings don't have QR tokens).

**Formal Specification:**
```
FUNCTION isBugCondition(input)
  INPUT: input of type BookingDetailsRequest
  OUTPUT: boolean
  
  RETURN input.bookingType == 'event'
         AND input.bookingStatus == 'booked' (or earlier confirmation states)
         AND qrTokenExists(input.bookingId)
         AND qrCodeValue != qrToken
END FUNCTION
```

### Examples

**Example 1 - Booking Details Page QR Display**
- User has confirmed booking: `TICPIN-ABC123456`
- Database has `TicketQRToken` with `token: "5637291849"` for this booking
- Backend returns: `{ qr_token: "5637291849", qr_payload: "TICPIN-ABC123456" }`
- **Expected**: QR code encodes `"5637291849"`
- **Actual**: QR code encodes `"TICPIN-ABC123456"`
- **Impact**: Scanner system receives the public booking ID instead of the secure verification token

**Example 2 - PDF Download**
- Same booking scenario as Example 1
- When user downloads ticket PDF, the embedded QR code should encode the token
- **Expected**: PDF QR encodes `"5637291849"`
- **Actual**: PDF QR encodes `"TICPIN-ABC123456"`
- **Impact**: Scanning downloaded ticket produces the wrong payload

**Example 3 - Multiple Bookings**
- User has 3 event bookings with tokens: `"1234567890"`, `"9876543210"`, `"5555555555"`
- Each booking has unique `booking_id` references
- **Expected**: Each booking's QR encodes its unique token
- **Actual**: All bookings' QRs encode their respective booking_ids, not tokens
- **Impact**: Verification system cannot differentiate between bookings using QR alone

**Edge Case - Booking Without Token**
- Booking made before QR token feature was added (legacy booking)
- Database has no `TicketQRToken` entry
- **Expected**: QR should encode fallback value (booking_id or regenerated token)
- **Actual**: Current code creates a new token on first API call - this is correct behavior and should be preserved

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- All other booking details (dates, times, venue info, pricing) display correctly
- Payment information and refund data remain unaffected
- Cancellation and donation flows work unchanged
- User profile information displays correctly
- Download PDF functionality continues to work (only QR content changes)
- Booking status badges and conditional UI (expired, cancelled, confirmed) display correctly
- Mobile and desktop layouts both work correctly
- Non-event bookings (Play, Dining) have no QR codes displayed - this must remain unchanged
- API response structure remains the same (same field names and types)

**Scope:**
All inputs and features that do NOT involve QR code generation from event bookings should be completely unaffected:
- Play booking display and QR handling (currently no QR for play)
- Dining booking display (currently no QR for dining)
- Cancellation workflows
- Payment status updates and verification
- User authentication and authorization
- Email confirmations and reminders
- Other API endpoints for bookings

## Hypothesized Root Cause

Based on the bug description and code analysis, the most likely issues are:

1. **Incorrect Backend Payload Assignment**: In `GetBookingDetails()` (line 152 in details.go), the response sets:
   ```
   response["qr_payload"] = bookingID
   ```
   This should be:
   ```
   response["qr_payload"] = tokenRow.Token
   ```
   This causes the backend to send the wrong value to the frontend.

2. **Frontend Using Incorrect Response Field**: In `BookingDetailsClient.tsx` (line 659 in the hidden PDF generation section), the QR code is generated with:
   ```
   QRCodeCanvas value={booking.qr_payload || booking.booking_id || ''}
   ```
   This uses `qr_payload` correctly, but since the backend provides the wrong value in `qr_payload`, the frontend displays incorrectly.

3. **No QR Display on Main Page**: The main booking details page doesn't display a QR code in the visible UI, only in the PDF. This might be intentional design, but users need to be able to verify the actual token being used. The PDF is the only place where the QR code is visible.

4. **Inconsistency Between Documentation and Implementation**: The backend comments suggest `qr_payload` should be the token ("QR payload will be: TICPIN:<token>"), but the implementation sets it to `booking_id`.

## Correctness Properties

Property 1: Bug Condition - QR Code Encodes Secure Token

_For any_ event booking where a qr_token exists in the database, the fixed code SHALL encode that qr_token (not the booking_id) when generating QR codes, ensuring that QR scanners receive the unique security token instead of the public booking reference.

**Validates: Requirements 2.1, 2.2**

Property 2: Preservation - Non-QR Booking Data Unchanged

_For any_ booking display (event, play, dining) where the bug condition does NOT apply (qr_token missing, non-event booking, or QR not generated), the fixed code SHALL produce the same result as the original code, preserving all non-QR aspects of the booking display including dates, times, venue information, pricing, and UI state.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4**

## Fix Implementation

### Changes Required

Assuming the root cause analysis is correct, the following changes are necessary:

**File 1**: `postgresbackend/controller/booking/details.go`

**Function**: `GetBookingDetails()` (lines 19-165) and `buildBookingResponse()` (lines 297-487)

**Specific Changes**:

1. **Backend Payload Assignment - Main Function (Line 152)**
   - Current code: `response["qr_payload"] = bookingID`
   - Fixed code: `response["qr_payload"] = tokenRow.Token`
   - Rationale: Set qr_payload to the actual security token instead of booking_id, so frontend receives correct value

2. **Backend Payload Assignment - Public Function (Line 265)**
   - Current code: `response["qr_payload"] = bookingID`
   - Fixed code: `response["qr_payload"] = tokenRow.Token`
   - Rationale: Consistent fix for the public API endpoint used by scanners

**File 2**: `ticpin/src/components/bookings/BookingDetailsClient.tsx`

**Function**: `BookingDetailsClient()` (lines 21-600)

**Specific Changes**:

1. **PDF QR Code Generation (Line 659)**
   - Current code: `QRCodeCanvas value={booking.qr_payload || booking.booking_id || ''}`
   - No code change needed here - it already uses qr_payload correctly
   - Once backend fix is applied, this line will automatically use the correct token

2. **Optional Enhancement - Add Visible QR on Main Page** (Enhancement, not required for this bugfix)
   - Consider displaying the QR code on the main booking details page (currently only in PDF)
   - This would provide visual feedback to users that a secure token is being used
   - Current implementation has no visible QR - only in PDF

### Implementation Summary

The fix is primarily a backend change with one critical line modification in two locations:
- `details.go` line ~152: Change `response["qr_payload"] = bookingID` to `response["qr_payload"] = tokenRow.Token`
- `details.go` line ~265: Apply same change for public API endpoint
- No changes required to frontend - it already uses the correct field name

The fix ensures data flow integrity: backend generates secure token → backend returns token in qr_payload → frontend uses qr_payload to generate QR code.

## Testing Strategy

### Validation Approach

The testing strategy follows a two-phase approach: first, surface counterexamples that demonstrate the bug on unfixed code by confirming QR codes encode booking_id, then verify the fix works correctly by confirming QR codes encode the secure token while preserving all other booking display functionality.

### Exploratory Bug Condition Checking

**Goal**: Surface counterexamples that demonstrate the bug BEFORE implementing the fix. Confirm that QR codes currently encode booking_id instead of the secure token. Verify our root cause analysis about which field is being used.

**Test Plan**: 
1. Create a test event booking and retrieve booking details via API
2. Parse the API response to extract `qr_payload` value
3. Confirm it contains the `booking_id` (not the `qr_token`)
4. Generate a QR code with this payload and scan it to verify it contains the booking_id
5. Compare with the actual `qr_token` stored in the database

**Test Cases**:
1. **API Response Test**: Call `/api/bookings/{id}` for an event booking, extract `qr_payload` field, verify it equals `booking_id` not `token` (will fail on fixed code)
2. **QR Content Test**: Generate QR from `qr_payload`, decode it, verify it contains booking_id (will fail on fixed code)
3. **Token Database Check**: Query `ticket_qr_token` table for the booking, verify `token` field exists and differs from `booking_id`
4. **PDF QR Test**: Generate PDF, extract QR code image, decode it, verify it contains booking_id (will fail on fixed code)

**Expected Counterexamples**:
- `qr_payload` in API response = `"TICPIN-ABC123456"` (booking_id format)
- Decoded QR content = `"TICPIN-ABC123456"` (public booking reference)
- Database `token` = `"5637291849"` (10-digit random token) - this is what SHOULD be in the QR

### Fix Checking

**Goal**: Verify that for all event bookings with valid qr_tokens, the fixed function produces the expected behavior of encoding the actual token.

**Pseudocode:**
```
FOR ALL booking WHERE booking.type == 'event' AND qrTokenExists(booking.id) DO
  response := getBookingDetails_fixed(booking.id)
  qrPayload := response['qr_payload']
  
  // Retrieve actual token from database
  actualToken := queryDatabase('ticket_qr_token', 'booking_id', booking.id).token
  
  // Verify payload matches the token
  ASSERT qrPayload == actualToken
  ASSERT qrPayload != booking.booking_id
  
  // Verify QR encodes the token
  qrContent := decodeQRCode(qrPayload)
  ASSERT qrContent == actualToken
END FOR
```

### Preservation Checking

**Goal**: Verify that for all bookings where the bug condition does NOT apply, the fixed code produces the same result as original, preserving non-QR functionality.

**Pseudocode:**
```
FOR ALL booking WHERE NOT isBugCondition(booking) DO
  ASSERT getBookingDetails_original(booking) == getBookingDetails_fixed(booking)
END FOR
```

**Testing Approach**: Property-based testing is recommended because:
- It generates many random booking states automatically across input domain
- It catches edge cases for different booking types (event, play, dining)
- It verifies preservation across various booking statuses (booked, pending, cancelled, expired)
- It ensures date ranges, user IDs, and other fields remain unchanged

**Test Plan**: 
1. Observe current behavior on UNFIXED code for various booking displays (dates, prices, status)
2. Write property-based tests that capture this behavior
3. Run tests on fixed code to verify output matches

**Test Cases**:

1. **Non-Event Booking Preservation**: 
   - Test Play bookings display correctly with no QR code
   - Test Dining bookings display correctly with no QR code
   - Verify no errors on fixed code due to missing qr_token table entries

2. **Booking Status Preservation**: 
   - Test pending, booked, cancelled, and expired bookings display unchanged
   - Verify status badges and conditional UI render correctly for all states

3. **Booking Data Preservation**: 
   - Test that dates, times, venues, pricing remain unchanged
   - Test that user info, tickets, and discount information display identically
   - Test that PDF generation completes successfully with only QR content different

4. **Multiple Bookings Property Test**: 
   - Generate multiple random bookings with different types
   - Verify all non-QR fields match between original and fixed code
   - Verify only event bookings have qr_payload field populated

5. **Legacy Booking Test**: 
   - Test bookings made before QR token feature
   - Verify new tokens are generated on first access (current behavior preserved)
   - Verify subsequent accesses return same token (idempotent)

### Unit Tests

- Test that `getBookingDetails()` returns event bookings with non-empty `qr_token` field
- Test that `qr_payload` matches the generated `qr_token` (not `booking_id`)
- Test that non-event bookings don't have `qr_payload` field or it's empty
- Test token generation for legacy bookings without prior tokens
- Test API response includes all required booking fields unchanged
- Test that `getPublicBookingDetails()` also sets correct `qr_payload`

### Property-Based Tests

- Generate random valid bookings and verify `qr_payload == qr_token` for event type
- Generate random booking types and verify only event bookings have qr_payload
- Generate random booking statuses and verify all statuses display consistently
- Generate random user/token combinations and verify tokens don't collide
- Generate edge cases (empty emails, special characters in names) and verify they don't break QR generation

### Integration Tests

- Full flow: Create booking → Get details → Verify qr_payload → Generate PDF → Decode QR → Verify token matches
- Test booking retrieval via multiple endpoints (`GetBookingDetails`, `GetPublicBookingDetails`)
- Test QR code generation in PDF for multiple bookings in sequence
- Test that scanner can use the new token to look up bookings correctly
- Test that UI displays correctly when qr_token is present vs. missing
- Test cancellation flow with valid QR codes in place
- Test that refund/donation workflows don't affect qr_token

