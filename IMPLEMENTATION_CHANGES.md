# Ticpin Mobile — Corrections Made

Every change applied in this pass, by file, with what was done and why.
Companion document: [`AUDIT_FINDINGS.md`](./AUDIT_FINDINGS.md).

**Repos touched:** `mob/` (Expo/React Native), `postgresbackend/` (Go/Fiber), `ticpin/` (Next.js web).
**Not touched:** `ticpin-admin/`, `organizer-*`, `Scanner/`.

---

## 1. Verification results

| Command | Result |
|---|---|
| `cd mob && npx tsc --noEmit` | **exit 0**, no output |
| `cd mob && npx expo lint` | **0 errors**, 5 warnings (all pre-existing) |
| `cd mob && npx jest --silent` | **15 suites / 160 tests passed** (baseline 12 / 97) |
| `cd postgresbackend && go vet ./services/booking/... ./controller/booking/...` | **exit 0** |
| `cd postgresbackend && go test ./services/booking/... ./services/event/...` | **ok** |

Remaining lint warnings are in files this pass did not cause:
`mob/src/app/chat-support.tsx` (4 × unused eslint-disable directive) and
`mob/src/components/cards/VenueCards.tsx` (unused `shadow` import).

**Environment gaps:** no PostgreSQL, Redis, Razorpay credentials, or device were
available. Nothing below was exercised end-to-end or under load.

---

## 2. Files changed

### Mobile — API layer

#### `mob/src/lib/api/endpoints.ts`
- `fetchEvents` / `fetchAllEvents` gained an optional `artist?: string`, sent as
  `?artist=` (server-side `artists.name ILIKE`).
- **New** `fetchActiveReservation({ eventId, userId, reservationId? })` →
  `GET /api/bookings/events/active-reservation`. Returns `null` for the backend's
  `200 {"active": false}`, for 404, and for an empty body.
- **New** slot-lock helpers: `lockSlot`, `unlockSlot`, `unlockAllSlots`,
  `fetchActiveLocks`, plus the `SlotLock` / `SlotLockInput` / `SlotLockType`
  types. These wrap `POST /api/booking/lock`, `/unlock`, `/unlock-all` and
  `GET /api/booking/lock/status` — endpoints mobile had **never called**.
- `createPlayBooking` gained `lockKey?: string` and now sends `lock_key`, which
  is what lets the backend convert lock rows into a confirmed booking atomically.
- Re-exports `isSlotConflict` for screens.

#### `mob/src/lib/api/client.ts`
- Added `isSlotConflict(error)` — `err instanceof ApiError && err.status === 409`.
  No change to `request()` or existing error behaviour for other callers.

#### `mob/src/lib/api/models.ts`
- `EventArtist` gained optional `id`; the normalizer maps it (note: the backend
  serialises `Artist.ID` as `json:"-"`, so this is forward-compat only — key
  artists by `name`).
- Added `hasGuideValue(n)` because Go non-pointer ints/bools arrive as `0`/`false`
  when unpublished.

#### `mob/src/lib/playSlots.ts` — **NEW FILE**
Pure mirror of the backend's slot maths, so the client and server cannot drift:
- `venueHoursForDate(play, date)` — replicates `services/booking/play.go:93-130`
  exactly: custom window (day match **or** date match, `opening_period` /
  `closing_period` appended only when non-empty, `close > open` guard) → fixed
  plan `[0]` → `venueHours` → 06:00–22:00 fallback.
- `generateSlotLabels(open, close)` — 30-minute grid, mirrors `generateSlots`.
- `slotIndexFor(open, startMin)` — mirrors `slotIndex`, `-1` when off-grid.
- `formatSlotTime` — zero-padded `HH:MM AM`, matching Go's `formatTimeMins`.
- Reuses `parseScheduleMinutes` from `pricing.ts` rather than duplicating a parser.

### Mobile — state and shared components

