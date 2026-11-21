const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function slugify(text: string): string {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9 -]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

/** "19:30" -> "7:30 PM" (leaves already-formatted values untouched) */
export function formatTime12h(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (/am|pm/i.test(trimmed)) return trimmed.toUpperCase();
  if (!trimmed.includes(':')) return trimmed;
  const [hStr, mStr] = trimmed.split(':');
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (isNaN(h) || isNaN(m)) return trimmed;
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${m.toString().padStart(2, '0')} ${ampm}`;
}

/** "2026-03-12" -> "12 Mar 2026" */
export function formatEventDate(date?: string, time?: string): string {
  if (!date) return 'Date TBA';
  const d = new Date(date);
  if (isNaN(d.getTime())) return date;
  const t = formatTime12h(time);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}${t ? ` | ${t}` : ''}`;
}

/** "2026-03-12" -> "12 Mar" */
export function formatShortDate(date?: string): string {
  if (!date) return 'Date TBA';
  const d = new Date(date);
  if (isNaN(d.getTime())) return date;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** "2026-03-12" -> "Thu, 12 Mar" (or "Thu, 12 Mar 2026") */
export function formatDateWithDay(date?: string, withYear = false): string {
  if (!date) return 'Date TBA';
  const d = new Date(`${date.slice(0, 10)}T00:00:00`);
  if (isNaN(d.getTime())) return date;
  return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}${withYear ? ` ${d.getFullYear()}` : ''}`;
}

export function formatPrice(value?: number): string {
  if (value === undefined || value === null) return '0';
  return value.toLocaleString('en-IN');
}

export function monthShort(date: string): string {
  const d = new Date(date);
  return isNaN(d.getTime()) ? '' : MONTHS[d.getMonth()].toUpperCase();
}

export function addDays(base: Date, days: number): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  return d;
}

export function toISODate(d: Date): string {
  const copy = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return copy.toISOString().slice(0, 10);
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** next N days as date strip items */
export function buildDateStrip(count = 7, from = new Date()) {
  return Array.from({ length: count }, (_, i) => {
    const d = addDays(from, i);
    return {
      key: toISODate(d),
      label: pad2(d.getDate()),
      day: DAYS[d.getDay()],
      month: MONTHS[d.getMonth()].toUpperCase(),
      fullDate: d,
    };
  });
}

export function minutesToLabel(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60) % 24;
  const m = totalMinutes % 60;
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${pad2(m)} ${ampm}`;
}

/** duration string ("3 hours", "90 mins") -> end time label from a start time */
export function endTimeFrom(start?: string, duration?: string): string {
  if (!start || !duration) return 'TBA';
  const [hStr, mStr] = start.split(':');
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (isNaN(h) || isNaN(m)) return 'TBA';
  const dur = duration.toLowerCase();
  let mins = 0;
  const hourMatch = dur.match(/([\d.]+)\s*(hour|hr)/);
  const minMatch = dur.match(/(\d+)\s*min/);
  if (hourMatch) mins = parseFloat(hourMatch[1]) * 60;
  else if (minMatch) mins = parseInt(minMatch[1], 10);
  else {
    const num = dur.match(/(\d+)/);
    if (num) mins = parseInt(num[1], 10);
  }
  if (mins <= 0) return 'TBA';
  return minutesToLabel(h * 60 + m + mins);
}

export function gatesOpenTime(start?: string, beforeValue = 60, unit = 'Minutes'): string {
  if (!start) return 'TBA';
  const [hStr, mStr] = start.split(':');
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (isNaN(h) || isNaN(m)) return 'TBA';
  const subtract = unit.toLowerCase().startsWith('hour') ? beforeValue * 60 : beforeValue;
  let total = h * 60 + m - subtract;
  if (total < 0) total += 24 * 60;
  return minutesToLabel(total);
}

export function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${pad2(m)}:${pad2(s)}`;
}
