import { apiCache } from './cache';
import type { LoginResponse, VerifyResponse, SetupPayload } from './dining';
export type { LoginResponse, VerifyResponse, SetupPayload };

const BASE = '/backend/api';

// FIX #7: Error code mapping for user-friendly messages
const errorCodeMap: Record<string, string> = {
  'organizer_not_verified': 'Your account is not verified yet. Please complete the verification process.',
  'organizer_not_approved': 'You are not approved for the events category yet. Please wait for admin approval.',
  'event_not_found': 'This event does not exist or was deleted.',
  'unauthorized': 'You do not have permission to perform this action.',
  'invalid_request_body': 'The request data is invalid. Please check your input.',
  'event_name_required': 'Event name is required.',
  'event_description_required': 'Event description is required.',
  'category_required': 'Event category is required.',
  'city_required': 'City is required.',
  'venue_name_required': 'Venue name is required.',
  'event_date_required': 'Event date cannot be in the past.',
  'cannot_delete_event_with_bookings': 'Cannot delete this event because it has active bookings. Please cancel all tickets first.',
  'total_ticket_capacity_exceeds_available': 'The total capacity of your ticket categories exceeds the total tickets available.',
};

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const method = options?.method || 'GET';
  const isGet = method === 'GET';

  if (isGet) {
    const cached = apiCache.get<T>(path);
    if (cached !== null) {
      return cached;
    }
  }

  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    ...options,
  });
  const data = await res.json();
  if (!res.ok) {
    if (res.status === 401) {
      if (typeof window !== 'undefined') {
        const { clearOrganizerSession } = await import('@/lib/auth/organizer');
        await clearOrganizerSession();
        window.location.replace('/list-your-events/Login');
      }
    }
    // FIX #7: Map error codes to user-friendly messages
    const errorCode = data.errorCode || 'unknown_error';
    const userMessage = errorCodeMap[errorCode] || data.error || 'Something went wrong. Please try again.';
    const error = new Error(userMessage) as any;
    error.code = errorCode;
    error.originalError = data.error;
    throw error;
  }

  if (isGet) {
    apiCache.set(path, data);
  } else {
    apiCache.clear();
  }

  return data as T;
}

export const eventsApi = {
  login: (email: string) =>
    request<LoginResponse>('/organizer/events/login', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  signin: (email: string) =>
    request<LoginResponse>('/organizer/events/signin', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  googleAuth: (email: string) =>
    request<VerifyResponse>('/organizer/events/google-auth', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  verifyOTP: (email: string, otp: string) =>
    request<VerifyResponse>('/organizer/events/verify', {
      method: 'POST',
      body: JSON.stringify({ email, otp }),
    }),

  /** Resend OTP without password */
  resendOTP: (email: string) =>
    request<{ message: string }>('/organizer/events/resend-otp', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  setup: (payload: SetupPayload) =>
    request<{ message: string; status: string }>('/organizer/events/setup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  submitVerification: (payload: Record<string, unknown>) =>
    request('/organizer/events/submit-verification', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  create: (payload: Record<string, unknown>) =>
    request('/organizer/events/create', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  list: () =>
    request(`/organizer/events/list`),

  getById: (id: string) =>
    request<Record<string, unknown>>(`/organizer/events/${id}`), // FIX #6: Use direct endpoint instead of client-side search

  /** Fetch a single event by ID via the public endpoint (no auth required) */
  getEventDirect: (id: string) =>
    request<Record<string, unknown>>(`/events/${id}`),

  update: (id: string, payload: Record<string, unknown>) =>
    request(`/organizer/events/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  delete: (id: string) =>
    request(`/organizer/events/${id}`, {
      method: 'DELETE',
    }),

  // PHASE 2 FIX #8: Image upload methods
  uploadImage: async (id: string, file: File, type: 'portrait' | 'landscape' | 'card' | 'gallery'): Promise<{url: string, type: string, message: string}> => {
    const formData = new FormData();
    formData.append('image', file);

    const res = await fetch(`${BASE}/organizer/events/${id}/upload-image?type=${type}`, {
      method: 'POST',
      credentials: 'include',
      body: formData,
    });

    const data = await res.json();
    if (!res.ok) {
      const error = new Error(data.error || 'Image upload failed') as any;
      error.code = data.errorCode;
      throw error;
    }
    return data;
  },

  uploadGalleryImages: async (id: string, files: File[]): Promise<{urls: string[], errors: string[], total: number, successful: number, failed: number}> => {
    const formData = new FormData();
    files.forEach(file => {
      formData.append('images', file);
    });

    const res = await fetch(`${BASE}/organizer/events/${id}/upload-gallery`, {
      method: 'POST',
      credentials: 'include',
      body: formData,
    });

    const data = await res.json();
    if (!res.ok) {
      const error = new Error(data.error || 'Gallery upload failed') as any;
      error.code = data.errorCode;
      throw error;
    }
    return data;
  },

  // PHASE 2 FIX #5: Event publish workflow methods
  publishEvent: (id: string) =>
    request(`/organizer/events/${id}/publish`, {
      method: 'POST',
    }),

  unpublishEvent: (id: string) =>
    request(`/organizer/events/${id}/unpublish`, {
      method: 'POST',
    }),

  getEventStatus: (id: string) =>
    request<{
      eventId: string;
      status: string;
      canPublish: boolean;
      validationErrors: string[];
      bookingCount: number;
      createdAt: string;
      updatedAt: string;
      possibleActions: string[];
    }>(`/organizer/events/${id}/status`),

  /** Fetch all events for search/listing */
  publicList: () =>
    request<{ data: any[] }>('/events'),
};
