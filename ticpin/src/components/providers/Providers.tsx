'use client';

import React, { useState, useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { getUserSession, clearUserSession } from '@/lib/auth/user';

export default function Providers({ children }: { children: React.ReactNode }) {
    const [queryClient] = useState(() => new QueryClient({
        defaultOptions: {
            queries: {
                staleTime: 10 * 1000,
                retry: 1,
            },
        },
    }));

    useEffect(() => {
        if (typeof window === 'undefined') return;

        const originalFetch = window.fetch;
        let handling401 = false;
        window.fetch = async function (input, init) {
            const urlString = typeof input === 'string'
                ? input
                : input instanceof URL
                ? input.toString()
                : input instanceof Request
                ? input.url
                : '';

            const res = await originalFetch(input, init);

            if (res.status === 401 && !handling401) {
                const isBackendApi = urlString.includes('/backend/api');
                // Auth endpoints return 401 for bad credentials (e.g. wrong
                // OTP) — never treat those as session expiry.
                const isAuthEndpoint =
                    urlString.includes('/send-otp') ||
                    urlString.includes('/verify-otp') ||
                    urlString.includes('/login') ||
                    urlString.includes('/logout');
                // Organizer/scanner/admin sessions are owned by their own
                // apps; a 401 there must not clear the consumer session.
                const isOtherPanelApi =
                    urlString.includes('/api/organizer/') ||
                    urlString.includes('/api/scanner/') ||
                    urlString.includes('/api/admin/') ||
                    urlString.includes('/api/manual-booking/');
                // During booking flows, page-level handling (AuthModal
                // prompts, fetchWithAuth rejection) owns recovery — don't
                // force a redirect or wipe booking state here.
                const onBookingFlow = window.location.pathname.includes('/book');

                if (isBackendApi && !isAuthEndpoint && !isOtherPanelApi && !onBookingFlow && getUserSession()) {
                    handling401 = true;
                    // Same expiry path as fetchWithAuth: clear + redirect to
                    // /login?reason=session_expired (once, via the guard).
                    clearUserSession(true);
                }
            }
            return res;
        };

        return () => {
            window.fetch = originalFetch;
        };
    }, []);

    return (
        <QueryClientProvider client={queryClient}>
            {children}
            <ReactQueryDevtools initialIsOpen={false} />
        </QueryClientProvider>
    );
}
