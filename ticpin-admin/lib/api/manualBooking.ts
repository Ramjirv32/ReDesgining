import { BACKEND_API_BASE } from '../backend';

const BASE = BACKEND_API_BASE;

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const token = typeof window !== 'undefined' ? (window.sessionStorage.getItem('ticpin_newadmin_token') || window.localStorage.getItem('ticpin_newadmin_token')) : null;
  const headers = new Headers(options?.headers);
  if (!headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${BASE}${path}`, {
    credentials: 'include',
    ...options,
    headers,
  });
  const data = await res.json().catch(() => ({}));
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

export type ManualBookingAdmin = {
  id: string;
  event_id: string;
  email: string;
  name: string;
  is_active: boolean;
  created_at: string;
};

export type ManualBookingTicketItem = {
  id?: string;
  category: string;
  price: number;
  quantity: number;
};

export type ManualBookingWithStatus = {
  id: string;
  booking_id: string;
  event_id: string;
  admin_id: string;
  admin_email: string;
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
  event_name: string;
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
  listEvents: (q?: string) =>
    request<{ data: ManualBookingEvent[] }>(`/admin/newadmin/manual-booking/events?q=${encodeURIComponent(q ?? '')}`),

  getEvent: (id: string) =>
    request<{ data: ManualBookingEvent }>(`/manual-booking/events/${id}`),

  getEventOffers: (id: string) =>
    fetch(`${BASE}/events/${id}/offers`, { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : []))
      .catch(() => []),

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

  createBooking: (token: string | null, eventId: string, payload: {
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
      qr_code_id?: string;
    }>(`/manual-booking/events/${eventId}/book`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: JSON.stringify(payload),
    }),

  checkPayment: (token: string | null, id: string) =>
    request<{ status: string; payment_id: string }>(`/manual-booking/bookings/${id}/status`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    }),

  sendWhatsApp: (token: string | null, id: string) =>
    request<{ message: string }>(`/manual-booking/bookings/${id}/send-whatsapp`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    }),

  listAdmins: (eventId: string) =>
    request<{ data: ManualBookingAdmin[] }>(`/admin/newadmin/manual-booking/events/${eventId}/admins`),

  createAdmin: (eventId: string, payload: { email: string; name: string }) =>
    request<{ admin: ManualBookingAdmin }>(`/admin/newadmin/manual-booking/events/${eventId}/admins`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteAdmin: (id: string) =>
    request<{ message: string }>(`/admin/newadmin/manual-booking/admins/${id}`, {
      method: 'DELETE',
    }),

  listBookings: (eventId?: string) =>
    request<{ data: ManualBookingWithStatus[] }>(`/admin/newadmin/manual-booking/bookings${eventId ? `?eventId=${encodeURIComponent(eventId)}` : ''}`),
};

