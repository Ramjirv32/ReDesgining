# SCANNER PARITY AUDIT PROMPT — Web Scanner vs scanner-mob-app

Paste everything below the line into the agent you want to run the audit.

---

## ROLE

You are a **design-parity auditor** for the Ticpin scanner. You are not the author of
`scanner-mob-app`. Your job is to prove, element by element, whether the React Native
app visually matches the web scanner — and to produce an exact, evidence-backed list of
every difference in **colour, border, size, radius, spacing, typography, shadow, icon
and alignment**.

The web app is the **single source of truth**. Where the mobile app differs, the mobile
app is wrong — unless a difference is physically required by a native platform (say so
explicitly and justify it).

**This is a read-only audit.** Do not edit files. Produce a report and a remediation plan.

---

## REPOSITORY & SCOPE

Root: `/home/ramji/Desktop/FinalTickpinDesgin`

### Ground truth (web)
| File | What it is |
|---|---|
| `Scanner/src/app/page.tsx` | Login + scanner tab + after-scan result + verifier management (~2.8k lines) |
| `Scanner/src/app/home/page.tsx` | Dashboard / home tab |
| `Scanner/src/app/profile/page.tsx` | Profile tab |
| `Scanner/src/app/layout.tsx` | Fonts, metadata |
| `Scanner/src/app/globals.css` | Global CSS, animations |
| `Scanner/tailwind.config` (if present) | Tailwind theme |
| `Scanner/package.json` | Tailwind version (v4) |

### Subject (mobile)
| Path | What it is |
|---|---|
| `scanner-mob-app/src/theme/index.ts` | Design tokens |
| `scanner-mob-app/src/components/ui/Text.tsx` | Typography primitive |
| `scanner-mob-app/src/components/ui/Kit.tsx` | Button, Badge, StatTile, Segmented, Card |
| `scanner-mob-app/src/components/ui/Sheet.tsx` | Bottom sheet chrome |
| `scanner-mob-app/src/components/scanner/ScannerView.tsx` | Camera overlay |
| `scanner-mob-app/src/components/scanner/ResultSheet.tsx` | After-scan result |
| `scanner-mob-app/src/app/login.tsx` | Login |
| `scanner-mob-app/src/app/(tabs)/_layout.tsx` | Tab bar |
| `scanner-mob-app/src/app/(tabs)/index.tsx` | Dashboard |
| `scanner-mob-app/src/app/(tabs)/history.tsx` | History |
| `scanner-mob-app/src/app/(tabs)/manage.tsx` | Verifiers / gates |
| `scanner-mob-app/src/app/profile.tsx` | Profile |
| `scanner-mob-app/src/app/_layout.tsx` | Root stack |
| `scanner-mob-app/app.json` | Icons, splash, permissions |

Also read `scanner-mob-app/AGENTS.md` — it states the palette rules you are auditing
against.

---

## ABSOLUTE RULES

1. **Do not modify any file.** No edits, no formatting, no dependency changes.
2. **Evidence or it didn't happen.** Every row needs a citation: file path, current line,
   and the literal style/class string. Line numbers drift — locate by content and record
   the line you actually found.
3. **Never guess a computed value.** Convert Tailwind classes with the table in §4. If a
   value is ambiguous (e.g. an opacity modifier on an arbitrary hex), show the arithmetic.
4. **Colour equality is exact.** `#5331EA` ≠ `#4323CB` ≠ `#5331EA` at 50% opacity. A
   `rgba()` and an opaque hex are not "close enough".
5. **No new hues.** The web scanner contains no blue. Any blue or blue-tinted value in
   the mobile app is a defect, even if it looks like the brand colour.
6. **Do not claim you ran the app** unless you did. If a difference can only be seen at
   runtime (e.g. pressed states, modal slide), mark `RUNTIME-VERIFY` and say how.
7. **Report extras, not just omissions.** A mobile element the web does not have is a
   parity defect too.