#### `mob/src/components/booking/BookingCountdown.tsx` — rewritten
```tsx
interface Props {
  expiresAt?: string;      // backend ISO timestamp — the ONLY timer source
  initialMinutes?: number; // legacy fallback, used only when expiresAt is absent
  onExpire?: () => void;
  style?: never;
}
```
- Recomputes from the wall clock every tick; **never** resets on re-render or
  remount. This is the fix for "back → review restarts at 10:00".
- Kept the `AppState` `'active'` listener so background/resume is correct.
- `onExpire` fires exactly once and re-arms only when the deadline value changes.
- Markup, copy, colours, and the under-60-seconds red rule are unchanged.
- Documented assumption: the API carries no server "now", so the device clock is
  trusted against `expires_at`.

#### `mob/src/lib/storage.ts`
- Added a persisted event-hold record: `saveEventReservation`,
  `loadEventReservation`, `loadEventReservationMap`, `clearEventReservations`,
  with pruning of expired entries. Same try/catch-ignore style as
  `savePreferences` / `markPaymentPending`.

#### `mob/src/store/AppContext.tsx`
- `clearSession()` now also clears persisted event holds, so a remembered hold
  cannot bleed between accounts.
- **Bug fixed:** `Preferences.email` was loaded then discarded during hydration,
  so `rememberEmail()` was effectively write-only and the saved billing email
  never prefilled after an app restart.

### Mobile — Home

#### `mob/src/app/index.tsx`
- Artist strip: removed the `slice(0,8)` cap (the strip is a horizontal
  `ScrollView`) and relabelled **"Artists at these events"** — it is derived from
  the ≤10 events `/api/mobile/home` returns, and now says so instead of implying
  a full catalogue.

#### `mob/src/components/ui/SearchBar.tsx`
- Placeholders no longer claim to search "artists"/"play" when the matcher never
  covered them; scope label added.
- Zero matches now render **"No matches"** plus a scope line instead of an empty
  dropdown, and a footer reports "Showing N of M matches in the … on this screen".

#### `mob/src/components/modals/LocationSheet.tsx`
- Removed the fake 900 ms `setTimeout` that hardcoded `pick('Bengaluru')` and the
  `detecting` state. The row is now a non-interactive, visibly disabled
  "Coming soon" affordance. No city is ever auto-picked.

#### `mob/src/components/modals/FilterSheet.tsx`
- Removed the dead `venue_type` filter option (the backend never preloads `Guide`
  on the mobile list, so every venue type returned "No events found").

### Mobile — Events listing

#### `mob/src/app/events/index.tsx`
- Removed the dead `venue_type` predicate.
- Client-side search/category/sort now page until exhausted (bounded at 100 × 20)
  with a "Loading all results…" state, and a visible notice when the cap is hit —
  no more silent partial results.
- Added blocking error + retry when the first page fails, an inline error banner
  when a refresh/load-more fails with rows already on screen, and search-aware
  empty copy.
- "Load more" is hidden during a sweep.

### Mobile — Artist page

#### `mob/src/app/artists/[name].tsx`
- Replaced the **500-event client-side scan** with a paginated server query:
  `fetchEvents({ artist, limit: 20, after: cursor })`.
- Real "Load more" pagination; no cap.
- Separate `loading` / `error` / `moreError` / `empty` states. The empty state is
  reachable **only** when the request succeeded with zero rows — a network
  failure can never render "No events found".
- Count is honest: `"N+ events"` until the cursor is exhausted (the endpoint
  returns no total).

### Mobile — Event detail

#### `mob/src/app/events/[name]/index.tsx`
- **Deleted every fabricated "Ask AI" answer** (refund policy, outside-food ban,
  bar/food-stall claim, parking recommendation). Renamed the sheet to
  **"Event Guide"** and the trigger to "Event guide".
- Answers are now gated on published fields only. Unanswerable questions return
  exactly: *"I don't have that information for this event. Please contact the
  organiser or our support team."* plus a "Contact support →" link to
  `/chat-support`.
- Suggested questions are conditional on the same fields, so none can hit an
  unanswerable path.
- **FAQ fallback:** `No FAQs available for this event.`
- **Terms fallback:** `event.terms || event.event_instructions || 'Standard terms and conditions apply. Please check with the venue for specific rules.'`
- **Added the Artists section** (was normalized but never rendered) — horizontal
  strip, circular avatar with an initial-letter fallback, nothing rendered when
  the list is empty.
