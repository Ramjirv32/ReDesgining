import type { LoginResponse, VerifyResponse, SetupPayload } from './dining';
export type { LoginResponse, VerifyResponse, SetupPayload };

const BASE = '/backend/api';

function parseApiError(data: any, text: string, status: number): string {
  const trimmed = (text || '').trim();
  const isHtml = trimmed.startsWith('<') || trimmed.includes('<!doctype') || trimmed.includes('<html');

  if (isHtml) {
    if ([530, 502, 503, 504].includes(status)) {
      return 'Backend server is currently offline. Please try again shortly.';
    }
    return `Server error (${status}). Please try again.`;
  }

  if (data?.error) return data.error;
  if (data?.message) return data.message;

  switch (status) {
    case 400: return 'Bad request. Please check input details.';
    case 401: return 'Unauthorized. Session expired.';
    case 403: return 'Access denied. You do not have permission.';
    case 404: return 'Requested resource not found.';
    case 422: return 'Validation error. Please verify input data.';
    case 429: return 'Too many requests. Please wait a moment and try again.';
    case 500: return 'Internal server error. Please try again later.';
    default: return `Request failed (${status})`;
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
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

  if (!res.ok) {
    throw new Error(parseApiError(data, text, res.status));
  }
  
  return data as T;
}

export const playApi = {
  login: (email: string) =>
    request<LoginResponse>('/organizer/play/login', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  signin: (email: string) =>
    request<LoginResponse>('/organizer/play/signin', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  googleAuth: (email: string) =>
    request<VerifyResponse>('/organizer/play/google-auth', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  verifyOTP: (email: string, otp: string) =>
    request<VerifyResponse>('/organizer/play/verify', {
      method: 'POST',
      body: JSON.stringify({ email, otp }),
    }),

  /** Resend OTP without password */
  resendOTP: (email: string) =>
    request<{ message: string }>('/organizer/play/resend-otp', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  setup: (payload: SetupPayload) =>
    request<{ message: string; status: string }>('/organizer/play/setup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  submitVerification: (payload: Record<string, unknown>) =>
    request('/organizer/play/submit-verification', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  create: (payload: Record<string, unknown>) =>
    request('/organizer/play/create', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  list: () =>
    request(`/organizer/play/list`),

  getByID: (id: string) =>
    request<Record<string, unknown>>(`/organizer/play/${id}`),

  update: (id: string, payload: Record<string, unknown>) =>
    request(`/organizer/play/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  delete: (id: string) =>
    request(`/organizer/play/${id}`, {
      method: 'DELETE',
    }),

  /** Fetch all plays for search/listing */
  publicList: () =>
    request<{ data: any[] }>('/play'),

  /** Fetch play details by ID (public) */
  getPlayById: (id: string) =>
    request<any>(`/play/${id}`),
};