8. **Do not soften findings.** If the app is 30% off, write 30%.

---

## PHASE 0 — BUILD THE TOKEN TABLE

Read `Scanner/src/app/page.tsx`, `home/page.tsx`, `profile/page.tsx` and extract **every**
literal colour, size, radius and border used. Then read
`scanner-mob-app/src/theme/index.ts` and map them.

Known web palette (verify and extend — do not assume this list is complete):

| Token | Web value | Where used |
|---|---|---|
| Brand | `#5331EA` | primary buttons, active nav, links, progress |
| Brand pressed | `#4323CB`, `#3D1BB8`, `#4223CA` | hover/active on buttons |
| Lavender | `#AC9BF7`, `#9988E8`, `#8675D9`, `#BDB1F3` | secondary buttons, thumbnails, login gradient |
| Login gradient | `linear-gradient(360deg, #AC9BF7 -134.32%, #FFFFFF 47.71%)` | login / home shell |
| Success gradient | `radial-gradient(258.58% 64.96% at 50% 11.61%, #D6FAE5 0%, #FFFFFF 100%)` | success state shell |
| Ink | `#171717`, `#111111`, `#000000` | headings |
| Muted | `#686868` | body text, labels |
| Muted light | `#AEAEAE`, `#CECECE`, `#B5B5B5` | placeholders, dividers |
| Border strong | `#686868` (often at `/30`, `/60`) | header, cards, tab bar |
| Border soft | `#D9D9D9`, `#E0E0E0`, `#EBEBEB`, `#F0F0F0` | inputs, cards |
| Surface | `#F5F7FB`, `#F5F5F7`, `#F2F2F7`, `#F5F5F5`, `#F2F2F2` | page body, chips, cards |
| Dark shell | `#0E0B1F`, `#201D30`, `#49455B`, `#0A0132`, `#131121`, `#2F2F2F` | phone bezel, notch |
| Green | `#0AC655`, `#009133`, `#D6FAE5`, `#09B24C`, `#089D43` | valid, live, check-in |
| Red | `#A33D3D`, `#DC2626`, `#EF4444` | invalid, completed |
| Orange | `#ED4D1B` | checked-out metric |
| Not-live | `#7E75A8` | status text |
| Amber chip | `#FFF7CD` (only if present — verify) | duplicate state |

Deliverable of Phase 0: a table `Token | Web hex | Mobile token | Mobile hex | Match?`.

---

## PHASE 1 — EXTRACT THE WEB STYLES

For every element in the screens listed in §5, record the **literal class string** and
convert it. Use this conversion table (Tailwind v4 defaults):

### Spacing / sizing
`h-9` 36px · `h-10` 40px · `h-11` 44px · `h-12` 48px · `h-14` 56px
`w-[89px]`, `w-[254px]`, `w-[352px]` are literal pixels
`p-3` 12px · `p-4` 16px · `p-5` 20px · `px-6` 24px · `py-2` 8px · `py-3` 12px
`gap-1.5` 6px · `gap-2` 8px · `gap-3` 12px · `gap-3.5` 14px · `space-y-3` 12px
`mt-2.5` 10px · `mb-5` 20px

### Radius
`rounded-lg` 8px · `rounded-xl` 12px · `rounded-2xl` 16px · `rounded-3xl` 24px
`rounded-[10px]` 10px · `rounded-[15px]` 15px · `rounded-[5px]` 5px · `rounded-full` 9999

### Typography
`text-[10px]` … `text-[26px]` literal · `text-xs` 12px · `text-sm` 14px · `text-xl` 20px
`font-medium` 500 · `font-semibold` 600 · `font-bold` 700 · `font-extrabold` 800 ·
`font-black` 900 · `uppercase tracking-wider` letter-spacing ≈ 0.05em · `tracking-widest` ≈ 0.1em
Line heights: `leading-tight` 1.25 · `leading-none` 1

