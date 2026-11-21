/**
 * Client-side mirror of the backend's venue opening hours and its 30-minute slot
 * grid. The server stays authoritative (`services/booking/play.go`); these pure
 * helpers only exist so the UI can render the same grid the backend will accept.
 *
 * Mirrored functions:
 *   - `venueHoursForDate` -> `services/booking/play.go:93-130`
 *   - `venueHours`        -> `services/booking/play.go:53-91`
 *   - `generateSlots`     -> `services/booking/play.go:147-153`
 *   - `slotIndex`         -> `services/booking/play.go:136-145`
 *   - `formatTimeMins`    -> `services/booking/play.go:37-49`
 */

import type { PlayModel } from './api/models';
import { parseScheduleMinutes } from './pricing';

/** `slotMin` in `services/booking/play.go:51`. */
export const SLOT_MINUTES = 30;

/** `fallbackOpen` / `fallbackClose` in `services/booking/play.go:54-55`. */
const FALLBACK_OPEN = 6 * 60;
const FALLBACK_CLOSE = 22 * 60;

/** `time.Weekday().String()` — Go always renders English weekday names. */
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export interface VenueHours {
  /** Minutes since midnight. */
  open: number;
  /** Minutes since midnight. */
  close: number;
}

/** `models.Play` also carries a legacy `time` column that the mobile model omits. */
type PlayWithLegacyTime = PlayModel & { time?: string };

/**
 * Mirrors Go's `formatTimeMins`: `%02d:%02d %s`, with `h >= 12 -> PM` and
 * `h % 12 == 0 -> 12` (so noon is `12:00 PM` and midnight is `12:00 AM`).
 * Slot labels MUST use this exact shape — the backend keys locks and occupancy
 * on it (`"HH:MM AM - HH:MM AM"`).
 */
export function formatSlotTime(totalMinutes: number): string {
  const mins = ((totalMinutes % (24 * 60)) + 24 * 60) % (24 * 60);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const period = h >= 12 ? 'PM' : 'AM';
  const displayH = h % 12 === 0 ? 12 : h % 12;
  return `${String(displayH).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

/** The single 30-minute label that starts at `startMin` (`generateSlots` of one step). */
export function slotLabelAt(startMin: number): string {
  return `${formatSlotTime(startMin)} - ${formatSlotTime(startMin + SLOT_MINUTES)}`;
}

/** Mirrors `venueHours` (`services/booking/play.go:53-91`). */
export function venueHours(play: PlayModel): VenueHours {
  const plans = play.pricing_plans ?? [];

  // 1. Pricing plans win: earliest start / latest end across every plan.
  if (plans.length > 0) {
    let earliestStart = 24 * 60;
    let latestEnd = 0;
    for (const plan of plans) {
      const start = parseScheduleMinutes(plan.start_time);
      const end = parseScheduleMinutes(plan.end_time);
      if (start !== null && end !== null) {
        if (start < earliestStart) earliestStart = start;
        if (end > latestEnd) latestEnd = end;
      }
    }
    if (earliestStart < latestEnd) return { open: earliestStart, close: latestEnd };
  }

  // 2. Legacy `time` column ("06:00 AM - 10:00 PM"), split exactly like SplitN.
  const legacy = (play as PlayWithLegacyTime).time ?? '';
  const separator = legacy.indexOf(' - ');
  if (separator >= 0) {
    const open = parseScheduleMinutes(legacy.slice(0, separator));
    const close = parseScheduleMinutes(legacy.slice(separator + 3));
    if (open !== null && close !== null && close > open) return { open, close };
  }

  // 3. Backend fallback.
  return { open: FALLBACK_OPEN, close: FALLBACK_CLOSE };
}

/**
 * Mirrors `venueHoursForDate` (`services/booking/play.go:93-130`).
 *
 * Precedence, verbatim:
 *   1. `pricing_format === "custom"` -> first `custom_availabilities` entry whose
 *      `day` equals the requested weekday (case-insensitive, trimmed) or whose
 *      `date` equals the requested date, with `close > open`.
 *   2. `pricing_format === "fixed"` and plans exist -> `pricing_plans[0]`, when
 *      both times parse and `close > open`.
 *   3. `venueHours` (earliest plan start / latest plan end, then legacy `time`,
 *      then 06:00-22:00).
 *
 * `opening_period` / `closing_period` are appended to the raw time only when the
 * backend would append them (non-empty after trimming).
 */
export function venueHoursForDate(play: PlayModel, date: string): VenueHours {
  const dayKey = date.slice(0, 10);
  const parsed = new Date(`${dayKey}T00:00:00`);
  const dateIsValid = !Number.isNaN(parsed.getTime());

  if (play.pricing_format === 'custom' && dateIsValid) {
    const dayName = WEEKDAYS[parsed.getDay()];
    for (const window of play.custom_availabilities ?? []) {
      const matchesDay = (window.day ?? '').trim().toLowerCase() === dayName.toLowerCase();
      const windowDate = (window.date ?? '').trim();
      const matchesDate = windowDate !== '' && windowDate === dayKey;
      if (!matchesDay && !matchesDate) continue;

      const openRaw = (window.opening_period ?? '').trim()
        ? `${(window.opening_time ?? '').trim()} ${(window.opening_period ?? '').trim()}`
        : window.opening_time;
      const closeRaw = (window.closing_period ?? '').trim()
        ? `${(window.closing_time ?? '').trim()} ${(window.closing_period ?? '').trim()}`
        : window.closing_time;

      const open = parseScheduleMinutes(openRaw ?? '');
      const close = parseScheduleMinutes(closeRaw ?? '');
      if (open !== null && close !== null && close > open) return { open, close };
    }
  }

  if (play.pricing_format === 'fixed') {
    const plan = (play.pricing_plans ?? [])[0];
    if (plan) {
      const open = parseScheduleMinutes(plan.start_time);
      const close = parseScheduleMinutes(plan.end_time);
      if (open !== null && close !== null && close > open) return { open, close };
    }
  }

  return venueHours(play);
}

/** Mirrors `generateSlots` (`services/booking/play.go:147-153`). */
export function generateSlotLabels(open: number, close: number): string[] {
  const labels: string[] = [];
  for (let cur = open; cur + SLOT_MINUTES <= close; cur += SLOT_MINUTES) {
    labels.push(`${formatSlotTime(cur)} - ${formatSlotTime(cur + SLOT_MINUTES)}`);
  }
  return labels;
}

/** Mirrors `slotIndex` (`services/booking/play.go:136-145`); -1 when off-grid. */
export function slotIndexFor(open: number, startMin: number): number {
  if (startMin < open) return -1;
  const remainder = startMin - open;
  if (remainder % SLOT_MINUTES !== 0) return -1;
  return remainder / SLOT_MINUTES;
}
