import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function getMinPrice(
  event: {
    price_starts_from?: number;
    is_sold_out?: boolean;
    ticket_categories?: Array<{ price?: number; name?: string; capacity?: number; available?: number }>;
    layout_json?: string;
  },
  bookedMap?: Record<string, number>
) {
  let prices: number[] = [];
  let hasValidTiers = false;

  if (event.ticket_categories && event.ticket_categories.length > 0) {
    hasValidTiers = true;
    event.ticket_categories.forEach(cat => {
      if (cat.price !== undefined && cat.price > 0) {
        const limit = cat.available !== undefined ? cat.available : cat.capacity;
        if (bookedMap && cat.name && limit !== undefined) {
          const booked = bookedMap[cat.name] ?? 0;
          if (booked >= limit && (limit > 0 || cat.available !== undefined)) {
            return; // Skip full/sold out category
          }
        }
        prices.push(cat.price);
      }
    });
  }

  if (event.layout_json) {
    try {
      const layout = JSON.parse(event.layout_json);
      if (layout && Array.isArray(layout.elements)) {
        layout.elements.forEach((el: any) => {
          if (el.type === 'section' && (el.sectionType === undefined || el.sectionType === 'class') && el.price !== undefined) {
            const p = Number(el.price);
            if (!isNaN(p) && p > 0) {
              hasValidTiers = true;
              // Backend already rewrites layout `available` to remaining seats on detail responses.
              if (el.available !== undefined) {
                if (Number(el.available) > 0) prices.push(p);
                return;
              }
              const limit = el.capacity !== undefined ? Number(el.capacity) : undefined;
              if (bookedMap && el.name && limit !== undefined && limit > 0) {
                const booked = bookedMap[el.name] ?? 0;
                if (booked >= limit) return; // Skip full/sold out layout section
              }
              prices.push(p);
            }
          }
        });
      }
    } catch (e) {
      // ignore
    }
  }

  // If bookedMap is provided and categories/sections were checked but none are available, all are sold out
  if (bookedMap && hasValidTiers && prices.length === 0) {
    return 0;
  }

  if (bookedMap && prices.length > 0) {
    return Math.min(...prices);
  }

  // When bookedMap is not passed, respect backend's dynamically computed price_starts_from (which excludes sold out categories).
  // A present 0 means sold out (or free) per backend is_sold_out — never fall back to the min over ALL tiers incl. sold-out ones.
  if (event.price_starts_from !== undefined) {
    return event.price_starts_from ?? 0;
  }

  if (prices.length > 0) {
    return Math.min(...prices);
  }
  return 0;
}

export function formatPrice(price: number): string {
  if (price % 1 === 0) {
    return price.toLocaleString('en-IN');
  }
  return price.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

export function formatEventDateUTC(iso?: string, timeZone = 'Asia/Kolkata'): string {
  if (!iso) return "";
  try {
    const cleanIso = iso.includes(' ') && !iso.includes('T') ? iso.replace(' ', 'T') : iso;
    const d = new Date(cleanIso);
    if (isNaN(d.getTime())) return iso;
    // Backend stores IST instants (e.g. 2026-12-11T00:00:00+05:30); UTC getters would show the previous day.
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    return `${get('day')} ${get('month')} ${get('year')}`;
  } catch (e) {
    return iso;
  }
}

export function formatEventDateUTCWithDay(iso?: string, short = false, timeZone = 'Asia/Kolkata'): string {
  if (!iso) return "";
  try {
    const cleanIso = iso.includes(' ') && !iso.includes('T') ? iso.replace(' ', 'T') : iso;
    const d = new Date(cleanIso);
    if (isNaN(d.getTime())) return iso;
    // Format in IST (backend event instants are IST-based); UTC getters shift IST-midnight events back a day.
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      weekday: short ? 'short' : 'long',
      day: 'numeric',
      month: short ? 'short' : 'long',
      year: 'numeric',
    }).formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    return `${get('weekday')}, ${get('day')} ${get('month')} ${get('year')}`;
  } catch (e) {
    return iso;
  }
}

export function slugify(text: string): string {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9 -]/g, '')     // Remove non-alphanumeric, non-space, non-hyphen
    .replace(/\s+/g, '-')           // Replace spaces with -
    .replace(/-+/g, '-')            // Squash multiple hyphens
    .replace(/^-+/, '')             // Trim - from start
    .replace(/-+$/, '');            // Trim - from end
}

export function formatTime12hr(timeStr?: string): string {
  if (!timeStr) return '';
  const s = timeStr.trim();
  if (!s) return '';

  // Already 12-hr format: "6:00 PM", "06:00 PM", "6:00PM"
  if (/^\d{1,2}:\d{2}\s*(AM|PM)$/i.test(s)) {
    return s.toUpperCase();
  }

  // 12-hr format without minutes: "6 PM", "6PM"
  const match12NoMin = s.match(/^(\d{1,2})\s*(AM|PM)$/i);
  if (match12NoMin) {
    const h = parseInt(match12NoMin[1], 10);
    const period = match12NoMin[2].toUpperCase();
    return `${h}:00 ${period}`;
  }

  // 24-hr format with minutes or seconds: "18:00", "18:00:00", "09:30"
  const match24 = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (match24) {
    let h = parseInt(match24[1], 10);
    const m = match24[2];
    if (isNaN(h)) return s;
    const period = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${h}:${m} ${period}`;
  }

  // 24-hr hour only: "18", "9"
  const matchHourOnly = s.match(/^(\d{1,2})$/);
  if (matchHourOnly) {
    let h = parseInt(matchHourOnly[1], 10);
    if (isNaN(h) || h < 0 || h > 23) return s;
    const period = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${h}:00 ${period}`;
  }

  return s;
}

