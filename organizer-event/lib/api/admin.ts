const ADMIN_BASE = '/backend/api/admin';
const ORG_BASE = '/backend/api/organizer';

function parseResponseError(data: any, text: string, res: Response, fallback: string): string {
    const trimmed = (text || '').trim();
    if (trimmed.startsWith('<') || trimmed.includes('<!doctype') || trimmed.includes('<html')) {
        if ([530, 502, 503, 504].includes(res.status)) {
            return 'Backend server is currently offline. Please try again shortly.';
        }
        return `Server error (${res.status}). Please try again.`;
    }
    return data?.error || data?.message || fallback;
}

async function adminRequest<T>(path: string, options?: RequestInit): Promise<T> {
    const res = await fetch(`${ADMIN_BASE}${path}`, {
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        ...options,
    });
    const text = await res.text();
    let data: any = {};
    try {
        data = text ? JSON.parse(text) : {};
    } catch {
        data = {};
    }
    if (!res.ok) throw new Error(parseResponseError(data, text, res, 'Admin request failed'));
    return data as T;
}

// ─── Organizer types ──────────────────────────────────────────────────────────

export interface OrganizerListItem {
    id: string;
    email: string;
    name: string;
    isVerified: boolean;
    categoryStatus: Record<string, string>;
    createdAt: string;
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
    };
}

export interface OrganizerListResponse {
    organizers: OrganizerListItem[];
    total: number;
    page: number;
    limit: number;
    pages: number;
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
    user_ids?: string[];     // optional — empty = global (all users)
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
        if (typeof window !== 'undefined') {
            const { clearOrganizerSession } = await import('@/lib/auth/organizer');
            await clearOrganizerSession();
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
                } else if (Array.isArray(value)) {
                    value.forEach(v => formData.append(key, String(v)));
                } else {
                    formData.append(key, String(value));
                }
            }
        }

        const res = await fetch(`${ADMIN_BASE}/offers`, {
            method: 'POST',
            credentials: 'include',
            body: formData,
        });
        const text = await res.text();
        let data: any = {};
        try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
        if (!res.ok) throw new Error(parseResponseError(data, text, res, 'Failed to create offer'));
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
        if (payload.discount_value) formData.append('discount_value', String(payload.discount_value));
        if (payload.applies_to) formData.append('applies_to', payload.applies_to);
        if (payload.valid_until) formData.append('valid_until', payload.valid_until);
        if (payload.is_active !== undefined) formData.append('is_active', String(payload.is_active));

        if (payload.entity_ids) {
            payload.entity_ids.forEach(eid => formData.append('entity_ids', eid));
        }
        if (payload.image) {
            formData.append('image', payload.image);
        }

        const res = await fetch(`${ADMIN_BASE}/offers/${id}`, {
            method: 'PUT',
            credentials: 'include',
            body: formData,
        });
        const text = await res.text();
        let data: any = {};
        try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
        if (!res.ok) throw new Error(parseResponseError(data, text, res, 'Failed to update offer'));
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
    getCouponsByCategory: async (category: string): Promise<CouponRecord[]> => {
        try {
            const res = await fetch(`/backend/api/coupons/${category}`);
            const text = await res.text();
            const trimmed = (text || '').trim();
            if (!res.ok || trimmed.startsWith('<')) return [];
            const data = text ? JSON.parse(text) : [];
            return Array.isArray(data) ? data : [];
        } catch {
            return [];
        }
    },

    /** GET /api/offers/:category — get active offers for a category (public) */
    getOffersByCategory: async (category: string): Promise<OfferRecord[]> => {
        try {
            const res = await fetch(`/backend/api/offers/${category}`);
            const text = await res.text();
            const trimmed = (text || '').trim();
            if (!res.ok || trimmed.startsWith('<')) return [];
            const data = text ? JSON.parse(text) : [];
            return Array.isArray(data) ? data : [];
        } catch {
            return [];
        }
    },

    /** GET /api/admin/users — for coupon user-selector */
    listUsers: () => adminRequest<UserRecord[]>('/users'),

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
    const res = await fetch(`${ORG_BASE}/upload-media`, {
        method: 'POST',
        credentials: 'include',
        body: form,
    });
    const text = await res.text();
    let data: any = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
    if (!res.ok) throw new Error(parseResponseError(data, text, res, 'Upload failed'));
    return data.url as string;
}

export const newAdminApi = {
    // Events
    listEvents: (page = 1, limit = 20, search = '') => 
        adminRequest<{ data: any[]; total: number; page: number; limit: number }>(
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
};