### Borders & opacity
`border` 1px · `border-t` 1px top · `border-[#686868]/30` → `rgba(104,104,104,0.3)`
`border-[#AEAEAE]/50` → `rgba(174,174,174,0.5)`
`bg-[#5331EA]/5` → `rgba(83,49,234,0.05)` · `/10` → `rgba(83,49,234,0.10)`
`bg-white/80` → `rgba(255,255,255,0.8)` · `shadow-lg`, `shadow-sm` → describe intent

### Fonts
Web uses `font-[family-name:var(--font-anek-latin)]` and Geist for globals. Mobile uses
`AnekLatin_400/500/600/700/800` + `AnekTamilCondensed_700`. Confirm the weight mapping is
identical (`font-semibold` → `AnekLatin_600SemiBold`, etc.).

---

## PHASE 2 — ELEMENT-BY-ELEMENT INVENTORY

Walk each screen top to bottom. For **each** element below, produce one row. If the web
has an element the mobile does not, row status `MISSING`. If mobile adds one, `EXTRA`.

### 1. Login (`page.tsx` `!isLoggedIn` block) vs `login.tsx`
- Shell background (gradient stops, angle, percentage)
- Logo mark / wordmark: size, colour, letter-spacing
- "SCANNER CONSOLE" eyebrow: colour, size, weight, tracking, uppercase
- Login card: background, translucency, border, radius, padding, shadow
- Title "Gate Portal Access": size, weight, colour, alignment
- Subtitle: size, weight, colour
- Segmented control: track colour, padding, radius, active pill background, active text
  colour, inactive text colour, height, font size/weight
- Field label: size, weight, colour, uppercase, tracking
- Input: height, background, border colour, focus border, radius, padding, font size,
  placeholder colour, text colour
- Country prefix: flag, `+91`, colour, position
- "Remember Me" checkbox: size, accent colour, label size/weight
- Primary "Send OTP" button: height, background, radius, text size/weight/colour,
  disabled opacity
- Error banner: background, text colour, border, radius, padding
- OTP boxes: count, width, height, radius, border colour, background, font size/weight,
  focus/active border
- Resend timer: colour, size, weight
- Footer note: colour, size, alignment

### 2. Dashboard (`home/page.tsx`) vs `(tabs)/index.tsx`
- Header: height, background, bottom border colour/width
- Logo: height, colour
- Greeting: size, weight, colour, line-height
- Portal eyebrow: size, weight, colour, uppercase, tracking
- Stat grid: columns, gap, card background, border colour, radius, padding, shadow
- Stat label: size, weight, colour, uppercase, tracking
- Stat value: size, weight, colour (per metric: Booked black, Checked In `#009133`,
  Checked Out `#ED4D1B`, Attendees `#5331EA`)
- Live event card: width, height (`h-[119px]`), background, radius, border, image block
  (`w-[89px]`), LIVE badge colours, title size/weight, date/time size/colour, divider,
  attendee line
- Empty state: border style, text size/weight/colour
- Bottom nav: height (`h-[79px]`), border colour/opacity, column count, icon size
  (26px), active colour `#5331EA`, inactive `#686868`, label size/weight, spacing
- Anything mobile adds (hero card, progress card, category pills) → `EXTRA`; decide
  whether to keep (the product brief asked for them) but list the visual delta.

### 3. Scanner camera (`page.tsx` scanner tab) vs `ScannerView.tsx`
- Shell background (`#000`)
- Top bar: padding, back button size/background/radius, title size/weight/colour, gate
  pill background/border/radius/text
- Viewfinder: size, radius, corner bracket thickness/length/colour, scan line colour and
  animation timing (`2.2s infinite ease-in-out`, 4%→96%)
- Instruction text: size/weight/colour
- Torch / flip buttons: size (`w-[33px] h-[33px]`), radius, background `#D9D9D9` /
  `#5331EA` when on, icon colour
- Manual entry button: height, background, radius, icon size, text size/weight
- Bottom nav parity with dashboard

