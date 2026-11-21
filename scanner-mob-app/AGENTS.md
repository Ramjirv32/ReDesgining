# scanner-mob-app

Native mobile gate scanner for Ticpin — the Expo equivalent of the web app in
`../Scanner`, styled with the same design system as the customer app in `../mob`.

## Commands

```bash
npx expo install <pkg>   # always use this, not npm install, for native deps
npx expo start           # dev server
npx tsc --noEmit         # typecheck
npx expo lint            # lint
npx expo-doctor          # dependency/config health
npx expo run:android     # dev build (expo-camera needs a native build outside Expo Go)
```

Expo SDK 58 / React Native 0.88 / React 19.3. Routes live in `src/app/` and are
rendered by Expo Router; everything else stays outside `src/app/`.

## Design system

`src/theme/index.ts` mirrors the **web scanner** (`../Scanner/src/app/page.tsx`
and `home/page.tsx`) — every hex in it appears in that app. Do not drift the
tokens and do not introduce new hues: there is no blue in this palette.

Core values: brand `#5331EA` (pressed `#4323CB` / `#3D1BB8`), lavender
`#AC9BF7` / `#9988E8` / `#BDB1F3`, ink `#171717`, muted `#686868`, borders
`#AEAEAE` / `#D9D9D9` / `#EBEBEB`, surfaces `#F5F7FB` / `#F5F5F7` / `#F2F2F7`,
dark `#0E0B1F` / `#201D30` / `#49455B`, green `#0AC655` / `#009133` /
`#D6FAE5`, red `#A33D3D`, orange `#ED4D1B`.

Typography goes through `src/components/ui/Text.tsx` (`<T w="bold" …>`) so every
string uses the bundled Anek Latin / Anek Tamil Condensed families. Buttons are
12px-radius, 48px-high (`PillButton`), matching the web scanner's `rounded-xl`
buttons; the login segmented control is a `#F2F2F7` track with a white active
segment.

## Backend contract (real, not the old Flutter shape)

Base URL: `EXPO_PUBLIC_API_BASE_URL` → `app.json` extra → `10.0.2.2:9000`
(Android emulator) / `localhost:9000`. Production is
`https://ticpin-backend-cd5a.onrender.com`.

All scanner routes are in `postgresbackend/routes/scanner/scanner.go`.

- Login takes `{ type: "admin" | "verifier", email | phone, otp }`. The field is
  **`type`**, not `mode`, and the code field is **`otp`**, not `code`.
- `GET /api/scanner/events` → `{ events: [{ event, event_id, lifecycle_status,
  is_live, can_check_in, can_check_out, gate? }] }`.
- `GET /api/scanner/active-event?event_id=` → `{ event, stats: { totalBooked,
  totalCheckedIn, totalCheckedOut, totalAttendees, cancelledTickets } }`.
  Verifiers get `409 EVENT_NOT_LIVE` / `409 EVENT_SELECTION_REQUIRED`.
- `GET /api/scanner/analytics?event_id=` → `ticketTiers` + `hourlyVelocity`
  (this is the only category/velocity source; active-event has no breakdown).
- `GET /api/scanner/gates` returns the organizer's gates (verifiers get `[]`).
- `GET /api/scanner/verifiers?event_id=` returns an array of
  `{ phone, name, gate, assignments[] }`.
- `GET /api/bookings/public/:id` accepts a booking id, 10-digit QR token, or the
  JWT QR payload. Requires the scanner JWT and authorizes the ticket's event.
- `POST /api/bookings/public/:id/checkin|checkout` only take `event_id`; the gate
  is resolved server-side from the verifier's assignment (`getVerifierGate`).
  Sending `gate`/`verifierPhone` does nothing.

## Local state

- JWT in `expo-secure-store` (AsyncStorage on web).
- Session, scan history (max 250) and the offline check-in queue in AsyncStorage.
- A `NetworkError` while confirming a check-in queues it; `syncPending()` flushes
  the queue and drops entries the server definitively rejects (never retries a
  4xx forever).
