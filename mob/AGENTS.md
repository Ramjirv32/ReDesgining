This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## Payments (mobile)

- **Razorpay only.** Cashfree must not be used for the mobile app. Do not add a
  Cashfree SDK, checkout URL, or gateway fallback here.
- The SDK is `react-native-razorpay@3` (New Architecture compatible). It is a
  native module, so **Expo Go cannot take payments** — build a dev client:
  ```bash
  npx expo prebuild --clean     # regenerates the gitignored android/ + ios/
  npx expo run:android          # or: npx expo run:ios
  ```
  `src/lib/razorpay.ts` requires the module lazily and throws a readable error
  when it is not linked, so the rest of the app still runs in Expo Go/web.
- The app creates the provider order with `POST /api/payment/create-order`
  (`src/lib/api/endpoints.ts` → `createPaymentOrder`), which requires
  `amount` and `customer_phone`; it also sends `customer_id`,
  `customer_email`, `type` and `notes`.
- **`amount` is in rupees.** The backend converts to paise
  (`services/payment/payment.go`). Never multiply by 100 in the client — but the
  **SDK** takes paise, so `openCheckout({ amount: rupees * 100 })`.
- **`type` is `event` (singular) or `play`.** The webhook branches on
  `notes.booking_type`, so the plural `events` silently falls through to the
  default handler.
- Always pass `notes` (`event_id`, `reservation_id`, `coupon_code`, `offer_id`,
  `billing_state`) for event orders — that is what makes the backend re-price
  the order server-side instead of trusting the client amount.
- Booking confirmation is server-authoritative. The client never marks a booking
  paid: it sends `payment_id` + `payment_gateway` and the backend re-verifies the
  payment with Razorpay (`VerifyPaymentWithRazorpay` / `VerifyPaymentAmount`)
  before flipping the row to `booked`.

## Checkout flow (do not reorder)

Events (`src/app/events/[name]/book/review.tsx`):

1. `POST /api/bookings/events/quote` — server pricing, used for **display**.
2. `POST /api/bookings/events/reserve` — locks tickets for 10 minutes.
3. `POST /api/bookings/events/start-payment` — 5 minute payment window.
4. `POST /api/payment/create-order` — order for `quote.grand_total` rupees.
5. `POST /api/bookings/events` with `status: "pending"` and the provider
   `order_id` — the row both the webhook and step 7 confirm.
6. Razorpay checkout (`openCheckout`) — returns `razorpay_payment_id`.
7. `POST /api/bookings/events` again with `status: "booked"`, `payment_id` and
   `payment_gateway: "razorpay"` — the backend verifies and confirms.
8. On cancellation or failure, mark the staged booking `status: "failed"` and
   release the hold. Use `failPayment` when a pending booking was staged —
   `unlockReservation` is a silent no-op at that point because staging sets
   `booking_id` on the reservation and `UnlockReservation` only deletes rows
   with `booking_id IS NULL`. Use `unlockReservation` only when nothing was
   staged.

**The hold must exist before the timer does.** Review adopts an existing hold
with `fetchActiveReservation` and only calls `reserveTickets` when there is
none; it stores the server `expires_at` and feeds it to `BookingCountdown`.
Never re-derive the deadline from `Date.now()` — that is what made back
navigation restart the timer at 10:00.

Play (`src/app/play/[name]/review.tsx`) is the same shape with
`createPlayBooking`, but the slot hold is a **lock**, not a reservation:
`POST /api/booking/lock` per court before a slot may be shown as held, with
`unlock` / `unlock-all` on every selection change and exit. Pass
(`src/app/pass.tsx`) creates the order with `type: "pass"` and confirms with
`POST /api/payment/verify-pass` (signature verified server-side), which
activates the pass.

## Pricing rules (must match the backend)

`src/lib/pricing.ts` mirrors `services/pricing/event_pricing.go` and
`controller/booking/play.go`. Keep them in sync:

- Event booking fee: **6%** of the ticket subtotal, charged gross.
- Play booking fee: **13%** of the ticket subtotal, charged gross.
- The fee is GST-inclusive: base = fee / 1.18, GST = fee - base.
- Discounts are capped at the subtotal and never leave a sub-₹1 payable amount.
- Play slot prices can be overridden by `pricing_plans` / `custom_availabilities`
  — use `resolveHourlyPriceForSlot`, never `court.price` directly.

## API base URL

`EXPO_PUBLIC_API_BASE_URL` (see `.env.example`) overrides the default in
`src/lib/api/client.ts`. Without it the app falls back to `10.0.2.2:9000`
(Android emulator) or `localhost:9000`, which a physical device cannot reach.

## Backend contract notes

