# Ticpin Mobile — Audit Findings (Mistakes Identified)

Read-only audit of the mobile app (`mob/`) compared against the web app (`ticpin/`)
and the backend (`postgresbackend/`).

**Scope:** event and play discovery, detail, booking, payment, and shared billing.
**Method:** screen-by-screen code trace, client helper → HTTP route → controller →
service → database column, plus comparison against the web implementation.
**Status legend:** `FIXED` = corrected in this pass · `OPEN` = still outstanding.

> No claim of 1,000-concurrent-user support is made anywhere in this document.
> Nothing here was measured under load; see §7.

---

## Summary

The backend is substantially stronger than the mobile client. Event and play
**pricing, capacity arbitration, and payment verification** are genuinely
server-authoritative. The mobile app, however, **faked the entire hold/lock
layer** — the countdown, the ticket reservation during review, and all play slot
locking. Discovery (artists) and content fallbacks (FAQ/terms/Q&A) were also
broken or fabricated.

| Severity | Count | Fixed | Open |
|---|---|---|---|
| P0 — wrong data shown / money or inventory at risk | 10 | 10 | 0 |
| P1 — wrong or misleading behaviour | 11 | 9 | 2 |
| P2 — correctness / hygiene | 10 | 1 | 9 |
| Backend defects found during verification | 17 | 0 | 17 |
| Residual mobile risks (known, not fixed) | 6 | 0 | 6 |

---

## ⚠️ NOT FIXED — four backend defects that cost money

These are **open**. Nothing in this pass addressed them. They need a separate
backend change with its own risk review, and until they are fixed the mobile app
cannot be considered safe for real payments at volume.

| # | Defect | Consequence | Status |
|---|---|---|---|
| **B-1** | A payment captured after the 5-minute `payment_expires_at` window can never be confirmed — every confirmation path requires a live reservation, the webhook returns 500, and the 30 s sweeper then deletes the row | **Money captured, no ticket.** Manual refund required. Razorpay retries into permanent 500s | **NOT FIXED** |
| **B-2** | Webhook idempotency is an in-process `map[string]time.Time` (`services/payment/idempotency.go:14-16`) — not cluster-wide, lost on restart, non-atomic check-then-act | A duplicate delivery routed to another replica re-enters the handler; the play path returns 500 to the loser | **NOT FIXED** |
| **B-3** | Every `CreatePlayBooking` request runs `DELETE FROM slot_locks WHERE created_at < now-15m` with no `booking_id` predicate, no index on `created_at`, and no limit (`controller/booking/play.go:352-354`) | Destroys the lock trail for **already-converted** bookings; full-table scan + mass delete on every request | **NOT FIXED** |
| **B-5** | The unique index `idx_slot_lock` exists in the DB dump but **nothing in the repository creates it** — `pkg/app/app.go` never AutoMigrates `models.SlotLock` | A fresh environment silently loses the last-resort duplicate-lock guard | **NOT FIXED** |

See §3 for the full evidence and the remaining 13 backend defects.

---

## P0 — Incorrect data shown to users, or money/inventory at risk

### P0-1 — The event "Ask AI" was entirely fabricated — `FIXED`
`mob/src/app/events/[name]/index.tsx:181-229`

A keyword matcher with **zero network calls** that asserted policy existing in no
database:

- `:203` — *"Outside food and beverages are not permitted. Food stalls and a bar are available inside the venue."*
- `:211` — *"Tickets are non-refundable unless the event is cancelled or rescheduled by the organizer."*
- `:206-208` — invented *"Parking is limited… We recommend a cab or metro"* whenever `facilities` merely omitted parking.

This directly contradicted `mob/AGENTS.md`: *"do not reintroduce local auto-replies."*
Real chat endpoints (`/api/chat/sessions`, wired at `endpoints.ts:385-445`) existed
and were unused by this widget.

### P0-2 — Ticket cards fabricated amenities — `FIXED`
`mob/src/app/events/[name]/book/tickets/[category].tsx:17-21`

`BULLETS` rendered *"Access to food stalls, bars and washrooms"* and *"Wheelchair
accessibility options may vary"* on **every category of every event**, regardless
of `guide.facilities`.

