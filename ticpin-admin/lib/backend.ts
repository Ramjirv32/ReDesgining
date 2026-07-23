// In the browser, use the /backend proxy rewrite (same-origin → bypasses origin checks and SameSite:Strict cookies are sent).
// During SSR on the server, call the backend directly.
const isBrowser = typeof window !== 'undefined';

export const BACKEND_ORIGIN = isBrowser
  ? ''  // same-origin: Next.js /backend rewrite handles it
  : (process.env.BACKEND_URL || process.env.NEXT_PUBLIC_BACKEND_URL || 'https://ticpin-backend.politebay-860bc91e.centralindia.azurecontainerapps.io');

export const BACKEND_API_BASE = isBrowser
  ? '/backend/api'  // proxied via next.config.ts rewrites
  : `${BACKEND_ORIGIN}/api`;