- `EventGuide` zero-values treated as unpublished: `min_age`,
  `ticket_required_above_age`, and `gates_open_before_value` render only when
  `> 0`. Removed the always-on "Entry allowed for all ages", "Ticket required for
  all", and "Pets not allowed" rows.
- Fixed the "Gates open" computation: `gates_open_before_value ?? 60` never fell
  back because Go always sends `0`, so the header/timeline silently used the
  event start time as the gate time. The 60-minute default now applies only when
  the value is genuinely unset.
- Removed the unused `LinearGradient` import.

### Mobile — Event tickets

#### `mob/src/app/events/[name]/book/tickets/[category].tsx`
- Deleted the fabricated bullets ("food stalls, bars and washrooms",
  "wheelchair accessibility"). Amenities now derive from `guide.facilities` and
  render only when non-empty.
- **Fixed seat-map availability double-subtraction.** Layout categories use the
  net `available` the backend already writes; only `ticket_categories` (gross
  capacity) subtract `booked`. Matches the web's capacity-first rule.
- Availability silently refreshes when the screen regains focus.
- **Bug fixed:** `load` depended on `savedEventTickets`, which every Add/Remove
  tap wrote → new callback identity → refetch + full-screen spinner on **every
  tap**. Now reads the persisted counts through a ref.

### Mobile — Event review and payment

#### `mob/src/app/events/[name]/book/review.tsx`
- **Adopts an existing hold** on mount via `fetchActiveReservation`; only calls
  `reserveTickets` when there is none. Stores `reservation_id` + server
  `expires_at`, persisted to storage.
- Re-syncs on app foreground without ever reserving behind the user's back.
- Cart changes re-reserve with `previous_reservation_id`; checkout reuses a live
  hold after `verifyReservation` instead of creating a duplicate.
- `<BookingCountdown expiresAt={...} />` — `initialMinutes={10}` removed. The
  timer bar is hidden entirely until a server deadline exists.
- Expiry **and server rejection** both clear local state, refresh the quote,
  release, and return the user to ticket selection with a message. Extracted as
  `abandonSelection(message)` and reused by `handleHoldExpired`, the reserve
  catch, and the checkout catch.
- Added `isServerRejection(err)` — 4xx triggers the abandon path, but **401/403
  are excluded** so the auth flow keeps ownership and network/timeout errors
  still surface inline for retry.
- **Failure path corrected:** `failPayment` when a pending booking was staged
  (`unlockReservation` is a silent no-op at that point, because staging sets
  `booking_id`); `unlockReservation` only when nothing was staged.
- Removed the "Your tickets were released" claim — the release helpers swallow
  errors, so success is unknowable. Copy is now neutral.
- Quote, `prefer_tickets: true`, create-order (rupees, `type:'event'`, full
  `notes`), pending booking, Razorpay, and `status:'booked'` verification are
  unchanged and still in the documented order.
- Added a `holdSeqRef` generation guard so a slow older sync cannot overwrite a
  newer one, plus `ReservationHold` / `sameSelection` helpers to decide whether
  the live hold still matches the cart.
- Skipped foreground re-sync while Razorpay is open (`checkoutInFlightRef`) so a
  payment sheet can never trigger a re-reserve behind the user.

### Mobile — Play detail

#### `mob/src/app/play/[name]/index.tsx`
- Removed the `rating` badge (no such column; the `> 0` guard meant it was dead
  code) and the `opening_time` / `closing_time` row (no such columns; always an
  empty spacer — the spacer is kept so layout is unchanged).
- **Removed the hardcoded fake phone** `044-23456789`. "Call" now uses the real
  `points_of_contact[].mobile` and shows a neutral message when absent.
- Removed the now-unused `LinearGradient` and `Sparkles` imports.

### Mobile — Play booking

#### `mob/src/app/play/[name]/book.tsx`
- **Backend-driven slot grid.** Removed `SLOT_START` / `SLOT_END`; slots now come
  from `venueHoursForDate` + `generateSlotLabels`, stepped by duration, hiding
  blocks that already started today and never running past `close`.