- `/api/mobile/events` accepts `category`, `city` and `artist`. `city` is a real
  column filter (`services/event/event.go` → `GetAllForMobile`) and `artist` is
  an `artists.name ILIKE` join, the same rule the web `GetAll` uses. Do not send
  a city as an artist, and do not filter artists client-side — paging the whole
  catalogue and matching locally silently truncates.
- Play slots come from the venue, not a constant. `src/lib/playSlots.ts`
  mirrors `services/booking/play.go` → `venueHoursForDate` / `venueHours` /
  `generateSlots` / `slotIndex` (custom windows → fixed plan → plan union →
  `play.time` → 06:00–22:00). Never hardcode the window.
- Slot lock keys are 30-minute labels (`"HH:MM AM - HH:MM AM"`), zero-padded to
  match Go's `formatTimeMins`. The label sent to `/api/booking/lock` is the
  block's **start** slot, not the duration-length display label.
- `GET /api/play/:id/booked-slots` is unauthenticated, so it counts the caller's
  own holds. Ignore a court whose own lock covers the block when rendering
  occupancy.
- `event.is_sold_out` is the only reliable sold-out signal — a free event also
  has `price_starts_from === 0`.
- `models.Play` has no `rating`, `dimension`, `opening_time` or `closing_time`
  columns. Do not render those fields.
- `/api/mobile/bookings` can return `category: "dining"`; keep it out of the
  events/play tabs.
- `QrCode` uses `react-native-qrcode-svg` and must be fed the booking's
  `qr_payload` from `/api/mobile/bookings/:id` (the list payload omits it).

## Seat-map (layout) events

Some events publish no `ticket_categories` and keep their inventory in
`event.layout_json` as `elements[]` of
`{ type: "section", sectionType: "class", name, price, capacity, available }`.
The backend derives purchasable categories from that structure
(`services/pricing/event_pricing.go` and `controller/booking/reservation.go`),
so the app does the same via `src/lib/layout.ts` → `layoutSections()`.
Never render a seat-map event as "sold out" just because the category list is
empty.

## Content truth

Every field on an event/play screen must be backend-sourced, a documented client
derivation, or an approved static fallback. Do not assert policy the organiser
never published — no refund rules, no outside-food rules, no parking advice, no
amenities that are not in `guide.facilities`.

Approved fallbacks (keep in sync with `ticpin/`):

- Empty FAQs → `No FAQs available for this event.`
- Empty terms → `event.terms || event.event_instructions || 'Standard terms and conditions apply. Please check with the venue for specific rules.'`
- `EventGuide` numeric/bool fields are Go non-pointers, so `0` / `false` mean
  "not published", not "zero". Treat `min_age`, `ticket_required_above_age` and
  `gates_open_before_value` as unset when `<= 0`.

## Support chat and Ticpin Pass

Both are real backend features — do not reintroduce local auto-replies or a
"coming soon" screen.

- Chat: `POST /api/chat/sessions` (reuses an open session per user+category),
  `GET/POST /api/chat/sessions/:id/messages`, `GET /api/chat/questions` for the
  suggested prompts. Requires auth; poll messages (~6s) instead of websockets.
- Pass: `GET /api/pass/price` (public plan), `GET /api/pass/user/:userId`
  (active pass or `null`). Purchase is `POST /api/payment/create-order` with
  `type: "pass"` and `notes.user_id` / `notes.customer_phone`; the Razorpay
  webhook activates the pass.

## Billing email

Stored per device in preferences (`loadPreferences().email`) and, when the
`users.email` column exists, on the account via `PUT /api/user/:id`.
The column is added by `userservice.EnsureUserEmailColumn()` at boot and by
`migrations/006_add_user_email.sql`; it is intentionally **not** mapped on
`models.User` so a database without the column cannot break user queries.

## Do not break the web

The same backend serves `ticpin/` (Next.js) and `ticpin-admin/`. Before changing
a shared handler:

- `/api/bookings/events/quote` is shared. Mobile sends `prefer_tickets: true` so
  an unsaved cart wins over a stale reservation; the web does not send it and
  keeps the old reservation-first behaviour. Do not flip the default.
- `otp.SendOTP` is shared. The mobile "already sent" cooldown lives in
  `services/mobile.SendOTP`, not in the OTP service.
- `services/user.Login` must keep creating users with an empty name — the web
  recovers the real name from bookings when `name` is blank or `"user"`.
- `UpdateDynamicPriceStartsFrom` must keep producing the same
  `price_starts_from`; `is_sold_out` is additive.
- Prefer new functions/endpoints (`GetAllForMobile`, `PUT /api/user/:id`,
  `GET /api/pass/price`) over changing existing signatures.
