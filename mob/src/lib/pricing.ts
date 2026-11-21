/**
 * Client-side mirror of the backend pricing rules. The server stays authoritative
 * (see `services/pricing/event_pricing.go`); these helpers only exist so the UI can
 * render an estimate while a quote is in flight and never disagree on rounding.
 */

export const EVENT_BOOKING_FEE_RATE = 0.06;
export const PLAY_BOOKING_FEE_RATE = 0.13;
export const GST_RATE = 0.18;

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Booking fee is charged gross, with GST already inside it. */
export function bookingFeeFor(subtotal: number, rate: number): number {
  if (subtotal <= 0) return 0;
  return roundMoney(subtotal * rate);
}

export function platformFeeBeforeGst(fee: number): number {
  return roundMoney(fee / (1 + GST_RATE));
}

export function gstInsideFee(fee: number): number {
  return roundMoney(fee - platformFeeBeforeGst(fee));
}

/** Discounts never exceed the subtotal and never leave a sub-₹1 payable amount. */
export function capDiscount(subtotal: number, discount: number): number {
  const value = Math.max(0, discount);
  if (value >= subtotal) return subtotal;
  if (subtotal - value > 0 && subtotal - value < 1) return Math.max(0, subtotal - 1);
  return roundMoney(value);
}

export function grandTotalFor(
  subtotal: number,
  discount: number,
  fee: number,
  donation = 0,
): number {
  const discounted = subtotal - capDiscount(subtotal, discount);
  const total = roundMoney(discounted + fee + donation);
  if (total > 0 && total < 1) return 1;
  return Math.max(0, total);
}

/* ------------------------------------------------------------ play pricing */

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Mirrors `parseScheduleTimeMins` in controller/booking/play.go. */
export function parseScheduleMinutes(value: string, period = ''): number | null {
  const raw = (value ?? '').trim();
  if (!raw) return null;
  const withPeriod = period ? `${raw} ${period.trim().toUpperCase()}` : raw;

  const twelve = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i.exec(withPeriod);
  if (twelve) {
    let hour = parseInt(twelve[1], 10) % 12;
    if (twelve[3].toUpperCase() === 'PM') hour += 12;
    return hour * 60 + parseInt(twelve[2], 10);
  }

  const twentyFour = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(raw);
  if (twentyFour) {
    return parseInt(twentyFour[1], 10) * 60 + parseInt(twentyFour[2], 10);
  }
  return null;
}

/** Start minute of a slot label like "6:00 PM - 7:00 PM". */
export function slotStartMinutes(label: string): number | null {
  const [start] = (label ?? '').split(' - ');
  return start ? parseScheduleMinutes(start) : null;
}

/**
 * Mirrors `resolveHourlyPriceForSlot`: a custom/fixed schedule can override the
 * court's base price, and the backend validates the order amount against it.
 * Returns 0 when no schedule price applies.
 */
export function resolveHourlyPriceForSlot(
  play: {
    pricing_format?: string;
    pricing_plans?: {
      start_time: string;
      end_time: string;
      price: number;
      weekend_price: number;
      use_weekend_pricing: boolean;
    }[];
    custom_availabilities?: {
      day: string;
      date: string;
      opening_time: string;
      closing_time: string;
      opening_period: string;
      closing_period: string;
      price: number;
    }[];
  },
  date: string,
  slotLabel: string,
): number {
  const parsed = new Date(`${date.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return 0;
  const dayName = WEEKDAYS[parsed.getDay()];
  const isWeekend = parsed.getDay() === 0 || parsed.getDay() === 6;

  const slotStart = slotStartMinutes(slotLabel);
  if (slotStart === null) return 0;

  if (play.pricing_format === 'custom') {
    for (const window of play.custom_availabilities ?? []) {
      const matchesDay = window.day?.toLowerCase() === dayName.toLowerCase();
      const matchesDate = Boolean(window.date?.trim()) && window.date.trim() === date;
      if (!matchesDay && !matchesDate) continue;
      const open = parseScheduleMinutes(window.opening_time, window.opening_period);
      const close = parseScheduleMinutes(window.closing_time, window.closing_period);
      if (open !== null && close !== null && slotStart >= open && slotStart < close && window.price > 0) {
        return window.price;
      }
    }
  }

  if (play.pricing_format === 'fixed') {
    for (const plan of play.pricing_plans ?? []) {
      const open = parseScheduleMinutes(plan.start_time);
      const close = parseScheduleMinutes(plan.end_time);
      if (open === null || close === null || slotStart < open || slotStart >= close) continue;
      if (isWeekend && plan.use_weekend_pricing && plan.weekend_price > 0) return plan.weekend_price;
      if (plan.price > 0) return plan.price;
    }
  }

  return 0;
}
