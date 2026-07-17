import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

function hasNonEmptyCookie(request: NextRequest, name: string): boolean {
    const value = request.cookies.get(name)?.value?.trim();
    return Boolean(value);
}

export function middleware(request: NextRequest) {
    const { pathname } = request.nextUrl;
    const hasOrganizerSession =
        hasNonEmptyCookie(request, 'ticpin_token') ||
        hasNonEmptyCookie(request, '__Host-ticpin_session') ||
        hasNonEmptyCookie(request, 'ticpin_session') ||
        hasNonEmptyCookie(request, 'ticpin_session_info');

    // 1. Root dashboard redirect
    if (pathname === '/') {
        if (!hasOrganizerSession) {
            return NextResponse.redirect(new URL('/list-your-play', request.url));
        }
        return NextResponse.next();
    }

    // 2. Redirect legacy /organizer paths to root /
    if (pathname.startsWith('/organizer') && !pathname.startsWith('/organizer/overview') && !pathname.startsWith('/organizer/profile')) {
        return NextResponse.redirect(new URL('/', request.url));
    }

    // Onboarding / login / signup pages
    const isEventsLoginRoute = pathname === '/list-your-play/Login' || pathname === '/list-your-play/Signin' || pathname === '/list-your-play/otp';

    // Protected setup and editor routes
    const isEventsOrgRoute =
        pathname.startsWith('/list-your-play/setup') ||
        pathname.startsWith('/play/create') ||
        pathname.startsWith('/play/edit') ||
        pathname.startsWith('/ticket-layout-editor');
    const isOrganizerAreaRoute = pathname.startsWith('/organizer/overview') || pathname.startsWith('/organizer/profile');

    // 3. Redirect logged-in organizers away from login pages to dashboard
    if (hasOrganizerSession && isEventsLoginRoute) {
        return NextResponse.redirect(new URL('/', request.url));
    }

    // 4. Redirect unauthenticated organizers to their category's login page
    if (!hasOrganizerSession && (isEventsOrgRoute || isOrganizerAreaRoute)) {
        const search = request.nextUrl.search || '';
        return NextResponse.redirect(new URL(`/list-your-play/Login?redirect=${encodeURIComponent(pathname + search)}`, request.url));
    }

    return NextResponse.next();
}

export const config = {
    // Apply middleware to all relevant routes
    matcher: [
        '/',
        '/organizer/:path*',
        '/list-your-play/:path*',
        '/play/create/:path*',
        '/play/edit/:path*',
        '/ticket-layout-editor/:path*',
    ],
};
