const BASE = '/backend/api';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    credentials: 'include',
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
  });
  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = {};
  }
  if (!res.ok) {
    const trimmed = (text || '').trim();
    if (trimmed.startsWith('<') || trimmed.includes('<!doctype') || trimmed.includes('<html')) {
      if ([530, 502, 503, 504].includes(res.status)) {
        throw new Error('Backend server is currently offline. Please try again shortly.');
      }
      throw new Error(`Server error (${res.status}). Please try again.`);
    }
    throw new Error(data?.error || data?.message || `Request failed (${res.status})`);
  }
  return data as T;
}

export type TicketCategory = {
  id?: number;
  name: string;
  price: number;
  capacity: number;
  available?: number;
};

export type ManualBookingEvent = {
  id: string;
  name: string;
  date: string;
  time?: string;
  city: string;
  venue_name: string;
  venue_address?: string;
  portrait_image_url?: string;
  status: string;
  is_layout_based?: boolean;
  layout_json?: string;
  ticket_categories?: TicketCategory[];
};

export type ManualBookingTicketItem = {
  id?: string;
  category: string;
  price: number;
  quantity: number;
};

export type ManualBookingItem = {
  id: string;
  booking_id: string;
  event_id?: string;
  customer_name: string;
  customer_phone: string;
  customer_email?: string;
  order_amount: number;
  booking_fee: number;
  grand_total: number;
  status: string;
  payment_method?: string;
  offline_payment_mode?: string;
  transaction_id?: string;
  payment_id?: string;
  payment_link_url?: string;
  qr_cloudinary_url?: string;
  qr_image_url?: string;
  tickets?: ManualBookingTicketItem[];
  event_name?: string;
  discount_amount?: number;
  offer_id?: string;
  offer_title?: string;
  verified_status: string;
  check_in_time_str: string;
  check_out_time_str: string;
  verified_gate: string;
  verified_day: string;
  verified_by: string;
  created_at: string;
};

export const manualBookingApi = {
  getEvent: (id: string) =>
    request<{ data: ManualBookingEvent }>(`/manual-booking/events/${id}`),

  getEventOffers: (id: string) =>
    request<any[]>(`/events/${id}/offers`).catch(() => []),

  createBooking: async (eventId: string, payload: {
    customer_name: string;
    customer_phone: string;
    customer_email?: string;
    payment_method?: 'online' | 'offline';
    transaction_id?: string;
    offline_payment_mode?: string;
    tickets: { category: string; quantity: number; price: number }[];
    order_amount: number;
    booking_fee?: number;
  }) => {
    const calculatedFee = payload.booking_fee ?? Math.round(payload.order_amount * 0.06 * 100) / 100;
    const backendBody = {
      eventId,
      customerName: payload.customer_name,
      customerPhone: payload.customer_phone,
      customerEmail: payload.customer_email || '',
      tickets: payload.tickets,
      orderAmount: payload.order_amount,
      bookingFee: calculatedFee,
      paymentMethod: payload.payment_method || 'offline',
      transactionId: payload.transaction_id || '',
      offlinePaymentMode: payload.offline_payment_mode || 'cash',
    };

    const res = await request<{
      message: string;
      data?: {
        booking?: {
          id?: string;
          booking_id?: string;
          grand_total?: number;
        };
        manual?: {
          id?: string;
          grand_total?: number;
        };
        shortUrl?: string;
        qrImageUrl?: string;
        qrCodeId?: string;
      };
      booking_id?: string;
      manual_booking_id?: string;
      grand_total?: number;
      payment_link_url?: string;
      qr_image_url?: string;
      qr_cloudinary_url?: string;
    }>('/organizer/manual-booking/book', {
      method: 'POST',
      body: JSON.stringify(backendBody),
    });

    const bookingObj = res.data?.booking;
    const manualObj = res.data?.manual;

    return {
      message: res.message,
      booking_id: bookingObj?.booking_id || res.booking_id || '',
      manual_booking_id: manualObj?.id || res.manual_booking_id || bookingObj?.id || '',
      grand_total: bookingObj?.grand_total || manualObj?.grand_total || res.grand_total || (payload.order_amount + calculatedFee),
      payment_link_url: res.data?.shortUrl || res.payment_link_url || '',
      qr_image_url: res.data?.qrImageUrl || res.qr_image_url || '',
      qr_cloudinary_url: res.data?.qrImageUrl || res.qr_cloudinary_url || '',
    };
  },

  checkPayment: (id: string) =>
    request<{ status: string; payment_id: string }>(`/manual-booking/bookings/${id}/status`),

  sendWhatsApp: (id: string) =>
    request<{ message: string }>(`/manual-booking/bookings/${id}/send-whatsapp`, {
      method: 'POST',
    }),

  listBookings: (eventId: string) =>
    request<{ data: ManualBookingItem[] }>(`/organizer/manual-booking/?eventId=${encodeURIComponent(eventId)}`),
};