### P0-3 — The countdown was not a hold, it was a `setInterval` — `FIXED`
`mob/src/components/booking/BookingCountdown.tsx:14`

```ts
const expiresAtRef = useRef<number>(Date.now() + initialMinutes * 60 * 1000);
```

Initialized on **mount**. No `expires_at` was passed in — and none could be,
because no reservation existed at that point. This is exactly the reported bug:
back → re-enter review → **restarts at 10:00**. App-background/resume was handled
correctly *within a mount* (`AppState` listener, `:31-35`), but any remount reset.

### P0-4 — Event tickets were never held during review — `FIXED`
`mob/src/app/events/[name]/book/review.tsx:290`

`reserveTickets` was called **inside** the checkout handler, after the user pressed
Pay. Between "choose 4 tickets" and "press Pay", anyone could take them.

### P0-5 — Play slots were never locked by mobile — `FIXED`
`mob/src/lib/api/endpoints.ts` (no helpers) / `mob/src/app/play/[name]/book.tsx`

Zero grep hits for `/api/booking/lock|unlock|lock/status` anywhere in `mob/src`.
Two users could both select 7–8 PM, both enter Razorpay, and the loser discovered
it **after paying** (409 from `CreatePlayTx`). The backend lock stack — Redis
`SET NX PX 10m`, `pg_advisory_xact_lock`, `idx_slot_lock`, 2-lock-per-user cap —
was fully built and used by the web. Mobile simply never called it.

### P0-6 — Mobile play slot grid was hardcoded — `FIXED`
`mob/src/app/play/[name]/book.tsx:17-18,81-93`

`SLOT_START = 6`, `SLOT_END = 22`, 1-hour steps. Ignored `pricing_format`,
`pricing_plans`, `custom_availabilities`, `play.time`, and time-of-day. The
backend rejects out-of-hours slots (`services/booking/play.go:96-98`), so users
could select slots that could never succeed. Odd half-hour openings were
unreachable.

### P0-7 — Web play booking could not convert its own locks — `FIXED`
`ticpin/src/lib/api/booking.ts:67-92` / `postgresbackend/controller/booking/play.go:146-148`

`CreatePlayPayload` had **no `lock_key` field**, and the review page never sent
it. The backend only set `req.LockKey` when non-empty, so `CreatePlayTx` built the
occupancy grid **without excluding the user's own locks**
(`services/booking/play.go:266-268,539`) → its own lock rows read as occupied →
*"court already booked"*. `unlockAll` existed but was **never called** anywhere
in `ticpin/src`.

### P0-8 — Artist page silently truncated at 500 events — `FIXED`
`mob/src/app/artists/[name].tsx:21-34` / `endpoints.ts:77-87`

`fetchAllEvents({limit:100})` looped `maxPages=5` → **hard cap 500 events**, then
filtered by artist name **client-side**. Artists whose events fell past the 500th
row rendered "No events found". The backend already had a server-side artist
filter (`artists.name ILIKE`, `services/event/event.go:578-580`) but exposed it
**only on the web route** `GET /api/events?artist=`.

### P0-9 — FAQ and terms rendered blank panels — `FIXED`
`mob/src/app/events/[name]/index.tsx:654-675`

`{event.faqs.map(...)}` and `{event.terms}` had no fallback. The web already had
approved strings (`ticpin/.../EventDetailClient.tsx:736-767,795`).

### P0-10 — Event failure path did not release tickets, but said it did — `FIXED`
`mob/src/app/events/[name]/book/review.tsx:360-376` / `postgresbackend/controller/booking/reservation.go:365-370`

Staging the pending booking set `booking_id` on the reservation
(`controller/booking/event.go:660-667`). `UnlockReservation` filters
`booking_id IS NULL OR booking_id = ''` and treats not-found as success → **silent
no-op**. Tickets stayed held until `payment_expires_at` (≤5 min) while the toast
said *"Your tickets were released."* The correct endpoint — `fail-payment` →
`FailPaymentProcess` — existed and was never called.

---

## P1 — Wrong or misleading behaviour

### P1-11 — `EventGuide` zero-value leak — `FIXED`
`postgresbackend/models/event.go:38-47`