- **Acquires a real backend lock per court** before a slot can be shown as held.
  On 409 (`isSlotConflict`): refresh availability, clear that court, and show
  "That slot was just taken. Please pick another."
- Releases locks on **every** selection change (date, duration, slot, court),
  on deselect, on back, and on unmount. A `lockSlot` that resolves *after*
  unmount now releases itself (previously it leaked for the full 10-minute TTL).
- Added `handedOffRef`: once the screen hands its locks to the review screen, the
  unmount sweep is skipped so review owns them and nothing is double-released.
- Reconciles an existing user lock via `fetchActiveLocks` instead of duplicating —
  filtered to this venue and date, adopting the slot that covers the most courts,
  and only when that slot is still an offerable block.
- Enforces the backend's 2-lock-per-user cap by releasing the oldest hold first.
- Duration capped at 16 half-hour units and clamped to the venue's window.
- Labels are now zero-padded `HH:MM AM` to match Go's `formatTimeMins`. This also
  fixed a latent bug where `isCourtBooked` could never match the backend's
  occupancy strings.
- The label sent to `lockSlot` is the block's **30-minute start slot**, never the
  duration-length display label.
- `isCourtBooked` ignores a court whose **own** held lock covers the block, since
  `/api/play/:id/booked-slots` is unauthenticated and returns the caller's own
  holds — previously a user could get stuck unable to un-select a court they held.
- "Hourly rate applied" caption now reflects the schedule-resolved price rather
  than `courts[0].price`.
- Replaced two `setState`-in-effect blocks with the React-endorsed render-phase
  adjustment pattern (fixes the last 2 lint errors).

### Mobile — Play review

#### `mob/src/app/play/[name]/review.tsx`
- `<BookingCountdown expiresAt={earliestLockExpiry} />` — the timer is now the
  **earliest lock `expires_at`**, carried through the cart. `initialMinutes`
  removed.
- `createPlayBooking` sends `lockKey`, so the backend converts the locks
  atomically instead of counting the user's own holds as occupied.
- Added `serverTimeMs(value)` — normalises the backend's RFC3339 timestamps with
  **nanosecond fractions**, which some JS engines refuse to `Date.parse`. Without
  it the countdown would silently fall back to a local 10-minute window.
- The countdown uses the **earliest** lock expiry across all carried courts; a
  10-minute local fallback is used *only* when the cart carries no lock metadata
  at all (e.g. deep-linking straight to review).
- Back / cancel / failure release all play locks; success does **not**
  double-release (the backend already converted them).
- Failure returns the user to slot selection — a deliberate UX change, because
  the backend deletes converted lock rows on failure so a retry would be rejected.
- Replaced a `useRef(new Date(Date.now() + …))` read during render with a lazy
  `useState` initializer.
- `usePass` made optional on the review `Cart` type (the book screen never sends
  it) — type-only change, no behaviour difference.

### Mobile — documentation

#### `mob/AGENTS.md`
- Corrected the checkout step that said `unlockReservation` → now documents
  `failPayment` when a staged booking exists.
- Added: the hold must exist before the timer does; review adopts via
  `fetchActiveReservation`; never re-derive a deadline from `Date.now()`.
- Documented the play lock flow (`/api/booking/lock` per court before a slot may
  be shown as held).
- Documented `artist` on `/api/mobile/events`, `playSlots.ts` as the slot source
  of truth, the 30-minute zero-padded lock label rule, and the unauthenticated
  `booked-slots` caveat.
- Added a **Content truth** section with the approved FAQ/terms fallback strings
  and the `EventGuide` zero-value rule.

---

## 2b. Files inspected and deliberately left unchanged

So a reviewer knows the omission was a decision, not an oversight:

