/**
 * Fetch wrapper with automatic 401 (token expiration) handling
 * Intercepts 401 responses and logs out the user automatically
 */
import { clearUserSession } from '../auth/user';
import { getFriendlyErrorMessage } from './errorMapper';

export async function fetchWithAuth<T>(
  url: string,
  options?: RequestInit
): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    ...options,
  });

  let data: any = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }

  // Handle 401 Unauthorized (Expired Token) - Auto logout except for login/otp endpoints
  if (res.status === 401) {
    const isAuthEndpoint = url.includes('/verify-otp') || url.includes('/send-otp') || url.includes('/login');
    if (!isAuthEndpoint) {
      const isBookingFlow =
        typeof window !== 'undefined' && window.location.pathname.includes('/book');
      if (isBookingFlow) {
        // Preserve in-progress booking/cart: do not clear session storage or redirect.
        // Page-level catches match this message to open AuthModal and resume after re-login.
        // The stale readable session cookie may remain until verify-otp overwrites it.
        console.warn('[FetchWithAuth] 401 Unauthorized - Token expired on booking flow, preserving cart');
        console.warn('[FetchWithAuth] URL:', url);
        return Promise.reject(new Error('Your session has expired. Please sign in again to continue.'));
      }
      console.warn('[FetchWithAuth] 401 Unauthorized - Token expired, auto-logging out user');
      console.warn('[FetchWithAuth] URL:', url);
      clearUserSession(true);
      return Promise.reject(new Error('Session expired. Please login again.'));
    }
    throw new Error(getFriendlyErrorMessage(data.error, 'Authentication failed. Please try again.'));
  }

  if (!res.ok) {
    const friendly = getFriendlyErrorMessage(data.error || data.message || `Request failed with status ${res.status}`);
    throw new Error(friendly);
  }
  return data as T;
}

/**
 * Simplified wrapper for GET requests with auth
 */
export async function getWithAuth<T>(url: string): Promise<T> {
  return fetchWithAuth<T>(url, { method: 'GET' });
}

/**
 * Simplified wrapper for POST requests with auth
 */
export async function postWithAuth<T>(
  url: string,
  body: Record<string, unknown>
): Promise<T> {
  return fetchWithAuth<T>(url, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

/**
 * Simplified wrapper for PUT requests with auth
 */
export async function putWithAuth<T>(
  url: string,
  body: Record<string, unknown>
): Promise<T> {
  return fetchWithAuth<T>(url, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
}

/**
 * Simplified wrapper for DELETE requests with auth
 */
export async function deleteWithAuth<T>(url: string): Promise<T> {
  return fetchWithAuth<T>(url, { method: 'DELETE' });
}
