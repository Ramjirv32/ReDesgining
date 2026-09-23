// ─── Organizer Session ────────────────────────────────────────────
// Session is stored in backend cookies on VerifyOTP:
//   ticpin_token         — HttpOnly access JWT
//   ticpin_session       — base64 JSON for UI/session bootstrap
//   ticpin_session_info  — client-side mirror used for instant UI updates
//
// The frontend reads/writes ticpin_session_info for UI state.
// clearOrganizerSession() calls the logout endpoint to clear the HttpOnly cookie too.

import { useState, useEffect } from 'react';
import { apiCache } from '@/lib/api/cache';

export interface OrganizerSession {
  id: string;
  email: string;
  /** 'dining' | 'events' | 'play' | 'admin' */
  vertical: string;
  isAdmin: boolean;
  /** Per-category status: "pending" | "approved" | "rejected" */
  categoryStatus?: Record<string, string>;
}

// ── Cookie helpers ─────────────────────────────────────────────────

function getCookieRaw(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(
    new RegExp('(?:^|; )' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '=([^;]*)')
  );
  return match ? match[1] : null;
}

function setCookieRaw(name: string, value: string, days: number) {
  if (typeof document === 'undefined') return;
  const maxAge = days * 24 * 60 * 60;

  // Only use a parent domain for real hostnames, never localhost or IP addresses.
  const host = window.location.hostname;

  const isIpAddress = /^(?:\d{1,3}\.){3}\d{1,3}$/.test(host) || host.includes(':');
  let cookieDomain = '';
  if (!host.startsWith('localhost') && !isIpAddress && host.includes('.')) {
    cookieDomain = '; domain=.' + host.split('.').slice(-2).join('.');
  }

  // On non-HTTPS, don't set Secure flag (but browsers ignore it anyway)
  // On localhost, SameSite=Lax is fine for same-origin requests through proxy
  document.cookie = `${name}=${value}; path=/${cookieDomain}; SameSite=Lax; Max-Age=${maxAge}`;
}

function deleteCookie(name: string) {
  if (typeof document === 'undefined') return;

  const host = window.location.hostname;
  const expires = new Date(0).toUTCString();
  const isIpAddress = /^(?:\d{1,3}\.){3}\d{1,3}$/.test(host) || host.includes(':');

  const combinations: { domain: string; sameSite: 'Lax' | 'Strict' }[] = [
    { domain: '', sameSite: 'Lax' },
    { domain: '', sameSite: 'Strict' },
  ];

  if (!host.startsWith('localhost') && !isIpAddress) {
    combinations.push(
      { domain: host, sameSite: 'Lax' },
      { domain: host, sameSite: 'Strict' }
    );
  }

  if (!host.startsWith('localhost') && !isIpAddress && host.includes('.')) {
    const parentDomain = '.' + host.split('.').slice(-2).join('.');
    combinations.push(
      { domain: parentDomain, sameSite: 'Lax' },
      { domain: parentDomain, sameSite: 'Strict' }
    );
  }

  combinations.forEach(combo => {
    const cookieString = combo.domain
      ? `${name}=; expires=${expires}; path=/; domain=${combo.domain}; SameSite=${combo.sameSite}`
      : `${name}=; expires=${expires}; path=/; SameSite=${combo.sameSite}`;

    document.cookie = cookieString;
    document.cookie = `${cookieString}; Secure`;
  });
}

// ── Public API ─────────────────────────────────────────────────────

/** Read session from ticpin_session_info cookie (set by backend or saveOrganizerSession). */
export function getOrganizerSession(): OrganizerSession | null {
  // CRITICAL FIX: Try client-side cookie first, then backend cookie
  let raw = getCookieRaw('ticpin_session_info');
  
  if (!raw) {
    console.log('[Auth] ticpin_session_info not found, trying ticpin_session');
    raw = getCookieRaw('ticpin_session');
  }
  
  if (!raw) {
    console.log('[Auth] No session cookies found');
    return null;
  }
  
  try {
    // Decode URL-encoded cookie value (e.g. converting %3D back to = for base64 decoding)
    const decodedRaw = decodeURIComponent(raw);
    // Backend uses base64.StdEncoding; atob handles standard base64
    const json = atob(decodedRaw);
    const session = JSON.parse(json) as OrganizerSession;
    console.log('[Auth] Session found:', session);
    
    // If we read from backend cookie, sync it to client-side cookie for persistence
    if (!getCookieRaw('ticpin_session_info') && raw) {
      console.log('[Auth] Syncing backend cookie to client cookie');
      setCookieRaw('ticpin_session_info', raw, 6);
    }
    
    return session;
  } catch (err) {
    console.error('[Auth] Failed to parse session cookie:', err, { raw });
    return null;
  }
}

