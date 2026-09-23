const BASE = '/backend/api';

export interface BookingTicketItem {
    category: string;
    price: number;
    quantity: number;
}

export interface CreateBookingPayload {
    user_email: string;
    user_name: string;
    user_phone: string;
    address: string;
    city: string;
    state: string;
    pincode: string;
    nationality: string;
    event_id: string;
    event_name: string;
    tickets: BookingTicketItem[];
    order_amount: number;
    booking_fee: number;
    coupon_code?: string;
    offer_id?: string;
    user_id?: string;
    payment_id?: string;
    order_id?: string;
    payment_gateway?: string;
    status?: string;
    use_ticpass?: boolean; // New field for Ticpass discount
    reservation_id?: string;
    donation_amount?: number;
}

export interface CreateDiningPayload {
    user_email: string;
    user_name: string;
    user_phone: string;
    address: string;
    city: string;
    state: string;
    pincode: string;
    nationality: string;
    dining_id: string;
    venue_name: string;
    date: string;
    time_slot: string;
    guests: number;
    order_amount: number;
    booking_fee: number;
    coupon_code?: string;
    offer_id?: string;
    user_id?: string;
    payment_id?: string;
    order_id?: string;
    payment_gateway?: string;
    status?: string;
    use_ticpass?: boolean; // New field for Ticpass discount
}

export interface CreatePlayPayload {
    user_email: string;
    user_name: string;
    user_phone: string;
    address: string;
    city: string;
    state: string;
    pincode: string;
    nationality: string;
    play_id: string;
    venue_name: string;
    date: string;
    slot: string;
    duration: number;
    tickets: BookingTicketItem[];
    order_amount: number;
    booking_fee: number;
    coupon_code?: string;
    offer_id?: string;
    user_id?: string;
    payment_id?: string;
    order_id?: string;
    payment_gateway?: string;
    status?: string;
    use_ticpass?: boolean;
}

export interface PaymentOrderRequest {
    amount: number;
    customer_id?: string;
    customer_email?: string;
    customer_phone: string;
    return_url?: string;
    type?: string; // "event", "play", "dining"
    notes?: Record<string, string>;
}

export interface PaymentOrderResponse {
    gateway: 'cashfree' | 'razorpay';
    order_id: string;
    payment_session_id?: string; // Cashfree
    razorpay_key?: string;       // Razorpay
}

export interface BookingResult {
    booking_id: string;
    grand_total: number;
    discount_amount: number;
    status: string;
    message: string;
}

export interface OfferItem {
    id: string;
    title: string;
    description: string;
    discount_type: 'percent' | 'flat';
    discount_value: number;
    valid_until: string;
}

export interface CouponValidateResult {
    valid: boolean;
    discount_amount: number;
    coupon: {
        code: string;
        discount_type: string;
        discount_value: number;
    };
}

export interface AvailabilityResult {
    booked: Record<string, number>;
}

function parseBookingError(data: any, text: string, status: number, fallback: string): string {
    const trimmed = (text || '').trim();
    if (trimmed.startsWith('<') || trimmed.includes('<!doctype') || trimmed.includes('<html')) {
        if ([530, 502, 503, 504].includes(status)) {
            return 'Backend server is currently offline. Please try again shortly.';
        }
        return `Server error (${status}). Please try again.`;
    }
    return data?.error || data?.message || fallback;
}

async function safeFetchJson<T>(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data: any; text: string }> {
    const res = await fetch(url, init);
    const text = await res.text();
    let data: any = {};
    try {
        data = text ? JSON.parse(text) : {};
    } catch {
        data = {};
    }
    return { ok: res.ok, status: res.status, data, text };
}

