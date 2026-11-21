import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const TOKEN_KEY = 'ticpin.auth.token';
const PREFERENCES_KEY = 'ticpin.preferences.v1';

/**
 * Session tokens live in SecureStore on device (Keychain / Keystore).
 * Web has no SecureStore, so it falls back to localStorage for dev previews.
 */
export async function saveToken(token: string | null): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (token) await AsyncStorage.setItem(TOKEN_KEY, token);
      else await AsyncStorage.removeItem(TOKEN_KEY);
      return;
    }
    if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);
    else await SecureStore.deleteItemAsync(TOKEN_KEY);
  } catch {
    /* storage failures must not crash the app */
  }
}

export async function loadToken(): Promise<string | null> {
  try {
    if (Platform.OS === 'web') return await AsyncStorage.getItem(TOKEN_KEY);
    return await SecureStore.getItemAsync(TOKEN_KEY);
  } catch {
    return null;
  }
}

export interface CachedSession {
  id: string;
  name: string;
  phone: string;
  email?: string;
}

const SESSION_KEY = 'ticpin.auth.session';

/** Non-sensitive profile fields cached so a restored token still has a user. */
export async function saveSession(session: CachedSession | null): Promise<void> {
  try {
    if (session) await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else await AsyncStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

export async function loadSession(): Promise<CachedSession | null> {
  try {
    const raw = await AsyncStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedSession>;
    if (!parsed?.id || !parsed?.phone) return null;
    return {
      id: String(parsed.id),
      phone: String(parsed.phone),
      name: parsed.name ? String(parsed.name) : 'Ticpin User',
      email: parsed.email ? String(parsed.email) : undefined,
    };
  } catch {
    return null;
  }
}

export interface Preferences {
  location: string | null;
  /** Billing email remembered across sessions so it is not retyped per booking. */
  email: string | null;
}

export async function savePreferences(patch: Partial<Preferences>): Promise<void> {
  try {
    const current = await loadPreferences();
    await AsyncStorage.setItem(PREFERENCES_KEY, JSON.stringify({ ...current, ...patch }));
  } catch {
    /* ignore */
  }
}

export async function loadPreferences(): Promise<Preferences> {
  try {
    const raw = await AsyncStorage.getItem(PREFERENCES_KEY);
    if (!raw) return { location: null, email: null };
    const parsed = JSON.parse(raw) as Partial<Preferences>;
    return {
      location: parsed.location ?? null,
      email: parsed.email ? String(parsed.email) : null,
    };
  } catch {
    return { location: null, email: null };
  }
}

const PENDING_PAYMENT_KEY = 'ticpin.payment.pending';

export type PendingPaymentType = 'event' | 'play' | 'pass';

/** A checkout that was opened but not yet confirmed, so it can be resumed. */
export interface PendingPayment {
  orderId: string;
  type: PendingPaymentType;
  createdAt: number;
}

export async function savePendingPayment(payment: PendingPayment | null): Promise<void> {
  try {
    if (payment) await AsyncStorage.setItem(PENDING_PAYMENT_KEY, JSON.stringify(payment));
    else await AsyncStorage.removeItem(PENDING_PAYMENT_KEY);
  } catch {
    /* ignore */
  }
}

/** Marks a checkout as in-flight so it can be resumed after a redirect. */
export async function markPaymentPending(
  orderId: string,
  type: PendingPaymentType,
): Promise<void> {
  await savePendingPayment({ orderId, type, createdAt: Date.now() });
}

export async function loadPendingPayment(): Promise<PendingPayment | null> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_PAYMENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingPayment>;
    if (!parsed?.orderId) return null;
    const type = parsed.type === 'play' || parsed.type === 'pass' ? parsed.type : 'event';
    return {
      orderId: String(parsed.orderId),
      type,
      createdAt: Number(parsed.createdAt) || 0,
    };
  } catch {
    return null;
  }
}

const EVENT_RESERVATIONS_KEY = 'ticpin.reservations.v1';

/**
 * A ticket hold the backend owns for one event, remembered across app restarts
 * so the countdown resumes the ORIGINAL expiry instead of restarting at 10:00.
 *
 * This is a hint only: the reservation is always re-verified with
 * `fetchActiveReservation` before it is trusted, because the backend expires
 * holds on its own clock.
 */
export interface StoredEventReservation {
  reservationId: string;
  /** ISO-8601 timestamp straight from the backend. */
  expiresAt?: string;
  updatedAt: number;
}

type EventReservationMap = Record<string, StoredEventReservation>;

async function loadEventReservationMap(): Promise<EventReservationMap> {
  try {
    const raw = await AsyncStorage.getItem(EVENT_RESERVATIONS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const map: EventReservationMap = {};
    for (const [eventId, value] of Object.entries(parsed as Record<string, unknown>)) {
      const record = value as Partial<StoredEventReservation> | null;
      if (!eventId || !record?.reservationId) continue;
      map[eventId] = {
        reservationId: String(record.reservationId),
        expiresAt: record.expiresAt ? String(record.expiresAt) : undefined,
        updatedAt: Number(record.updatedAt) || 0,
      };
    }
    return map;
  } catch {
    return {};
  }
}

/**
 * Writes (or clears, with `null`) the hold remembered for one event. Entries
 * whose window has already closed are dropped so the record cannot grow stale.
 */
export async function saveEventReservation(
  eventId: string,
  reservation: { reservationId: string; expiresAt?: string } | null,
): Promise<void> {
  if (!eventId) return;
  try {
    const map = await loadEventReservationMap();
    const now = Date.now();
    for (const [id, record] of Object.entries(map)) {
      const deadline = record.expiresAt ? Date.parse(record.expiresAt) : Number.NaN;
      if (Number.isFinite(deadline) && deadline <= now) delete map[id];
    }
    if (reservation?.reservationId) {
      map[eventId] = {
        reservationId: reservation.reservationId,
        expiresAt: reservation.expiresAt,
        updatedAt: now,
      };
    } else {
      delete map[eventId];
    }
    if (Object.keys(map).length === 0) await AsyncStorage.removeItem(EVENT_RESERVATIONS_KEY);
    else await AsyncStorage.setItem(EVENT_RESERVATIONS_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

export async function loadEventReservation(eventId: string): Promise<StoredEventReservation | null> {
  if (!eventId) return null;
  try {
    const map = await loadEventReservationMap();
    return map[eventId] ?? null;
  } catch {
    return null;
  }
}

/** Drops every remembered hold — used on sign-out so accounts cannot bleed. */
export async function clearEventReservations(): Promise<void> {
  try {
    await AsyncStorage.removeItem(EVENT_RESERVATIONS_KEY);
  } catch {
    /* ignore */
  }
}

const EVENT_DRAFTS_KEY = 'ticpin.event_drafts.v1';

export async function saveEventDraftTickets(drafts: Record<string, Record<string, number>>): Promise<void> {
  try {
    await AsyncStorage.setItem(EVENT_DRAFTS_KEY, JSON.stringify(drafts));
  } catch {
    /* ignore */
  }
}

export async function loadEventDraftTickets(): Promise<Record<string, Record<string, number>>> {
  try {
    const raw = await AsyncStorage.getItem(EVENT_DRAFTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, Record<string, number>>;
  } catch {
    return {};
  }
}
