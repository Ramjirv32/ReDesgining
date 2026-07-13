# 📊 TICPIN EVENT BOOKING FLOW - VISUAL DIAGRAM

## Complete User Journey

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        USER BOOKING JOURNEY                              │
└─────────────────────────────────────────────────────────────────────────┘

STEP 1: DISCOVERY
────────────────
User opens Ticpin App
        ↓
MobileHome.tsx loads
        ↓
Display Events with availabilty
        ↓
User clicks event → MobileEventDetails
        ↓
Shows: Price | Date | Venue | Gallery


STEP 2: TICKET SELECTION
──────────────────────
User taps "Book Tickets"
        ↓
Check user authentication
    ├─ NOT logged in → Redirect to /login
    └─ Logged in → Continue
        ↓
Render MobileChooseTickets.tsx
        ↓
Fetch real-time availability:
GET /backend/api/events/{id}/choose-tickets
        ↓
Show ticket categories with:
├─ Name (Premium/Standard/General)
├─ Price per ticket
├─ Available quantity
└─ Selection buttons (+/-)
        ↓
User selects quantities → State stored in useReservationStore
        ↓
Calculate totals (price × qty)


STEP 3: RESERVATION (LOCKING)
────────────────────────────
User taps "Continue"
        ↓
Frontend sends:
POST /backend/api/events/{id}/reservations
├─ event_id
├─ user_id
├─ tickets[] (category, quantity)
└─ previous_reservation_id (if retry)
        ↓
Backend createReservation():
├─ PostgreSQL ADVISORY LOCK acquired
│  (prevents race conditions)
├─ Validate ticket availability
├─ Create EventReservation record
│  ├─ expires_at = NOW + 10 min
│  ├─ status = PENDING
│  └─ save reservation_id
├─ Release lock
└─ Return reservation_id to frontend
        ↓
Frontend stores in Zustand:
├─ useReservationStore.reservationId
├─ useReservationStore.eventId
└─ useReservationStore.expiresAt


STEP 4: REVIEW & CHECKOUT
─────────────────────────
User navigates to /events/{name}/book/review
        ↓
Display booking summary:
├─ Event details
├─ Selected tickets
├─ Price breakdown
│  ├─ Base price
│  ├─ Booking fee (6%)
│  ├─ Discount (coupon/offer/ticpass)
│  └─ Grand total
└─ User information form
        ↓
User enters:
├─ Full name
├─ Email
├─ Phone
├─ City/State/Nationality
├─ Optional: Coupon code
└─ Optional: Donation amount


STEP 5: PAYMENT INITIATION
──────────────────────────
User taps "Proceed to Payment"
        ↓
Frontend calls:
POST /backend/api/payment/order
├─ amount
├─ customer_email
├─ customer_phone
├─ order_type = "booking"
└─ notes
        ↓
Backend creates payment order:
├─ Generate unique ORDER_ID
├─ Send to Razorpay/Cashfree
├─ Receive order_details with key_id
└─ Return to frontend
        ↓
Frontend opens payment modal:
├─ Razorpay Checkout or
└─ Cashfree Checkout
        ↓
User enters card/UPI details in payment gateway
        ↓
Payment gateway processes
├─ If SUCCESS: return payment_id + signature
├─ If FAILED: show error, allow retry
└─ If CANCELLED: return to checkout


STEP 6: PAYMENT VERIFICATION
────────────────────────────
Frontend receives payment callback:
├─ razorpay_payment_id
├─ razorpay_order_id
└─ razorpay_signature
        ↓
Frontend calls:
POST /backend/api/events/{id}/book
├─ user_id
├─ event_id
├─ reservation_id
├─ tickets[] (from selection)
├─ order_amount
├─ booking_fee
├─ payment_id
├─ order_id
├─ payment_gateway = "razorpay"
└─ status = "booked"
        ↓
Backend CreateEventBooking():
├─ Check if booking already exists (idempotency)
├─ PostgreSQL ADVISORY LOCK acquired
├─ Verify payment signature:
│  ├─ Razorpay: VerifyPaymentWithRazorpay()
│  ├─ Cashfree: VerifyPaymentWithCashfree()
│  └─ Verify amount matches
├─ Validate reservation not expired
├─ Check ticket category still available
├─ Verify prices match DB (security)
├─ Create Booking record with all details
├─ Save tax calculations (CGST/SGST/IGST)
├─ Update EventReservation.booking_id
├─ Update EventReservation.status = "CONFIRMED"
├─ Increment coupon usage count (if used)
├─ Invalidate event cache
└─ Release lock
        ↓
Database transaction commits (all-or-nothing)
        ↓
Return to frontend:
├─ booking_id
├─ booking_id (short version for QR)
├─ status = "booked"
└─ grand_total


