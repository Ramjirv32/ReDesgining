import type { PlayCustomAvailability, PlayModel, PlayPricingPlan } from '../src/lib/api/models';
import {
  SLOT_MINUTES,
  formatSlotTime,
  generateSlotLabels,
  slotIndexFor,
  slotLabelAt,
  venueHours,
  venueHoursForDate,
} from '../src/lib/playSlots';
import { slotStartMinutes } from '../src/lib/pricing';

/** 2026-11-07 is a Saturday, so these three cover a weekend and a weekday. */
const SATURDAY = '2026-11-07';
const SUNDAY = '2026-11-08';
const MONDAY = '2026-11-09';

/** The backend fallback in `services/booking/play.go:54-55`. */
const FALLBACK = { open: 6 * 60, close: 22 * 60 };

/**
 * `venueHoursForDate` only reads the schedule columns, but `PlayModel` is a wide
 * required-field interface, so build a complete-enough value once.
 */
function play(overrides: Partial<PlayModel> = {}): PlayModel {
  return {
    id: 'play-1',
    name: 'Smash Arena',
    pricing_plans: [],
    custom_availabilities: [],
    courts: [],
    guide: { facilities: [] },
    faqs: [],
    rating: 0,
    price_starts_from: 0,
    status: 'approved',
    ...overrides,
  } as PlayModel;
}

function plan(start: string, end: string): PlayPricingPlan {
  return {
    start_time: start,
    end_time: end,
    price: 800,
    weekend_price: 1200,
    use_weekend_pricing: false,
  };
}

function window(
  fields: Partial<PlayCustomAvailability> & { opening_time: string; closing_time: string },
): PlayCustomAvailability {
  return {
    day: '',
    date: '',
    opening_period: '',
    closing_period: '',
    price: 900,
    ...fields,
  };
}

describe('formatSlotTime / slotLabelAt', () => {
  it('zero-pads the hour, so labels are the canonical form the backend keys locks on', () => {
    // `services/booking/play.go:456-458` builds the advisory-lock key from the
    // raw slot string, so a client label of "6:00 AM" would key a DIFFERENT
    // advisory lock than the server's canonical "06:00 AM".
    expect(formatSlotTime(6 * 60)).toBe('06:00 AM');
    expect(slotLabelAt(6 * 60)).toBe('06:00 AM - 06:30 AM');
    expect(slotLabelAt(18 * 60)).toBe('06:00 PM - 06:30 PM');
  });

  it('renders noon and midnight the way Go does', () => {
    expect(formatSlotTime(0)).toBe('12:00 AM');
    expect(formatSlotTime(12 * 60)).toBe('12:00 PM');
    expect(formatSlotTime(12 * 60 + 30)).toBe('12:30 PM');
    expect(formatSlotTime(23 * 60 + 30)).toBe('11:30 PM');
  });
});

