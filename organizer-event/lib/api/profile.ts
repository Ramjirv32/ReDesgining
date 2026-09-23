import { UserSession } from "@/lib/auth/user";

const BASE = '/backend/api';

export interface GPS {
    lat: number;
    lng: number;
}

export interface NotificationPreferences {
    email: boolean;
    push: boolean;
    sms: boolean;
}

export interface UserProfile {
    id?: string;
    userId: string;
    phone: string;
    name: string;
    email?: string;
    address?: string;
    street?: string;
    city?: string;
    district?: string;
    state?: string;
    gps?: GPS;
    profilePhoto?: string;
    dob?: string;
    gender?: string;
    notificationPreferences?: NotificationPreferences;
    preferredLanguage?: string;
    createdAt?: string;
}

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

export const profileApi = {
    getProfile: async (userId: string): Promise<UserProfile | null> => {
        try {
            const res = await fetch(`${BASE}/profiles/${userId}`, {
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include'
            });
            if (!res.ok) return null;
            const text = await res.text();
            return text ? JSON.parse(text) : null;
        } catch (err) {
            console.error('Failed to fetch profile:', err);
            return null;
        }
    },

    updateProfile: async (userId: string, profile: Partial<UserProfile>): Promise<UserProfile> => {
        const res = await fetch(`${BASE}/profiles/${userId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify(profile)
        });
        const text = await res.text();
        let data: any = {};
        try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
        if (!res.ok) throw new Error(parseResponseError(data, text, res, 'Failed to update profile'));
        return data as UserProfile;
    },

    createProfile: async (profile: UserProfile): Promise<UserProfile> => {
        const res = await fetch(`${BASE}/profiles`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify(profile)
        });
        const text = await res.text();
        let data: any = {};
        try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
        if (!res.ok) throw new Error(parseResponseError(data, text, res, 'Failed to create profile'));
        return data as UserProfile;
    },

    uploadPhoto: async (userId: string, file: File): Promise<{ url: string }> => {
        const formData = new FormData();
        formData.append('photo', file);

        const res = await fetch(`${BASE}/profiles/${userId}/photo`, {
            method: 'POST',
            credentials: 'include',
            body: formData
        });
        const text = await res.text();
        let data: any = {};
        try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
        if (!res.ok) throw new Error(parseResponseError(data, text, res, 'Failed to upload photo'));
        return data as { url: string };
    }
};
