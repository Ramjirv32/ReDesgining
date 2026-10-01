import { BACKEND_API_BASE } from '../backend';
import { handleAdmin401 } from '../auth/admin';

const ADMIN_BASE = `${BACKEND_API_BASE}/admin`;
const NEW_ADMIN_BASE = `${ADMIN_BASE}/newadmin`;
const ORG_BASE = `${BACKEND_API_BASE}/organizer`;

export async function authedAdminFetch(url: string, init?: RequestInit): Promise<Response> {
    const token = typeof window !== 'undefined' ? (window.sessionStorage.getItem('ticpin_newadmin_token') || window.localStorage.getItem('ticpin_newadmin_token')) : null;
    const headers = new Headers(init?.headers);
    if (token && !headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${token}`);
    }

    const res = await fetch(url, {
        ...init,
        headers,
        credentials: 'include',
    });

    if (res.status === 401) {
        handleAdmin401();
    }
    return res;
}

async function adminRequest<T>(path: string, options?: RequestInit): Promise<T> {
    const res = await authedAdminFetch(`${ADMIN_BASE}${path}`, {
        ...options,
        headers: {
            'Content-Type': 'application/json',
            ...(options?.headers ?? {}),
        },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        if (res.status >= 500) {
            throw new Error(data.error ?? 'Admin service is temporarily unavailable. Please try again in a moment.');
        }
        throw new Error(data.error ?? 'Admin request failed');
    }
    return data as T;
}

export function normalizeAdminDateTime(value?: string, endOfDay = false): string | undefined {
    if (!value) return undefined;
    if (value.includes('T')) {
        return value.endsWith('Z') || value.includes('+') || value.includes('-') ? value : `${value}Z`;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        if (endOfDay) {
            return `${value}T23:59:59+05:30`;
        }
        return `${value}T00:00:00+05:30`;
    }
    try {
        const date = new Date(value);
        if (!isNaN(date.getTime())) {
            return date.toISOString();
        }
    } catch {}
    return undefined;
}

// ─── Organizer types ──────────────────────────────────────────────────────────

export interface OrganizerListItem {
    id: string;
    email: string;
    name: string;
    phone?: string;
    isVerified: boolean;
    categoryStatus: Record<string, string>;
    createdAt: string;
    panCardUrl?: string;
    panCardPublicID?: string;
    backupIdentifier?: string;
    backupType?: string;
}

export interface OrganizerDetail {
    organizer: OrganizerListItem;
    setups: Array<{
        id: string;
        category: string;
        orgType: string;
        phone: string;
        bankAccountNo: string;
        bankIfsc: string;
        bankName: string;
        accountHolder: string;
        gstNumber: string;
        pan: string;
        panName: string;
        panCardUrl: string;
        backupEmail: string;
        backupPhone: string;
        updatedAt: string;
        rejectionReason?: string;
        // Agreement signing
        signature?: string;
        signatoryEmail?: string;
        signedAt?: string;
        signedIP?: string;
        agreementPdfUrl?: string;

    }>;
    profile: {
        name?: string;
        phone?: string;
        address?: string;
        country?: string;
        state?: string;
        district?: string;
        profilePhoto?: string;
        accountHolder?: string;
        bankName?: string;
        bankAccountNo?: string;
        bankIfsc?: string;
        pan?: string;
        panName?: string;
        gstNumber?: string;
        backupPhone?: string;
        backupEmail?: string;
        panCardUrl?: string;
        signature?: string;
        agreementPdfUrl?: string;
    };
}

export interface OrganizerListResponse {
    organizers: OrganizerListItem[];
    total: number;
    page: number;
    limit: number;
    pages: number;
    totalPages?: number;
}

export interface AdminStats {
    totalOrganizers: number;
    pendingSetups: number;
    approvedSetups: number;
    rejectedSetups: number;
}

// ─── Listings types ───────────────────────────────────────────────────────────

export type ListingStatus = 'pending' | 'approved' | 'rejected' | 'draft' | '';

export interface AdminListing {
    _id?: string;
    id?: string;
    name?: string;
    description?: string;
    title?: string;
    category?: string;
    sub_category?: string;
    city?: string;
    status: ListingStatus;
    organizer_id?: string;
    organizer_name?: string;
    qr_template_url?: string;
    created_at?: string;
    updated_at?: string;
    createdAt?: string;
    updatedAt?: string;
    // Images
    image?: string;
    images?: string[];
    portrait_image_url?: string;
    landscape_image_url?: string;
    secondary_banner_url?: string;
    card_video_url?: string;
    gallery_urls?: string[];
    // event-specific
    date?: string;
    time?: string;
    opening_time?: string;
    closing_time?: string;
    venue?: string;
    venue_name?: string;
    venue_address?: string;
    google_map_link?: string;
    price_starts_from?: number;
    duration?: string;
    artist_name?: string;
    artists?: Array<{ name: string; description?: string; image_url?: string }>;
    ticket_categories?: Array<{
        name: string;
        price: number;
        capacity: number;
        has_image?: boolean;
        image_url?: string
    }>;
    faqs?: Array<{ question: string; answer: string }>;
    guide?: {
        venue_type?: string;
        audience_type?: string;
        min_age?: number;
        ticket_age_limit?: number;
        ticket_required_above_age?: number;
        languages?: string[];
        is_kid_friendly?: boolean;
        is_pet_friendly?: boolean;
        facilities?: string[];
        gates_open_before?: boolean;
        gates_open_before_value?: number;
        gates_open_before_unit?: string;
        outside_food_allowed?: boolean;
        venue_location_type?: string;
        surface_type?: string;
        cancellations_allowed?: boolean;
        changing_rooms_available?: boolean;
        equipment_rentals_available?: boolean;
        max_duration?: string;
    };
    event_instructions?: string;
    prohibited_items?: string[];
    tickets_needed_for?: string;
    terms?: string;
    // Play format fields
    venue_format?: string;
    slot_duration?: number;
    min_booking_duration?: number;
    weekday_schedules?: Array<{ openTime: string; closeTime: string }>;
    weekend_schedules?: Array<{ openTime: string; closeTime: string }>;
    is_weekend_pricing_different?: boolean;
    weekend_price?: number;
    points_of_contact?: Array<{ name: string; phone?: string; mobile?: string; email: string }>;
    sales_notifications?: Array<{ email: string; mobile: string }>;
    instagram_link?: string;
    youtube_video_url?: string;
    legal_info?: string;
    payment?: {
        organizer_name?: string;
        gstin?: string;
        account_number?: string;
        ifsc?: string;
        account_type?: string;
        mobile?: string;
    };
    // dining-specific
    cuisine?: string;
    address?: string;
    // play-specific
    sport_type?: string;
    price_per_slot?: number;
    courts?: Array<{
        name: string;
        type: string;
        price: number;
        image_url?: string;
    }>;
    is_layout_based?: boolean;
    layout_json?: string;
}

export interface NotificationRecord {
    id: string;
    title: string;
    description: string;
    image_url: string;
    target_type: 'all_users' | 'all_organizers' | 'selected_users' | 'selected_organizers' | 'both';
    recipient_ids?: string[];
    recipient_details?: Array<{
        id: string;
        name?: string;
        email?: string;
        phone?: string;
        type: 'user' | 'organizer';
    }>;
    created_at: string;
    sender?: string; // Admin who sent the notification
}

export interface NotificationAudienceRequest {
    target_type:
    | 'all_users'
    | 'all_organizers'
    | 'both'
    | 'selected_users'
    | 'selected_organizers'
    | 'entity_booked_users'
    | 'entity_non_booked_users';
    recipient_ids?: string[];
    category?: 'event' | 'play' | 'dining';
    entity_id?: string;
    entity_name?: string;
    audience_mode?: 'booked_users' | 'non_booked_users';
    booking_statuses?: string[];
    date_filter?: string;
    title?: string;
    description?: string;
    image_url?: string;
}

export interface NotificationAudiencePreview {
    count: number;
    recipients: Array<{
        id: string;
        name?: string;
        email?: string;
        phone?: string;
        type: 'user' | 'organizer';
    }>;
    summary: Record<string, unknown>;
}

// ─── Offer & Coupon types ─────────────────────────────────────────────────────

export interface CreateOfferPayload {
    title: string;
    description: string;
    image?: File;  // optional image file
    discount_type: 'percent' | 'flat';
    discount_value: number;
    applies_to: 'event' | 'play' | 'dining';
    entity_ids?: string[];   // one or more listing IDs
    valid_until: string;
}

export interface CreateCouponPayload {
    code: string;
    description?: string;
    category: 'event' | 'play' | 'dining';
    discount_type: 'percent' | 'flat';
    discount_value: number;
    valid_from: string;
    valid_until: string;
    max_uses: number;
    entity_ids?: string[];
    user_ids?: string[];     // optional — empty = global (all users)
    is_public?: boolean;
}

export interface OfferRecord {
    id: string;
    title: string;
    description: string;
    image?: string;  // Cloudinary URL
    discount_type: 'percent' | 'flat';
    discount_value: number;
    applies_to: string;
    entity_ids?: string[];
    valid_until: string;
    is_active: boolean;
    created_at: string;
}

export interface CouponRecord {
    id: string;
    code: string;
    description?: string;
    category: string;
    discount_type: 'percent' | 'flat';
    discount_value: number;
    valid_from: string;
    valid_until: string;
    max_uses: number;
    used_count: number;
    is_active: boolean;
    is_public: boolean;
    created_at: string;
    user_id?: string;
    user_ids?: (string | { $oid: string })[];
    entity_ids?: string[];
}

export interface UserRecord {
    id: string;
    name: string;
    phone: string;
    email?: string;
    profilePhoto?: string;
    createdAt?: string;
    bookings?: UserBooking[];
}

export interface UserBooking {
    id: string;
    type: 'dining' | 'event' | 'play';
    entityName: string;
    entity_id: string;
    status: 'confirmed' | 'cancelled' | 'completed';
    bookingDate: string;
    amount?: number;
    createdAt: string;
}

export interface BenefitCounter {
    total: number;
    used: number;
    remaining: number;
}

export interface PassRecord {
    id: string;
    user_id: string;
    user_name?: string;
    user_phone?: string;
    payment_id: string;
    price: number;
    status: string;
    start_date: string;
    end_date: string;
    benefits: {
        turf_bookings: BenefitCounter;
        dining_vouchers: BenefitCounter & { value_each: number };
        events_discount_active: boolean;
    };
    createdAt: string;
}

export type UserPreferenceCategory = 'events' | 'play' | 'dining';

export interface UserPreferenceItem {
    id: string;
    name: string;
    category: UserPreferenceCategory;
    city: string;
    organizer: string;
    organizerEmail: string;
    totalLikes: number;
    rating: number;
    bookings: number;
    searches: number;
    repeatUsers: number;
    conversionRate: number;
    trend: string;
    tags: string[];
}

export interface UserPreferencesResponse {
    data: {
        items: UserPreferenceItem[];
    };
}

// ─── Admin API ────────────────────────────────────────────────────────────────

export const adminApi = {

    // ── Auth ──────────────────────────────────────────────────────────────────

    /** POST /api/admin/login */
    login: (email: string, password: string) =>
        adminRequest<{ message: string; email: string }>('/login', {
            method: 'POST',
            body: JSON.stringify({ email, password }),
        }),

    /** POST /api/organizer/logout — clear session cookie */
    logout: async () => {
        try {
            await fetch('/backend/api/organizer/logout', { method: 'POST', credentials: 'include' });
        } catch (_e) { }
        if (typeof window !== 'undefined') {
            const { clearOrganizerSession } = await import('@/lib/auth/organizer');
            clearOrganizerSession();
        }
    },

    // ── Stats ─────────────────────────────────────────────────────────────────

    /** GET /api/admin/stats */
    getStats: () => adminRequest<AdminStats>('/stats'),

    // ── Organizers ────────────────────────────────────────────────────────────

    /** GET /api/admin/organizers?page=&limit=&status= */
    listOrganizers: (page = 1, limit = 20, status?: string) => {
        let url = `/organizers?page=${page}&limit=${limit}`;
        if (status) url += `&status=${status}`;
        return adminRequest<OrganizerListResponse>(url);
    },

    /** GET /api/admin/organizers/:id */
    getOrganizerDetail: (id: string) =>
        adminRequest<OrganizerDetail>(`/organizers/${id}`),

    /** PUT /api/admin/organizers/:id/status */
    updateCategoryStatus: (
        id: string,
        category: string,
        status: 'approved' | 'rejected' | 'pending',
        reason?: string,
    ) =>
        adminRequest<{ message: string; category: string; status: string }>(
            `/organizers/${id}/status`,
            { method: 'PUT', body: JSON.stringify({ category, status, reason }) },
        ),

    /** PUT /api/admin/organizers/:id */
    updateOrganizer: (id: string, payload: any) =>
        adminRequest<{ message: string }>(`/organizers/${id}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
        }),

    /** GET /api/admin/organizers/:id/pan-card */
    getOrganizerPanCard: (id: string) =>
        adminRequest<{
            url: string;
            expires_in: number;
            organizer_name?: string;
            uploaded_at?: string;
            status?: string;
            is_legacy?: boolean;
        }>(`/organizers/${id}/pan-card`),

    /** POST /api/admin/organizers/:id/pan-card */
    uploadOrganizerPanCard: async (id: string, file: File) => {
        const form = new FormData();
        form.append('pan_card', file);
        const res = await authedAdminFetch(`${ADMIN_BASE}/organizers/${id}/pan-card`, {
            method: 'POST',
            body: form,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? 'Failed to upload PAN card');
        return data as { message: string; public_id?: string; uploaded_at?: string };
    },

    /** DELETE /api/admin/organizers/:id/pan-card */
    deleteOrganizerPanCard: (id: string) =>
        adminRequest<{ message: string }>(`/organizers/${id}/pan-card`, {
            method: 'DELETE',
        }),

    getOrganizerAgreementPreviewUrl: (id: string, category: string) => {
        const token = typeof window !== 'undefined' ? window.sessionStorage.getItem('ticpin_newadmin_token') || '' : '';
        return `${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:9000'}/api/admin/organizers/${id}/agreement/${category}?admin_token=${encodeURIComponent(token)}`;
    },

    getOrganizerPANDocPreviewUrl: (id: string) => {
        const token = typeof window !== 'undefined' ? window.sessionStorage.getItem('ticpin_newadmin_token') || '' : '';
        return `${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:9000'}/api/admin/organizers/${id}/pan-doc?admin_token=${encodeURIComponent(token)}`;
    },

    /** DELETE /api/admin/organizers/:id */
    deleteOrganizer: (id: string) =>
        adminRequest<{ message: string }>(`/organizers/${id}`, { method: 'DELETE' }),

    // ── Events ────────────────────────────────────────────────────────────────

    /** GET /api/admin/events */
    listEvents: async (): Promise<AdminListing[]> => {
        const res = await adminRequest<{ data: AdminListing[] } | AdminListing[]>('/events');
        return Array.isArray(res) ? res : (res as { data: AdminListing[] }).data ?? [];
    },

    /** PUT /api/admin/events/:id/status */
    updateEventStatus: (id: string, status: ListingStatus) =>
        adminRequest<{ message: string; status: string }>(`/events/${id}/status`, {
            method: 'PUT',
            body: JSON.stringify({ status }),
        }),

    /** PUT /api/admin/events/:id */
    updateEvent: (id: string, payload: Partial<AdminListing>) =>
        adminRequest<{ message: string }>(`/events/${id}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
        }),

    /** DELETE /api/admin/events/:id */
    deleteEvent: (id: string) =>
        adminRequest<{ message: string }>(`/events/${id}`, { method: 'DELETE' }),

    // ── Dining ────────────────────────────────────────────────────────────────

    /** GET /api/admin/dining */
    listDining: async (): Promise<AdminListing[]> => {
        const res = await adminRequest<{ data: AdminListing[] } | AdminListing[]>('/dining');
        return Array.isArray(res) ? res : (res as { data: AdminListing[] }).data ?? [];
    },

    /** PUT /api/admin/dining/:id/status */
    updateDiningStatus: (id: string, status: ListingStatus) =>
        adminRequest<{ message: string; status: string }>(`/dining/${id}/status`, {
            method: 'PUT',
            body: JSON.stringify({ status }),
        }),

    /** PUT /api/admin/dining/:id */
    updateDining: (id: string, payload: Partial<AdminListing>) =>
        adminRequest<{ message: string }>(`/dining/${id}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
        }),

    /** DELETE /api/admin/dining/:id */
    deleteDining: (id: string) =>
        adminRequest<{ message: string }>(`/dining/${id}`, { method: 'DELETE' }),

    // ── Play ──────────────────────────────────────────────────────────────────

    /** GET /api/admin/play */
    listPlay: async (): Promise<AdminListing[]> => {
        const res = await adminRequest<{ data: AdminListing[] } | AdminListing[]>('/play');
        return Array.isArray(res) ? res : (res as { data: AdminListing[] }).data ?? [];
    },

    /** GET /api/admin/play/:id */
    getPlayById: (id: string) =>
        adminRequest<AdminListing>(`/play/${id}`),

    /** PUT /api/admin/play/:id/status */
    updatePlayStatus: (id: string, status: ListingStatus) =>
        adminRequest<{ message: string; status: string }>(`/play/${id}/status`, {
            method: 'PUT',
            body: JSON.stringify({ status }),
        }),

    /** PUT /api/admin/play/:id */
    updatePlay: (id: string, payload: Partial<AdminListing>) =>
        adminRequest<{ message: string }>(`/play/${id}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
        }),

    /** DELETE /api/admin/play/:id */
    deletePlay: (id: string) =>
        adminRequest<{ message: string }>(`/play/${id}`, { method: 'DELETE' }),

    // ── Offers ────────────────────────────────────────────────────────────────

    /** POST /api/admin/offers */
    createOffer: async (payload: CreateOfferPayload): Promise<OfferRecord> => {
        const formData = new FormData();
        for (const key in payload) {
            if (Object.prototype.hasOwnProperty.call(payload, key)) {
                const value = payload[key as keyof CreateOfferPayload];
                if (value === undefined || value === null) continue;

                if (key === 'image') {
                    if (value instanceof File) {
                        formData.append(key, value);
                    }
                } else if (key === 'valid_until') {
                    formData.append(key, normalizeAdminDateTime(String(value), true) ?? String(value));
                } else if (Array.isArray(value)) {
                    value.forEach(v => formData.append(key, String(v)));
                } else {
                    formData.append(key, String(value));
                }
            }
        }

        const res = await authedAdminFetch(`${ADMIN_BASE}/offers`, {
            method: 'POST',
            body: formData,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? 'Failed to create offer');
        return data.offer;
    },

    /** GET /api/admin/offers */
    listOffers: () => adminRequest<OfferRecord[]>('/offers'),

    /** PUT /api/admin/offers/:id */
    updateOffer: async (id: string, payload: Partial<CreateOfferPayload> & { is_active?: boolean }): Promise<{ message: string }> => {
        const formData = new FormData();
        if (payload.title) formData.append('title', payload.title);
        if (payload.description) formData.append('description', payload.description);
        if (payload.discount_type) formData.append('discount_type', payload.discount_type);
        if (payload.discount_value !== undefined) formData.append('discount_value', String(payload.discount_value));
        if (payload.applies_to) formData.append('applies_to', payload.applies_to);
        if (payload.valid_until) formData.append('valid_until', normalizeAdminDateTime(payload.valid_until, true) ?? payload.valid_until);
        if (payload.is_active !== undefined) formData.append('is_active', String(payload.is_active));

        if (payload.entity_ids) {
            payload.entity_ids.forEach(eid => formData.append('entity_ids', eid));
        }
        if (payload.image) {
            formData.append('image', payload.image);
        }

        const res = await authedAdminFetch(`${ADMIN_BASE}/offers/${id}`, {
            method: 'PUT',
            body: formData,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? 'Failed to update offer');
        return data as { message: string };
    },

    /** DELETE /api/admin/offers/:id */
    deleteOffer: (id: string) => adminRequest<{ message: string }>(`/offers/${id}`, { method: 'DELETE' }),

    // ── Coupons ───────────────────────────────────────────────────────────────

    /** POST /api/admin/coupons */
    createCoupon: async (payload: CreateCouponPayload): Promise<CouponRecord> => {
        const res = await adminRequest<{ message: string; coupon: CouponRecord }>('/coupons', {
            method: 'POST',
            body: JSON.stringify(payload),
        });
        return res.coupon;
    },

    /** GET /api/admin/coupons */
    listCoupons: () => adminRequest<{ data: CouponRecord[], next_cursor: string }>('/coupons'),

    /** PUT /api/admin/coupons/:id */
    updateCoupon: (id: string, payload: Partial<CreateCouponPayload> & { is_active?: boolean }) =>
        adminRequest<{ message: string }>(`/coupons/${id}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
        }),

    /** DELETE /api/admin/coupons/:id */
    deleteCoupon: (id: string) => adminRequest<{ message: string }>(`/coupons/${id}`, { method: 'DELETE' }),

    /** GET /api/coupons/:category — get active coupons for a category (public) */
    getCouponsByCategory: (category: string) =>
        fetch(`/backend/api/coupons/${category}`)
            .then(res => res.json())
            .then(data => data as CouponRecord[])
            .catch(() => []),

    /** GET /api/offers/:category — get active offers for a category (public) */
    getOffersByCategory: (category: string) =>
        fetch(`/backend/api/offers/${category}`)
            .then(res => res.json())
            .then(data => data as OfferRecord[])
            .catch(() => []),

    /** GET /api/admin/users — for coupon user-selector */
    listUsers: () => adminRequest<UserRecord[]>('/users'),

    /** GET /api/admin/users/preferences */
    getUserPreferences: (limit = 50) =>
        adminRequest<UserPreferencesResponse>(`/users/preferences?limit=${limit}`),

    /** GET /api/admin/users/:id/details */
    getUserDetails: (id: string) => adminRequest<UserRecord>(`/users/${id}/details`),

    /** PUT /api/admin/users/:id */
    updateUser: (id: string, payload: Partial<UserRecord>) =>
        adminRequest<{ message: string }>(`/users/${id}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
        }),

    /** DELETE /api/admin/users/:id */
    deleteUser: (id: string) =>
        adminRequest<{ message: string }>(`/users/${id}`, { method: 'DELETE' }),

    // ── Notifications ─────────────────────────────────────────────────────────

    /** POST /api/admin/notifications */
    sendNotification: (n: Partial<NotificationRecord>) =>
        adminRequest<{ message: string; notification: NotificationRecord }>('/notifications', {
            method: 'POST',
            body: JSON.stringify(n),
        }),

    /** GET /api/admin/notifications */
    listNotifications: () => adminRequest<NotificationRecord[]>('/notifications'),

    // ── Ticpin Pass ────────────────────────────────────────────────────────────

    /** GET /api/admin/passes */
    listPasses: (status?: string) => adminRequest<PassRecord[]>(`/passes${status ? `?status=${status}` : ''}`),

    /** POST /api/admin/passes */
    createAdminPass: (payload: { user_id: string; duration_months: number; price: number }) =>
        adminRequest<PassRecord>('/passes', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),

    /** PUT /api/admin/passes/:id */
    updateAdminPass: (id: string, payload: any) =>
        adminRequest<{ message: string }>(`/passes/${id}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
        }),

    /** DELETE /api/admin/passes/:id */
    deleteAdminPass: (id: string) => adminRequest<{ message: string }>(`/passes/${id}`, { method: 'DELETE' }),

    /** POST /api/admin/passes/:id/renew */
    renewAdminPass: (id: string, duration_months: number) =>
        adminRequest<{ message: string; new_expiry: string }>(`/passes/${id}/renew`, {
            method: 'POST',
            body: JSON.stringify({ duration_months }),
        }),

    /** GET /api/admin/passes/eligible-users */
    listEligiblePassUsers: () => adminRequest<Array<{ id: string; name: string; phone: string }>>('/passes/eligible-users'),

    /** GET /api/admin/passes/search-users?q= */
    searchPassUsers: (q: string) => adminRequest<Array<{ id: string; name: string; phone: string }>>(`/passes/search-users?q=${q}`),

    /** GET /api/admin/receipt-verification/items */
    getReceiptVerificationItems: (category: string) =>
        adminRequest<Array<{ id: string; name: string }>>(`/receipt-verification/items?category=${category}`),

    /** GET /api/admin/receipt-verification/bookings */
    getReceiptVerificationBookings: (category: string, itemId: string) =>
        adminRequest<Array<any>>(`/receipt-verification/bookings?category=${category}&itemId=${itemId}`),

    /** POST /api/admin/receipt-verification/approve */
    approveReceiptVerification: (category: string, bookingId: string) =>
        adminRequest<{ message: string }>('/receipt-verification/approve', {
            method: 'POST',
            body: JSON.stringify({ category, bookingId }),
        }),
};