Go non-pointer `int`/`bool` fields mean `min_age:0`, `ticket_required_above_age:0`,
`is_kid_friendly:false`, `gates_open_before_value:0` are **always present**. Every
`!== undefined` guard on mobile was dead code: "Entry allowed for all ages",
"Ticket required for all", "Pets not allowed" rendered on **every** event, and
`gates_open_before_value ?? 60` never fell back to 60.

### P1-12 — Seat-map availability double-subtracted — `FIXED`
`mob/src/app/events/[name]/book/tickets/[category].tsx:96-97`

`UpdateLayoutAvailability` already writes **net** remaining into
`layout_json.elements[].available` (`services/event/event.go:414-419`); mobile
subtracted `booked` again → false sold-outs. The web used capacity-first
(`ticpin/.../tickets/[category]/page.tsx:522-524`).

### P1-13 — `venue_type` filter was dead — `FIXED (option removed)`
`mob/src/components/modals/FilterSheet.tsx:33` / `events/index.tsx:142-144`

`GetAllForMobile` never preloads `Guide`, so `event.guide` was always empty and
**every** venue type returned "No events found".

### P1-14 — Search only covered loaded data — `PARTIALLY FIXED`
`mob/src/components/ui/SearchBar.tsx:61-96` / `events/index.tsx:129-137`

Home search filtered only the ≤10 events + ≤10 plays from `/api/mobile/home`.
Events-page search filtered only loaded pages. No search endpoint exists.
*Now:* labels and empty states are honest, and client-side filters page until
exhausted (bounded) with a visible notice. The underlying limitation remains.

### P1-15 — "Use Current Location" was fake — `FIXED`
`mob/src/components/modals/LocationSheet.tsx:46-52`

Waited 900 ms then hardcoded `pick('Bengaluru')`. No geolocation API call.

### P1-16 — No availability refresh on mobile tickets — `PARTIALLY FIXED`
`mob/src/app/events/[name]/book/tickets/[category].tsx:61-66`

Single fetch on mount; the web polls every 4 s. *Now:* silently refreshes on
screen focus. There is still no 4-second polling.

### P1-17 — Pending-payment recovery ran only at cold start — `PARTIALLY FIXED`
`mob/src/store/AppContext.tsx:254`

The `[]` effect meant reconciliation only happened on a cold app start, not on
warm foreground resume. *Now:* event reservation state re-syncs on foreground;
pending **payment** reconciliation is still cold-start only.

### P1-18 — Auto-applied offer was invisible — `OPEN`
`mob/src/app/events/[name]/book/review.tsx` / `models.ts:443-445`

`quote.automatic_offer` is parsed but never rendered. The backend may auto-apply
the best offer; the discount shows in totals while the UI says "View all event
offers" as if none applied.

### P1-19 — Play duration stepper was unbounded — `FIXED`
`mob/src/app/play/[name]/book.tsx:279`

No client cap; the backend caps at 16 half-hour units (`play.go:501-504`) → 400.

### P1-20 — Fake venue phone number — `FIXED`
`mob/src/app/play/[name]/index.tsx:112-123`

Toast displayed `"Venue reception: 044-23456789"`. It probed `venue.phone` /
`venue.contactPhone`, neither of which are columns, so the fake number was
**always** shown.

### P1-21 — Stale lock cleanup was lazy — `FIXED`
`postgresbackend/controller/booking/play.go:335-336`

Swept only inside `CreatePlayBooking`. No dedicated janitor.

---

## P2 — Correctness / hygiene