| File | Why unchanged |
|---|---|
| `mob/src/app/play/index.tsx` | Verified against the play criteria; no defect found in the listing screen. |
| `mob/src/lib/playSlots.ts` | Written in Wave 2, then verified line-by-line against the Go source in Wave 3 and found faithful — no edit needed. |
| `mob/src/lib/pricing.ts` | Has two known divergences from the backend (the `HH:MM:SS` parser and the ₹1 discount floor, see `AUDIT_FINDINGS.md` §4). Not changed because `playSlots.ts` and the review screen both depend on it, and tightening it without confirming the DB wire format would risk making the client disagree with itself. |
| `mob/src/data/misc.ts` | `ALL_CITIES` / `POPULAR_CITIES` / `STATES` / `CONTACT_INFO` are all still valid. `PASS_BENEFITS` is dead data (P2-31) but removing it is unrelated. |
| `mob/src/components/cards/VenueCards.tsx` | Still renders `venue.rating` on play list cards (P2-29). Out of the named scope; flagged in the findings doc. |
| `mob/src/components/ui/LegalScreen.tsx` | Read while locating the approved terms fallback; the static legal screens were already correct. |
| `mob/src/lib/api/client.ts` | Only `isSlotConflict` was added; `request()`, `ApiError`, and the timeout behaviour are untouched. |
| `postgresbackend/models/event.go` | The `EventGuide` zero-value problem was solved on the client (`0` ⇒ unpublished) rather than converting the Go fields to pointers, which would be a breaking wire change for the web. |
| `postgresbackend/routes/booking/booking.go` | `booked-slots` lacks auth (P2-26 / §4.8). Adding `OptionalUserAuth` would change a public contract; mitigated client-side instead. |
| `ticpin/` beyond the two files listed | The only web change required was `lock_key`; the backend fix covers the third call site (`events/[name]/book/review/page.tsx:1350`) automatically. |

**Note on provenance:** `mob/` is **untracked in git** (`?? mob/`), so no diff is
available for it. Every line reference in this document was verified against the
current file contents directly.

---

## 2c. How the work was sequenced

1. **Audit** — 4 parallel read-only agents covering Home/Artist, Event
   detail/tickets, Event review/payment + billing, and Play flows + backend
   concurrency. No code modified.
2. **Wave 1** (3 agents, disjoint files) — content truth, discovery, shared API
   contract + backend `artist` param.
3. **Wave 2** (3 agents) — event hold state machine, play hold + locks, backend
   gaps + web `lock_key`.
4. **Wave 3** (3 agents) — event flow verification, play flow verification,
   concurrency deep-dive + automated tests.
5. **Consolidation** — fixed the last 2 lint errors, removed 2 dead imports,
   updated `AGENTS.md`, re-ran every check.

Waves were sequential because Waves 2 and 3 depend on the API contract Wave 1
established, and running write-agents in parallel on `endpoints.ts` /
`AppContext.tsx` would have corrupted each other's work.

---

## 3. Backend changes

#### `postgresbackend/services/event/event.go`
- `GetAllForMobile(category, city, date, artist string, limit int, after string)`
  — added the `artist` parameter with
  `JOIN artists ON artists.event_id = events.id WHERE artists.name ILIKE ?`,
  byte-identical to the existing `GetAll` rule. No new route. No change to `GetAll`
  or any web-facing handler.

#### `postgresbackend/services/mobile/mobile.go`
- `GetEvents` threads `artist` through.

#### `postgresbackend/controller/mobile/mobile.go`
- `GetMobileEvents` reads `c.Query("artist")`.

#### `postgresbackend/controller/booking/play.go`
- **Play booking now derives lock ownership from the authenticated account plus a
  DB check** (`HasConvertiblePlayLocks`) instead of trusting the payload. This
  fixes web play booking, where the client never sent `lock_key`, so its own locks
  were counted as occupied and the booking failed with "court already booked".

  > **Deviation from the original brief, deliberate.** The instruction was to set
  > `req.LockKey = authUserID` unconditionally. That would have broken every
  > mobile booking: `CreatePlayTx` hard-fails when a key is set but no lock row
  > matches (`services/booking/play.go:583-599`). Ownership is therefore resolved
  > from the DB, so the key is only set when a convertible row actually exists.

