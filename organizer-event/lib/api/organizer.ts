import { apiCache } from './cache';

const BASE = '/backend/api';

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

  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = null;
  }

  if (!res.ok) {
    if (res.status === 401) {
      if (typeof window !== 'undefined') {
        const { clearOrganizerSession } = await import('@/lib/auth/organizer');
        await clearOrganizerSession();
        window.location.replace('/list-your-events/Login');
      }
    }
    const trimmed = (text || '').trim();
    if (trimmed.startsWith('<') || trimmed.includes('<!doctype') || trimmed.includes('<html')) {
      if ([530, 502, 503, 504].includes(res.status)) {
        throw new Error('Backend server is currently offline. Please try again shortly.');
      }
      throw new Error(`Server error (${res.status}). Please try again.`);
    }
    let errMsg = data?.error || data?.message;
    if (!errMsg) {
      switch (res.status) {
        case 400: errMsg = 'Bad request. Please check input details.'; break;
        case 403: errMsg = 'Access denied. You do not have permission.'; break;
        case 404: errMsg = 'Requested resource not found.'; break;
        case 422: errMsg = 'Validation error. Please check input data.'; break;
        case 429: errMsg = 'Too many requests. Please try again shortly.'; break;
        case 500: errMsg = 'Server error. Please try again later.'; break;
        default: errMsg = `HTTP ${res.status}: ${res.statusText}`; break;
      }
    }
    throw new Error(errMsg);
  }

  if (isGet) {
    apiCache.set(path, data);
  } else {
    apiCache.clear();
  }

  return data as T;
}

export interface CategoryStatusResponse {
  categoryStatus: Record<string, string>;
}

export interface ExistingSetup {
  pan?: string;
  panName?: string;
  panCardUrl?: string;
  bankAccountNo?: string;
  bankIfsc?: string;
  bankName?: string;
  accountHolder?: string;
  gstNumber?: string;
  backupEmail?: string;
  backupPhone?: string;
  phone?: string;
  panVerified?: boolean;
  verifiedName?: string;
  orgType?: string;
  gstList?: string[];
  noGst?: boolean;
  backupVerified?: boolean;
}

export interface GPS {
  lat: number;
  lng: number;
}

export interface NotificationPreferences {
  email: boolean;
  push: boolean;
  sms: boolean;
}

export interface OrganizerProfile {
  id?: string;
  organizerId: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  street?: string;
  city?: string;
  country: string;
  state: string;
  district: string;
  gps?: GPS;
  profilePhoto?: string;
  dob?: string;
  gender?: string;
  notificationPreferences?: NotificationPreferences;
  preferredLanguage?: string;
}

