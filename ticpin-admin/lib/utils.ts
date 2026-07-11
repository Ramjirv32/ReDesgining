import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function getMinPrice(
  event: {
    price_starts_from?: number;
    ticket_categories?: Array<{ price?: number; name?: string; capacity?: number }>;
    layout_json?: string;
  },
  bookedMap?: Record<string, number>
) {
  let prices: number[] = [];

  if (event.ticket_categories && event.ticket_categories.length > 0) {
    event.ticket_categories.forEach(cat => {
      if (cat.price !== undefined && cat.price > 0) {
        if (bookedMap && cat.name && cat.capacity !== undefined && cat.capacity > 0) {
          const booked = bookedMap[cat.name] ?? 0;
          if (booked >= cat.capacity) {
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
          if (el.type === 'section' && el.price !== undefined) {
            const p = Number(el.price);
            if (!isNaN(p) && p > 0) {
              if (bookedMap && el.name && el.capacity !== undefined && el.capacity > 0) {
                const booked = bookedMap[el.name] ?? 0;
                if (booked >= el.capacity) {
                  return; // Skip full/sold out layout section
                }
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

  if (prices.length > 0) {
    return Math.min(...prices);
  }
  return event.price_starts_from || 0;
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

export function formatEventDateUTC(iso?: string): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    const day = d.getUTCDate();
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const month = months[d.getUTCMonth()];
    const year = d.getUTCFullYear();
    return `${day} ${month} ${year}`;
  } catch (e) {
    return iso;
  }
}

export function formatEventDateUTCWithDay(iso?: string, short = false): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    const day = d.getUTCDate();
    const year = d.getUTCFullYear();
    
    if (short) {
      const daysShort = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
      const monthsShort = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      const weekday = daysShort[d.getUTCDay()];
      const month = monthsShort[d.getUTCMonth()];
      return `${weekday}, ${day} ${month} ${year}`;
    } else {
      const daysLong = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
      const monthsLong = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
      const weekday = daysLong[d.getUTCDay()];
      const month = monthsLong[d.getUTCMonth()];
      return `${weekday}, ${day} ${month} ${year}`;
    }
  } catch (e) {
    return iso;
  }
}

export function formatTimeTo12Hour(timeStr?: string): string {
  if (!timeStr) return "";
  // Check if it already has AM/PM
  if (/\b(am|pm)\b/i.test(timeStr)) {
    return timeStr.trim();
  }
  try {
    const cleanTime = timeStr.trim();
    // Handles formats like "19:00", "07:30", "19:00:00"
    const parts = cleanTime.split(":");
    if (parts.length >= 2) {
      let hours = parseInt(parts[0], 10);
      const minutes = parseInt(parts[1], 10);
      if (isNaN(hours) || isNaN(minutes)) return cleanTime;
      const ampm = hours >= 12 ? "PM" : "AM";
      hours = hours % 12;
      if (hours === 0) hours = 12;
      const pad = (n: number) => n.toString().padStart(2, '0');
      return `${pad(hours)}:${pad(minutes)} ${ampm}`;
    }
  } catch (e) {
    // ignore
  }
  return timeStr;
}

export function formatDateTimeTo12Hour(dateVal?: any): string {
  if (!dateVal) return "";
  try {
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) {
      // If it is a string like "2026-06-23 19:00", try to replace space with 'T' and retry
      if (typeof dateVal === 'string') {
        const cleaned = dateVal.trim().replace(' ', 'T');
        const d2 = new Date(cleaned);
        if (!isNaN(d2.getTime())) {
          return formatNewDateTo12Hour(d2);
        }
      }
      return String(dateVal);
    }
    return formatNewDateTo12Hour(d);
  } catch (e) {
    return String(dateVal);
  }
}

function formatNewDateTo12Hour(d: Date): string {
  const day = d.getDate().toString().padStart(2, '0');
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const month = months[d.getMonth()];
  const year = d.getFullYear();
  
  let hours = d.getHours();
  const minutes = d.getMinutes().toString().padStart(2, '0');
  const ampm = hours >= 12 ? "PM" : "AM";
  hours = hours % 12;
  if (hours === 0) hours = 12;
  const hourStr = hours.toString().padStart(2, '0');
  
  return `${day} ${month} ${year}, ${hourStr}:${minutes} ${ampm}`;
}