| # | Finding | Status |
|---|---|---|
| P2-22 | `organizer_id` and other private event fields leaked in mobile list payloads; the web redacts via `redactPrivateEventFields` / `compactPublicEventListFields` (`controller/event/event.go:29-32,90-106`) | `OPEN` |
| P2-23 | `savedEventTickets` keyed by **array index**, in-memory `useState` only — order changes or app restart corrupt/lose the cart (`AppContext.tsx:113-120`) | `OPEN` |
| P2-24 | `reserveTickets` returns `expiresAt` and `startPayment` returns `paymentExpiresAt`; both were fetched then discarded | `FIXED` |
| P2-25 | Share URL hardcoded `https://ticpin.in/events/{slug}`; ignores `short_url`/`short_code` | `OPEN` |
| P2-26 | `GET /api/play/:id/booked-slots` is unauthenticated, so `excludeLockKey` is always empty and the response includes the caller's own holds | `OPEN` (mitigated client-side) |
| P2-27 | Dead `dinings` payload from `/api/mobile/home`; a dining failure 500s the whole home call | `OPEN` |
| P2-28 | `is_canceled` never checked client-side on event detail | `OPEN` |
| P2-29 | **Play list cards still render `venue.rating`** — `mob/src/components/cards/VenueCards.tsx:51,56,115` (including a `rating >= 4.5` "hot" badge). `models.Play` has no rating column, so this is permanently `0`/hidden dead code — the last surviving instance of the phantom-column bug that was removed from the play detail screen | `OPEN` |
| P2-30 | `mob/src/app/events/index.tsx:317` still labels a strip **"Artists in your Ticpin"** although it is derived from the currently *loaded* events — the same class of problem as the home artist strip, left untouched because that fix named the home screen only | `OPEN` |
| P2-31 | `mob/src/data/misc.ts:35` `PASS_BENEFITS` is unused dead data | `OPEN` |

---

## 3. Backend defects discovered during verification

Found by the concurrency deep-dive. **All remain open** — they are outside the
scope of the mobile fix and need a separate backend change.

### B-1 — `HIGH` — **NOT FIXED** — A paid booking can never be confirmed after the payment window
`controller/booking/reservation.go:450`, `controller/booking/event.go:321-326`,
`controller/payment/razorpay_webhook.go:206-211`, `services/payment/reconciliation.go:178-183`

Every confirmation path requires a **live** reservation. Once `payment_expires_at`
passes, the webhook returns 500, the reconciler fails silently, and the 30 s
sweeper then deletes the row. Result: money captured, no ticket, manual refund.

### B-2 — `HIGH` — **NOT FIXED** — Webhook idempotency is per-process and in-memory
`services/payment/idempotency.go:14-16`

`map[string]time.Time` — not cluster-wide, lost on restart, and a non-atomic
check-then-act. The DB guards prevent double *confirmation*, but the play path
returns 500 to the loser, so Razorpay retries into a 500 loop.

### B-3 — `HIGH` — **NOT FIXED** — Linked locks are deleted on every booking request
`controller/booking/play.go:352-354` (duplicated at `controller/booking/dining.go:182`)

```go
config.DB.Where("created_at < ?", fifteenMinutesAgo).Delete(&models.SlotLock{})
```

No `booking_id` predicate → destroys the lock trail for **already-converted**
bookings. Runs inline on every request, unbounded, and `created_at` has no index.

### B-4 — `HIGH` Orphaned `PENDING` reservation blocks the user's own retry
`controller/booking/reservation.go:498-512`, `:184-190`

`FailPaymentProcess` reverts `PENDING_PAYMENT → PENDING` but leaves `booking_id`
set. Afterwards `GetActiveReservation` reports "no hold" (it filters
`booking_id IS NULL`) while `CreateReservation`'s capacity query does **not**
filter it — so the user's own orphan consumes capacity and an immediate retry
fails with *"locked/booked by others"* for up to the remaining window.

### B-5 — `MEDIUM` — **NOT FIXED** — `idx_slot_lock` is not created by the repository
`models/lock.go:13-16`

The unique index exists in `db_dumps/full_db_backup_20260724_225715.sql:13110`
but nothing in the repo creates it. `pkg/app/app.go` never AutoMigrates
`models.SlotLock`; only the manual `scratch/run_migrations.go:127` does. A fresh
environment silently loses the last-resort duplicate guard.

### B-6 — `MEDIUM` Play/dining have no background reconciliation
`services/payment/reconciliation.go:28-97`

`ReconcilePendingBookings` covers only event bookings and manual bookings. A
dropped webhook for a play booking is recovered only while the client is polling.

### B-7 — `MEDIUM` The advisory lock key is not canonicalised
`services/booking/lock.go:72` vs `services/booking/play.go:464`

