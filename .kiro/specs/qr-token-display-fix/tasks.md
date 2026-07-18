# Implementation Plan: QR Token Display Fix

## Phase 1: Explore Bug Condition

- [ ] 1. Write bug condition exploration test
  - **Property 1: Bug Condition** - QR Payload Encodes BookingID Instead of Token
  - **IMPORTANT**: Write this property-based test BEFORE implementing the fix
  - **GOAL**: Surface counterexamples that demonstrate the bug exists
  - **Scoped PBT Approach**: Create a test event booking and verify the qr_payload currently contains booking_id instead of the secure token
  
  **Test Details** (from Bug Condition in design):
  - Test that for event bookings with a valid qr_token in the database, the GetBookingDetails() API returns:
    - `qr_payload` = bookingID (e.g., "TICPIN-ABC123456") - THIS IS THE BUG
    - `qr_token` = tokenRow.Token (e.g., "5637291849") - THIS IS CORRECT
  
  **Implementation Steps**:
  1. Create an event booking via API
  2. Retrieve the booking_id (e.g., "TICPIN-ABC123456")
  3. Call GetBookingDetails() for this booking
  4. Assert that response["qr_payload"] == booking_id (confirms bug exists)
  5. Assert that response["qr_token"] != response["qr_payload"] (confirms mismatch)
  6. Query database for TicketQRToken with this booking_id
  7. Assert that database token exists but doesn't match qr_payload
  8. Generate QR code from response["qr_payload"] and decode it
  9. Assert decoded QR content == booking_id (not the secure token)
  
  **Run test on UNFIXED code**:
  - **EXPECTED OUTCOME**: Test PASSES (confirms qr_payload incorrectly contains booking_id)
  - **This is correct**: Test passing on unfixed code proves the bug exists
  
  **Document counterexample**: 
  - "API Response for booking TICPIN-ABC123456: qr_payload='TICPIN-ABC123456' (booking_id), but database has secure token '5637291849' that should be used instead"
  
  - _Requirements: 1.1, 1.2_

## Phase 2: Write Preservation Tests

- [ ] 2. Write preservation property tests (BEFORE implementing fix)
  - **Property 2: Preservation** - Non-QR Booking Data Unchanged
  - **IMPORTANT**: Follow observation-first methodology
  
  **Preserve These Behaviors** (from Preservation Requirements in design):
  - Event bookings display with correct dates, times, venue names, and pricing
  - Non-event bookings (Play, Dining) display without errors and have no qr_payload
  - Booking status badges (pending, booked, cancelled, expired) display correctly
  - User information (name, email, phone) displays correctly
  - Booking amounts (tickets, order_amount, booking_fee, discount_amount, grand_total) are unchanged
  - API response structure remains the same (same field names and types)
  
  **Implementation Steps**:
  1. Observe behavior on UNFIXED code:
     - Create event booking and retrieve via GetBookingDetails()
     - Create play booking and retrieve via GetBookingDetails()
     - Create dining booking and retrieve via GetBookingDetails()
     - Record all non-QR response fields for each booking type
  
  2. Write property-based tests for each preservation requirement:
     - For event bookings: verify response includes id, event_name, date, time, user_name, user_email, user_phone, order_amount, grand_total, status, payment_method
     - For play bookings: verify no qr_payload or qr_token fields present
     - For dining bookings: verify no qr_payload or qr_token fields present
     - For all bookings: verify booking_fee, discount_amount, coupon_code preserve correctly
  
  3. Run property-based tests across random booking states:
     - Generate random valid bookings with different statuses
     - For each booking, verify all non-QR fields match expected preserved behavior
     - Generate edge cases: bookings without venue_address, bookings without coupon_code
     - Verify all cases produce consistent non-QR behavior
  
  **Run tests on UNFIXED code**:
  - **EXPECTED OUTCOME**: Tests PASS (confirms baseline behavior to preserve)
  - **This is correct**: Tests passing prove we understand what must NOT change
  
  - _Requirements: 3.1, 3.2, 3.3_

## Phase 3: Implement the Fix