STEP 7: RECEIPT GENERATION & STORAGE
────────────────────────────────────
Backend (async goroutine):
├─ Call SendConfirmationEmail(booking_id, "events")
├─ Fetch booking + event details
├─ Generate PDF Receipt:
│  ├─ Company header (Velrona Technologies)
│  ├─ Transaction number & date
│  ├─ Event details
│  ├─ Customer info
│  ├─ Itemized breakdown
│  │  ├─ Ticket quantity
│  │  ├─ Price × Qty = Amount
│  │  ├─ Discount
│  │  ├─ CGST/SGST/IGST (by state)
│  │  ├─ Platform fee
│  │  └─ Grand total (in words + numbers)
│  ├─ Company signature & stamp
│  └─ Invoice number for accounting
├─ Generate QR code containing booking_id
├─ Send email with:
│  ├─ Booking confirmation text
│  ├─ PDF receipt attachment
│  ├─ QR code image
│  ├─ Event details
│  ├─ Cancellation policy
│  └─ Support contact
└─ Email sent successfully
        ↓
Frontend shows confirmation screen:
├─ "Booking Confirmed!"
├─ Booking ID
├─ Event details
├─ Download receipt button (if not emailed)
├─ Share booking button
└─ Continue shopping button


STEP 8: TICKET USAGE - SCANNING AT VENUE
──────────────────────────────────────────
Event day arrives
        ↓
User arrives at venue
        ↓
Scanner app opened by gate officer
        ↓
Gate officer logs in:
POST /backend/api/scanner/login
├─ email + OTP (for admin)
├─ OR phone + password (for verifier)
└─ Returns JWT token stored in cookie
        ↓
User shows QR code (from email or app)
        ↓
Gate officer scans QR using phone camera
        ↓
QR decoded → booking_id extracted
        ↓
Scanner app calls:
POST /backend/api/scanner/checkin/{booking_id}
        ↓
Backend PublicCheckIn():
├─ Authenticate scanner admin/verifier
├─ Fetch booking by booking_id
├─ Verify booking.event_id = active_event_id
├─ Verify booking.status in [confirmed, booked, completed]
├─ Prevent duplicate check-ins:
│  ├─ If already checked_in → BLOCK
│  ├─ If checked_out → BLOCK (no reuse)
│  ├─ If cancelled/refunded → BLOCK
│  └─ Else proceed
├─ Update booking.status = checked_in
├─ Record in GateControlLog:
│  ├─ booking_id
│  ├─ user_name & phone
│  ├─ verifier_name & gate
│  ├─ check_in_time
│  ├─ verification_detail
│  └─ event_id
├─ Invalidate gate cache
└─ Return success to scanner
        ↓
Scanner shows: "✅ ENTRY ALLOWED"
        ↓
User enters venue
        ↓
User leaves venue after event
        ↓
Gate officer scans again:
POST /backend/api/scanner/checkout/{booking_id}
        ↓
Backend verifies status = checked_in (not checked_out)
├─ Update booking.status = checked_out
├─ Record exit time in GateControlLog
└─ Return success
        ↓
Event complete! Booking marked as completed
```

---

## 🔐 CONCURRENCY CONTROL FLOW

```
Scenario: 1000 users booking same event simultaneously

TIMELINE:
─────────

T=0ms
User 1: SELECT pg_advisory_xact_lock(hashtext('event_booking:EVENT_001'))
       ├─ LOCK ACQUIRED ✓
       └─ Checking availability...

       User 2, 3, 4... waiting for lock
       └─ QUEUE forming...

T=50ms
User 1: Check availability
       ├─ Premium tickets: 100 available, User 1 books 10
       ├─ Standard tickets: 50 available, User 1 books 5
       ├─ Create Booking record
       ├─ Update EventReservation
       ├─ Commit transaction
       └─ LOCK RELEASED ✓

T=51ms
User 2: SELECT pg_advisory_xact_lock(hashtext('event_booking:EVENT_001'))
       ├─ LOCK ACQUIRED ✓
       ├─ Check availability: Premium 90 (100-10), Standard 45 (50-5)
       ├─ User 2 books 10 Premium, 5 Standard
       ├─ Create Booking, Commit
       └─ LOCK RELEASED ✓

T=52ms → Repeat for remaining 998 users

RESULT:
─────
✅ No overbooking (each transaction sees current state)
✅ Fair queuing (FIFO order)
✅ Atomic operations (all-or-nothing)
⚠️ Throughput limited by lock hold time (50-200ms)
```

---

## 💰 PAYMENT VERIFICATION FLOW

```
Frontend                Backend              Razorpay
────────                ───────              ────────

User enters
payment details
        │
        ├─ Open Razorpay
        │  Checkout Modal
        │
        └─→ [Razorpay Server]
            ├─ Card validation
            ├─ OTP/3D Secure
            └─ Payment processing
                    │
                    ├─→ If SUCCESS
                    │   ├─ Payment captured
                    │   ├─ Generate payment_id
                    │   ├─ Generate signature
                    │   └─ Return to frontend
                    │
                    └─→ If FAILED
                        └─ Return error

