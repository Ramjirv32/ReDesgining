import { BACKEND_API_BASE } from '../backend';

const BASE = BACKEND_API_BASE;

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

export type ManualBookingEvent = {
  id: string;
  name: string;
  date: string;
  city: string;
  venue_name: string;
  status: string;
};

export type ManualBookingAdmin = {
  id: string;
  event_id: string;
  email: string;
  name: string;
  is_active: boolean;
  created_at: string;
};

export type ManualBookingWithStatus = {
  id: string;
  booking_id: string;
  event_id: string;
  admin_id: string;
  admin_email: string;
  customer_name: string;
  customer_phone: string;
  order_amount: number;
  booking_fee: number;
  grand_total: number;
  status: string;
  qr_cloudinary_url?: string;
  event_name: string;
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