- [ ] 3. Fix QR payload to use secure token instead of booking_id

  - [ ] 3.1 Implement the fix in GetBookingDetails()
    - **Location**: `/postgresbackend/controller/booking/details.go` around line 157
    - **Change from**: `response["qr_payload"] = bookingID`
    - **Change to**: `response["qr_payload"] = tokenRow.Token`
    - **Rationale**: Set qr_payload to the actual security token instead of booking_id
    - **Note**: This is inside the `if bookingType == "event"` block where tokenRow is available
    
    - _Bug_Condition: isBugCondition(input) where input.bookingType == 'event' AND qrTokenExists_
    - _Expected_Behavior: response["qr_payload"] == tokenRow.Token (the secure 10-digit token from database)_
    - _Preservation: All other fields in response remain unchanged_
    - _Requirements: 2.1, 2.2_

  - [ ] 3.2 Implement the fix in GetPublicBookingDetails()
    - **Location**: `/postgresbackend/controller/booking/details.go` around line 246
    - **Change from**: `response["qr_payload"] = bookingID`
    - **Change to**: `response["qr_payload"] = tokenRow.Token`
    - **Rationale**: Apply same fix to public API endpoint for consistency
    - **Note**: Same logic pattern as 3.1, inside `if bookingType == "event"` block
    
    - _Bug_Condition: isBugCondition(input) where input is public booking lookup_
    - _Expected_Behavior: response["qr_payload"] == tokenRow.Token_
    - _Preservation: Public API masking of PII (email, phone) unchanged_
    - _Requirements: 2.1, 2.2_

  - [ ] 3.3 Verify bug condition test now passes
    - **Property 1: Expected Behavior** - QR Payload Encodes Secure Token
    - **IMPORTANT**: Re-run the SAME test from task 1 - do NOT write a new test
    - **Note**: The test from task 1 encodes the expected behavior (qr_payload should equal secure token)
    - Run bug condition exploration test from step 1
    - **EXPECTED OUTCOME**: Test PASSES (confirms bug is fixed)
    - Test should now verify:
      - response["qr_payload"] == tokenRow.Token (NOT booking_id)
      - Decoded QR content == secure token
      - QR payload matches what scanner expects
    
    - _Requirements: 2.1, 2.2_

  - [ ] 3.4 Verify preservation tests still pass
    - **Property 2: Preservation** - Non-QR Booking Data Unchanged
    - **IMPORTANT**: Re-run the SAME tests from task 2 - do NOT write new tests
    - Run preservation property tests from step 2
    - **EXPECTED OUTCOME**: Tests PASS (confirms no regressions)
    - All non-QR fields should still match observations from task 2:
      - Event booking fields preserved
      - Play/Dining bookings still have no QR
      - User data unchanged
      - Booking amounts unchanged
      - API response structure unchanged
    
    - _Requirements: 3.1, 3.2, 3.3_

## Phase 4: Validation

- [ ] 4. Checkpoint - Ensure all tests pass
  - Verify that exploration test from step 1 passes on fixed code
  - Verify that preservation tests from step 2 pass on fixed code
  - Verify backend compiles without errors after changes
  - Run full integration test: Create booking → Get details → Verify qr_payload → Decode QR → Confirm token
  - Confirm no other tests in the codebase have regressed
  - Mark complete when all tests pass and no regressions detected

---

## Testing Notes

### Bug Condition Test (Task 1)
- This test will FAIL on unfixed code (this is expected and correct)
- The failure demonstrates the bug: qr_payload contains booking_id instead of token
- After fix is applied, this test should PASS
- Documents the counterexample: booking TICPIN-ABC123456 returns wrong payload

### Preservation Tests (Task 2)
- These tests will PASS on unfixed code (baseline behavior)
- After fix is applied, these tests should still PASS
- Confirms we haven't broken any non-QR functionality
- Uses property-based testing to ensure broad coverage across booking types

### Implementation Notes
- Only 2 lines need to be changed in 2 locations
- Changes are in the same function pattern (GetBookingDetails and GetPublicBookingDetails)
- Frontend requires no changes - it already uses qr_payload correctly
- Once backend sends correct qr_payload, frontend will automatically generate correct QR codes
- The fix maintains data flow integrity: backend token → qr_payload → frontend QR generation