describe('venueHoursForDate precedence', () => {
  it('1. uses a custom window whose `day` matches the requested weekday', () => {
    const venue = play({
      pricing_format: 'custom',
      custom_availabilities: [
        window({ day: 'Monday', opening_time: '17:00', closing_time: '21:00' }),
        window({ day: 'Saturday', opening_time: '09:00', closing_time: '13:00' }),
      ],
    });

    expect(venueHoursForDate(venue, SATURDAY)).toEqual({ open: 540, close: 780 });
    expect(venueHoursForDate(venue, MONDAY)).toEqual({ open: 1020, close: 1260 });
  });

  it('1. matches `day` case-insensitively and ignores surrounding whitespace', () => {
    const venue = play({
      pricing_format: 'custom',
      custom_availabilities: [
        window({ day: '  sAtUrDaY ', opening_time: '10:00', closing_time: '12:00' }),
      ],
    });
    expect(venueHoursForDate(venue, SATURDAY)).toEqual({ open: 600, close: 720 });
  });

  it('1. uses a custom window whose `date` matches exactly, even with no `day`', () => {
    const venue = play({
      pricing_format: 'custom',
      custom_availabilities: [
        window({ date: SUNDAY, opening_time: '10:00', closing_time: '14:00' }),
      ],
    });

    expect(venueHoursForDate(venue, SUNDAY)).toEqual({ open: 600, close: 840 });
    // A different date does not match, so the custom block yields nothing.
    expect(venueHoursForDate(venue, SATURDAY)).toEqual(FALLBACK);
  });

  it('1. takes the FIRST matching window, so array order decides day-vs-date', () => {
    const dayFirst = play({
      pricing_format: 'custom',
      custom_availabilities: [
        window({ day: 'Saturday', opening_time: '06:00', closing_time: '08:00' }),
        window({ date: SATURDAY, opening_time: '20:00', closing_time: '23:00' }),
      ],
    });
    const dateFirst = play({
      pricing_format: 'custom',
      custom_availabilities: [
        window({ date: SATURDAY, opening_time: '20:00', closing_time: '23:00' }),
        window({ day: 'Saturday', opening_time: '06:00', closing_time: '08:00' }),
      ],
    });

    expect(venueHoursForDate(dayFirst, SATURDAY)).toEqual({ open: 360, close: 480 });
    expect(venueHoursForDate(dateFirst, SATURDAY)).toEqual({ open: 1200, close: 1380 });
  });

  it('1. skips a matching window whose close is not after its open', () => {
    const venue = play({
      pricing_format: 'custom',
      custom_availabilities: [
        // `close > open` fails, so the loop continues to the next candidate.
        window({ day: 'Saturday', opening_time: '18:00', closing_time: '10:00' }),
        window({ day: 'Saturday', opening_time: '07:00', closing_time: '09:00' }),
      ],
    });
    expect(venueHoursForDate(venue, SATURDAY)).toEqual({ open: 420, close: 540 });
  });

  it('1. appends opening/closing periods only when they are non-empty', () => {
    const withPeriods = play({
      pricing_format: 'custom',
      custom_availabilities: [
        window({
          day: 'Saturday',
          opening_time: '06:00',
          opening_period: 'PM',
          closing_time: '10:00',
          closing_period: 'PM',
        }),
      ],
    });
    const withoutPeriods = play({
      pricing_format: 'custom',
      custom_availabilities: [
        window({ day: 'Saturday', opening_time: '06:00', closing_time: '10:00' }),
      ],
    });

    // "06:00 PM" -> 18:00, "10:00 PM" -> 22:00.
    expect(venueHoursForDate(withPeriods, SATURDAY)).toEqual({ open: 1080, close: 1320 });
    // Bare "06:00" is read as 24h by `parseScheduleMinutes`.
    expect(venueHoursForDate(withoutPeriods, SATURDAY)).toEqual({ open: 360, close: 600 });
  });

  it('1. ignores the custom block entirely when the date cannot be parsed', () => {
    const venue = play({
      pricing_format: 'custom',
      custom_availabilities: [
        window({ day: 'Saturday', opening_time: '09:00', closing_time: '13:00' }),
      ],
    });
    expect(venueHoursForDate(venue, 'not-a-date')).toEqual(FALLBACK);
  });

  it('1. falls through to `venueHours` when no custom window matches', () => {
    const venue = play({
      pricing_format: 'custom',
      custom_availabilities: [
        window({ day: 'Monday', opening_time: '17:00', closing_time: '21:00' }),
      ],
      pricing_plans: [plan('06:00', '10:00'), plan('16:00', '22:00')],
    });
    // No Saturday window -> the plans union is used instead.
    expect(venueHoursForDate(venue, SATURDAY)).toEqual({ open: 360, close: 1320 });
  });

  it('2. uses `pricing_plans[0]` only when the format is fixed', () => {
    const venue = play({
      pricing_format: 'fixed',
      pricing_plans: [plan('17:00', '23:00'), plan('06:00', '12:00')],
    });
    // The second plan is deliberately narrower/lower; only [0] is consulted.
    expect(venueHoursForDate(venue, MONDAY)).toEqual({ open: 1020, close: 1380 });
  });

  it('2. falls through to the plans union when `pricing_plans[0]` is unusable', () => {
    const venue = play({
      pricing_format: 'fixed',
      pricing_plans: [
        plan('18:00', '09:00'), // close <= open -> rejected
        plan('06:00', '10:00'),
        plan('16:00', '22:00'),
      ],
    });
    expect(venueHoursForDate(venue, MONDAY)).toEqual({ open: 360, close: 1320 });
  });

  it('3. unions every plan window (earliest start, latest end) for other formats', () => {
    const venue = play({
      pricing_format: 'hourly',
      pricing_plans: [plan('06:00', '10:00'), plan('16:00', '22:00')],
    });
    expect(venueHoursForDate(venue, MONDAY)).toEqual({ open: 360, close: 1320 });
    expect(venueHours(venue)).toEqual({ open: 360, close: 1320 });
  });

  it('3. falls back to the legacy `time` column when no plan parses', () => {
    const venue = { ...play(), time: '07:00 AM - 09:00 PM' } as PlayModel;
    expect(venueHoursForDate(venue, MONDAY)).toEqual({ open: 420, close: 1260 });
  });

  it('3. ignores a reversed legacy `time` column', () => {
    const venue = { ...play(), time: '10:00 PM - 06:00 AM' } as PlayModel;
    expect(venueHoursForDate(venue, MONDAY)).toEqual(FALLBACK);
  });

  it('3. falls back to 06:00-22:00 when nothing is configured', () => {
    expect(venueHoursForDate(play(), MONDAY)).toEqual(FALLBACK);
    expect(venueHours(play())).toEqual(FALLBACK);
  });
});