Frontend receives callback:
├─ razorpay_payment_id = "pay_2x0000000000z1"
├─ razorpay_order_id = "order_2x0000000000z1"
└─ razorpay_signature = "abc123def456..."
        │
        ├─→ POST /api/events/{id}/book
            ├─ payment_id
            ├─ order_id
            └─ signature
                    │
                    ├─→ Backend verifies:
                        ├─ Signature check:
                        │  └─ HMAC(order_id + payment_id) == signature ✓
                        │
                        ├─ Amount verification:
                        │  └─ Call Razorpay API
                        │     └─ Confirm amount matches expected ✓
                        │
                        └─ If all valid:
                           ├─ Create Booking
                           ├─ Mark payment verified
                           └─ Return success

Result:
✅ Server-side verification (payment cannot be spoofed)
✅ Amount validation (prevents under-payment hacks)
✅ Signature verification (ensures authenticity)
```

---

## 📊 DATABASE TRANSACTION FLOW

```
Transaction: CREATE EVENT BOOKING
────────────────────────────────

BEGIN TRANSACTION
        │
        ├─ ADVISORY LOCK acquired
        │  └─ Lock: event_booking:EVENT_001
        │
        ├─ SELECT EventReservation
        │  ├─ Check exists ✓
        │  ├─ Check not expired ✓
        │  └─ Lock for update
        │
        ├─ SELECT BookingTickets (for other bookings)
        │  └─ Calculate current booked count per category
        │
        ├─ VALIDATE CAPACITY
        │  ├─ Premium available: 100 - (already booked) ≥ requested
        │  ├─ Standard available: 50 - (already booked) ≥ requested
        │  └─ General available: 200 - (already booked) ≥ requested
        │
        ├─ INSERT INTO bookings
        │  └─ New booking record with status='booked'
        │
        ├─ INSERT INTO booking_tickets (x qty)
        │  └─ Each ticket category as separate row
        │
        ├─ UPDATE event_reservations
        │  └─ SET booking_id = new_booking_id
        │      SET status = 'CONFIRMED'
        │
        ├─ UPDATE coupons_usage (if coupon used)
        │  └─ Increment use count
        │
        └─ COMMIT
            ├─ ADVISORY LOCK released
            └─ Return booking_id to application

ATOMICITY:
If any step fails → ROLLBACK all changes
No partial bookings possible!
```

---

## 🏥 ERROR HANDLING FLOW

```
Booking Creation Errors:
───────────────────────

Payment Verification Failed
    ├─ Signature invalid → HTTP 400, "invalid signature"
    ├─ Amount mismatch → HTTP 400, "payment amount verification failed"
    └─ Razorpay API error → HTTP 400, "payment verification failed"
                │
                └─ Frontend shows: "Payment failed. Please try again."

Reservation Expired
    ├─ ExpiresAt < NOW → HTTP 400, "reservation expired"
    └─ User selects tickets again → Creates new reservation
                │
                └─ Frontend auto-retries reservation

Tickets Sold Out
    ├─ Category capacity exceeded → HTTP 400, "Only X tickets available"
    └─ Backend blocks booking
                │
                └─ Frontend shows: "Sold out. Choose different category."

Duplicate Booking (Idempotency)
    ├─ Check existing booking with same payment_id
    ├─ If found AND status='booked' → Return existing ✓
    └─ Frontend recognizes as successful (not error)

Database Connection Error
    ├─ DB not responding → HTTP 503, "database not connected"
    └─ Circuit breaker engages (future feature)

All errors logged with:
    ├─ Timestamp
    ├─ User ID
    ├─ Event ID
    ├─ Error type
    └─ Stack trace
```

---

## 📈 CAPACITY BOTTLENECK ANALYSIS

```
Flow: 4000 bookings/second request


CURRENT STATE:
──────────────
Max DB connections: 80
Max connection lifetime: 5 min
Transaction time: 50-200ms (due to advisory lock)


QUEUE FORMATION:
────────────────

Time 0ms:  4000 requests arrive
            ├─ Connections 1-80 assigned to first 80 requests
            └─ Requests 81-4000 wait in OS queue

Time 50ms: First batch completes
           ├─ 80 more requests get connections
           └─ Queue still has 3840 waiting

Time 100ms: Another 80 complete
            └─ This pattern continues...

RESULT: Queue grows unboundedly!
        Response times: 50ms → 500ms → 5s → timeout


CALCULATION:
────────────
Throughput = (Max Connections) / (Avg Transaction Time)
           = 80 / 0.1 sec
           = 800 bookings/second MAX

To support 4000 bookings/sec:
Needed connections = 4000 × 0.1 = 400+ concurrent

CURRENT GAP: 400 / 80 = 5x underprovisioned
```

