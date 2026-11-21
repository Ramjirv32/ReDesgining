import {
  ApiError,
  NetworkError,
  extractSessionToken,
  request,
  setAuthToken,
  setUnauthorizedHandler,
} from '../src/lib/api/client';

afterEach(() => {
  setAuthToken(null);
  setUnauthorizedHandler(null);
  jest.restoreAllMocks();
});

describe('ApiError', () => {
  it('carries the HTTP status and message', () => {
    const error = new ApiError('Ticket bookings have closed for this event', 400);
    expect(error.status).toBe(400);
    expect(error.message).toBe('Ticket bookings have closed for this event');
    expect(error).toBeInstanceOf(Error);
  });
});

describe('NetworkError', () => {
  it('uses a user-facing message by default', () => {
    expect(new NetworkError().message).toMatch(/connection/i);
    expect(new NetworkError().code).toBe('NETWORK');
  });

  it('identifies request timeouts separately from connectivity failures', () => {
    const error = new NetworkError('The server is taking longer than expected. Please try again.', 'TIMEOUT');
    expect(error.code).toBe('TIMEOUT');
    expect(error.message).toMatch(/longer than expected/i);
  });
});

describe('extractSessionToken', () => {
  const headersWith = (value: string | null) =>
    ({
      get: (name: string) => (name.toLowerCase() === 'set-cookie' ? value : null),
    }) as unknown as Headers;

  it('pulls the user JWT out of the Set-Cookie header', () => {
    const token = extractSessionToken(
      headersWith('ticpin_user_token=abc.def.ghi; Path=/; HttpOnly; Max-Age=2592000'),
    );
    expect(token).toBe('abc.def.ghi');
  });

  it('returns null when the cookie is absent', () => {
    expect(extractSessionToken(headersWith(null))).toBeNull();
    expect(extractSessionToken(headersWith('active_role=user; Path=/'))).toBeNull();
  });

  it('decodes URL-encoded tokens', () => {
    expect(extractSessionToken(headersWith('ticpin_user_token=a%2Bb; Path=/'))).toBe('a+b');
  });
});

describe('authenticated request session handling', () => {
  const unauthorizedResponse = () =>
    ({
      ok: false,
      status: 401,
      text: async () => JSON.stringify({ message: 'Your session expired' }),
    }) as Response;

  it('notifies the session owner when an authenticated request returns 401', async () => {
    const onUnauthorized = jest.fn();
    setUnauthorizedHandler(onUnauthorized);
    setAuthToken('token-a');
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(unauthorizedResponse());

    await expect(request('/private', { auth: true })).rejects.toMatchObject({ status: 401 });
    expect(onUnauthorized).toHaveBeenCalledWith('token-a');
  });

  it('does not notify for a 401 from an unauthenticated request', async () => {
    const onUnauthorized = jest.fn();
    setUnauthorizedHandler(onUnauthorized);
    setAuthToken('token-a');
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(unauthorizedResponse());

    await expect(request('/public', { auth: false })).rejects.toMatchObject({ status: 401 });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('ignores a stale 401 after the active token changes', async () => {
    const onUnauthorized = jest.fn();
    setUnauthorizedHandler(onUnauthorized);
    setAuthToken('old-token');
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(unauthorizedResponse());

    const pending = request('/private', { auth: true });
    setAuthToken('new-token');
    await expect(pending).rejects.toMatchObject({ status: 401 });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });
});
