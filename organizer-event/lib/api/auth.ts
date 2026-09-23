/**
 * Centralized Authentication Service Layer
 */

async function safeJsonFetch(url: string, init?: RequestInit) {
    const response = await fetch(url, init);
    const text = await response.text();
    let data: any = {};
    try {
        data = text ? JSON.parse(text) : {};
    } catch {
        data = {};
    }
    return { response, data, text };
}

function parseErrorMessage(data: any, text: string, response: Response, defaultMsg: string): string {
    if (data?.error && typeof data.error === 'string') return data.error;
    if (data?.message && typeof data.message === 'string') return data.message;
    
    // Catch HTML Cloudflare / Gateway error responses (Status 530, 502, 503, 504, etc.)
    const trimmed = (text || '').trim();
    if (trimmed.startsWith('<') || trimmed.includes('<!doctype') || trimmed.includes('<html')) {
        if (response.status === 530 || response.status === 502 || response.status === 503 || response.status === 504) {
            return `Backend server is currently offline or unreachable (Error ${response.status}: Gateway/DNS Error). Please check server deployment.`;
        }
        return `Backend server returned an error (Status ${response.status}). Please try again shortly.`;
    }

    if (text && text.length < 150) {
        return text;
    }

    return defaultMsg;
}

export const authApi = {
    // Organizer/User Login
    login: async (identifier: string, vertical?: string, verificationCredential?: string) => {
        const { response, data, text } = await safeJsonFetch('/backend/api/organizer/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ 
                email: identifier, 
                vertical, 
                verification_credential: verificationCredential 
            }),
        });
        if (!response.ok) {
            throw new Error(parseErrorMessage(data, text, response, 'Login failed'));
        }
        return data;
    },

    // Verify OTP for Organizer/User
    verifyOTP: async (identifier: string, otp: string, vertical?: string) => {
        const { response, data, text } = await safeJsonFetch('/backend/api/organizer/verify-otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ email: identifier, otp, vertical }),
        });
        if (!response.ok) {
            throw new Error(parseErrorMessage(data, text, response, 'Verification failed'));
        }
        return data;
    },

    // Admin Login
    adminLogin: async (identifier: string) => {
        const payload = { email: identifier }; // Backend Login expects Email field
        const { response, data, text } = await safeJsonFetch('/backend/api/admin/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify(payload),
        });
        if (!response.ok) {
            throw new Error(parseErrorMessage(data, text, response, 'Admin login failed'));
        }
        return data;
    },

    // Verify Admin OTP
    verifyAdminOTP: async (identifier: string, otp: string) => {
        const { response, data, text } = await safeJsonFetch('/backend/api/admin/verify-otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ email: identifier, otp }),
        });
        if (!response.ok) {
            throw new Error(parseErrorMessage(data, text, response, 'Admin verification failed'));
        }
        return data;
    },

    // Resend OTP
    resendOTP: async (identifier: string, vertical?: string) => {
        const { response, data, text } = await safeJsonFetch('/backend/api/organizer/resend-otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ email: identifier, vertical }),
        });
        if (!response.ok) {
            throw new Error(parseErrorMessage(data, text, response, 'Failed to resend OTP'));
        }
        return data;
    }
};
