import AsyncStorage from '@react-native-async-storage/async-storage';

import { ApiError, setAuthToken } from '../src/lib/api/client';
import { fetchActiveReservation } from '../src/lib/api/endpoints';
import {
  clearEventReservations,
  loadEventReservation,
  saveEventReservation,
} from '../src/lib/storage';

jest.mock(
  '@react-native-async-storage/async-storage',
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- jest factory requires the CJS mock
  () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

/** The key `storage.ts` uses for the per-event hold map. */
const RESERVATIONS_KEY = 'ticpin.reservations.v1';

const isoIn = (ms: number) => new Date(Date.now() + ms).toISOString();

interface Captured {
  url: string;
  method: string;
  body: Record<string, unknown> | null;
}

function mockFetch(payload: unknown, status = 200): { calls: Captured[] } {
  const calls: Captured[] = [];
  const fn = jest.fn(async (url: string, init?: RequestInit) => {
    calls.push({
      url: String(url),
      method: String(init?.method ?? 'GET'),
      body: init?.body === undefined ? null : JSON.parse(String(init.body)),
    });
    return {
      ok: status >= 200 && status < 300,
      status,
      text: async () => JSON.stringify(payload),
      headers: { get: () => null },
    } as unknown as Response;
  });
  (globalThis as unknown as { fetch: typeof fetch }).fetch = fn as unknown as typeof fetch;
  return { calls };
}

beforeEach(() => {
  setAuthToken('test-token');
});

afterEach(async () => {
  setAuthToken(null);
  await AsyncStorage.clear();
});

/* -------------------------------------------------------------------------- */
/* c) persisted hold map                                                       */
/* -------------------------------------------------------------------------- */

describe('saveEventReservation / loadEventReservation', () => {
  it('round-trips a hold so the countdown can resume the original window', async () => {
    const expiresAt = isoIn(10 * 60 * 1000);
    await saveEventReservation('evt-1', { reservationId: 'res-1', expiresAt });

    const stored = await loadEventReservation('evt-1');
    expect(stored).not.toBeNull();
    expect(stored?.reservationId).toBe('res-1');
    expect(stored?.expiresAt).toBe(expiresAt);
    expect(stored?.updatedAt).toBeGreaterThan(0);
  });

  it('keeps one event hold when another event is saved', async () => {
    await saveEventReservation('evt-1', { reservationId: 'res-1' });
    await saveEventReservation('evt-2', { reservationId: 'res-2' });

    await expect(loadEventReservation('evt-1')).resolves.toMatchObject({ reservationId: 'res-1' });
    await expect(loadEventReservation('evt-2')).resolves.toMatchObject({ reservationId: 'res-2' });
  });

  it('clears only the event passed as null', async () => {
    await saveEventReservation('evt-1', { reservationId: 'res-1' });
    await saveEventReservation('evt-2', { reservationId: 'res-2' });
    await saveEventReservation('evt-1', null);

    await expect(loadEventReservation('evt-1')).resolves.toBeNull();
    await expect(loadEventReservation('evt-2')).resolves.toMatchObject({ reservationId: 'res-2' });
  });

  it('removes the whole key once the last hold is cleared', async () => {
    await saveEventReservation('evt-1', { reservationId: 'res-1' });
    await saveEventReservation('evt-1', null);

    await expect(AsyncStorage.getItem(RESERVATIONS_KEY)).resolves.toBeNull();
  });

  it('ignores an empty event id instead of writing a junk entry', async () => {
    await saveEventReservation('evt-1', { reservationId: 'res-1' });
    await saveEventReservation('', { reservationId: 'res-junk' });

    const raw = await AsyncStorage.getItem(RESERVATIONS_KEY);
    expect(raw).not.toBeNull();
    expect(JSON.parse(String(raw))).toEqual({
      'evt-1': expect.objectContaining({ reservationId: 'res-1' }),
    });
  });

  it('returns null for an unknown event and for a corrupt payload', async () => {
    await expect(loadEventReservation('missing')).resolves.toBeNull();

    await AsyncStorage.setItem(RESERVATIONS_KEY, 'not-json');
    await expect(loadEventReservation('evt-1')).resolves.toBeNull();

    await AsyncStorage.setItem(RESERVATIONS_KEY, '"a string, not a map"');
    await expect(loadEventReservation('evt-1')).resolves.toBeNull();
  });

  it('drops records that are not shaped like a reservation', async () => {
    await AsyncStorage.setItem(
      RESERVATIONS_KEY,
      JSON.stringify({
        'evt-ok': { reservationId: 'res-ok', expiresAt: isoIn(60_000), updatedAt: 7 },
        'evt-empty': {},
        'evt-null': null,
        'evt-string': 'nope',
        'evt-number': 42,
      }),
    );

    await expect(loadEventReservation('evt-ok')).resolves.toEqual({
      reservationId: 'res-ok',
      expiresAt: expect.any(String),
      updatedAt: 7,
    });
    await expect(loadEventReservation('evt-empty')).resolves.toBeNull();
    await expect(loadEventReservation('evt-null')).resolves.toBeNull();
    await expect(loadEventReservation('evt-string')).resolves.toBeNull();
    await expect(loadEventReservation('evt-number')).resolves.toBeNull();
  });
});

describe('pruning of expired holds', () => {
  it('drops a hold whose window already closed on the next write', async () => {
    await saveEventReservation('evt-expired', {
      reservationId: 'res-expired',
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
    });
    // The write itself prunes expired siblings before inserting.
    await saveEventReservation('evt-live', {
      reservationId: 'res-live',
      expiresAt: isoIn(10 * 60 * 1000),
    });

    await expect(loadEventReservation('evt-expired')).resolves.toBeNull();
    await expect(loadEventReservation('evt-live')).resolves.toMatchObject({
      reservationId: 'res-live',
    });
  });

  it('never prunes a hold that carries no expiry, because it cannot be judged', async () => {
    await saveEventReservation('evt-no-expiry', { reservationId: 'res-1' });
    await saveEventReservation('evt-live', { reservationId: 'res-2', expiresAt: isoIn(60_000) });

    await expect(loadEventReservation('evt-no-expiry')).resolves.toMatchObject({
      reservationId: 'res-1',
    });
  });

  it('keeps a hold whose expiry cannot be parsed', async () => {
    await AsyncStorage.setItem(
      RESERVATIONS_KEY,
      JSON.stringify({
        'evt-garbage': { reservationId: 'res-garbage', expiresAt: 'whenever', updatedAt: 1 },
        'evt-live': { reservationId: 'res-live', expiresAt: isoIn(60_000), updatedAt: 1 },
      }),
    );

    // `Date.parse('whenever')` is NaN, so the record is treated as timeless.
    await expect(loadEventReservation('evt-garbage')).resolves.toMatchObject({
      reservationId: 'res-garbage',
    });
    await saveEventReservation('evt-live', { reservationId: 'res-live', expiresAt: isoIn(60_000) });
    await expect(loadEventReservation('evt-garbage')).resolves.toMatchObject({
      reservationId: 'res-garbage',
    });
  });

  it('still returns an expired hold when it is only read, so callers must check the deadline', async () => {
    // `loadEventReservation` does not prune; the review screen compares
    // `expiresAt` with `Date.now()` itself (`review.tsx:302-303`). This test
    // pins that contract so a future "prune on read" change is deliberate.
    await saveEventReservation('evt-1', {
      reservationId: 'res-1',
      expiresAt: new Date(Date.now() - 1000).toISOString(),
    });

    const stored = await loadEventReservation('evt-1');
    expect(stored?.reservationId).toBe('res-1');
    expect(Date.parse(String(stored?.expiresAt))).toBeLessThan(Date.now());
  });
});

describe('clearEventReservations', () => {
  it('drops every hold so accounts cannot bleed into each other on sign-out', async () => {
    await saveEventReservation('evt-1', { reservationId: 'res-1' });
    await saveEventReservation('evt-2', { reservationId: 'res-2' });

    await clearEventReservations();

    await expect(loadEventReservation('evt-1')).resolves.toBeNull();
    await expect(loadEventReservation('evt-2')).resolves.toBeNull();
    await expect(AsyncStorage.getItem(RESERVATIONS_KEY)).resolves.toBeNull();
  });

  it('is a no-op when nothing is stored', async () => {
    await expect(clearEventReservations()).resolves.toBeUndefined();
  });
});

/* -------------------------------------------------------------------------- */
/* b) + e) server authority: fetchActiveReservation normalisation              */
/* -------------------------------------------------------------------------- */

describe('fetchActiveReservation', () => {
  it('maps `{ active: false }` to null so the caller knows to reserve exactly once', async () => {
    mockFetch({ active: false });

    await expect(
      fetchActiveReservation({ eventId: 'evt-1', userId: 'u-1' }),
    ).resolves.toBeNull();
  });

  it('maps a 404 to null instead of failing the recovery path', async () => {
    mockFetch({ error: 'not found' }, 404);

    await expect(
      fetchActiveReservation({ eventId: 'evt-1', userId: 'u-1' }),
    ).resolves.toBeNull();
  });

  it('adopts a live hold the backend reports', async () => {
    const expiresAt = isoIn(9 * 60 * 1000);
    mockFetch({
      active: true,
      reservation_id: 'res-1',
      expires_at: expiresAt,
      status: 'PENDING',
      tickets: [
        { category: 'VIP', quantity: 2 },
        { category: 'General', quantity: 1 },
      ],
    });

    await expect(
      fetchActiveReservation({ eventId: 'evt-1', userId: 'u-1' }),
    ).resolves.toEqual({
      reservationId: 'res-1',
      expiresAt,
      status: 'PENDING',
      tickets: [
        { category: 'VIP', quantity: 2 },
        { category: 'General', quantity: 1 },
      ],
    });
  });

  it('lets `active: false` win over a reservation id in the same payload', async () => {
    mockFetch({ active: false, reservation_id: 'res-stale' });

    await expect(
      fetchActiveReservation({ eventId: 'evt-1', userId: 'u-1' }),
    ).resolves.toBeNull();
  });

  it('reads a nested reservation object when the flat fields are absent', async () => {
    mockFetch({
      active: true,
      reservation: { id: 'res-nested', status: 'PENDING_PAYMENT' },
      expires_at: isoIn(60_000),
    });

    const active = await fetchActiveReservation({ eventId: 'evt-1', userId: 'u-1' });

    expect(active?.reservationId).toBe('res-nested');
    // Both flat and nested payloads cleanly preserve status
    expect(active?.status).toBe('PENDING_PAYMENT');
  });

  it('returns null when no reservation id can be found at all', async () => {
    mockFetch({ active: true, tickets: [{ category: 'VIP', quantity: 1 }] });

    await expect(
      fetchActiveReservation({ eventId: 'evt-1', userId: 'u-1' }),
    ).resolves.toBeNull();
  });

  it('drops unusable ticket lines rather than trusting them', async () => {
    mockFetch({
      active: true,
      reservation_id: 'res-1',
      tickets: [
        { category: 'VIP', quantity: 2 },
        { category: 'General', quantity: 0 },
        { category: '', quantity: 3 },
        { category: 'Balcony', quantity: 'lots' },
        { category: 'Box', quantity: '4' },
      ],
    });

    const active = await fetchActiveReservation({ eventId: 'evt-1', userId: 'u-1' });
    // Zero, non-numeric and unnamed lines are dropped; a numeric string is coerced.
    expect(active?.tickets).toEqual([
      { category: 'VIP', quantity: 2 },
      { category: 'Box', quantity: 4 },
    ]);
  });

  it('sends event_id and user_id, and only adds reservation_id when given', async () => {
    const { calls } = mockFetch({ active: false });

    await fetchActiveReservation({ eventId: 'evt-1', userId: 'u-1' });
    await fetchActiveReservation({ eventId: 'evt-1', userId: 'u-1', reservationId: 'res-1' });

    expect(calls[0].url).toContain('/api/bookings/events/active-reservation');
    expect(calls[0].url).toContain('event_id=evt-1');
    expect(calls[0].url).toContain('user_id=u-1');
    expect(calls[0].url).not.toContain('reservation_id');
    expect(calls[1].url).toContain('reservation_id=res-1');
  });

  it('propagates a server error so the caller can keep the current hold', async () => {
    mockFetch({ error: 'boom' }, 500);

    await expect(
      fetchActiveReservation({ eventId: 'evt-1', userId: 'u-1' }),
    ).rejects.toBeInstanceOf(ApiError);
  });
});

/*
 * COVERAGE GAP — the "reserve exactly once vs adopt" decision itself is NOT
 * covered here.
 *
 * The rule lives inside the React component `syncHold`
 * (`src/app/events/[name]/book/review.tsx:266-356`):
 *
 *   - a persisted hint is only shown while the server answer is in flight
 *     (`:299-307`), never trusted as the hold;
 *   - `active === null` falls through to `reserveNow(...)` exactly once (`:352`);
 *   - a live `active` is adopted with `applyHold(...)` and never re-reserved
 *     (`:338`);
 *   - `mode === 'foreground'` never opens a new hold (`:342-349`).
 *
 * Testing that needs the screen rendered with `expo-router` / `react-native`
 * providers, i.e. `react-test-renderer`, which is not a dependency of this app
 * (`package.json` has no `react-test-renderer`). Adding it is out of scope, so
 * this file covers only the two pure inputs that feed the decision:
 * `fetchActiveReservation`'s normalisation (above) and the persisted hint map
 * (above). The component branch remains unverified.
 */