`CreateSlotLock` hashes the **raw client slot string**; `CreatePlayTx` hashes the
**canonical** `formatTimeMins` label. `"6:00 PM - 6:30 PM"` and
`"06:00 PM - 06:30 PM"` resolve to the same grid index but **different** advisory
locks. Both shipped clients zero-pad, so it is reachable only via direct API use.

### B-8 — `MEDIUM` Lock→booking conversion predicate over-claims
`services/booking/play.go:588-598`

Omits `expires_at > now` **and** `booking_id IS NULL`. `RowsAffected == 0` means
"no row matched", not "the hold expired" — yet the error says *"slot locks
expired, please retry booking"*. Expiry is checked one statement earlier in a
different transaction (TOCTOU).

### B-9 — `MEDIUM` `slotLabelStartMin` accepts malformed labels
`services/booking/play.go:172-182`

Parses only the left half. `"06:00 PM - garbage"` is accepted as 18:00 and then
used verbatim as the advisory-lock key and DB `slot` value.

### B-10 — `LOW` A non-canonical date silently skips custom availability
`services/booking/play.go:95`

`time.Parse("2006-01-02", date)` fails on a full ISO timestamp, so the entire
custom block is skipped and the venue falls back to 06:00–22:00 — while the
past-date guard at `:491-494` still passes.

### B-11 — `LOW` The unique index omits `type` and `reference_id`
`models/lock.go:13-16` — harmless while only `play` rows are persisted; event and
dining locks would collide across events on the same date+slot.

### B-12 — `LOW` `HasConvertiblePlayLocks` checks the DB before its empty-input short-circuit
`services/booking/lock.go:198-204` — an obviously-empty request reports
`"database unavailable"`.

### B-13 — `LOW` Missing nil-DB guards
`controller/booking/reservation.go:96,360,453,507,572` — `CreateReservation`,
`UnlockReservation`, `StartPaymentProcess`, `FailPaymentProcess`,
`VerifyReservation` call `config.DB.…` with no guard, unlike
`CreateEventBooking`/`CreatePlayBooking`. A nil DB panics instead of 503.

### B-14 — `LOW` Per-user lock ZSET TTL is 1 minute longer than the locks it tracks
`cache/redislock.go:72` — `SlotLockTTL + time.Minute` (11 min) vs 10 min keys, so
dead members inflate `ZCard` and can trigger premature eviction of a live hold.

### B-15 — `LOW` `fetchActiveReservation` reads `id` nested but `status` top-level
`mob/src/lib/api/endpoints.ts:649` vs `:655` — harmless today (the backend always
answers flat) but a nested-only payload silently loses `status`.

### B-16 — `INFO` Every background worker runs on every replica
`main.go:90` (30 s reservation sweeper), `main.go:122-128` (10 s payment
reconciler), `main.go:141` (5 min slot-lock janitor). Each replica runs its own
copy → N× provider API calls and N× `InvalidateEntityType("event")` cache
flushes. Not a correctness bug, but it multiplies load and log noise linearly
with replica count.

### B-17 — `MEDIUM` Every `CreatePlayTx` failure is flattened to one opaque 400
`controller/booking/play.go:567-578`

```go
return c.Status(400).JSON(fiber.Map{"error": "Invalid request payload"})
```

This swallows *all* distinguishable causes — `"slot locks expired, please retry
booking"`, `"court %q is already booked during %s"`, out-of-hours slots — into a
single message the client cannot act on. It is why a stale hold and a real
conflict look identical to the app, and why the app cannot auto-recover by
re-selecting a slot instead of showing a dead-end error.

---

## 4. Client/backend contract mismatches found

1. **`mob/src/lib/pricing.ts:54-71`** accepts `HH:MM:SS`; both Go parsers reject it
   (`services/booking/play.go:21-35`, `controller/booking/play.go:24-44`). If the
   DB serialises `06:00:00`, the client honours schedules the backend ignores.
2. **`mob/src/lib/pricing.ts:30-35`** enforces "never leave a sub-₹1 payable",
   which `controller/booking/play.go:440-448` does **not**. In the narrow case
   where a discount lands within ₹1 of the subtotal, the client computes a
   `grandTotal` the backend does not reproduce → payment verification fails.
