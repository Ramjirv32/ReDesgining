import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
    const { pathname } = request.nextUrl;
    const orgSession =
        request.cookies.get('ticpin_token') ??
        request.cookies.get('ticpin_session') ??
        request.cookies.get('ticpin_session_info');

    // 1. Root dashboard redirect
    if (pathname === '/') {
        if (!orgSession) {
            return NextResponse.redirect(new URL('/list-your-events', request.url));
        }
        return NextResponse.next();
    }

    // 2. Redirect legacy /organizer paths to root /
    if (pathname.startsWith('/organizer') && !pathname.startsWith('/organizer/overview') && !pathname.startsWith('/organizer/profile')) {
        return NextResponse.redirect(new URL('/', request.url));
    }

    // Onboarding / login / signup pages
    const isEventsLoginRoute = pathname === '/list-your-events/Login' || pathname === '/list-your-events/Signin' || pathname === '/list-your-events/otp';

    // Protected setup and editor routes
    const isEventsOrgRoute = pathname.startsWith('/list-your-events/setup') || pathname.startsWith('/events/create') || pathname.startsWith('/events/edit');

    // 3. Redirect logged-in organizers away from login pages to dashboard
    if (orgSession && isEventsLoginRoute) {
        return NextResponse.redirect(new URL('/', request.url));
    }

    // 4. Redirect unauthenticated organizers to their category's login page
    if (!orgSession && isEventsOrgRoute) {
        const search = request.nextUrl.search || '';
        return NextResponse.redirect(new URL(`/list-your-events/Login?redirect=${encodeURIComponent(pathname + search)}`, request.url));
    }

    return NextResponse.next();
}

export const config = {
    // Apply middleware to all relevant routes
    matcher: [
        '/',
        '/organizer/:path*',
        '/list-your-events/:path*',
        '/events/create/:path*',
        '/events/edit/:path*',
    ],
};
