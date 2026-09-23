'use client';

import React, { useState, useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { getOrganizerSession, clearOrganizerSession } from '@/lib/auth/organizer';

export default function Providers({ children }: { children: React.ReactNode }) {
    const [queryClient] = useState(() => new QueryClient({
        defaultOptions: {
            queries: {
                staleTime: 60 * 1000,
                retry: 1,
            },
        },
    }));

    useEffect(() => {
        if (typeof window === 'undefined') return;

        const originalFetch = window.fetch;
        window.fetch = async function (input, init) {
            const urlString = typeof input === 'string' 
                ? input 
                : input instanceof URL 
                ? input.toString() 
                : input instanceof Request 
                ? input.url 
                : '';
            
            const isOrganizerApi =
                urlString.includes('/backend/api/organizer/') ||
                urlString.includes('/backend/api/scanner/');
            const isOrganizerBootstrapRequest =
                urlString.includes('/backend/api/organizer/me') ||
                urlString.includes('/backend/api/organizer/me/status');
            
            const res = await originalFetch(input, init);
            
            if (res.status === 401 && isOrganizerApi) {
                if (getOrganizerSession() && !isOrganizerBootstrapRequest) {
                    console.warn('[Auth] Received 401 from API. Logging out organizer and redirecting to /list-your-events.');
                    clearOrganizerSession();
                    window.location.href = '/list-your-events';
                } else if (getOrganizerSession() && isOrganizerBootstrapRequest) {
                    console.warn('[Auth] Ignoring transient 401 from organizer bootstrap endpoint.');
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