3. **`models.Play` has no `rating`, `dimension`, `opening_time`, `closing_time`
   columns**, yet `mob/src/lib/api/models.ts:115-122,364-371` declares and
   populates all four — permanently `0`/`undefined`.
4. **`GET /api/booking/lock/status` requires `lock_key`** in the body
   (`controller/booking/lock.go:111-121`) even though the owner is derived from
   auth. The client sends a placeholder to pass validation.
5. **`GET /api/bookings/events/active-reservation` returns `200 {"active":false}`**,
   not 404 — the audit assumed otherwise.
6. **`models/play.go:40,58-59,67-69` declare `StartTime` / `EndTime` /
   `OpeningTime` / `ClosingTime` as `string` on `gorm:"type:time"` columns**, but
   the shipped schema is `timestamp with time zone`
   (`db_dumps/full_db_backup_20260724_225715.sql:5554-5564`). Whatever the driver
   emits — `06:00:00` or a full timestamp — **neither** `parseTimeMins`
   (`services/booking/play.go:21-35`) nor the controller's parser
   (`controller/booking/play.go:24-44`) accepts it. Pricing plans and custom
   availabilities may therefore be silently ignored **server-side** while the
   client honours them. This is the root cause behind item 1 and it is
   **unconfirmed** — see the evidence gap below.
7. **`mob/src/lib/api/models.ts:115-122,364-371` declares `rating`, `dimension`,
   `opening_time`, `closing_time` on `PlayModel` and populates them**, which is
   what invites the dead UI in P2-29. They should be deleted from the model.
8. **`GET /api/play/:id/booked-slots` has no auth middleware**
   (`routes/booking/booking.go:35`), so `GetPlaySlotAvailability` can never
   populate `lockKey` and `GetPlayBookedSlots` never excludes the caller's own
   holds. Adding `OptionalUserAuth` would let the client drop its own-lock
   workaround.

### Evidence gap
`db_dumps` has `play_pricing_plans` and `play_custom_availabilities` **empty**
(`play_pricing_plans.json` = `[]`) and no database was reachable, so the
`HH:MM:SS` / timestamp divergence (items 1 and 6) cannot be promoted from
"possible" to "confirmed". Confirm the wire format with
`SELECT start_time FROM play_pricing_plans LIMIT 1` in staging before changing
either parser.

---

## 5. What the code proves vs. what it does not

**Proven by static reading + unit tests:**
- Slot-lock and booking serialize on the same advisory-lock namespace for
  canonical labels, acquired in sorted order (no deadlock).
- The authoritative availability decision is **inside** the booking transaction
  (`buildOccupiedGrid*`), not in Redis — so a lost Redis lock cannot cause a
  double booking.
- Event capacity is recomputed under a per-event advisory lock in
  `CreateReservation`, `CreateEventBooking`, the webhook, and the reconciler.
- Every confirmation path is guarded by a `status = 'pending'` conditional update
  plus `SELECT … FOR UPDATE`.
- Release is fail-open; re-acquire refreshes the TTL — so **a release is never
  evidence that state changed**.

**Not proven:**
- Anything about behaviour under contention. No test executes two transactions.
- Anything about 1,000 concurrent users. No load, soak, or chaos test exists.
- That `idx_slot_lock` exists in any given environment (B-5).
- Webhook idempotency across replicas (B-2).
- The Redis path at all — `AcquireSlotLock`, ZSET eviction, TTL renewal, and the
  `maxLocks` cap are untested.

---

## 6. Residual mobile risks (known, deliberately not fixed)

These were found during verification and left alone because fixing them needs a
navigation/handoff redesign rather than a local edit.

### R-1 — Back-navigation race between review and the slot screen
`mob/src/app/play/[name]/review.tsx:220-226` vs `mob/src/app/play/[name]/book.tsx:240-297`

`handleBack` fires `unlockAllSlots('play')` **fire-and-forget**, then calls
`router.back()`. The slot screen's focus handler immediately issues
`fetchActiveLocks('play')`, which can beat the in-flight unlock and re-adopt holds
that are being deleted. Symptom: courts shown as held with no server lock behind
them, then a 400 on Proceed.

Awaiting the unlock would block the back button for up to `DEFAULT_TIMEOUT = 45s`
(`client.ts:92`) when offline, so it was left as-is. The correct fix is a
navigation/handoff state, not a longer await.

