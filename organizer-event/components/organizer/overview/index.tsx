'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  LayoutDashboard,
  Calendar,
  Users,
  QrCode,
  IndianRupee,
  ArrowLeft,
  RefreshCw,
  Settings,
  Megaphone,
  LogOut,
  Ticket,
  WifiOff
} from 'lucide-react';
import { eventsApi } from '@/lib/api/events';
import { BookingData, Verifier, Gate } from './types';
import OverviewTab from './OverviewTab';
import EventDetailsTab from './EventDetailsTab';
import AttendeesTab from './AttendeesTab';
import GateControlTab from './GateControlTab';
import FinancialsTab from './FinancialsTab';
import ManualBookingTab from './ManualBookingTab';
import { getOrganizerSession } from '@/lib/auth/organizer';

export default function OrganizerOverview() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const id = searchParams.get('id');
  const vertical = 'events';
  const [hasCheckedSession, setHasCheckedSession] = useState(false);

  const tabParam = searchParams.get('tab') || 'overview';
  const activeSection = (tabParam === 'my-events' ? 'manage' : (tabParam === 'gate-control' ? 'gate' : (tabParam === 'manual-booking' ? 'manual-booking' : tabParam))) as 'overview' | 'manage' | 'attendees' | 'gate' | 'financials' | 'manual-booking';

  const setActiveSection = useCallback((secId: 'overview' | 'manage' | 'attendees' | 'gate' | 'financials' | 'manual-booking') => {
    let urlTab = secId as string;
    if (secId === 'manage') urlTab = 'my-events';
    if (secId === 'gate') urlTab = 'gate-control';
    router.push(`/organizer/overview?id=${id || ''}&vertical=${vertical}&tab=${urlTab}`);
  }, [id, vertical, router]);
  const [listing, setListing] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dataWarning, setDataWarning] = useState('');
  const [isAuthorized, setIsAuthorized] = useState(false);

  // States for sub-features
  const [bookings, setBookings] = useState<BookingData[]>([]);
  const [loadingBookings, setLoadingBookings] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Payout states
  const [selectedBookings, setSelectedBookings] = useState<string[]>([]);
  const [payoutMessage, setPayoutMessage] = useState('');
  const [triggeringPayout, setTriggeringPayout] = useState(false);

  // Gate states
  const [gates, setGates] = useState<Gate[]>([]);
  const [newGateName, setNewGateName] = useState('');
  const [loadingGates, setLoadingGates] = useState(false);

  // Verifier states
  const [verifiers, setVerifiers] = useState<Verifier[]>([]);
  const [newVerifierName, setNewVerifierName] = useState('');
  const [newVerifierPhone, setNewVerifierPhone] = useState('');
  const [newVerifierGate, setNewVerifierGate] = useState('');
  const [newVerifierKey, setNewVerifierKey] = useState('');
  const [verifierError, setVerifierError] = useState('');
  const [verifierSuccess, setVerifierSuccess] = useState('');
  const [loadingVerifiers, setLoadingVerifiers] = useState(false);

  // Live stats
  const [liveStats, setLiveStats] = useState({ totalBooked: 0, totalCheckedIn: 0, cancelledTickets: 0 });

  const theme = {
    bg: 'rgba(211, 203, 245, 0.08)',
    accent: '#5331EA',
    accentLight: 'rgba(83, 49, 234, 0.15)',
    buttonColor: 'bg-[#5331EA] text-white hover:bg-[#4223ca]',
  };

  useEffect(() => {
    const session = getOrganizerSession();
    if (!session) {
      router.replace(`/list-your-events/Login?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`);
      return;
    }
    setHasCheckedSession(true);
  }, [router]);

  const fetchListingDetails = useCallback(async () => {
    if (!id) {
      setIsAuthorized(false);
      setLoading(false);
      router.replace('/');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await eventsApi.getById(id) as any;
      const status = typeof data?.status === 'string' ? data.status.toLowerCase() : '';

      if (data && status === 'approved') {
        setIsAuthorized(true);
        setListing(data);
      } else {
        setIsAuthorized(false);
        setListing(null);
        router.replace('/');
      }
    } catch (err: any) {
      console.warn('Listing API failed:', err);
      setIsAuthorized(false);
      setListing(null);
      setError(err instanceof Error ? err.message : 'Unable to load this event dashboard. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [id, router]);

  const fetchBookings = useCallback(async () => {
    if (!id) return;
    setLoadingBookings(true);
    setDataWarning('');
    try {
      const res = await fetch(`/backend/api/organizer/payouts?item_id=${id}&category=${vertical === 'events' ? 'event' : vertical}&limit=200`, {
        credentials: 'include'
      });
      if (res.ok) {
        const data = await res.json();
        setBookings(data.bookings || []);
      } else {
        const data = await res.json().catch(() => ({}));
        setDataWarning(data.error || 'Bookings could not be loaded. Please retry.');
      }
    } catch (err) {
      console.error('Failed to load bookings:', err);
      setDataWarning('Bookings could not be loaded because of a network error.');
    } finally {
      setLoadingBookings(false);
    }
  }, [id, vertical]);

  const fetchVerifiers = useCallback(async () => {
    setLoadingVerifiers(true);
    try {
      const url = id 
        ? `/backend/api/scanner/verifiers?eventId=${encodeURIComponent(id)}`
        : '/backend/api/scanner/verifiers';
      const res = await fetch(url, {
        credentials: 'include'
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setVerifiers(data);
        }
      } else {
        const data = await res.json().catch(() => ({}));
        setVerifierError(data.error || 'Verifiers could not be loaded.');
      }
    } catch (err) {
      console.error('Failed to load verifiers:', err);
      setVerifierError('Verifiers could not be loaded because of a network error.');
    } finally {
      setLoadingVerifiers(false);
    }
  }, [id]);

  const fetchGates = useCallback(async () => {
    setLoadingGates(true);
    try {
      const res = await fetch('/backend/api/scanner/gates', {
        credentials: 'include'
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setGates(data);
        }
      } else {
        const data = await res.json().catch(() => ({}));
        setVerifierError(data.error || 'Gates could not be loaded.');
      }
    } catch (err) {
      console.error('Failed to load gates:', err);
      setVerifierError('Gates could not be loaded because of a network error.');
    } finally {
      setLoadingGates(false);
    }
  }, []);

  const fetchLiveStats = useCallback(async () => {
    try {
      const url = id 
        ? `/backend/api/scanner/active-event?eventId=${encodeURIComponent(id)}`
        : '/backend/api/scanner/active-event';
      const res = await fetch(url, {
        credentials: 'include'
      });
      if (res.ok) {
        const data = await res.json();
        if (data.stats) {
          setLiveStats(data.stats);
        }
      } else {
        const data = await res.json().catch(() => ({}));
        setVerifierError(data.error || 'Live gate statistics could not be loaded.');
      }
    } catch (err) {
      console.error('Failed to load live stats:', err);
      setVerifierError('Live gate statistics could not be loaded because of a network error.');
    }
  }, [id]);

  useEffect(() => {
    fetchListingDetails();
  }, [fetchListingDetails]);

  useEffect(() => {
    if (activeSection === 'financials') {
      fetchBookings();
    }
  }, [activeSection, fetchBookings]);

  useEffect(() => {
    if (activeSection === 'gate') {
      fetchVerifiers();
      fetchGates();
      fetchLiveStats();
    }
  }, [activeSection, fetchVerifiers, fetchGates, fetchLiveStats]);

  const handleAddVerifier = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifierError('');
    setVerifierSuccess('');
    if (!newVerifierPhone) {
      setVerifierError('Phone number is required');
      return;
    }

    try {
      const res = await fetch('/backend/api/scanner/verifiers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newVerifierName || newVerifierPhone,
          phone: newVerifierPhone,
          gate: newVerifierGate || 'Main Gate',
          eventId: id
        }),
        credentials: 'include'
      });
      const data = await res.json();
      if (!res.ok) {
        setVerifierError(data.error || 'Failed to register verifier');
      } else {
        setVerifierSuccess('Verifier assigned successfully. The verifier can sign in with WhatsApp OTP.');
        setNewVerifierName('');
        setNewVerifierPhone('');
        setNewVerifierGate('');
        setNewVerifierKey('');
        fetchVerifiers();
      }
    } catch (err) {
      setVerifierError('Network error registering verifier');
    }
  };

  const handleDeleteVerifier = async (phone: string) => {
    try {
      const url = id
        ? `/backend/api/scanner/verifiers/${encodeURIComponent(phone)}?eventId=${encodeURIComponent(id)}`
        : `/backend/api/scanner/verifiers/${encodeURIComponent(phone)}`;
      const res = await fetch(url, {
        method: 'DELETE',
        credentials: 'include'
      });
      if (res.ok) {
        setVerifiers(prev => prev.filter(v => v.phone !== phone));
        setVerifierSuccess('Verifier removed successfully');
      } else {
        const data = await res.json();
        setVerifierError(data.error || 'Failed to delete verifier');
      }
    } catch (err) {
      setVerifierError('Network error deleting verifier');
    }
  };

  const handleUpdateVerifier = async (originalPhone: string, newPhone: string, name: string, gate: string, password?: string) => {
    try {
      const res = await fetch(`/backend/api/scanner/verifiers/${encodeURIComponent(originalPhone)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: newPhone, name, gate, password }),
        credentials: 'include'
      });
      if (res.ok) {
        fetchVerifiers();
        setVerifierSuccess('Verifier updated successfully');
      } else {
        const data = await res.json();
        setVerifierError(data.error || 'Failed to update verifier');
      }
    } catch (err) {
      setVerifierError('Network error updating verifier');
    }
  };

  const handleCreateGate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGateName) return;

    try {
      const res = await fetch('/backend/api/scanner/gates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newGateName }),
        credentials: 'include'
      });
      if (res.ok) {
        setNewGateName('');
        fetchGates();
      } else {
        const data = await res.json();
        setVerifierError(data.error || 'Failed to create gate');
      }
    } catch (err) {
      setVerifierError('Network error creating gate');
    }
  };

  const handleDeleteGate = async (id: string) => {
    try {
      const res = await fetch(`/backend/api/scanner/gates/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'include'
      });
      if (res.ok) {
        fetchGates();
      } else {
        const data = await res.json();
        setVerifierError(data.error || 'Failed to delete gate');
      }
    } catch (err) {
      setVerifierError('Network error deleting gate');
    }
  };

  const handleTriggerPayout = async (bookingIds?: string[]) => {
    setTriggeringPayout(true);
    setPayoutMessage('');
    try {
      const res = await fetch('/backend/api/organizer/payouts/trigger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          item_id: id,
          category: vertical === 'events' ? 'event' : vertical,
          booking_ids: bookingIds && bookingIds.length > 0 ? bookingIds : undefined
        }),
        credentials: 'include'
      });
      const data = await res.json();
      if (!res.ok) {
        setPayoutMessage(data.error || 'Failed to trigger payout request');
      } else {
        setPayoutMessage('Payout request submitted successfully! Pending Admin approval.');
        fetchBookings(); // Refresh bookings to update payout_status to 'pending_approval'
      }
    } catch (err) {
      setPayoutMessage('Network error submitting payout request');
    } finally {
      setTriggeringPayout(false);
    }
  };

  const handleExportCSV = () => {
    if (bookings.length === 0) return;
    const headers = [
      'Booking ID',
      'Customer Name',
      'Email',
      'Phone',
      'Amount paid',
      'Total Discount',
      'Offer Title',
      'Offer Discount',
      'Coupon Code',
      'Coupon Discount',
      'Ticpass Discount',
      'Status',
      'Date'
    ];
    const rows = bookings.map(b => [
      b.booking_id,
      b.user_name,
      b.user_email,
      b.user_phone,
      b.grand_total,
      b.discount_amount,
      (b as any).offer_title || (b as any).offerTitle || '',
      (b as any).offer_discount_amount || (b as any).offerDiscount || 0,
      (b as any).coupon_code || (b as any).couponCode || '',
      (b as any).coupon_discount_amount || (b as any).couponDiscount || 0,
      (b as any).ticpass_discount_amount || (b as any).ticpassDiscount || 0,
      b.status,
      new Date(b.booked_at).toLocaleString()
    ]);
    const csvContent = "data:text/csv;charset=utf-8,"
      + [headers.join(','), ...rows.map(e => e.map(val => `"${String(val ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `${listing?.name || 'guest_list'}_attendees.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleLogout = async () => {
    const { clearOrganizerSession } = await import('@/lib/auth/organizer');
    await clearOrganizerSession();
    router.replace('/list-your-events/Login');
  };

  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);

  if (!hasCheckedSession) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-zinc-50 font-[family-name:var(--font-anek-latin)]">
        <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-zinc-900 mb-4"></div>
        <p className="text-zinc-600 font-medium">Initializing Organizer Portal...</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-white font-sans">
        <RefreshCw className="animate-spin text-zinc-400 mb-4" size={40} />
        <p className="text-zinc-600 font-medium">Loading Overview Dashboard...</p>
      </div>
    );
  }

  if (error || !listing) {
    const isServerDown =
      (error || '').toLowerCase().includes('internal server error') ||
      (error || '').toLowerCase().includes('failed to fetch') ||
      (error || '').toLowerCase().includes('network');

    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] gap-4 p-8 text-center bg-[#f8fafc] font-sans">
        <div className="w-16 h-16 bg-amber-50 border border-amber-200 rounded-2xl flex items-center justify-center mx-auto text-amber-600 shadow-xs mb-2">
          <WifiOff className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-black text-slate-900">
          {isServerDown ? 'Server Connection Issue' : 'Dashboard Load Failed'}
        </h2>
        <p className="text-xs text-slate-500 font-bold max-w-md leading-relaxed">
          {isServerDown
            ? 'The backend server is currently unreachable. Please ensure the server is running and click retry below.'
            : (error || 'Event listing details not found.')}
        </p>
        <div className="flex items-center gap-3 mt-2">
          <button
            onClick={() => router.push(`/`)}
            className="px-5 py-2.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 rounded-xl font-black text-xs transition-all shadow-xs cursor-pointer"
          >
            Back to Dashboard
          </button>
          <button
            onClick={() => window.location.reload()}
            className="px-5 py-2.5 bg-[#0070e0] hover:bg-[#0060c0] text-white rounded-xl font-black text-xs transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw size={14} /> Try Again
          </button>
        </div>
      </div>
    );
  }

  if (!isAuthorized) {
    return null;
  }

  return (
    <div className="organizer-overview-shell min-h-screen flex flex-col bg-[#f8fafc] text-slate-800 font-sans select-text">

      {/* Top Navbar — Deep Navy Theme */}
      <header className="sticky top-0 h-[60px] bg-[#0f2238] text-white px-6 flex items-center justify-between shrink-0 z-40 shadow-md">
        <div className="flex items-center gap-3 cursor-pointer" onClick={() => router.push('/organizer/dashboard')}>
          <img
            src="/ticpin-logo-black.png"
            alt="TICPIN Logo"
            className="h-7 w-auto object-contain filter invert"
          />
          <span className="font-bold text-sm tracking-tight text-slate-300 flex items-center gap-2 border-l border-white/20 pl-3 font-[family-name:var(--font-anek-latin)]">
            Organizer Portal
          </span>
        </div>

        <div></div>
      </header>

      {/* Main Container */}
      <div className="flex flex-1 flex-row min-h-[calc(100vh-60px)] overflow-hidden">

        {/* Sidebar Navigation — Dark Navy Theme matching Screenshot 1 */}
        <aside className="w-[230px] bg-[#132c3f] text-white py-4 px-3 flex flex-col shrink-0 shadow-lg">
          {/* Back to Organizer Dashboard Button */}
          <button
            onClick={() => router.push('/organizer/dashboard')}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 mb-2 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-black transition-all border border-white/15 cursor-pointer shadow-xs"
          >
            <ArrowLeft size={16} />
            <span>Back to Dashboard</span>
          </button>

          <nav className="flex-1 space-y-2">
            {/* ANALYTICS & INSIGHTS */}
            <div>
              <div className="text-[11px] font-extrabold text-slate-400 tracking-wider mt-2 mb-2 px-3 uppercase">
                Analytics & Insights
              </div>
              {[
                { id: 'overview', label: 'Dashboard Home', icon: LayoutDashboard },
                { id: 'manage', label: 'My Events', icon: Calendar },
                { id: 'attendees', label: 'Attendees', icon: Users },
                { id: 'gate', label: 'Gate Control', icon: QrCode },
                { id: 'manual-booking', label: 'Manual Booking', icon: Ticket },
              ].map((sec) => {
                const Icon = sec.icon;
                const isActive = activeSection === sec.id;
                return (
                  <button
                    key={sec.id}
                    onClick={() => {
                      setActiveSection(sec.id as any);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13px] font-semibold transition-all duration-150 cursor-pointer ${
                      isActive
                        ? 'bg-[#0070e0] text-white shadow-md font-extrabold'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon size={19} className={isActive ? 'text-white' : 'text-slate-400'} />
                    <span>{sec.label}</span>
                  </button>
                );
              })}
            </div>

            {/* PAYOUTS */}
            <div>
              <div className="mt-6 mb-2 px-3 text-[11px] font-extrabold text-slate-400 tracking-wider uppercase">
                Payouts
              </div>
              {[
                { id: 'financials', label: 'Payouts', icon: IndianRupee },
              ].map((sec) => {
                const Icon = sec.icon;
                const isActive = activeSection === sec.id;
                return (
                  <button
                    key={sec.id}
                    onClick={() => {
                      setActiveSection(sec.id as any);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13px] font-semibold transition-all duration-150 cursor-pointer ${
                      isActive
                        ? 'bg-[#0070e0] text-white shadow-md font-extrabold'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon size={19} className={isActive ? 'text-white' : 'text-slate-400'} />
                    <span>{sec.label}</span>
                  </button>
                );
              })}
            </div>
          </nav>
        </aside>

        {/* Main Content Layout */}
        <main className="flex-1 p-5 md:p-7 overflow-y-auto w-full flex flex-col justify-between">
          <div className="w-full">
            {dataWarning && (
              <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900" role="alert">
                <span>{dataWarning}</span>
                <button type="button" onClick={() => setDataWarning('')} className="font-black" aria-label="Dismiss warning">×</button>
              </div>
            )}
            {/* SECTION 1: OVERVIEW & ANALYTICS */}
            {activeSection === 'overview' && (
              <OverviewTab eventId={id || ''} listingName={listing?.name} listing={listing} />
            )}

            {/* SECTION 2: EVENT DETAILS & CONTROL */}
            {activeSection === 'manage' && (
              <EventDetailsTab eventId={id || ''} />
            )}

            {/* SECTION 3: ATTENDEES & BOOKINGS */}
            {activeSection === 'attendees' && (
              <AttendeesTab
                bookings={bookings}
                loadingBookings={loadingBookings}
                searchQuery={searchQuery}
                setSearchQuery={setSearchQuery}
                handleExportCSV={handleExportCSV}
                listingName={listing?.name}
              />
            )}

            {/* SECTION 4: GATE & CHECK-IN CONTROL */}
            {activeSection === 'gate' && (
              <GateControlTab
                bookings={bookings}
                liveStats={liveStats}
                newVerifierName={newVerifierName}
                setNewVerifierName={setNewVerifierName}
                newVerifierPhone={newVerifierPhone}
                setNewVerifierPhone={setNewVerifierPhone}
                newVerifierGate={newVerifierGate}
                setNewVerifierGate={setNewVerifierGate}
                newVerifierKey={newVerifierKey}
                setNewVerifierKey={setNewVerifierKey}
                verifierError={verifierError}
                verifierSuccess={verifierSuccess}
                handleAddVerifier={handleAddVerifier}
                loadingVerifiers={loadingVerifiers}
                verifiers={verifiers}
                handleDeleteVerifier={handleDeleteVerifier}
                handleUpdateVerifier={handleUpdateVerifier}
                gates={gates}
                newGateName={newGateName}
                setNewGateName={setNewGateName}
                handleCreateGate={handleCreateGate}
                handleDeleteGate={handleDeleteGate}
                loadingGates={loadingGates}
              />
            )}

            {/* SECTION 5: MANUAL BOOKING */}
            {activeSection === 'manual-booking' && (
              <ManualBookingTab eventId={id || ''} />
            )}

            {/* SECTION 6: FINANCIALS & PAYOUTS */}
            {activeSection === 'financials' && (
              <FinancialsTab
                bookings={bookings}
                selectedBookings={selectedBookings}
                setSelectedBookings={setSelectedBookings}
                triggeringPayout={triggeringPayout}
                payoutMessage={payoutMessage}
                handleTriggerPayout={handleTriggerPayout}
              />
            )}
          </div>

          {/* Footer */}
          <footer className="text-center text-[#8a8a9a] text-[11px] py-[8px] mt-4 border-t border-[#edeef4] shrink-0">
            © 2026 Ticpin Inc. All rights reserved.
          </footer>
        </main>

      </div>
    </div>
  );
}
