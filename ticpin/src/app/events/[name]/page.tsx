import type { Metadata } from 'next';
import EventDetailClient from './EventDetailClient';
import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { Suspense } from 'react';
import MobileEventDetailsClient from './MobileEventDetailsClient';
import { SERVER_BACKEND_API_BASE } from '@/lib/server-backend';

export const revalidate = 0;
export const dynamic = 'force-dynamic';

interface Artist {
    name: string;
    image_url?: string;
    description?: string;
}

interface FAQ {
    question: string;
    answer: string;
}

interface EventGuide {
    languages?: string[];
    min_age?: number;
    venue_type?: string;
    audience_type?: string;
    is_kid_friendly?: boolean;
    is_pet_friendly?: boolean;
    facilities?: string[];
}

interface TicketCategory {
    name: string;
    price?: number;
    capacity?: number;
    available?: number;
    image_url?: string;
    has_image?: boolean;
}

interface EventData {
    id: string;
    name: string;
    description?: string;
    category?: string;
    sub_category?: string;
    city?: string;
    date?: string;
    time?: string;
    duration?: string;
    venue_name?: string;
    venue_address?: string;
    google_map_link?: string;
    portrait_image_url?: string;
    landscape_image_url?: string;
    gallery_urls?: string[];
    price_starts_from?: number;
    tickets_needed_for?: string;
    artists?: Artist[];
    faqs?: FAQ[];
    guide?: EventGuide;
    status?: string;
    terms?: string;
    event_instructions?: string;
    ticket_categories?: TicketCategory[];
    ticket_open_date?: string;
    ticket_close_date?: string;
    event_end_date?: string;
    timezone?: string;
    total_tickets_available?: number;
    is_sales_paused?: boolean;
    is_canceled?: boolean;
    is_layout_based?: boolean;
    layout_json?: string;
    slug?: string;
    short_url?: string;
    short_code?: string;
}

import { cache } from 'react';

const getEventData = cache(async (name: string): Promise<EventData | null> => {
    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 6000);
        const res = await fetch(`${SERVER_BACKEND_API_BASE}/events/${encodeURIComponent(name)}`, {
            cache: 'no-store',
            signal: controller.signal
        });
        clearTimeout(timeoutId);
        if (!res.ok) return null;
        const data = await res.json();
        if (!data || !data.status || data.status.toLowerCase() !== 'approved') return null;
        return data;
    } catch (error) {
        console.error("Failed to fetch event data:", error);
        return null;
    }
});

export async function generateMetadata({ params }: { params: Promise<{ name: string }> }): Promise<Metadata> {
    const { name } = await params;
    const event = await getEventData(name);
    if (!event) return { title: 'Not Found | Ticpin' };

    const location = (event.city || event.venue_name || '').trim();
    const title = location ? `${event.name} | ${location}` : event.name;
    const description = location
        ? `Buy Tickets for ${event.name} | ${location} on Ticpin`
        : `Buy Tickets for ${event.name} on Ticpin`;

    const images = event.landscape_image_url
        ? [{ url: event.landscape_image_url }]
        : (event.portrait_image_url ? [{ url: event.portrait_image_url }] : []);

    return {
        title: `Book Tickets for ${title} | Ticpin`,
        description,
        openGraph: {
            title,
            description,
            images,
        },
        twitter: {
            card: 'summary_large_image',
            title,
            description,
            images: images.map(i => i.url),
        },
    };
}

const getEventOffers = cache(async (id: string) => {
    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 6000);
        const res = await fetch(`${SERVER_BACKEND_API_BASE}/events/${id}/offers`, {
            cache: 'no-store',
            signal: controller.signal
        });
        clearTimeout(timeoutId);
        if (!res.ok) return [];
        const data = await res.json();
        return Array.isArray(data) ? data : [];
    } catch (error) {
        console.error("Failed to fetch event offers:", error);
        return [];
    }
});

const getMobileEventData = cache(async (id: string) => {
    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 6000);
        const res = await fetch(`${SERVER_BACKEND_API_BASE}/mobile/event/${id}`, {
            cache: 'no-store',
            signal: controller.signal
        });
        clearTimeout(timeoutId);
        if (!res.ok) return null;
        return await res.json();
    } catch (error) {
        console.error("Failed to fetch mobile event data:", error);
        return null;
    }
});

const getEventAvailability = cache(async (id: string): Promise<Record<string, number>> => {
    try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 4000);
        const res = await fetch(`${SERVER_BACKEND_API_BASE}/events/${id}/availability`, {
            cache: 'no-store',
            signal: controller.signal
        });
        clearTimeout(timeoutId);
        if (!res.ok) return {};
        const data = await res.json();
        return data?.booked ?? {};
    } catch {
        return {};
    }
});

export default async function EventDetailPage({ params }: { params: Promise<{ name: string }> }) {
    const { name } = await params;
    let decodedName = name;
    try { decodedName = decodeURIComponent(name); } catch { /* keep raw name */ }

    const headersList = await headers();
    const userAgent = headersList.get('user-agent') || '';
    const isMobile = /mobile/i.test(userAgent);

    const event = await getEventData(decodedName);

    if (!event || !event.status || event.status.toLowerCase() !== 'approved') {
        notFound();
    }

    const [offers, initialBookedMap] = await Promise.all([
        getEventOffers(event.id),
        getEventAvailability(event.id),
    ]);

    return (
        <Suspense fallback={
            <div className="min-h-screen bg-white flex items-center justify-center">
                <div className="w-10 h-10 rounded-full border-4 border-black border-t-transparent animate-spin" />
            </div>
        }>
            <EventDetailClient event={event} id={event.id} offers={offers} initialBookedMap={initialBookedMap} isMobileServer={isMobile} />
        </Suspense>
    );
}

