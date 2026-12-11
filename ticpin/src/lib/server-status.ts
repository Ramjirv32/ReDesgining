'use client';

import { create } from 'zustand';

interface ServerStatusState {
  isOffline: boolean;
  isChecking: boolean;
  setOffline: (offline: boolean) => void;
  checkHealth: () => Promise<boolean>;
}

export const useServerStatusStore = create<ServerStatusState>((set, get) => ({
  isOffline: false,
  isChecking: false,
  setOffline: (offline: boolean) => set({ isOffline: offline }),
  checkHealth: async () => {
    if (get().isChecking) return !get().isOffline;
    set({ isChecking: true });
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);
    try {
      const res = await window.fetch('/backend/api/health', {
        cache: 'no-store',
        signal: controller.signal,
      });
      const ok = res.ok;
      set({ isOffline: !ok, isChecking: false });
      return ok;
    } catch {
      set({ isOffline: true, isChecking: false });
      return false;
    } finally {
      clearTimeout(timeoutId);
    }
  },
}));

/** Global helper to mark server offline from any network error */
export function markServerOffline() {
  useServerStatusStore.getState().setOffline(true);
}

/** Global helper to mark server online after successful API request */
export function markServerOnline() {
  if (useServerStatusStore.getState().isOffline) {
    useServerStatusStore.getState().setOffline(false);
  }
}

/** Returns true if server is marked offline */
export function isServerOffline(): boolean {
  return useServerStatusStore.getState().isOffline;
}

/**
 * Install one browser-wide monitor so event API calls made through raw fetch,
 * not just shared API helpers, also update the banner state.
 */
export function installServerFetchMonitor(): () => void {
  const target = window as Window & { __ticpinOriginalFetch?: typeof window.fetch };
  if (target.__ticpinOriginalFetch) return () => {};

  const originalFetch = window.fetch.bind(window);
  target.__ticpinOriginalFetch = originalFetch;

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const requestUrl = typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(requestUrl, window.location.origin);
    } catch {
      return originalFetch(input, init);
    }
    const isBackendRequest = parsedUrl.origin === window.location.origin && parsedUrl.pathname.startsWith('/backend/');
    const isHealthRequest = requestUrl.includes('/api/health');

    if (isBackendRequest && !isHealthRequest && isServerOffline()) {
      window.dispatchEvent(new CustomEvent('ticpin-server-offline-action'));
    }

    try {
      const response = await originalFetch(input, init);
      if (isBackendRequest && !isHealthRequest) {
        // Only gateway-level failures mean "server offline". Application 500s
        // (e.g. OTP provider credit exhaustion) must not flip the whole app
        // into offline state — their own handlers surface the real message.
        if (response.status === 502 || response.status === 503 || response.status === 504) {
          markServerOffline();
          window.dispatchEvent(new CustomEvent('ticpin-server-offline-action'));
        } else if (response.status < 500) {
          markServerOnline();
        }
      }
      return response;
    } catch (error) {
      const isAbort = error instanceof DOMException && error.name === 'AbortError';
      if (isBackendRequest && !isHealthRequest && !isAbort) {
        markServerOffline();
        window.dispatchEvent(new CustomEvent('ticpin-server-offline-action'));
      }
      throw error;
    }
  };

  return () => {
    if (window.fetch !== originalFetch) window.fetch = originalFetch;
    delete target.__ticpinOriginalFetch;
  };
}