#### `postgresbackend/services/booking/lock.go`
- **New** `HasConvertiblePlayLocks(lockKey, playID, date, slot, courtNames)` —
  mirrors the conversion predicate (including `expires_at > now`) so the caller
  never sets a key that would hard-fail.
- **New** `CleanupExpiredSlotLocks(ctx)` — deletes **unlinked** rows that are past
  `expires_at`, plus unlinked rows older than 24 h as a clock-skew safety net.
  Linked rows are preserved.

#### `postgresbackend/main.go`
- Started the janitor goroutine inside the existing
  `TICPIN_DISABLE_BACKGROUND_JOBS` block: 9 s initial delay, one immediate run,
  then a 5-minute ticker, with zerolog success/error lines tagged
  `[SlotLock-Janitor]`. The reservation sweeper and payment reconciler are
  untouched.

---

## 4. Web changes

#### `ticpin/src/lib/api/booking.ts`
- `CreatePlayPayload` gained `lock_key?: string`.

#### `ticpin/src/app/play/[name]/book/review/page.tsx`
- Both `createPlayBooking` call sites now pass `lock_key`.

The payment sequence, payload fields, staged-pending logic, and all other web
behaviour are unchanged. The backend fix above makes this belt-and-braces.

**Preserved web contracts** (explicitly verified unchanged):
`/api/bookings/events/quote` `prefer_tickets` default, `otp.SendOTP`,
`services/user.Login`, `UpdateDynamicPriceStartsFrom`, `GetAll`, and every
`ticpin`-facing handler.

---

## 5. Tests added

### Mobile — `mob/__tests__/` (+63 tests, 97 → 160)

| File | Covers |
|---|---|
| `playSlots.test.ts` (new) | All three `venueHoursForDate` precedence branches; period appending; `close > open` guards; unparseable date; label formatting incl. noon/midnight; `slotIndexFor` off-grid / before-open / at-close; round-trip over every generated label. |
| `event-reservation.test.ts` (new) | Persisted hold round-trip and multi-event isolation; `null` clears; empty map removes the key; corrupt/malformed records dropped; expired-sibling pruning; missing `expiresAt` never pruned; `fetchActiveReservation` mapping `{active:false}` → `null`, 404 → `null`, live adoption, ticket coercion. |
| `slot-locks.test.ts` (new) | `lockSlot` body is exactly `{type, reference_id, date, slot, court_name}` and **never** `lock_key`; **409 → `isSlotConflict === true`**; 200 without a usable `lock` → `ApiError(502)`; `unlockSlot` / `unlockAllSlots` swallow errors; `fetchActiveLocks` propagates failures and drops id-less entries. |

### Backend — `postgresbackend/services/booking/` (+17 tests / 36 subtests)

| File | Covers |
|---|---|
| `play_slots_test.go` (new) | `venueHoursForDate` precedence (14 table cases); `generateSlots` / `slotCount`; `slotIndex` incl. at-close out-of-range; `slotLabelStartMin` valid and rejected labels; **advisory-key containment and sorted ordering** (the core concurrency proof); a test pinning that the advisory key is *not* canonicalised (B-7); malformed end-time acceptance (B-9). |
| `lock_cleanup_test.go` (new) | `CleanupExpiredSlotLocks` with nil DB and with a cancelled context (error, no panic); nil-DB guards on `CreateSlotLock` / `HasConvertiblePlayLocks` / `GetUserActiveLocks`; **`UnlockSlot` fails open when every backend is unavailable**. |

**Not written, and why:** a `BookingCountdown` behaviour test needs
`react-test-renderer`, which is not a dependency (adding one was out of scope);
anything touching `CreatePlayTx` / `ConfirmPlayBookingTx` / `CreateReservation`
needs a live `DATABASE_URL`.

---

## 6. Behaviour changes a reviewer should know about

1. **Play payment failure returns the user to slot selection** instead of leaving
   them on review with an error. The backend deletes converted lock rows on
   failure, so a retry from review would be rejected.
2. **Play slot labels are now zero-padded** (`"06:00 AM - 08:00 AM"`). Visible
   change; also fixes occupancy matching.
