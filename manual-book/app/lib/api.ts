const PROD_API_BASE = 'https://ticpin-backend.politebay-860bc91e.centralindia.azurecontainerapps.io/api';

const isLocalhost = typeof window !== 'undefined' && (
  window.location.hostname === 'localhost' ||
  window.location.hostname === '127.0.0.1'
);

const BASE = isLocalhost
  ? (process.env.NEXT_PUBLIC_API_BASE || 'http://localhost:9000/api')
  : PROD_API_BASE;

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    credentials: 'include',
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? 'Something went wrong');
  return data as T;
}

export type TicketCategory = {
  id?: number;
  name: string;
  price: number;
  capacity: number;
  available?: number;
};

export type ManualEvent = {
  id: string;
  name: string;
  date: string;
  time: string;
  city: string;
  venue_name: string;
  venue_address: string;
  portrait_image_url: string;
  is_layout_based: boolean;
  layout_json: string;
  ticket_categories: TicketCategory[];
};

export type ManualBookingTicket = {
  id?: string;
  category: string;
  price: number;
  quantity: number;
};

export type ManualBooking = {
  id: string;
  booking_id: string;
  event_id: string;
  customer_name: string;
  customer_phone: string;
  customer_address?: string;
  grand_total: number;
  order_amount?: number;
  booking_fee?: number;
  payment_link_url?: string;
  payment_id?: string;
  qr_image_url?: string;
  qr_short_url?: string;
  qr_cloudinary_url?: string;
  status: string;
  tickets?: ManualBookingTicket[];
  created_at: string;
};

export const manualBookingApi = {
  listEvents: (q?: string) =>
    request<{ data: ManualEvent[] }>(`/manual-booking/events?q=${encodeURIComponent(q ?? '')}`),

  getEvent: (id: string) =>
    request<{ data: ManualEvent }>(`/manual-booking/events/${id}`),

  sendOTP: (email: string, eventId: string) =>
    request<{ message: string }>('/manual-booking/auth/send-otp', {
      method: 'POST',
      body: JSON.stringify({ email, event_id: eventId }),
    }),

  verifyOTP: (email: string, eventId: string, otp: string) =>
    request<{ token: string; admin_id: string; email: string; event_id: string }>('/manual-booking/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ email, event_id: eventId, otp }),
    }),

  createBooking: (token: string, eventId: string, payload: {
    customer_name: string;
    customer_phone: string;
    customer_email?: string;
    payment_method?: 'online' | 'offline';
    transaction_id?: string;
    offline_payment_mode?: string;
    tickets: { category: string; quantity: number; price: number }[];
    order_amount: number;
    booking_fee: number;
  }) =>
    request<{
      message: string;
      booking_id: string;
      manual_booking_id: string;
      status?: string;
      grand_total: number;
      payment_link_url: string;
      qr_image_url: string;
      qr_cloudinary_url: string;
    }>(`/manual-booking/events/${eventId}/book`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    }),

  listMyBookings: (token: string) =>
    request<{ data: ManualBooking[] }>('/manual-booking/bookings', {
      headers: { Authorization: `Bearer ${token}` },
    }),

  checkPayment: (token: string, id: string) =>
    request<{ status: string; payment_id: string }>(`/manual-booking/bookings/${id}/status`, {
      headers: { Authorization: `Bearer ${token}` },
    }),

  sendWhatsApp: (token: string, id: string) =>
    request<{ message: string }>(`/manual-booking/bookings/${id}/send-whatsapp`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    }),
};