describe('generateSlotLabels', () => {
  it('produces contiguous 30-minute labels and stops at close', () => {
    const labels = generateSlotLabels(360, 1320);

    expect(labels).toHaveLength(32);
    expect(labels[0]).toBe('06:00 AM - 06:30 AM');
    expect(labels[labels.length - 1]).toBe('09:30 PM - 10:00 PM');
    // Every label starts exactly 30 minutes after the previous one.
    labels.forEach((label, index) => {
      expect(slotStartMinutes(label)).toBe(360 + index * SLOT_MINUTES);
    });
  });

  it('emits exactly one label for a single 30-minute window', () => {
    expect(generateSlotLabels(360, 390)).toEqual(['06:00 AM - 06:30 AM']);
  });

  it('emits nothing when the window is shorter than one slot', () => {
    expect(generateSlotLabels(360, 375)).toEqual([]);
    expect(generateSlotLabels(360, 360)).toEqual([]);
    expect(generateSlotLabels(1320, 360)).toEqual([]);
  });

  it('crosses noon without repeating or skipping a slot', () => {
    expect(generateSlotLabels(690, 750)).toEqual([
      '11:30 AM - 12:00 PM',
      '12:00 PM - 12:30 PM',
    ]);
  });
});

describe('slotIndexFor', () => {
  it('returns the grid offset for an on-grid start', () => {
    expect(slotIndexFor(360, 360)).toBe(0);
    expect(slotIndexFor(360, 390)).toBe(1);
    expect(slotIndexFor(360, 720)).toBe(12);
    expect(slotIndexFor(1020, 1080)).toBe(2);
  });

  it('rejects a start before the venue opens', () => {
    expect(slotIndexFor(360, 330)).toBe(-1);
    expect(slotIndexFor(360, 359)).toBe(-1);
    expect(slotIndexFor(1020, 0)).toBe(-1);
  });

  it('rejects an off-grid start', () => {
    expect(slotIndexFor(360, 375)).toBe(-1); // 15 minutes past open
    expect(slotIndexFor(360, 361)).toBe(-1);
    expect(slotIndexFor(360, 389)).toBe(-1);
  });

  it('returns an index PAST the last slot when the start is exactly at close', () => {
    const labels = generateSlotLabels(360, 1320);
    const atClose = slotIndexFor(360, 1320);

    // Not -1: the function only checks the grid alignment, not the grid bounds.
    // Callers must guard with `index + duration <= labels.length`
    // (`services/booking/play.go:523`), otherwise a close-time start looks valid.
    expect(atClose).toBe(32);
    expect(atClose).toBe(labels.length);
    expect(labels[atClose]).toBeUndefined();
  });

  it('round-trips every generated label back to its own index', () => {
    const open = 360;
    const labels = generateSlotLabels(open, 1320);

    labels.forEach((label, index) => {
      const start = slotStartMinutes(label);
      expect(start).not.toBeNull();
      expect(slotIndexFor(open, start as number)).toBe(index);
    });
  });
});
