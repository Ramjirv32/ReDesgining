'use client';

import React, { useEffect, useState, useSyncExternalStore } from 'react';
import NewAdminPanel from '@/components/newadminpanel/newadminpanel';
import { Lock, ShieldAlert, KeyRound, Mail, ArrowRight } from 'lucide-react';
import { authApi } from '@/lib/api/auth';
import { hasAdminSessionCookie, notifyAdminAuthChange, subscribeAdminAuthChange } from '@/lib/auth/admin';

type AdminProfile = {
  id?: string;
  email: string;
  name?: string;
  isAdmin?: boolean;
};

type AdminVerifyResponse = {
  id?: string;
  email?: string;
  name?: string;
  isAdmin?: boolean;
  token?: string;
};

// Email allowlist is enforced server-side via IsAdminByEmail(); this is a
// lightweight UX guard only — do NOT rely on it for security.
const ALLOWED_ADMIN_EMAILS = new Set([
  'admin@ticpin.in',
  'admin@ticpin.com',
  '23cs139@kpriet.ac.in',
  'dharunbalaji@velrona.com',
]);

const hasBackendAdminSession = () => {
  return hasAdminSessionCookie();
};

const getStoredAuthStatus = () => {
  if (typeof window === 'undefined') return false;
  const hasLocalAuth =
    window.sessionStorage.getItem('ticpin_newadmin_auth') === 'true' ||
    window.localStorage.getItem('ticpin_newadmin_auth') === 'true';
  return hasLocalAuth && hasBackendAdminSession();
};

export default function NewAdminPanelPage() {
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState<'email' | 'otp'>('email');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const isAuthenticated = useSyncExternalStore(
    subscribeAdminAuthChange,
    getStoredAuthStatus,
    () => false,
  );

  useEffect(() => {
    if (!hasBackendAdminSession()) {
      sessionStorage.removeItem('ticpin_newadmin_auth');
      sessionStorage.removeItem('ticpin_newadmin_profile');
      sessionStorage.removeItem('ticpin_newadmin_token');
      localStorage.removeItem('ticpin_newadmin_auth');
      localStorage.removeItem('ticpin_newadmin_profile');
      localStorage.removeItem('ticpin_newadmin_token');
      notifyAdminAuthChange();
    }
  }, []);


  const saveAdminSession = (profile: AdminProfile) => {
    const normalizedEmail = profile.email.toLowerCase().trim();
    const displayName = profile.name?.trim() || normalizedEmail.split('@')[0] || 'Super Admin';

    const profileData = JSON.stringify({
      id: profile.id || '',
      email: normalizedEmail,
      name: displayName,
      isAdmin: profile.isAdmin ?? true,
    });

    sessionStorage.setItem('ticpin_newadmin_auth', 'true');
    sessionStorage.setItem('ticpin_newadmin_profile', profileData);

    localStorage.setItem('ticpin_newadmin_auth', 'true');
    localStorage.setItem('ticpin_newadmin_profile', profileData);

    notifyAdminAuthChange();
  };

  const handleSendOTP = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) {
      setError('Email address is required.');
      return;
    }
    
    // Validate that only admin emails are allowed
    const lowerEmail = email.toLowerCase().trim();
    if (!ALLOWED_ADMIN_EMAILS.has(lowerEmail)) {
      setError('Access denied: Only registered administrative emails are allowed.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      await authApi.adminLogin(lowerEmail);
      setStep('otp');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to send OTP right now.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOTP = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otp) {
      setError('OTP code is required.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await authApi.verifyAdminOTP(email.toLowerCase().trim(), otp.trim()) as AdminVerifyResponse;
      if (res.isAdmin) {
        if (res.token) {
          sessionStorage.setItem('ticpin_newadmin_token', res.token);
          localStorage.setItem('ticpin_newadmin_token', res.token);
        }
        saveAdminSession({
          id: res.id,
          email: res.email || email.toLowerCase().trim(),
          name: res.name,
          isAdmin: true,
        });
        setError('');
      } else {
        setError('Verification successful, but this account does not have administrative privileges.');
      }
    } catch (err: unknown) {
      sessionStorage.removeItem('ticpin_newadmin_auth');
      sessionStorage.removeItem('ticpin_newadmin_profile');
      sessionStorage.removeItem('ticpin_newadmin_token');
      localStorage.removeItem('ticpin_newadmin_auth');
      localStorage.removeItem('ticpin_newadmin_profile');
      localStorage.removeItem('ticpin_newadmin_token');
      notifyAdminAuthChange();
      setError(err instanceof Error ? err.message : 'Verification failed. Please check the code.');
    } finally {
      setLoading(false);
    }

  };
  if (isAuthenticated) {
    return <NewAdminPanel />;
  }


  return (
    <div className="min-h-screen bg-zinc-50 flex items-center justify-center p-4 font-sans">
      <div className="w-full max-w-md bg-white border border-zinc-200 rounded-3xl p-8 space-y-6 shadow-xl">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 bg-zinc-950 text-white rounded-2xl flex items-center justify-center mx-auto shadow-md">
            <Lock className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-zinc-900">Ticpin God Mode</h1>
            <p className="text-xs text-zinc-500">Sign in to access all platform modules.</p>
          </div>
        </div>

        {error && (
          <div className="p-3 bg-red-50 text-red-700 text-xs rounded-xl flex items-center gap-2 border border-red-200">
            <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {step === 'email' ? (
          <form onSubmit={handleSendOTP} className="space-y-4 text-xs font-semibold text-zinc-500">
            <div>
              <label className="block uppercase tracking-wider mb-1">Admin Email Address</label>
              <div className="relative">
                <Mail className="absolute left-3 top-2.5 w-4 h-4 text-zinc-400" />
                <input 
                  type="email"
                  required
                  placeholder="admin@ticpin.in"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 border border-zinc-200 rounded-xl bg-white text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-500 text-sm" 
                />
              </div>
            </div>

            <button 
              type="submit" 
              disabled={loading}
              className="w-full py-2.5 bg-zinc-950 hover:bg-zinc-800 text-white rounded-xl font-bold flex items-center justify-center gap-1.5 transition-colors shadow-sm disabled:opacity-50"
            >
              {loading ? 'Sending OTP...' : 'Send Verification OTP'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOTP} className="space-y-4 text-xs font-semibold text-zinc-500">
            <div>
              <label className="block uppercase tracking-wider mb-1">Verification OTP</label>
              <input 
                type="text"
                required
                placeholder="Enter 6-digit OTP"
                value={otp}
                onChange={e => setOtp(e.target.value)}
                className="w-full px-4 py-2 border border-zinc-200 rounded-xl bg-white text-zinc-950 focus:outline-none focus:ring-2 focus:ring-zinc-500 text-sm text-center font-bold tracking-widest" 
              />
              <p className="text-[10px] text-zinc-400 font-normal mt-1.5 text-center">
                An OTP has been sent to <span className="font-semibold text-zinc-650">{email}</span>.
              </p>
            </div>

            <button 
              type="submit" 
              disabled={loading}
              className="w-full py-2.5 bg-zinc-950 hover:bg-zinc-800 text-white rounded-xl font-bold flex items-center justify-center gap-1.5 transition-colors shadow-sm disabled:opacity-50"
            >
              {loading ? 'Verifying...' : 'Verify & Access Dashboard'}
              <KeyRound className="w-4 h-4" />
            </button>

            <button 
              type="button"
              onClick={() => setStep('email')}
              className="w-full py-2 bg-zinc-50 hover:bg-zinc-100 text-zinc-650 rounded-xl font-bold transition-colors text-[10px]"
            >
              Back to Email Sign In
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