export const organizerApi = {
  /** GET /api/organizer/me — refreshes session cookie with latest DB data (categoryStatus) */
  getMe: () =>
    request<{ id: string; email: string; categoryStatus: Record<string, string> }>('/organizer/me'),

  /** GET /api/organizer/me/status — returns categoryStatus map for the current auth'd organizer */
  getStatus: () =>
    request<CategoryStatusResponse>('/organizer/me/status'),

  /** GET /api/organizer/me/existing-setup — returns PAN+bank from any existing vertical setup */
  getExistingSetup: (category: 'events' | 'dining' | 'play') =>
    request<ExistingSetup>(`/organizer/me/existing-setup?category=${category}`),

  /** GET /api/organizer/profile/:id — returns organizer profile */
  getProfile: (organizerId: string) =>
    request<OrganizerProfile>(`/organizer/profile/${organizerId}`),

  /** POST /api/organizer/profile — creates a new profile */
  createProfile: (profile: OrganizerProfile) =>
    request<OrganizerProfile>(`/organizer/profile`, {
      method: 'POST',
      body: JSON.stringify(profile),
    }),

  /** PUT /api/organizer/profile/:id — updates an existing profile */
  updateProfile: (organizerId: string, profile: OrganizerProfile) =>
    request<{ message: string }>(`/organizer/profile/${organizerId}`, {
      method: 'PUT',
      body: JSON.stringify(profile),
    }),

  /** POST /api/organizer/upload-pan — multipart upload, returns { url } */
  uploadPAN: async (file: File): Promise<string> => {
    const form = new FormData();
    form.append('file', file);
    const res = await fetch(`${BASE}/organizer/upload-pan`, { method: 'POST', body: form, credentials: 'include' });
    const text = await res.text();
    let data: any = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
    const trimmed = (text || '').trim();
    if (!res.ok) {
      if (trimmed.startsWith('<') || trimmed.includes('<!doctype') || trimmed.includes('<html')) {
        if ([530, 502, 503, 504].includes(res.status)) {
          throw new Error('Backend server is currently offline. Please try again shortly.');
        }
        throw new Error(`PAN upload failed (Status ${res.status})`);
      }
      throw new Error(data?.error || data?.message || 'PAN upload failed');
    }
    return data.url as string;
  },

  /** POST /api/organizer/upload-profile-photo — multipart upload for profile photo, returns { url } */
  uploadProfilePhoto: async (file: File): Promise<string> => {
    const form = new FormData();
    form.append('file', file);
    const res = await fetch(`${BASE}/organizer/upload-profile-photo`, { method: 'POST', body: form, credentials: 'include' });
    const text = await res.text();
    let data: any = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
    const trimmed = (text || '').trim();
    if (!res.ok) {
      if (trimmed.startsWith('<') || trimmed.includes('<!doctype') || trimmed.includes('<html')) {
        if ([530, 502, 503, 504].includes(res.status)) {
          throw new Error('Backend server is currently offline. Please try again shortly.');
        }
        throw new Error(`Profile photo upload failed (Status ${res.status})`);
      }
      throw new Error(data?.error || data?.message || 'Profile photo upload failed');
    }
    return data.url as string;
  },

  /** POST /api/organizer/upload-media — multipart upload, returns { url } */
  uploadMedia: async (file: File): Promise<string> => {
    const form = new FormData();
    form.append('file', file);
    const res = await fetch(`${BASE}/organizer/upload-media`, { method: 'POST', body: form, credentials: 'include' });
    const text = await res.text();
    let data: any = {};
    try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
    const trimmed = (text || '').trim();
    if (!res.ok) {
      if (trimmed.startsWith('<') || trimmed.includes('<!doctype') || trimmed.includes('<html')) {
        if ([530, 502, 503, 504].includes(res.status)) {
          throw new Error('Backend server is currently offline. Please try again shortly.');
        }
        throw new Error(`Media upload failed (Status ${res.status})`);
      }
      throw new Error(data?.error || data?.message || 'Media upload failed');
    }
    return data.url as string;
  },

  /** POST /api/organizer/verification/verify-pan — verifies PAN card details */
  verifyPAN: (pan: string, name: string, category?: string) =>
    request<{ status: string; message: string; data: any }>('/organizer/verification/verify-pan', {
      method: 'POST',
      body: JSON.stringify({ pan, name, category }),
    }),

  /** GET /api/organizer/verification/fetch-gst — fetches associated GSTINs for a PAN */
  fetchGST: (pan: string, category?: string) =>
    request<{ status: string; data: { gstin_list: any[] } }>(
      category 
        ? `/organizer/verification/fetch-gst?pan=${pan}&category=${category}`
        : `/organizer/verification/fetch-gst?pan=${pan}`
    ),

  /** POST /api/organizer/send-backup-otp — sends OTP to the backup contact */
  sendBackupOTP: (organizerId: string, identifier: string, category: string) =>
    request<{ message: string }>('/organizer/send-backup-otp', {
      method: 'POST',
      body: JSON.stringify({ organizerId, identifier, category }),
    }),

  /** POST /api/organizer/verify-backup-otp — verifies the backup email OTP */
  verifyBackupOTP: (organizerId: string, otp: string) =>
    request<{ message: string }>('/organizer/verify-backup-otp', {
      method: 'POST',
      body: JSON.stringify({ organizerId, otp }),
    }),

  /** POST /api/organizer/profile/change-email/request — sends OTP to current email */
  requestEmailChange: () =>
    request<{ message: string }>('/organizer/profile/change-email/request', {
      method: 'POST',
    }),

  /** POST /api/organizer/profile/change-email/verify — verifies OTP and updates email */
  verifyEmailChange: (newEmail: string, otp: string) =>
    request<{ message: string }>('/organizer/profile/change-email/verify', {
      method: 'POST',
      body: JSON.stringify({ newEmail, otp }),
    }),

  /** POST /api/organizer/profile/change-mobile/request — sends OTP to new mobile number */
  requestMobileChange: (newMobile: string) =>
    request<{ message: string }>('/organizer/profile/change-mobile/request', {
      method: 'POST',
      body: JSON.stringify({ newMobile }),
    }),

  /** POST /api/organizer/profile/change-mobile/verify — verifies OTP and updates mobile number */
  verifyMobileChange: (newMobile: string, otp: string) =>
    request<{ message: string }>('/organizer/profile/change-mobile/verify', {
      method: 'POST',
      body: JSON.stringify({ newMobile, otp }),
    }),
};
