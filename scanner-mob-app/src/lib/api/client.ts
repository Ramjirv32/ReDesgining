import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Backend origin resolution.
 *
 * Never hard-code `localhost`: Android emulators reach the host machine on
 * 10.0.2.2 and physical devices need the LAN address. Override with
 * EXPO_PUBLIC_API_BASE_URL (or app.json -> expo.extra.apiBaseUrl).
 */
function resolveBaseUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_BASE_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');

  const extra = (Constants.expoConfig?.extra ?? {}) as { apiBaseUrl?: string };
  if (extra.apiBaseUrl) return String(extra.apiBaseUrl).replace(/\/$/, '');

  if (Platform.OS === 'android') return 'http://10.0.2.2:9000';
  if (Platform.OS === 'ios') return 'http://localhost:9000';
  return 'http://localhost:9000';
}

export const API_BASE_URL = resolveBaseUrl();

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export class NetworkError extends Error {
  code: 'TIMEOUT' | 'NETWORK';

  constructor(
    message = 'Network request failed. Check your connection and try again.',
    code: 'TIMEOUT' | 'NETWORK' = 'NETWORK',
  ) {
    super(message);
    this.name = 'NetworkError';
    this.code = code;
  }
}

let authToken: string | null = null;
let unauthorizedListener: ((failedToken: string) => void) | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export function setUnauthorizedHandler(handler: ((failedToken: string) => void) | null) {
  unauthorizedListener = handler;
  return () => {
    if (unauthorizedListener === handler) unauthorizedListener = null;
  };
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  auth?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
}

// Render cold starts measured at ~24s, so a 45s budget leaves room for one
// cold start on a slow mobile network without hanging the gate queue.
const DEFAULT_TIMEOUT = 45000;

function readErrorMessage(payload: unknown, status: number): string {
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    const message = record.message ?? record.error;
    if (typeof message === 'string' && message.trim()) return message;
  }
  if (status === 401) return 'Your session has expired. Please sign in again.';
  if (status === 403) return 'You do not have access to this resource.';
  if (status === 404) return 'We could not find what you were looking for.';
  if (status === 429) return 'Too many attempts. Please wait a moment and try again.';
  if (status >= 500) return 'Something went wrong on our side. Please try again.';
  return `Request failed (${status}).`;
}

function readErrorCode(payload: unknown): string | undefined {
  if (payload && typeof payload === 'object') {
    const code = (payload as Record<string, unknown>).code;
    if (typeof code === 'string' && code.trim()) return code;
  }
  return undefined;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, auth = false, signal, timeoutMs = DEFAULT_TIMEOUT } = options;

  const controller = new AbortController();
  let timedOut = false;
  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', onAbort);
  }

  const headers: Record<string, string> = { Accept: 'application/json' };
  const requestAuthToken = auth ? authToken : null;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (requestAuthToken) headers.Authorization = `Bearer ${requestAuthToken}`;

  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });

    const text = await response.text();
    let payload: unknown = null;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        if (response.ok) {
          throw new ApiError('The server returned an unexpected response.', response.status);
        }
        payload = { error: text.slice(0, 200) };
      }
    }

    if (!response.ok) {
      if (response.status === 401 && requestAuthToken && authToken === requestAuthToken) {
        unauthorizedListener?.(requestAuthToken);
      }
      throw new ApiError(readErrorMessage(payload, response.status), response.status, readErrorCode(payload));
    }

    return payload as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (signal?.aborted && !timedOut) throw error;
    if (timedOut) {
      throw new NetworkError('The server is taking longer than expected. Please try again.', 'TIMEOUT');
    }
    throw new NetworkError();
  } finally {
    clearTimeout(timeout);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}