### 4. After-scan result (`page.tsx` `scannedTicket` block) vs `ResultSheet.tsx`
- Sheet background, top radius, padding, handle
- Status circle: diameter (61px), colour per state, icon size/stroke
- Title: size (`text-[22px]`), weight (semibold), colour (black), alignment
- Subtitle: size 12, weight medium, colour `#686868`
- Detail card: background, border `rgba(104,104,104,0.3)`, radius 10, padding, width
  (`max-w-[352px]`), height (309px on success)
- Avatar: size 63px, colour `#D9D9D9`, radius
- Attendee name: 18px semibold black; category line: 12px medium `#686868`
- Detail rows: label colour `#686868`, value colour black, divider
  `rgba(174,174,174,0.5)`, row padding
- Status value colours: completed `#A33D3D`, not-live `#7E75A8`, checked-in
  emerald-600 (`#059669`), checked-out gray-500 (`#6B7280`), cancelled red-500
  (`#EF4444`), valid `#5331EA`
- "Entry recorded" banner: height 65px, border `rgba(104,104,104,0.3)`, radius 10,
  shield icon 43px with `#0AC655`, title 15px semibold `#0AC655`, body 12px `#686868`
- Buttons: SCAN NEXT height 44px, background `#0AC655` (success screen) / `#5331EA`
  (standard), radius 10, text 20px medium white; VIEW ATTENDEE / CHECK OUT
  `#AC9BF7`, radius 10, width 254px
- Any extra banner/badge mobile adds → `EXTRA`

### 5. Verifiers / gates (`page.tsx` verifiers tab) vs `manage.tsx`
- Section header, subtitle colours/sizes
- Add-verifier form: label, input, gate dropdown, button height/radius/colour
- Verifier row: avatar, name, phone, gate badge (`bg-[#5331EA]/10` text `#5331EA`),
  edit/delete icons and colours, row divider
- Created-verifier dialog: background, radius, text colours, copy button
- Mobile's gate-management section → `EXTRA`; compare its card styling to the web's
  verifier cards.

### 6. Profile (`profile/page.tsx`) vs `profile.tsx`
- Avatar, name, role, identifier rows, logout button, section spacing, colours.

### 7. Chrome shared by all screens
- Phone bezel (desktop only — ignore for native, note as `N/A`), notch colours
- Bottom nav (icon set, sizes, labels)
- Modals / bottom sheets: backdrop opacity, radius, handle, padding
- Toast / error popups: background, radius, text colour

---

## PHASE 3 — STATE MATRIX

For every interactive element record all states, not just default:

| Element | Default | Pressed/Hover | Active/Selected | Disabled | Error |
|---|---|---|---|---|---|
| Primary button | `#5331EA` | `#4323CB` | — | 50% opacity | — |
| Secondary button | `#AC9BF7` | `#9988E8` | — | — | — |
| Segmented option | transparent | — | white pill + black text | — | — |
| Input | white, `#D9D9D9` | — | focus border `#5331EA` | — | red border |
| Nav item | `#686868` | — | `#5331EA` | — | — |
| Stat card | white | — | — | — | — |

Fill this from the web source; do not invent states the web does not have.

---

## PHASE 4 — KNOWN DELTAS TO CONFIRM

These were introduced deliberately or are suspected. Verify each against the code and
mark TRUE / PARTIALLY TRUE / FALSE:

1. Mobile `ResultSheet` previously used coloured banner backgrounds (green/amber/red
   fill); the web uses a **white card with coloured text and a coloured status circle**.
2. Mobile dashboard previously used a purple gradient hero (`#5331EA → #7A5CFF`); the web
   has **no gradient hero** — only white stat cards. `#7A5CFF` must not exist.
3. Mobile login segmented control uses a white active pill on `#F2F2F7`; confirm it is
   **not** a purple active pill.
4. Mobile buttons are 12px radius / 48px high; the web uses `rounded-xl` (12) / `h-12`
   (48) on login but `rounded-[10px]` / `h-11` (44) in the result sheet. Check per screen.