3. **The event guide is no longer presented as an AI.** It is a lookup over
   published event fields and says so.
4. **"Use Current Location" is disabled** rather than faking a city.
5. **`venue_type` filtering is gone** from the events filter sheet — it never
   worked.
6. **`unlockAllSlots('play')` clears all of the user's play locks**, not just this
   venue's. It is skipped while the review screen owns the locks.

---

## 7. NOT FIXED — four backend defects that cost money

These are **open**. Nothing in this pass addressed them. They are backend changes
with their own risk profile and need a separate review. Until they are fixed the
mobile app cannot be considered safe for real payments at volume.

| # | Defect | Consequence | Status |
|---|---|---|---|
| **B-1** | A payment captured after the 5-minute `payment_expires_at` window can never be confirmed — every confirmation path requires a live reservation, the webhook returns 500, and the 30 s sweeper then deletes the row (`controller/booking/reservation.go:450`, `controller/booking/event.go:321-326`, `controller/payment/razorpay_webhook.go:206-211`) | **Money captured, no ticket.** Manual refund required. Razorpay retries into permanent 500s | **NOT FIXED** |
| **B-2** | Webhook idempotency is an in-process `map[string]time.Time` — not cluster-wide, lost on restart, non-atomic check-then-act (`services/payment/idempotency.go:14-16`) | A duplicate delivery routed to another replica re-enters the handler; the play path returns 500 to the loser | **NOT FIXED** |
| **B-3** | Every `CreatePlayBooking` request runs `DELETE FROM slot_locks WHERE created_at < now-15m` with no `booking_id` predicate, no index on `created_at`, and no limit (`controller/booking/play.go:352-354`, duplicated at `controller/booking/dining.go:182`) | Destroys the lock trail for **already-converted** bookings; full-table scan + mass delete on every request | **NOT FIXED** |
| **B-5** | The unique index `idx_slot_lock` exists in the DB dump but nothing in the repository creates it — `pkg/app/app.go` never AutoMigrates `models.SlotLock` | A fresh environment silently loses the last-resort duplicate-lock guard | **NOT FIXED** |

### Everything else still open

- **B-4** — an orphaned `PENDING` reservation blocks the user's own retry
- **B-6** — play/dining have no background reconciliation
- **B-7** — the play advisory lock key is not canonicalised
- **B-8** — the lock→booking conversion predicate over-claims expiry
- **B-9** — `slotLabelStartMin` accepts malformed labels
- **B-10 … B-14** — date parsing, index shape, guard ordering, nil-DB guards, ZSET TTL
- **B-16** — every background worker runs on every replica
- **B-17** — every `CreatePlayTx` failure is flattened to one opaque 400
- **P1-18** — the auto-applied offer is invisible in the UI
- **P2-29** — play list cards still render the non-existent `venue.rating`
- The remaining 8 P2 hygiene items
- The 6 residual mobile risks in `AUDIT_FINDINGS.md` §6

**No claim of 1,000-concurrent-user support is made.** The DB-level arbitration is
designed to be correct and is unit-tested as pure logic, but it has never been
measured under concurrency.

---

## 8. Not attempted (explicitly out of scope)

- **No backend defect was fixed** beyond the `artist` param, the lock-ownership
  derivation, and the janitor. B-1 through B-17 all require separate backend
  changes with their own risk profile.
- **No load, soak, or chaos test was run.** No PostgreSQL, Redis, Razorpay
  credentials, or device were available.
- **No dependency was added** — including `react-test-renderer`, which is why the
  `BookingCountdown` expiry behaviour and the "reserve exactly once vs adopt"
  branch are covered by contract tests on the extracted helpers rather than by
  component tests.
- **No new backend endpoint was created.** The artist filter was added as a
  parameter on the existing `/api/mobile/events` handler; the play slot maths
  needed nothing new because `/api/mobile/play/:id` already returns
  `pricing_format`, `pricing_plans`, `custom_availabilities`, and `courts`.
- **`ticpin-admin/`, `organizer-*`, `Scanner/`, `manual-book/`, `link/` were not
  touched.**
- **No git commit was made.**
