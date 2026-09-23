import { authApi } from '../api/auth';

const ADMIN_SESSION_COOKIE_NAMES = ['ticpin_admin_session', '__Host-ticpin-admin-session'];
const ADMIN_AUTH_CHANGE_EVENT = 'ticpin-admin-auth-change';

export function notifyAdminAuthChange(): void {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new Event(ADMIN_AUTH_CHANGE_EVENT));
}

export function subscribeAdminAuthChange(callback: () => void): () => void {
    if (typeof window === 'undefined') return () => {};

    const listener = () => callback();
    window.addEventListener(ADMIN_AUTH_CHANGE_EVENT, listener);
    window.addEventListener('storage', listener);

    return () => {
        window.removeEventListener(ADMIN_AUTH_CHANGE_EVENT, listener);
        window.removeEventListener('storage', listener);
    };
}

export function hasAdminSessionCookie(): boolean {
    if (typeof window !== 'undefined' && (window.sessionStorage.getItem('ticpin_newadmin_token') || window.localStorage.getItem('ticpin_newadmin_token'))) {
        return true;
    }
    if (typeof document === 'undefined') return false;
    return document.cookie
        .split(';')
        .some(cookie => ADMIN_SESSION_COOKIE_NAMES.some(name => cookie.trim().startsWith(`${name}=`)));
}

let _adminLogoutInProgress = false;

export async function clearAdminSession(): Promise<void> {
    if (typeof window === 'undefined') return;

    try {
        await authApi.adminLogout();
    } catch {
        // Continue with client-side cleanup even if logout request fails
    }

    sessionStorage.removeItem('ticpin_newadmin_auth');
    sessionStorage.removeItem('ticpin_newadmin_profile');
    sessionStorage.removeItem('ticpin_newadmin_token');

    localStorage.removeItem('ticpin_newadmin_auth');
    localStorage.removeItem('ticpin_newadmin_profile');
    localStorage.removeItem('ticpin_newadmin_token');

    ADMIN_SESSION_COOKIE_NAMES.forEach(name => {
        document.cookie = `${name}=; path=/; SameSite=Strict; Max-Age=-1`;
        document.cookie = `${name}=; path=/; domain=${window.location.hostname}; SameSite=Strict; Max-Age=-1`;
        document.cookie = `${name}=; path=/; domain=.${window.location.hostname}; SameSite=Strict; Max-Age=-1`;
    });

    notifyAdminAuthChange();
}

export async function handleAdmin401(): Promise<void> {
    if (typeof window === 'undefined') return;
    if (_adminLogoutInProgress) return;
    _adminLogoutInProgress = true;

    try {
        await clearAdminSession();
    } catch {
        // ignore
    }

    if (window.location.pathname !== '/') {
        window.location.replace('/');
    } else {
        _adminLogoutInProgress = false;
    }
}