export const bookingApi = {
    /** Create a payment order (picks Cashfree or Razorpay via traffic weight) */
    createPaymentOrder: async (payload: PaymentOrderRequest): Promise<PaymentOrderResponse> => {
        const { ok, status, data, text } = await safeFetchJson(`${BASE}/payment/create-order`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify(payload),
        });
        if (!ok) throw new Error(parseBookingError(data, text, status, 'Payment order creation failed'));
        return data as PaymentOrderResponse;
    },

    /** Create an event booking (no auth required) */
    createEventBooking: async (payload: CreateBookingPayload): Promise<BookingResult> => {
        const { ok, status, data, text } = await safeFetchJson(`${BASE}/bookings/events`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify(payload),
        });
        if (!ok) throw new Error(parseBookingError(data, text, status, 'Booking failed'));
        return data as BookingResult;
    },

    /** Validate a coupon code */
    validateCoupon: async (
        code: string,
        category: string,
        orderAmount: number,
        userId?: string
    ): Promise<CouponValidateResult> => {
        const { ok, status, data, text } = await safeFetchJson(`${BASE}/coupons/validate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
                code,
                category,
                order_amount: orderAmount,
                user_id: userId,
            }),
        });
        if (!ok) throw new Error(parseBookingError(data, text, status, 'Invalid coupon'));
        return data as CouponValidateResult;
    },

    /** Create a dining booking */
    createDiningBooking: async (payload: CreateDiningPayload): Promise<BookingResult> => {
        const { ok, status, data, text } = await safeFetchJson(`${BASE}/bookings/dining`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify(payload),
        });
        if (!ok) throw new Error(parseBookingError(data, text, status, 'Dining booking failed'));
        return data as BookingResult;
    },

    /** Create a play booking */
    createPlayBooking: async (payload: CreatePlayPayload): Promise<BookingResult> => {
        const { ok, status, data, text } = await safeFetchJson(`${BASE}/bookings/play`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify(payload),
        });
        if (!ok) throw new Error(parseBookingError(data, text, status, 'Play booking failed'));
        return data as BookingResult;
    },

    /** Get active offers for an event */
    getEventOffers: async (eventId: string): Promise<OfferItem[]> => {
        const { ok, data, status } = await safeFetchJson(`${BASE}/events/${eventId}/offers`);
        if (!ok || !Array.isArray(data)) throw new Error(`Failed to load event offers (${status})`);
        return data as OfferItem[];
    },

    /** Get active offers for dining */
    getDiningOffers: async (diningId: string): Promise<OfferItem[]> => {
        const { ok, data } = await safeFetchJson(`${BASE}/dining/${diningId}/offers`);
        if (!ok) return [];
        return data as OfferItem[];
    },

    /** Get active offers for play */
    getPlayOffers: async (playId: string): Promise<OfferItem[]> => {
        const { ok, data } = await safeFetchJson(`${BASE}/play/${playId}/offers`);
        if (!ok) return [];
        return data as OfferItem[];
    },

    /** Get seat availability (booked counts) for an event */
    getEventAvailability: async (eventId: string): Promise<AvailabilityResult> => {
        const { ok, data, status } = await safeFetchJson(`${BASE}/events/${eventId}/availability`);
        if (!ok || !data || typeof data.booked !== 'object' || Array.isArray(data.booked)) {
            throw new Error(`Failed to load event availability (${status})`);
        }
        return data as AvailabilityResult;
    },

    /** Get active coupons for a category. */
    getCouponsByCategory: async (category: string, userId?: string): Promise<any[]> => {
        const url = userId
            ? `${BASE}/coupons/${category}?user_id=${encodeURIComponent(userId)}`
            : `${BASE}/coupons/${category}`;
        const { ok, data } = await safeFetchJson(url);
        if (!ok) return [];
        return Array.isArray(data) ? data : [];
    },
    /** Fetch all bookings for a user by multiple identifiers */
    getUserBookings: async ({ email, phone, userId }: { email?: string; phone?: string; userId?: string }): Promise<any[]> => {
        const params = new URLSearchParams();
        if (email) params.append('email', email);
        if (phone) params.append('phone', phone);
        if (userId) params.append('userId', userId);
        
        const { ok, status, data } = await safeFetchJson(`${BASE}/bookings/user/history?${params.toString()}`, {
            credentials: 'include',
        });
        if (status === 401) {
            throw new Error('UNAUTHORIZED');
        }
        if (!ok) return [];
        return Array.isArray(data) ? data : [];
    },
    /** Get detailed booking information by ID */
    getBookingDetails: async (bookingId: string, userId?: string): Promise<any> => {
        const url = userId
            ? `${BASE}/bookings/${bookingId}?user_id=${encodeURIComponent(userId)}`
            : `${BASE}/bookings/${bookingId}`;
        const { ok, status, data, text } = await safeFetchJson(url, {
            credentials: 'include',
        });
        if (!ok) throw new Error(parseBookingError(data, text, status, 'Failed to get booking details'));
        return data;
    },

    /** Fetch all bookings for a user formatted for mobile */
    getMobileUserBookings: async ({ email, phone, userId }: { email?: string; phone?: string; userId?: string }): Promise<any[]> => {
        const params = new URLSearchParams();
        if (email) params.append('email', email);
        if (phone) params.append('phone', phone);
        if (userId) params.append('userId', userId);
        
        const { ok, status, data } = await safeFetchJson(`${BASE}/mobile/bookings?${params.toString()}`, {
            credentials: 'include',
        });
        if (status === 401) {
            throw new Error('UNAUTHORIZED');
        }
        if (!ok) return [];
        return Array.isArray(data) ? data : [];
    },

    /** Get detailed booking information for mobile by ID */
    getMobileBookingDetails: async (bookingId: string, userId?: string): Promise<any> => {
        const url = userId
            ? `${BASE}/mobile/bookings/${bookingId}?user_id=${encodeURIComponent(userId)}`
            : `${BASE}/mobile/bookings/${bookingId}`;
        const { ok, status, data, text } = await safeFetchJson(url, {
            credentials: 'include',
        });
        if (!ok) throw new Error(parseBookingError(data, text, status, 'Failed to get booking details'));
        return data;
    },

    cancelBooking: async (id: string, category: string, reason?: string, donationAmount?: number): Promise<{ message: string }> => {
        const bodyData: any = {};
        if (reason) bodyData.reason = reason;
        if (donationAmount !== undefined) bodyData.donationAmount = donationAmount;

        const { ok, status, data, text } = await safeFetchJson(`${BASE}/bookings/${id}/cancel?category=${category}`, {
            method: 'PUT',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: Object.keys(bodyData).length > 0 ? JSON.stringify(bodyData) : undefined,
        });
        if (!ok) throw new Error(parseBookingError(data, text, status, 'Failed to cancel booking'));
        return data;
    },

    checkActiveReservation: async (eventId: string, userId: string, reservationId?: string): Promise<any> => {
        let url = `${BASE}/bookings/events/active-reservation?event_id=${encodeURIComponent(eventId)}&user_id=${encodeURIComponent(userId)}`;
        if (reservationId) {
            url += `&reservation_id=${encodeURIComponent(reservationId)}`;
        }
        const { ok, data } = await safeFetchJson(url, {
            credentials: 'include',
        });
        if (!ok) return { active: false };
        return data;
    },

    createReservation: async (eventId: string, userId: string, tickets: Array<{ category: string, quantity: number }>, previousReservationId?: string): Promise<any> => {
        const payload: any = { event_id: eventId, user_id: userId, tickets };
        if (previousReservationId) {
            payload.previous_reservation_id = previousReservationId;
        }
        const { ok, status, data, text } = await safeFetchJson(`${BASE}/bookings/events/reserve`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify(payload),
        });
        if (!ok) throw new Error(parseBookingError(data, text, status, 'Failed to create reservation'));
        return data;
    },

    unlockReservation: async (reservationId: string): Promise<any> => {
        const { ok, status, data, text } = await safeFetchJson(`${BASE}/bookings/events/unlock-reservation`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ reservation_id: reservationId }),
        });
        if (!ok) throw new Error(parseBookingError(data, text, status, 'Failed to unlock reservation'));
        return data;
    },
};
