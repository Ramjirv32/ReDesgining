import { ApiError, isSlotConflict, setAuthToken } from '../src/lib/api/client';
import {
  fetchActiveLocks,
  lockSlot,
  unlockAllSlots,
  unlockSlot,
} from '../src/lib/api/endpoints';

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

function mockFetchRejects(): { calls: number } {
  const state = { calls: 0 };
  const fn = jest.fn(async () => {
    state.calls += 1;
    throw new TypeError('Network request failed');
  });
  (globalThis as unknown as { fetch: typeof fetch }).fetch = fn as unknown as typeof fetch;
  return state;
}

const PLAY_LOCK = {
  type: 'play' as const,
  referenceId: 'play-1',
  date: '2026-11-10',
  slot: '06:00 PM - 06:30 PM',
  courtName: 'Court 1',
};

beforeEach(() => {
  setAuthToken('test-token');
});

afterEach(() => {
  setAuthToken(null);
});

describe('lockSlot', () => {
  it('POSTs the slot identity and never a lock_key', async () => {
    const { calls } = mockFetch({
      success: true,
      lock: {
        id: 'lock-1',
        lock_key: 'user-1',
        type: 'play',
        reference_id: 'play-1',
        date: '2026-11-10',
        slot: '06:00 PM - 06:30 PM',
        court_name: 'Court 1',
        expires_at: '2026-11-10T18:40:00+05:30',
      },
    });

    const lock = await lockSlot(PLAY_LOCK);

    expect(calls[0].url).toContain('/api/booking/lock');
    expect(calls[0].method).toBe('POST');
    expect(calls[0].body).toEqual({
      type: 'play',
      reference_id: 'play-1',
      date: '2026-11-10',
      slot: '06:00 PM - 06:30 PM',
      court_name: 'Court 1',
    });
    // The backend overwrites `lock_key` with the authenticated user id
    // (`controller/booking/lock.go:25-27`), so the client must not send one.
    expect(calls[0].body).not.toHaveProperty('lock_key');

    expect(lock).toEqual({
      id: 'lock-1',
      lockKey: 'user-1',
      type: 'play',
      referenceId: 'play-1',
      date: '2026-11-10',
      slot: '06:00 PM - 06:30 PM',
      courtName: 'Court 1',
      expiresAt: '2026-11-10T18:40:00+05:30',
    });
  });

  it('sends an empty court_name for non-play locks', async () => {
    const { calls } = mockFetch({ success: true, lock: { id: 'lock-1' } });

    await lockSlot({ type: 'event', referenceId: 'evt-1', date: '2026-11-10', slot: 'GA' });

    expect(calls[0].body).toMatchObject({ court_name: '' });
  });

  it('surfaces a 409 as a slot conflict', async () => {
    mockFetch({ error: 'Slot Unavailable', message: 'This slot is currently unavailable.' }, 409);

    const error = await lockSlot(PLAY_LOCK).catch((err: unknown) => err);

    expect(error).toBeInstanceOf(ApiError);
    expect(isSlotConflict(error)).toBe(true);
    expect((error as ApiError).status).toBe(409);
    expect((error as ApiError).message).toBe('This slot is currently unavailable.');
  });

  it('does not treat any other failure as a conflict', async () => {
    mockFetch({ error: 'Failed to create slot lock' }, 500);

    const error = await lockSlot(PLAY_LOCK).catch((err: unknown) => err);

    expect((error as ApiError).status).toBe(500);
    expect(isSlotConflict(error)).toBe(false);
  });

  it('does not treat a network failure as a conflict', async () => {
    mockFetchRejects();

    const error = await lockSlot(PLAY_LOCK).catch((err: unknown) => err);

    expect(isSlotConflict(error)).toBe(false);
  });

  it('rejects a 200 that carries no usable lock instead of returning a phantom hold', async () => {
    mockFetch({ success: true });

    await expect(lockSlot(PLAY_LOCK)).rejects.toMatchObject({
      status: 502,
      message: expect.stringMatching(/could not be confirmed/i),
    });
  });

  it('ignores a lock object with no id', async () => {
    mockFetch({ success: true, lock: { type: 'play' } });

    await expect(lockSlot(PLAY_LOCK)).rejects.toMatchObject({ status: 502 });
  });
});

describe('unlockSlot', () => {
  it('POSTs the same slot identity as lockSlot', async () => {
    const { calls } = mockFetch({ success: true });

    await unlockSlot(PLAY_LOCK);

    expect(calls[0].url).toContain('/api/booking/unlock');
    expect(calls[0].body).toEqual({
      type: 'play',
      reference_id: 'play-1',
      date: '2026-11-10',
      slot: '06:00 PM - 06:30 PM',
      court_name: 'Court 1',
    });
  });

  it('swallows a server error so a failed release never blocks checkout', async () => {
    mockFetch({ error: 'Failed to remove slot lock' }, 500);

    await expect(unlockSlot(PLAY_LOCK)).resolves.toBeUndefined();
  });

  it('swallows a network failure', async () => {
    mockFetchRejects();

    await expect(unlockSlot(PLAY_LOCK)).resolves.toBeUndefined();
  });

  it('swallows a 401 rather than surfacing it to the release path', async () => {
    mockFetch({ error: 'unauthorized' }, 401);

    await expect(unlockSlot(PLAY_LOCK)).resolves.toBeUndefined();
  });
});

describe('unlockAllSlots', () => {
  it('sends only the category, because the owner comes from the session', async () => {
    const { calls } = mockFetch({ success: true });

    await unlockAllSlots('play');

    expect(calls[0].url).toContain('/api/booking/unlock-all');
    expect(calls[0].body).toEqual({ type: 'play' });
  });

  it('swallows errors', async () => {
    mockFetch({ error: 'nope' }, 500);
    await expect(unlockAllSlots('play')).resolves.toBeUndefined();

    mockFetchRejects();
    await expect(unlockAllSlots('event')).resolves.toBeUndefined();
  });
});

describe('fetchActiveLocks', () => {
  it('normalises the lock list and drops entries with no id', async () => {
    const { calls } = mockFetch({
      success: true,
      locks: [
        {
          id: 'lock-1',
          lock_key: 'user-1',
          type: 'play',
          reference_id: 'play-1',
          date: '2026-11-10',
          slot: '06:00 PM - 06:30 PM',
          court_name: 'Court 1',
        },
        { type: 'play', slot: 'no id here' },
      ],
    });

    const locks = await fetchActiveLocks('play');

    expect(calls[0].url).toContain('/api/booking/lock/status');
    expect(calls[0].url).toContain('type=play');
    expect(locks).toHaveLength(1);
    expect(locks[0]).toMatchObject({ id: 'lock-1', courtName: 'Court 1' });
  });

  it('returns an empty list when the payload has no locks array', async () => {
    mockFetch({ success: true });

    await expect(fetchActiveLocks('play')).resolves.toEqual([]);
  });

  it('propagates errors, because a failed lookup is not "no locks"', async () => {
    mockFetch({ error: 'unauthorized' }, 401);

    await expect(fetchActiveLocks('play')).rejects.toBeInstanceOf(ApiError);
  });
});
