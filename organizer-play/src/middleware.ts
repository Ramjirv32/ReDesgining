import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
    const { pathname } = request.nextUrl;
    const orgSession =
        request.cookies.get('ticpin_token') ??
        request.cookies.get('__Host-ticpin_session') ??
        request.cookies.get('ticpin_session') ??
        request.cookies.get('ticpin_session_info');

    // 1. Root dashboard redirect
    if (pathname === '/') {
        if (!orgSession) {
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
    const isEventsOrgRoute = pathname.startsWith('/list-your-play/setup') || pathname.startsWith('/play/create') || pathname.startsWith('/play/edit');

    // 3. Redirect logged-in organizers away from login pages to dashboard
    if (orgSession && isEventsLoginRoute) {
        return NextResponse.redirect(new URL('/', request.url));
    }

    // 4. Redirect unauthenticated organizers to their category's login page
    if (!orgSession && isEventsOrgRoute) {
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
    ],
};