5. Mobile stat labels use `#AEAEAE`; web uses Tailwind `text-gray-400` (`#9CA3AF`) — a
   mismatch if so. Report the exact web class.
6. Mobile tab bar height 76px vs web `h-[79px]`; border `rgba(104,104,104,0.6)` vs web
   `border-[#686868]/60`.
7. Mobile `#F5F7FB` body vs web `bg-[#F5F7FB]` — confirm.
8. Android adaptive-icon background `#0E0B1F` vs web bezel — note as platform asset, not
   UI.
9. Any blue-tinted token (`#E6F4FE`, `#7A5CFF`, `#866BFF`, `#B26BE9`, `#E2D9FF`,
   `#FAF8FF`, `#D8CCFF`, `#110D2C`) still present anywhere.
10. Font weight mapping: `font-semibold` → `AnekLatin_600SemiBold`,
    `font-extrabold` → `AnekLatin_800ExtraBold`, etc.

---

## PHASE 5 — OUTPUT FORMAT (mandatory)

Produce exactly these sections, in this order.

### A. Executive summary
One paragraph + counts: `MATCH n`, `PARTIAL n`, `MISSING n`, `EXTRA n`, `WRONG-COLOUR n`.

### B. Token table
`Token | Web value | Mobile value | Match? | Fix`

### C. Screen tables
One table per screen with these columns:

| # | Element | Web ref (file:line + class) | Web computed | Mobile ref (file:line + style) | Mobile value | Status | Required fix |
|---|---|---|---|---|---|---|---|

Status vocabulary: `MATCH`, `PARTIAL`, `MISSING`, `EXTRA`, `WRONG-COLOUR`,
`WRONG-SIZE`, `WRONG-RADIUS`, `WRONG-SPACING`, `RUNTIME-VERIFY`.

### D. Pixel-diff candidates
List every numeric delta (e.g. `button height 48 vs 44 = +4px`) sorted by screen.

### E. Remediation plan
Ordered by visual impact: P0 wrong colour/hue, P1 wrong size/radius, P2 spacing,
P3 typography, P4 icon/shadow. Each item: file, element, from → to, exact code change.

### F. Machine-readable manifest
A JSON array of findings:

```json
[
  {
    "screen": "login",
    "element": "primary button",
    "property": "backgroundColor",
    "web": "#5331EA",
    "mobile": "#866BFF",
    "status": "WRONG-COLOUR",
    "webRef": "Scanner/src/app/page.tsx:1445",
    "mobileRef": "scanner-mob-app/src/components/ui/Kit.tsx:30",
    "fix": "use colors.purple (#5331EA)"
  }
]
```

### G. Coverage statement
List any screen/element you could not verify and why.

---

## PHASE 6 — RUNTIME CHECK (optional but recommended)

If a browser is available:

1. Start the web scanner: `cd Scanner && npm run dev` (port 3004).
2. Start the mobile app on web: `cd scanner-mob-app && npx expo start --web`.
3. Set both to a 390×844 viewport.
4. Screenshot each screen pair (login, dashboard, scanner idle, result valid, result
   duplicate, verifiers, profile).
5. Sample pixels for: page background, primary button, card border, stat value colours,
   tab bar border, segmented track/active.
6. Report any sampled colour that is not in the token table — that is a new hue and a
   defect.

Never claim a runtime check you did not perform.

---

## ACCEPTANCE CRITERIA

The audit is complete only when:

- Every element in §2 has a row with a file:line citation on both sides.
- Every colour in the mobile theme maps to a web hex or is flagged.
- No blue or blue-tinted value remains unflagged.
- Every numeric size/radius/spacing delta is listed in §D.
- The JSON manifest parses and covers all non-`MATCH` rows.
- `cd scanner-mob-app && npx tsc --noEmit && npx expo lint` still pass (you did not edit,
  so they must).