// ─── Media upload ─────────────────────────────────────────────────────────────

/** Upload a media file to Cloudinary via the organizer upload endpoint */
export async function uploadMedia(file: File): Promise<string> {
    const form = new FormData();
    form.append('file', file);
    const res = await authedAdminFetch(`${ORG_BASE}/upload-media`, {
        method: 'POST',
        body: form,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? 'Upload failed');
    return data.url as string;
}

export async function uploadAdminMedia(file: File): Promise<string> {
    const form = new FormData();
    form.append('file', file);
    const res = await authedAdminFetch(`${NEW_ADMIN_BASE}/upload-media`, {
        method: 'POST',
        body: form,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? 'Admin upload failed');
    return data.url as string;
}

export const newAdminApi = {
    // Events
    listEvents: (page = 1, limit = 20, search = '') =>
        adminRequest<{ data: any[]; total: number; page: number; limit: number; totalPages: number }>(
            `/newadmin/events?page=${page}&limit=${limit}&search=${encodeURIComponent(search)}`
        ),
    getEvent: (id: string) => adminRequest<any>(`/newadmin/events/${id}`),
    createEvent: (payload: any) => adminRequest<{ message: string; data: any }>('/newadmin/events', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    updateEvent: (id: string, payload: any) => adminRequest<{ message: string; data: any }>(`/newadmin/events/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
    }),
    deleteEvent: (id: string) => adminRequest<{ message: string }>(`/newadmin/events/${id}`, {
        method: 'DELETE',
    }),
    // Event Ops
    updateEventStatus: (id: string, status: string, reason?: string) =>
        adminRequest<{ message: string; data: any }>(`/newadmin/events/${id}/status`, {
            method: 'PUT',
            body: JSON.stringify({ status, reason }),
        }),
    updateEventSales: (id: string, payload: { is_sales_paused: boolean; is_canceled: boolean }) =>
        adminRequest<{ message: string; data: any }>(`/newadmin/events/${id}/sales`, {
            method: 'PUT',
            body: JSON.stringify(payload),
        }),
    listEventBookings: (id: string, page = 1, limit = 50, search = '', status = '') =>
        adminRequest<{ data: any[]; total: number; page: number; limit: number }>(
            `/newadmin/events/${id}/bookings?page=${page}&limit=${limit}&search=${encodeURIComponent(search)}&status=${encodeURIComponent(status)}`
        ),
    getEventFinancials: (id: string) => adminRequest<any>(`/newadmin/events/${id}/financials`),
    getEventInventory: (id: string) => adminRequest<any>(`/newadmin/events/${id}/inventory`),
    getEventOperations: (id: string) => adminRequest<any>(`/newadmin/events/${id}/operations`),
    replaceEventTicketCategories: (id: string, ticket_categories: any[]) =>
        adminRequest<{ message: string; data: any }>(`/newadmin/events/${id}/ticket-categories`, {
            method: 'PUT',
            body: JSON.stringify({ ticket_categories }),
        }),
    listEventGates: (id: string) => adminRequest<any[]>(`/newadmin/events/${id}/gates`),
    createEventGate: (id: string, name: string) =>
        adminRequest<{ message: string; data: any }>(`/newadmin/events/${id}/gates`, {
            method: 'POST',
            body: JSON.stringify({ name }),
        }),
    deleteEventGate: (id: string, gateId: string) =>
        adminRequest<{ message: string }>(`/newadmin/events/${id}/gates/${gateId}`, { method: 'DELETE' }),
    listEventVerifiers: (id: string) => adminRequest<any[]>(`/newadmin/events/${id}/verifiers`),
    createEventVerifier: (id: string, payload: { name: string; phone: string; gate: string }) =>
        adminRequest<{ message: string; data: any; temp_key?: string }>(`/newadmin/events/${id}/verifiers`, {
            method: 'POST',
            body: JSON.stringify(payload),
        }),
    deleteEventVerifier: (id: string, phone: string) =>
        adminRequest<{ message: string }>(`/newadmin/events/${id}/verifiers/${encodeURIComponent(phone)}`, { method: 'DELETE' }),


    // Play
    listPlays: (page = 1, limit = 20, search = '') =>
        adminRequest<{ data: any[]; total: number; page: number; limit: number }>(
            `/newadmin/play?page=${page}&limit=${limit}&search=${encodeURIComponent(search)}`
        ),
    getPlay: (id: string) => adminRequest<any>(`/newadmin/play/${id}`),
    createPlay: (payload: any) => adminRequest<{ message: string; data: any }>('/newadmin/play', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    updatePlay: (id: string, payload: any) => adminRequest<{ message: string; data: any }>(`/newadmin/play/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
    }),
    deletePlay: (id: string) => adminRequest<{ message: string }>(`/newadmin/play/${id}`, {
        method: 'DELETE',
    }),

    // Dining
    listDinings: (page = 1, limit = 20, search = '') =>
        adminRequest<{ data: any[]; total: number; page: number; limit: number }>(
            `/newadmin/dining?page=${page}&limit=${limit}&search=${encodeURIComponent(search)}`
        ),
    getDining: (id: string) => adminRequest<any>(`/newadmin/dining/${id}`),
    createDining: (payload: any) => adminRequest<{ message: string; data: any }>('/newadmin/dining', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    updateDining: (id: string, payload: any) => adminRequest<{ message: string; data: any }>(`/newadmin/dining/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
    }),
    deleteDining: (id: string) => adminRequest<{ message: string }>(`/newadmin/dining/${id}`, {
        method: 'DELETE',
    }),

    // Bookings Master
    getOrganizersByVertical: (vertical: string) =>
        adminRequest<any[]>(`/newadmin/bookings/organizers?vertical=${encodeURIComponent(vertical)}`),
    getListingsByOrganizer: (organizerId: string, vertical: string) =>
        adminRequest<any[]>(`/newadmin/bookings/listings?organizer_id=${encodeURIComponent(organizerId)}&vertical=${encodeURIComponent(vertical)}`),
    getBookingsByItem: (itemId: string, vertical: string, page = 1, limit = 50, search = '', status = '') =>
        adminRequest<{ data: any[]; total: number; page: number; limit: number }>(
            `/newadmin/bookings/bookings?item_id=${encodeURIComponent(itemId)}&vertical=${encodeURIComponent(vertical)}&page=${page}&limit=${limit}&search=${encodeURIComponent(search)}&status=${encodeURIComponent(status)}`
        ),
    getBookingDetails: (id: string, vertical: string) =>
        adminRequest<any>(`/newadmin/bookings/${id}?vertical=${encodeURIComponent(vertical)}`),
    updateBookingContact: (id: string, data: { user_name: string; user_email: string; user_phone: string; vertical?: string }) =>
        adminRequest<{ success: boolean; message: string; data?: any }>(`/newadmin/bookings/${id}/contact`, {
            method: 'PUT',
            body: JSON.stringify(data),
        }),
    resendBookingConfirmation: (id: string, vertical = 'events') =>
        adminRequest<{ success: boolean; message: string }>(`/newadmin/bookings/${id}/resend-confirmation`, {
            method: 'POST',
            body: JSON.stringify({ vertical }),
        }),
    bulkResendBookingConfirmation: (bookingIds: string[], vertical = 'events') =>
        adminRequest<{ success: boolean; total: number; sent: number; failed: number; errors?: any[] }>(`/newadmin/bookings/bulk-resend-confirmation`, {
            method: 'POST',
            body: JSON.stringify({ booking_ids: bookingIds, vertical }),
        }),

    // Booking Reminders
    listBookingReminders: (category = '', status = '', search = '', page = 1, limit = 25) =>
        adminRequest<{ data: any[]; total: number; page: number; limit: number; total_pages: number }>(
            `/booking-reminders/pending?category=${encodeURIComponent(category)}&status=${encodeURIComponent(status)}&search=${encodeURIComponent(search)}&page=${page}&limit=${limit}`
        ),
    sendBookingReminder: (bookingId: string, category: string, force = true) =>
        adminRequest<{ success: boolean; booking_id: string; error?: string }>(`/booking-reminders/send`, {
            method: 'POST',
            body: JSON.stringify({ booking_id: bookingId, category, force }),
        }),
    bulkSendBookingReminders: (bookingIds: string[], category: string) =>
        adminRequest<{ total: number; success: number; failed: number; results: any[] }>(`/booking-reminders/bulk-send`, {
            method: 'POST',
            body: JSON.stringify({ booking_ids: bookingIds, category }),
        }),

    // Users
    listUsers: (page = 1, limit = 20, search = '') =>
        adminRequest<{ data: any[]; total: number; page: number; limit: number }>(
            `/newadmin/users?page=${page}&limit=${limit}&search=${encodeURIComponent(search)}`
        ),
    getUser: (id: string) => adminRequest<{ user: any; profile?: any }>(`/newadmin/users/${id}`),
    createUser: (payload: any) => adminRequest<{ message: string; data: any }>('/newadmin/users', {
        method: 'POST',
        body: JSON.stringify(payload),
    }),
    updateUser: (id: string, payload: any) => adminRequest<{ message: string }>(`/newadmin/users/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
    }),
    deleteUser: (id: string) => adminRequest<{ message: string }>(`/newadmin/users/${id}`, {
        method: 'DELETE',
    }),
    listOrganizers: (
        page = 1,
        limit = 20,
        filtersOrSearch: string | {
            search?: string;
            phone?: string;
            city?: string;
            dateFrom?: string;
            dateTo?: string;
            vertical?: string;
            status?: string;
        } = ''
    ) => {
        let url = `/newadmin/organizers?page=${page}&limit=${limit}`;
        if (typeof filtersOrSearch === 'string') {
            if (filtersOrSearch) {
                url += `&search=${encodeURIComponent(filtersOrSearch)}`;
            }
        } else {
            if (filtersOrSearch.search) url += `&search=${encodeURIComponent(filtersOrSearch.search)}`;
            if (filtersOrSearch.phone) url += `&phone=${encodeURIComponent(filtersOrSearch.phone)}`;
            if (filtersOrSearch.city) url += `&city=${encodeURIComponent(filtersOrSearch.city)}`;
            if (filtersOrSearch.dateFrom) url += `&dateFrom=${encodeURIComponent(filtersOrSearch.dateFrom)}`;
            if (filtersOrSearch.dateTo) url += `&dateTo=${encodeURIComponent(filtersOrSearch.dateTo)}`;
            if (filtersOrSearch.vertical) url += `&vertical=${encodeURIComponent(filtersOrSearch.vertical)}`;
            if (filtersOrSearch.status) url += `&status=${encodeURIComponent(filtersOrSearch.status)}`;
        }
        return adminRequest<{ data: OrganizerListItem[]; total: number; page: number; limit: number; totalPages?: number }>(url);
    },

    getOrganizerDetail: (id: string) =>
        adminRequest<OrganizerDetail>(`/newadmin/organizers/${id}`),
    listAgreements: () =>
        adminRequest<any[]>('/newadmin/agreements'),

    updateCategoryStatus: (
        id: string,
        category: string,
        status: 'approved' | 'rejected' | 'pending',
        reason?: string,
    ) =>
        adminRequest<{ message: string; category: string; status: string }>(
            `/newadmin/organizers/${id}/status`,
            { method: 'PUT', body: JSON.stringify({ category, status, reason }) },
        ),

    updateOrganizer: (id: string, payload: any) =>
        adminRequest<{ message: string }>(`/newadmin/organizers/${id}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
        }),
    createOrganizer: (payload: any) =>
        adminRequest<{ message: string; organizerId: string }>('/newadmin/organizers', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),

    getOrganizerPanCard: (id: string) =>
        adminRequest<{
            url: string;
            expires_in: number;
            organizer_name?: string;
            uploaded_at?: string;
            status?: string;
            is_legacy?: boolean;
        }>(`/newadmin/organizers/${id}/pan-card`),

    uploadOrganizerPanCard: async (id: string, file: File) => {
        const form = new FormData();
        form.append('pan_card', file);
        const res = await authedAdminFetch(`${ADMIN_BASE}/newadmin/organizers/${id}/pan-card`, {
            method: 'POST',
            body: form,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? 'Failed to upload PAN card');
        return data as { message: string; public_id?: string; uploaded_at?: string };
    },

    deleteOrganizerPanCard: (id: string) =>
        adminRequest<{ message: string }>(`/newadmin/organizers/${id}/pan-card`, {
            method: 'DELETE',
        }),

    getOrganizerAgreementPreviewUrl: (id: string, category: string) => {
        const token = typeof window !== 'undefined' ? window.sessionStorage.getItem('ticpin_newadmin_token') || '' : '';
        return `${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:9000'}/api/admin/newadmin/organizers/${id}/agreement/${category}?admin_token=${encodeURIComponent(token)}`;
    },

    getOrganizerPANDocPreviewUrl: (id: string) => {
        const token = typeof window !== 'undefined' ? window.sessionStorage.getItem('ticpin_newadmin_token') || '' : '';
        return `${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:9000'}/api/admin/newadmin/organizers/${id}/pan-doc?admin_token=${encodeURIComponent(token)}`;
    },

    deleteOrganizer: (id: string) =>
        adminRequest<{ message: string }>(`/newadmin/organizers/${id}`, { method: 'DELETE' }),

    // Payout Settlements (delegate to existing /admin/payouts/* routes)
    payoutGetOrganizers: (category: string) =>
        adminRequest<{ organizers: Array<{ id: string; name: string; email: string }> }>(`/payouts/organizers?category=${encodeURIComponent(category)}&vertical=${encodeURIComponent(category)}`),

    payoutGetItems: (organizerId: string, category: string) =>
        adminRequest<{ items: Array<{ id: string; name: string }> }>(`/payouts/items?organizer_id=${encodeURIComponent(organizerId)}&category=${encodeURIComponent(category)}`),

    payoutGetBreakdown: (params: { organizer_id: string; category: string; item_id?: string; date_filter?: string; start_date?: string; end_date?: string }) => {
        const p = new URLSearchParams();
        p.append('organizer_id', params.organizer_id);
        p.append('category', params.category);
        if (params.item_id) p.append('item_id', params.item_id);
        if (params.date_filter) p.append('date_filter', params.date_filter);
        if (params.start_date) p.append('start_date', params.start_date);
        if (params.end_date) p.append('end_date', params.end_date);
        return adminRequest<{ bookings: any[] }>(`/payouts/breakdown?${p.toString()}`);
    },

    payoutProcess: (payload: { organizer_id: string; item_id?: string; category: string; selected_booking_ids: string[]; action: 'approve' | 'reject'; reason?: string; utr_number?: string }) =>
        adminRequest<{ message: string }>('/payouts/process', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),

    // Marketing - Coupons
    createCoupon: async (payload: CreateCouponPayload): Promise<CouponRecord> => {
        const res = await adminRequest<{ message: string; coupon: CouponRecord }>('/newadmin/coupons', {
            method: 'POST',
            body: JSON.stringify({
                ...payload,
                valid_from: normalizeAdminDateTime(payload.valid_from),
                valid_until: normalizeAdminDateTime(payload.valid_until, true),
            }),
        });
        return res.coupon;
    },
    listCoupons: (limit = 100, after = '') =>
        adminRequest<{ data: CouponRecord[]; next_cursor: string }>(
            `/newadmin/coupons?limit=${limit}${after ? `&after=${encodeURIComponent(after)}` : ''}`
        ),
    updateCoupon: (id: string, payload: Partial<CreateCouponPayload> & { is_active?: boolean }) =>
        adminRequest<{ message: string }>(`/newadmin/coupons/${id}`, {
            method: 'PUT',
            body: JSON.stringify({
                ...payload,
                valid_from: normalizeAdminDateTime(payload.valid_from),
                valid_until: normalizeAdminDateTime(payload.valid_until, true),
            }),
        }),
    deleteCoupon: (id: string) =>
        adminRequest<{ message: string }>(`/newadmin/coupons/${id}`, { method: 'DELETE' }),

    // Marketing - Offers
    createOffer: async (payload: CreateOfferPayload): Promise<OfferRecord> => {
        const formData = new FormData();
        for (const key in payload) {
            if (!Object.prototype.hasOwnProperty.call(payload, key)) continue;
            const value = payload[key as keyof CreateOfferPayload];
            if (value === undefined || value === null) continue;

            if (key === 'image') {
                if (value instanceof File) formData.append(key, value);
            } else if (key === 'valid_until') {
                formData.append(key, normalizeAdminDateTime(String(value), true) ?? String(value));
            } else if (Array.isArray(value)) {
                value.forEach(v => formData.append(key, String(v)));
            } else {
                formData.append(key, String(value));
            }
        }

        const res = await authedAdminFetch(`${NEW_ADMIN_BASE}/offers`, {
            method: 'POST',
            body: formData,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? 'Failed to create offer');
        return data.offer as OfferRecord;
    },
    listOffers: () => adminRequest<OfferRecord[]>('/newadmin/offers'),
    updateOffer: async (id: string, payload: Partial<CreateOfferPayload> & { is_active?: boolean }): Promise<{ message: string }> => {
        const formData = new FormData();
        if (payload.title) formData.append('title', payload.title);
        if (payload.description) formData.append('description', payload.description);
        if (payload.discount_type) formData.append('discount_type', payload.discount_type);
        if (payload.discount_value !== undefined) formData.append('discount_value', String(payload.discount_value));
        if (payload.applies_to) formData.append('applies_to', payload.applies_to);
        if (payload.valid_until) formData.append('valid_until', normalizeAdminDateTime(payload.valid_until, true) ?? payload.valid_until);
        if (payload.is_active !== undefined) formData.append('is_active', String(payload.is_active));
        if (payload.entity_ids) payload.entity_ids.forEach(eid => formData.append('entity_ids', eid));
        if (payload.image) formData.append('image', payload.image);

        const res = await authedAdminFetch(`${NEW_ADMIN_BASE}/offers/${id}`, {
            method: 'PUT',
            body: formData,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? 'Failed to update offer');
        return data as { message: string };
    },
    deleteOffer: (id: string) =>
        adminRequest<{ message: string }>(`/newadmin/offers/${id}`, { method: 'DELETE' }),

    // Marketing - Notifications
    previewNotificationAudience: (payload: NotificationAudienceRequest) =>
        adminRequest<NotificationAudiencePreview>('/newadmin/notifications/preview', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),
    sendNotification: (payload: NotificationAudienceRequest) =>
        adminRequest<{ message: string; notification: NotificationRecord }>('/newadmin/notifications', {
            method: 'POST',
            body: JSON.stringify(payload),
        }),
    listNotifications: () => adminRequest<NotificationRecord[]>('/newadmin/notifications'),

    // Support Chat Sessions
    listChatSessions: (params?: { search?: string; category?: string; userType?: string; dateFilter?: string; page?: number; limit?: number }) => {
        const query = new URLSearchParams();
        if (params?.search) query.append('search', params.search);
        if (params?.category) query.append('category', params.category);
        if (params?.userType) query.append('userType', params.userType);
        if (params?.dateFilter) query.append('dateFilter', params.dateFilter);
        if (params?.page) query.append('page', String(params.page));
        if (params?.limit) query.append('limit', String(params.limit));
        return adminRequest<{ sessions: ChatSession[]; totalPages: number; currentPage: number; total: number }>(`/newadmin/chat/sessions?${query.toString()}`);
    },
    getChatMessages: (sessionId: string) =>
        adminRequest<ChatMessage[]>(`/newadmin/chat/sessions/${sessionId}/messages`),
    sendChatMessage: (sessionId: string, message: string) =>
        adminRequest<ChatMessage>(`/newadmin/chat/sessions/${sessionId}/messages`, {
            method: 'POST',
            body: JSON.stringify({ message }),
        }),
    acceptChatSession: (sessionId: string) =>
        adminRequest<{ success: boolean; message: string }>(`/newadmin/chat/sessions/${sessionId}/accept`, {
            method: 'POST',
        }),
    endChatSession: (sessionId: string) =>
        adminRequest<{ success: boolean; message: string }>(`/newadmin/chat/sessions/${sessionId}/end`, {
            method: 'POST',
        }),
    markChatAsRead: (sessionId: string) =>
        adminRequest<{ success: boolean }>(`/newadmin/chat/sessions/${sessionId}/read`, {
            method: 'PUT',
        }),

    // Receipt Verification
    getReceiptVerificationItems: (category: string) =>
        adminRequest<Array<{ id: string; name: string }>>(`/newadmin/receipt-verification/items?category=${category}`),

    getReceiptVerificationBookings: (category: string, itemId: string) =>
        adminRequest<Array<any>>(`/newadmin/receipt-verification/bookings?category=${category}&itemId=${itemId}`),

    approveReceiptVerification: (category: string, bookingId: string) =>
        adminRequest<{ message: string }>(`/newadmin/receipt-verification/approve`, {
            method: 'POST',
            body: JSON.stringify({ category, bookingId }),
        }),

    getReceiptPdfUrl: (category: string, bookingId: string) => {
        const token = typeof window !== 'undefined' ? window.sessionStorage.getItem('ticpin_newadmin_token') || '' : '';
        return `${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:9000'}/api/admin/newadmin/receipt-verification/receipt/${category}/${bookingId}?admin_token=${encodeURIComponent(token)}`;
    },

    getInvoicePdfUrl: (category: string, bookingId: string) => {
        const token = typeof window !== 'undefined' ? window.sessionStorage.getItem('ticpin_newadmin_token') || '' : '';
        return `${process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:9000'}/api/admin/newadmin/receipt-verification/invoice/${category}/${bookingId}?admin_token=${encodeURIComponent(token)}`;
    },

    // Platform stats, security logs, donations
    getPlatformStats: () =>
        adminRequest<{
            totalOrganizers: number;
            pendingKYC: number;
            totalEvents: number;
            totalUsers: number;
            checkedInToday: number;
            activeVerifiers: number;
        }>('/newadmin/stats'),

    getSecurityLogs: (page = 1, limit = 50, eventType = '') =>
        adminRequest<{ data: any[]; total: number; page: number; limit: number }>(
            `/newadmin/security-logs?page=${page}&limit=${limit}${eventType ? `&event_type=${encodeURIComponent(eventType)}` : ''}`
        ),

    getDonations: (page = 1, limit = 50) =>
        adminRequest<{ data: any[]; total: number; page: number; limit: number; totalDonated: number; totalRefunded: number }>(
            `/newadmin/donations?page=${page}&limit=${limit}`
        ),

    // User Preferences
    getUserPreferences: (limit = 50) =>
        adminRequest<UserPreferencesResponse>(`/newadmin/users/preferences?limit=${limit}`),
};

export interface ChatSession {
    id: string;
    sessionId: string;
    userName: string;
    userEmail: string;
    userType: string;
    category: string;
    status: string;
    lastMessage: string;
    createdAt: string;
    updatedAt: string;
    unreadCount?: number;
}

export interface ChatMessage {
    id: string;
    sessionId: string;
    userId: string;
    userEmail: string;
    userType: string;
    message: string;
    sender: string;
    createdAt: string;
    isRead: boolean;
}