/**
 * Write the session info cookie.
 * Called by OTP pages after verifyOTP (backend also sets it, but we need the
 * organizer-auth-change event to fire so Navbar re-renders immediately).
 */
export function saveOrganizerSession(session: OrganizerSession): void {
  if (typeof window === 'undefined') return;
  // Cached organizer responses must never survive a login or account switch.
  apiCache.clear();
  const encoded = btoa(JSON.stringify(session));
  setCookieRaw('ticpin_session_info', encoded, 6);
  window.dispatchEvent(new Event('organizer-auth-change'));
}

/** Clear both cookies and sessionStorage, then clear the HttpOnly auth cookie on the server. */
export async function clearOrganizerSession(): Promise<void> {
  if (typeof window === 'undefined') return;

  // Log what we're clearing
  console.log('[Auth] Clearing organizer session...');

  // Clear specific sessionStorage keys used during setup
  const setupKeys = [
    'setup_events',
    'setup_dining',
    'setup_play',
    'ticpin_cart',
    'ticpin_billing_data',
    'ticpin_pending_payment',
    'ticpin_pending_renew',
    'otp_pending_email',
    'otp_pending_type',
  ];

  setupKeys.forEach(key => {
    if (sessionStorage.getItem(key)) {
      // console.debug(`[Auth] Clearing sessionStorage.${key}`);
      sessionStorage.removeItem(key);
    }
  });

  // BUG FIX #1: Clear all booking-related state to prevent data isolation issues
  const bookingKeys = [
    'event_cart',
    'dining_cart',
    'play_cart',
    'payment_attempt',
    'reservation_timer',
    'event_booking_pending',
    'dining_booking_pending',
    'play_booking_pending',
  ];

  bookingKeys.forEach(key => {
    if (sessionStorage.getItem(key)) {
      // console.debug(`[Auth] Clearing booking sessionStorage.${key}`);
      sessionStorage.removeItem(key);
    }
  });

  // BUG FIX #2: Clear lock key to prevent lock key replay attacks
  if (localStorage.getItem('ticpin_lock_key')) {
    // console.debug('[Auth] Clearing ticpin_lock_key from localStorage');
    localStorage.removeItem('ticpin_lock_key');
  }

  // Clear localStorage organizer preferences
  localStorage.removeItem('organizer_preferences');
  apiCache.clear();
  console.debug('[Auth] Cleared organizer_preferences from localStorage');

  // Clear readable UI cookies first so client-side auth checks drop immediately.
  deleteCookie('ticpin_session_info');
  deleteCookie('ticpin_session');
  deleteCookie('active_role');
  console.debug('[Auth] Cleared client-side session cookies');

  try {
    await fetch('/backend/api/organizer/logout', {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
    });
  } catch (err) {
    console.error('[Auth] Organizer Logout API call failed:', err);
  }

  // Notify listeners after local and server-side logout cleanup completes.
  window.dispatchEvent(new Event('organizer-auth-change'));
}

/** Updates a single category status inside the stored session cookie */
export function updateSessionCategoryStatus(category: string, status: string): void {
  const session = getOrganizerSession();
  if (!session) return;
  saveOrganizerSession({
    ...session,
    categoryStatus: { ...(session.categoryStatus ?? {}), [category]: status },
  });
}

/** Updates the email inside the stored session cookie */
export function updateSessionEmail(newEmail: string): void {
  const session = getOrganizerSession();
  if (!session) return;
  saveOrganizerSession({
    ...session,
    email: newEmail,
  });
}

/** Updates the phone inside the stored session cookie if it is the primary login identifier */
export function updateSessionPhone(newPhone: string): void {
  const session = getOrganizerSession();
  if (!session) return;
  // If the session email (identifier) does not contain '@', it means they logged in via phone
  if (session.email && !session.email.includes('@')) {
    saveOrganizerSession({
      ...session,
      email: newPhone,
    });
  }
}

/** React hook to get and track organizer session */
export function useOrganizerSession() {
  const [session, setSession] = useState<OrganizerSession | null>(null);

  useEffect(() => {
    const load = () => setSession(getOrganizerSession());
    load();
    window.addEventListener('organizer-auth-change', load);
    return () => window.removeEventListener('organizer-auth-change', load);
  }, []);

  return session;
}