### R-2 — `syncLocks` drops non-adoptable locks without releasing them
`mob/src/app/play/[name]/book.tsx:274-283`

If the held block no longer fits (e.g. the duration changed), the lock is removed
from local state but not released on the server. It survives until the unmount
sweep or the 10-minute TTL. Releasing inside `syncLocks` was rejected as too risky
against stale renders.

### R-3 — Ticket counts are not clamped down after an availability refresh
`mob/src/app/events/[name]/book/tickets/[category].tsx:126-133`

`add` only refuses *further* increments; a selection larger than the refreshed
remaining stock survives a return from a rejected hold.

### R-4 — The event "Gates open" row still assumes a 60-minute lead time
`mob/src/app/events/[name]/index.tsx:133-137,389,650-654`

The `0`-means-unset fix was applied, and the 60-minute default is treated as an
approved static fallback — but the `gates_open_before` **boolean** is still
ignored, so "Gates open" renders even when the organiser never published gate
info. Applying the same gating used by the guide answers would hide the row.

### R-5 — Facilities answers restate rather than refuse
`mob/src/app/events/[name]/index.tsx:255-267`

No policy is asserted, but a question like "is outside food allowed?" is answered
with the facilities list when facilities exist. Judged acceptable as a
restatement; flagged in case a stricter reading is wanted.

### R-6 — Device clock is trusted
`mob/src/components/booking/BookingCountdown.tsx:24-28`

The API carries no server "now", so a badly wrong device clock will disagree with
`expires_at`. The backend stays authoritative on every call, so this is a display
issue only.

---

## 7. Open questions for product/backend

1. Should mobile reserve at **ticket selection** (like web) so the timer has a
   real server expiry from the first tap?
2. Should the "Event Guide" widget be deleted entirely, or rewired to
   `/api/chat/sessions`?
3. Should `/api/mobile/artists` exist, or is `artist=` on the events list enough?
4. Is mobile's layout-availability rule (net `available`, no subtraction) correct
   for every seat-map shape?
5. Should `EventGuide` numeric/bool fields become pointers / `omitempty`?
6. Should the inline 15-minute `slot_locks` sweep (B-3) be removed now that a
   janitor exists?

---

## 8. Required before any 1,000-user claim

Run against **≥2 backend replicas** with real PostgreSQL, Redis, and a Razorpay
test-mode key:

- **S1 hot-slot contention** — 1,000 VUs, one `(venue, date, slot, court)`.
  Expect exactly **1** successful booking.
- **S2 event capacity contention** — one capacity-100 category, 1,000 VUs.
  Expect exactly **100** confirmed, 0 oversold.
- **S3 lock churn** — lock/unlock loop on distinct slots; watch the `maxLocks`
  eviction rate.
- **S4 duplicate webhook storm** — replay one signed `order.paid` 100× split
  across replicas.
- **S5 sweeper storm** — keep the inline 15-minute delete hot (B-3).
- **S6 Redis kill** — `SIGSTOP` Redis for 60 s; assert lock acquisition returns
  **500** (fail closed) and no booking succeeds without a lock.

Record per scenario, per replica: p50/p95/p99 per endpoint; **duplicate bookings
(must be exactly 0)**; oversold categories; conflict rate; 5xx rate; Redis
ops/s and `evicted_keys`; `pg_locks` waits by advisory key; and pending rows
older than 15 min (any non-zero is a revenue bug).

**Gate:** p99 < 2 s on lock and booking, 5xx < 0.1 %, zero duplicates, zero
oversold, zero stale pending rows, advisory-lock wait p95 < 500 ms.

Note: `config/database.go:63-64` sets `MaxOpenConns(80)` **per replica**, and each
booking transaction holds a connection for its whole duration including
advisory-lock waits — that is a hard ceiling of ~80 concurrent booking
transactions per replica. Also `config/database.go:23` sets
`PreferSimpleProtocol: true`, so **every query is parsed and planned per
execution** — measure that cost under the contention scenarios rather than
assuming a prepared-statement baseline. And remember every background worker runs
on every replica (B-16), so the sweeper/reconciler/janitor load multiplies with
replica count.
