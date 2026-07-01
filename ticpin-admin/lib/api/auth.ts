/**
 * Centralized Authentication Service Layer
 */
import { BACKEND_API_BASE } from '../backend';

export const authApi = {
    // Organizer/User Login
    login: async (identifier: string, vertical?: string, verificationCredential?: string) => {
        const response = await fetch(`${BACKEND_API_BASE}/organizer/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ 
                email: identifier, 
                vertical, 
                verification_credential: verificationCredential 
            }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Login failed');
        return data;
    },

    // Verify OTP for Organizer/User
    verifyOTP: async (identifier: string, otp: string, vertical?: string) => {
        const response = await fetch(`${BACKEND_API_BASE}/organizer/verify-otp`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ email: identifier, otp, vertical }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Verification failed');
        return data;
    },

    // Admin Login
    adminLogin: async (identifier: string) => {
        const response = await fetch(`${BACKEND_API_BASE}/admin/newadmin/auth/send-otp`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ email: identifier }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Admin login failed');
        return data;
    },

    // Verify Admin OTP
    verifyAdminOTP: async (identifier: string, otp: string) => {
        const response = await fetch(`${BACKEND_API_BASE}/admin/newadmin/auth/verify-otp`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ email: identifier, otp }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Admin verification failed');
        return data;
    },

    adminLogout: async () => {
        const response = await fetch(`${BACKEND_API_BASE}/admin/newadmin/auth/logout`, {
            method: 'POST',
            credentials: 'include',
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Admin logout failed');
        return data;
    },

    // Resend OTP
    resendOTP: async (identifier: string, vertical?: string) => {
        const response = await fetch(`${BACKEND_API_BASE}/organizer/resend-otp`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ email: identifier, vertical }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Failed to resend OTP');
        return data;
    }
};
