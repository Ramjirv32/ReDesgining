'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { manualBookingApi, ManualBooking, ManualEvent } from './lib/api';

const BOOKING_FEE = 0;
const TOKEN_KEY = 'manual_booking_token';
const EVENT_KEY = 'manual_booking_event';
const EMAIL_KEY = 'manual_booking_email';
const VIEW_KEY = 'manual_booking_view';
const QUANTITIES_KEY = 'manual_booking_quantities';
const CUSTOMER_KEY = 'manual_booking_customer';
const BOOKING_RESULT_KEY = 'manual_booking_result';

function formatMoney(n: number) {
  return `₹${n.toFixed(2)}`;
}

function PrimaryButton({ onClick, disabled, children, className = '' }: { onClick?: () => void; disabled?: boolean; children: React.ReactNode; className?: string }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`w-full h-12 bg-[#5331EA] hover:bg-[#4323CB] text-white font-bold rounded-xl text-sm flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed ${className}`}
    >
      {children}
    </button>
  );
}

function SecondaryButton({ onClick, disabled, children, className = '' }: { onClick?: () => void; disabled?: boolean; children: React.ReactNode; className?: string }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`w-full h-12 bg-white text-[#5331EA] border border-[#5331EA] font-bold rounded-xl text-sm flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed ${className}`}
    >
      {children}
    </button>
  );
}

function BackButton({ onClick, label = 'Back' }: { onClick: () => void; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#5331EA] hover:text-[#3b1db8] transition-colors py-1.5 px-3 rounded-xl bg-[#5331EA]/10 hover:bg-[#5331EA]/20 active:scale-95 shrink-0"
    >
      <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
      </svg>
      <span>{label}</span>
    </button>
  );
}

function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`bg-white rounded-3xl border border-gray-100 p-5 shadow-md ${className}`}>
      {children}
    </div>
  );
}

interface TicketOption {
  id: string;
  name: string;
  price: number;
  capacity: number;
  available: number;
  color: string;
  borderColor: string;
  textColor: string;
  fontSize?: number;
}

interface LayoutElement {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  type: string;
  sectionType?: string;
  price?: number;
  capacity?: number;
  available?: number;
  color?: string;
  borderColor?: string;
  textColor?: string;
  fontSize?: number;
  visible?: boolean;
}

export default function ManualBookingPage() {
  const [events, setEvents] = useState<ManualEvent[]>([]);
  const [eventSearch, setEventSearch] = useState('');
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [event, setEvent] = useState<ManualEvent | null>(null);
  const [token, setToken] = useState<string | null>(null);

  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);

  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'online' | 'offline'>('online');
  const [offlinePaymentMode, setOfflinePaymentMode] = useState<string>('cash');
  const [transactionId, setTransactionId] = useState<string>('');

  const [creating, setCreating] = useState(false);
  const [bookingResult, setBookingResult] = useState<{ manual_booking_id: string; booking_id: string; grand_total: number; payment_link_url: string; qr_image_url: string; qr_cloudinary_url: string } | null>(null);

  const [paymentStatus, setPaymentStatus] = useState<string>('pending');
  const [bookings, setBookings] = useState<ManualBooking[]>([]);
  const [historyPage, setHistoryPage] = useState<number>(1);
  const [selectedBookingModal, setSelectedBookingModal] = useState<ManualBooking | null>(null);
  const [showGstDetails, setShowGstDetails] = useState<boolean>(false);
  const [view, setView] = useState<'events' | 'login' | 'dashboard' | 'tickets' | 'customer' | 'review' | 'pay' | 'history'>('events');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoadingEvents(true);
    setError(null);
    manualBookingApi
      .listEvents('')
      .then((r) => setEvents(r.data ?? []))
      .catch((e: any) => setError(e.message))
      .finally(() => setLoadingEvents(false));
  }, []);

  useEffect(() => {
    try {
      const savedToken = window.localStorage.getItem(TOKEN_KEY);
      const savedEvent = window.localStorage.getItem(EVENT_KEY);
      const savedEmail = window.localStorage.getItem(EMAIL_KEY);
      const savedView = window.localStorage.getItem(VIEW_KEY);
      const savedQuantities = window.localStorage.getItem(QUANTITIES_KEY);
      if (savedToken && savedEvent) {
        const ev = JSON.parse(savedEvent) as ManualEvent;
        setToken(savedToken);
        setEvent(ev);
        setEmail(savedEmail || '');
        if (savedQuantities) setQuantities(JSON.parse(savedQuantities));
        // Customer details and booking result are NOT restored from localStorage (security).
        // If the view was 'pay' or 'review', clamp back to 'customer' since state is gone after refresh.
        const safeView = (savedView as any);
        if (safeView === 'pay' || safeView === 'review') {
          setView('tickets');
        } else {
          setView(safeView || 'dashboard');
        }
        // Re-fetch fresh event data (includes real-time ticket availability)
        manualBookingApi.getEvent(ev.id).then((r) => {
          if (r.data) setEvent(r.data);
        }).catch(() => { });
      }
    } catch {
      // ignore corrupt storage
    }
  }, []);

  const persistSession = (nextToken: string, nextEvent: ManualEvent, nextEmail: string) => {
    window.localStorage.setItem(TOKEN_KEY, nextToken);
    window.localStorage.setItem(EVENT_KEY, JSON.stringify(nextEvent));
    window.localStorage.setItem(EMAIL_KEY, nextEmail);
  };

  const clearSession = () => {
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(EVENT_KEY);
    window.localStorage.removeItem(EMAIL_KEY);
    window.localStorage.removeItem(VIEW_KEY);
    window.localStorage.removeItem(QUANTITIES_KEY);
    window.localStorage.removeItem(CUSTOMER_KEY);
    window.localStorage.removeItem(BOOKING_RESULT_KEY);
    // Clean up any orphaned keys
    window.localStorage.removeItem('mb_event');
  };

  // Persist view and form state so refresh keeps the user on the pay/review page.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(VIEW_KEY, view);
  }, [view]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(QUANTITIES_KEY, JSON.stringify(quantities));
  }, [quantities]);

  // NOTE: Customer name/phone is intentionally NOT persisted to localStorage
  // to avoid storing customer PII on potentially shared admin devices.
  // It lives in React state only (cleared on page refresh / new session).

  // NOTE: Booking result (which contains payment link URLs) is also NOT persisted
  // to localStorage for security. It lives in React state only.

  const filteredEvents = useMemo(
    () => events.filter((e) => e.name.toLowerCase().includes(eventSearch.toLowerCase()) || e.city.toLowerCase().includes(eventSearch.toLowerCase())),
    [events, eventSearch]
  );

  const selectEvent = async (ev: ManualEvent) => {
    setEvent(ev);
    setQuantities({});
    setError(null);
    window.localStorage.setItem(EVENT_KEY, JSON.stringify(ev));
    if (token) {
      setView('tickets');
    } else {
      setView('login');
    }
    try {
      const res = await manualBookingApi.getEvent(ev.id);
      if (res.data) {
        setEvent(res.data);
        window.localStorage.setItem(EVENT_KEY, JSON.stringify(res.data));
      }
    } catch {
      // fallback to list event
    }
  };

  const sendOTP = async () => {
    if (!event || !email) return;
    setSending(true);
    setError(null);
    try {
      await manualBookingApi.sendOTP(email, event.id);
      setOtpSent(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  const verifyOTP = async () => {
    if (!event || !email || !otp) return;
    setVerifying(true);
    setError(null);
    try {
      const res = await manualBookingApi.verifyOTP(email, event.id, otp);
      // Fetch fresh event data with ticket_categories before persisting
      let freshEvent = event;
      try {
        const evRes = await manualBookingApi.getEvent(event.id);
        if (evRes.data) freshEvent = evRes.data;
      } catch {
        // fallback to existing event
      }
      setEvent(freshEvent);
      setToken(res.token);
      persistSession(res.token, freshEvent, email);
      setOtp('');
      setOtpSent(false);
      setView('tickets');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setVerifying(false);
    }
  };

  const activeCategories = useMemo<TicketOption[]>(() => {
    if (!event) return [];
    if (event.is_layout_based && event.layout_json) {
      try {
        const layout = JSON.parse(event.layout_json) as { elements?: LayoutElement[] };
        if (layout && Array.isArray(layout.elements)) {
          const sections = layout.elements
            .filter((el) => el.type === 'section' && el.sectionType === 'class')
            .sort((a, b) => a.y - b.y);
          return sections.map((el) => ({
            id: el.id,
            name: el.name,
            price: el.price ?? 0,
            capacity: el.capacity ?? 0,
            available: el.available ?? el.capacity ?? 0,
            color: el.color || '#ffffff',
            borderColor: el.borderColor || '#000000',
            textColor: el.textColor || '#000000',
            fontSize: el.fontSize,
          }));
        }
      } catch {
        // ignore parse error
      }
    }
    return (event.ticket_categories || []).map((cat, i) => ({
      id: String(i),
      name: cat.name,
      price: cat.price,
      capacity: cat.capacity,
      available: cat.available ?? cat.capacity,
      color: '#f3f4f6',
      borderColor: '#d1d5db',
      textColor: '#111827',
    }));
  }, [event]);

  const selectedTickets = useMemo(() => {
    return activeCategories
      .map((cat) => ({ ...cat, quantity: quantities[cat.name] || 0 }))
      .filter((t) => t.quantity > 0);
  }, [activeCategories, quantities]);

  const subtotal = useMemo(() => selectedTickets.reduce((sum, t) => sum + t.price * t.quantity, 0), [selectedTickets]);
  const grandTotal = subtotal + BOOKING_FEE;

  const createBooking = async () => {
    if (!token || !event || selectedTickets.length === 0 || !customerName || !customerPhone) return;
    setCreating(true);
    setError(null);
    try {
      const res = await manualBookingApi.createBooking(token, event.id, {
        customer_name: customerName,
        customer_phone: customerPhone,
        customer_email: customerEmail,
        payment_method: paymentMethod,
        transaction_id: paymentMethod === 'offline' ? transactionId : undefined,
        offline_payment_mode: paymentMethod === 'offline' ? offlinePaymentMode : undefined,
        tickets: selectedTickets.map((t) => ({ category: t.name, quantity: t.quantity, price: t.price })),
        order_amount: subtotal,
        booking_fee: BOOKING_FEE,
      });
      setBookingResult(res);
      if (res.status === 'booked' || paymentMethod === 'offline') {
        setPaymentStatus('booked');
      } else {
        setPaymentStatus('pending');
      }
      setView('pay');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  };

  const sendToWhatsApp = (phone: string, bookingId: string, qrUrl?: string, eventName?: string) => {
    let cleanPhone = phone.replace(/\D/g, '');
    if (cleanPhone.length === 10) cleanPhone = '91' + cleanPhone;
    const qr = qrUrl || `https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=${encodeURIComponent('https://ticpin.in/ticket/' + bookingId)}`;
    const message = `Hi! Here is your ticket for ${eventName || event?.name || 'Ticpin Event'}.\nBooking ID: ${bookingId}\nTicket QR:\n${qr}`;
    const url = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank');
  };

  const sendWhatsAppDirect = async (manualBookingId: string) => {
    if (!token) return;
    try {
      await manualBookingApi.sendWhatsApp(token, manualBookingId);
      alert('✅ Ticket QR photo message sent directly to customer WhatsApp via Twilio!');
    } catch (err: any) {
      setError(err.message || 'Failed to send WhatsApp message');
    }
  };

  const loadHistory = async () => {
    if (!token) return;
    setError(null);
    try {
      const res = await manualBookingApi.listMyBookings(token);
      setBookings(res.data ?? []);
      setHistoryPage(1);
      setView('history');
    } catch (err: any) {
      setError(err.message);
    }
  };

  const reset = () => {
    setView('events');
    setEvent(null);
    setToken(null);
    setEmail('');
    setOtp('');
    setOtpSent(false);
    setQuantities({});
    setCustomerName('');
    setCustomerPhone('');
    setCustomerEmail('');
    setPaymentMethod('online');
    setOfflinePaymentMode('cash');
    setTransactionId('');
    setBookingResult(null);
    setError(null);
    clearSession();
  };

  const startNewBooking = () => {
    setQuantities({});
    setCustomerName('');
    setCustomerPhone('');
    setCustomerEmail('');
    setPaymentMethod('online');
    setOfflinePaymentMode('cash');
    setTransactionId('');
    setBookingResult(null);
    setPaymentStatus('pending');
    setError(null);
    window.localStorage.removeItem(QUANTITIES_KEY);
    window.localStorage.removeItem(CUSTOMER_KEY);
    window.localStorage.removeItem(BOOKING_RESULT_KEY);
    if (event) {
      // Re-fetch fresh availability before going to ticket selection
      manualBookingApi.getEvent(event.id).then((r) => {
        if (r.data) {
          setEvent(r.data);
          window.localStorage.setItem(EVENT_KEY, JSON.stringify(r.data));
        }
      }).catch(() => { });
      setView('tickets');
    } else {
      setView('events');
    }
  };

  useEffect(() => {
    if (view !== 'pay' || !bookingResult || !token) return;
    const id = bookingResult.manual_booking_id;
    const interval = setInterval(() => {
      manualBookingApi
        .checkPayment(token, id)
        .then((r) => {
          if (r.status === 'booked' || r.status === 'confirmed' || r.payment_id) {
            setPaymentStatus('booked');
            clearInterval(interval);
          }
        })
        .catch(() => { });
    }, 4000);
    return () => clearInterval(interval);
  }, [view, bookingResult, token]);

  const add = (name: string) => {
    const cat = activeCategories.find((c) => c.name === name);
    if (!cat) return;
    const current = quantities[name] || 0;
    if (current >= cat.available) return;
    setQuantities((q) => ({ ...q, [name]: current + 1 }));
  };

  const remove = (name: string) => {
    const current = quantities[name] || 0;
    if (current === 0) return;
    setQuantities((q) => ({ ...q, [name]: current - 1 }));
  };

  const layoutSections = useMemo<LayoutElement[]>(() => {
    if (!event || !event.is_layout_based || !event.layout_json) return [];
    try {
      const layout = JSON.parse(event.layout_json) as { elements?: LayoutElement[] };
      if (!layout || !Array.isArray(layout.elements)) return [];
      return layout.elements.filter((el) => el.visible !== false);
    } catch {
      return [];
    }
  }, [event]);

  const canvasWidth = 1600;
  const canvasHeight = 1200;

  return (
    <main className="min-h-screen bg-slate-900 flex items-center justify-center p-0 sm:p-6 font-[family-name:var(--font-anek-latin)] select-none">
      <div className="w-full sm:max-w-[440px] sm:min-h-[750px] sm:h-[92vh] bg-gradient-to-b from-[#ECE8FD] to-white sm:rounded-[40px] sm:shadow-2xl sm:border-[8px] sm:border-slate-800 flex flex-col relative overflow-hidden">
        {/* Mobile Phone Top Notch */}
        <div className="hidden sm:flex justify-center pt-2.5 pb-1 bg-white shrink-0">
          <div className="w-28 h-3.5 bg-slate-800 rounded-b-xl" />
        </div>

        {/* Header */}
        <header className="h-16 w-full bg-white border-b border-[#AEAEAE] flex items-center justify-between px-5 shrink-0 shadow-sm">
          <div className="flex items-center gap-3">
            {view !== 'events' && (
              <BackButton
                onClick={() => {
                  if (view === 'login' || view === 'dashboard') setView('events');
                  else if (view === 'tickets') setView('dashboard');
                  else if (view === 'customer') setView('tickets');
                  else if (view === 'review') setView('customer');
                  else if (view === 'pay') setView('customer'); // ← go to customer, not review (prevents double booking)
                  else if (view === 'history') setView('dashboard');
                  else setView('events');
                }}
              />
            )}
            <div className="text-black font-black text-xl tracking-tight">TICPIN</div>
          </div>
          {token && (
            <div className="flex items-center gap-2">
              <button
                onClick={startNewBooking}
                className="px-3 py-1.5 rounded-lg bg-[#5331EA] text-white text-xs font-bold shadow-sm hover:bg-[#4020d0] transition-colors flex items-center gap-1"
              >
                <span>➕</span> New Booking
              </button>
              <button onClick={reset} className="text-xs font-bold text-[#686868] hover:text-black uppercase tracking-wider pl-1">
                Logout
              </button>
            </div>
          )}
        </header>

        <section className="flex-1 p-4 overflow-y-auto no-scrollbar">
          {error && (
            <div className="mb-4 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-xs font-bold text-red-600 text-center">
              {error}
            </div>
          )}

          {view === 'events' && (
            <div className="space-y-4">
              <Card className="space-y-4">
                <div className="text-center space-y-1">
                  <h2 className="text-xl font-extrabold text-black">Manual Booking</h2>
                  <p className="text-[11px] font-medium text-gray-500">Select an event to continue</p>
                </div>
                <input
                  value={eventSearch}
                  onChange={(e) => setEventSearch(e.target.value)}
                  placeholder="Search events..."
                  className="w-full h-12 px-4 bg-white border border-gray-200 focus:border-[#5331EA] rounded-xl text-sm outline-none transition-all text-black"
                />
              </Card>

              {loadingEvents ? (
                <div className="py-12 text-center text-sm font-bold text-[#686868]">Loading events...</div>
              ) : filteredEvents.length === 0 ? (
                <div className="py-12 text-center text-sm font-bold text-[#686868]">No events found.</div>
              ) : (
                <div className="space-y-3">
                  {filteredEvents.map((ev) => {
                    const allSoldOut = ev.ticket_categories?.length > 0 && ev.ticket_categories.every((tc) => (tc.available ?? tc.capacity) === 0);
                    return (
                      <button
                        key={ev.id}
                        onClick={() => selectEvent(ev)}
                        className={`w-full rounded-2xl border bg-white p-4 text-left shadow-sm active:scale-[0.99] transition-all ${allSoldOut ? 'border-red-100 opacity-70' : 'border-gray-100'
                          }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-extrabold text-black text-sm">{ev.name}</div>
                          {allSoldOut && (
                            <span className="shrink-0 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-red-100 text-red-600 border border-red-200">SOLD OUT</span>
                          )}
                        </div>
                        <div className="mt-1 text-xs font-semibold text-[#686868]">
                          {ev.date} &middot; {ev.city} &middot; {ev.venue_name}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {view === 'login' && event && (
            <Card className="space-y-6 mt-2">
              <div className="flex items-center justify-between pb-2 border-b border-gray-100">
                <BackButton onClick={() => setView('events')} label="Change Event" />
                <span className="text-[11px] font-bold text-gray-400">Step 1 of 4</span>
              </div>
              <div className="text-center space-y-1">
                <h2 className="text-xl font-extrabold text-black">Portal Access</h2>
                <p className="text-[11px] font-medium text-gray-500">Event: <span className="text-[#5331EA] font-bold">{event.name}</span></p>
              </div>
              {!otpSent ? (
                <div className="space-y-2">
                  <label className="text-xs font-bold text-gray-500 uppercase tracking-wider block px-1">Admin Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@ticpin.com"
                    className="w-full h-12 px-4 bg-white border border-gray-200 focus:border-[#5331EA] rounded-xl text-sm outline-none transition-all text-black"
                  />
                  <PrimaryButton onClick={sendOTP} disabled={sending || !email}>
                    {sending ? 'Sending...' : 'Send OTP'}
                  </PrimaryButton>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="text-xs font-bold text-gray-500 uppercase tracking-wider block px-1">Enter 6-digit OTP</label>
                    <input
                      type="text"
                      value={otp}
                      onChange={(e) => setOtp(e.target.value)}
                      placeholder="• • • • • •"
                      maxLength={6}
                      className="w-full h-12 px-4 bg-white border border-gray-200 focus:border-[#5331EA] rounded-xl text-center font-extrabold tracking-widest text-lg outline-none transition-all text-black"
                    />
                  </div>
                  <PrimaryButton onClick={verifyOTP} disabled={verifying || otp.length < 4}>
                    {verifying ? 'Verifying...' : 'Verify OTP'}
                  </PrimaryButton>
                  <button onClick={sendOTP} disabled={sending} className="w-full text-center text-xs text-[#5331EA] font-bold">
                    Resend OTP
                  </button>
                </div>
              )}
            </Card>
          )}

          {view === 'dashboard' && event && (
            <div className="space-y-6 mt-4">
              <div className="flex items-center justify-between">
                <BackButton onClick={() => setView('events')} label="Change Event" />
                <span className="text-xs font-bold text-gray-400">Dashboard</span>
              </div>
              <Card className="text-center space-y-2">
                <div className="text-xs font-bold text-gray-500 uppercase tracking-wider">Currently managing</div>
                <h2 className="text-lg font-extrabold text-black leading-tight">{event.name}</h2>
                <div className="text-[11px] font-medium text-gray-500">{email}</div>
              </Card>
              <div className="space-y-3">
                <PrimaryButton onClick={() => { setQuantities({}); setCustomerName(''); setCustomerPhone(''); setError(null); setView('tickets'); }}>
                  Book Tickets
                </PrimaryButton>
                <SecondaryButton onClick={() => loadHistory()}>
                  View Bookings
                </SecondaryButton>
              </div>
            </div>
          )}

          {view === 'tickets' && event && (
            <div className="space-y-4">
              <Card className="space-y-3">
                <div className="flex items-center justify-between">
                  <BackButton onClick={() => setView('dashboard')} />
                  <h2 className="text-lg font-extrabold text-black">Choose Tickets</h2>
                </div>
                <p className="text-[11px] font-medium text-gray-500 text-center">{event.name}</p>
              </Card>

              {event.is_layout_based ? (
                <div className="space-y-4">
                  <Card className="p-0 overflow-hidden">
                    <div className="relative w-full" style={{ paddingTop: `${(canvasHeight / canvasWidth) * 100}%` }}>
                      <div className="absolute inset-0">
                        {layoutSections.map((el) => {
                          const isStage = el.type === 'stage';
                          const isCat = activeCategories.some((c) => c.name === el.name);
                          const currentQty = quantities[el.name] || 0;
                          // Use real-time availability from activeCategories (not stale el.available from LayoutJSON)
                          const activeCat = activeCategories.find((c) => c.name === el.name);
                          const soldOut = isCat && (activeCat ? activeCat.available === 0 : (el.available === 0));
                          return (
                            <button
                              key={el.id}
                              onClick={() => !isStage && !soldOut && add(el.name)}
                              disabled={isStage || soldOut}
                              className="absolute flex flex-col items-center justify-center overflow-hidden border-2 transition-all active:scale-[0.99] disabled:cursor-not-allowed"
                              style={{
                                left: `${(el.x / canvasWidth) * 100}%`,
                                top: `${(el.y / canvasHeight) * 100}%`,
                                width: `${(el.width / canvasWidth) * 100}%`,
                                height: `${(el.height / canvasHeight) * 100}%`,
                                backgroundColor: el.color || '#ffffff',
                                borderColor: el.borderColor || '#000000',
                                color: el.textColor || '#000000',
                                fontSize: Math.min(14, el.fontSize ? el.fontSize / 2 : 12),
                                opacity: soldOut ? 0.6 : 1,
                              }}
                            >
                              <div className="font-black leading-tight text-center px-1 w-full truncate">{el.name}</div>
                              {!isStage && isCat && (
                                <div className="mt-0.5 text-[10px] font-bold leading-none">
                                  {soldOut ? 'SOLD OUT' : `₹${el.price}`}
                                </div>
                              )}
                              {!isStage && currentQty > 0 && (
                                <span className="absolute top-1 right-1 bg-black text-white rounded-full w-5 h-5 flex items-center justify-center text-[10px] font-black">
                                  {currentQty}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </Card>

                  {activeCategories.length > 0 && (
                    <div className="space-y-2">
                      {activeCategories.map((cat) => {
                        const current = quantities[cat.name] || 0;
                        const soldOut = cat.available === 0;
                        return (
                          <div
                            key={cat.id}
                            className="flex items-center justify-between rounded-2xl border p-4"
                            style={{ backgroundColor: cat.color, borderColor: cat.borderColor, color: cat.textColor }}
                          >
                            <div>
                              <div className="font-extrabold text-sm">{cat.name}</div>
                              <div className="text-xs font-semibold opacity-90">
                                {soldOut ? 'Sold out' : `${cat.available} left`} &middot; {formatMoney(cat.price)}
                              </div>
                            </div>
                            <div className="flex items-center gap-3">
                              <button
                                onClick={() => remove(cat.name)}
                                disabled={current === 0}
                                className="h-9 w-9 rounded-xl bg-white/80 text-black font-bold active:scale-95 disabled:opacity-30"
                              >
                                −
                              </button>
                              <span className="w-4 text-center font-black">{current}</span>
                              <button
                                onClick={() => add(cat.name)}
                                disabled={soldOut || current >= cat.available}
                                className="h-9 w-9 rounded-xl bg-white/80 text-black font-bold active:scale-95 disabled:opacity-30"
                              >
                                +
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  {activeCategories.map((cat) => {
                    const current = quantities[cat.name] || 0;
                    const soldOut = cat.available === 0;
                    return (
                      <div key={cat.id} className={`flex items-center justify-between rounded-2xl border p-4 shadow-sm transition-all ${soldOut ? 'border-red-100 bg-red-50/40 opacity-80' : 'border-gray-200 bg-white'
                        }`}>
                        <div>
                          <div className="font-bold text-black text-sm">{cat.name}</div>
                          <div className="text-xs font-semibold text-[#5331EA] flex items-center gap-1.5 mt-0.5">
                            <span>{formatMoney(cat.price)}</span>
                            <span>&middot;</span>
                            {soldOut ? (
                              <span className="text-red-600 font-extrabold uppercase text-[10px] bg-red-100 px-2 py-0.5 rounded-full border border-red-200">SOLD OUT</span>
                            ) : (
                              <span className="text-gray-500 font-medium text-[11px]">{cat.available} left</span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <button onClick={() => remove(cat.name)} disabled={current === 0} className="h-9 w-9 rounded-xl border border-gray-200 text-lg font-bold text-[#5331EA] bg-white active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed">−</button>
                          <span className="w-4 text-center font-extrabold text-black">{current}</span>
                          <button onClick={() => add(cat.name)} disabled={soldOut || current >= cat.available} className="h-9 w-9 rounded-xl border border-gray-200 text-lg font-bold text-[#5331EA] bg-white active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed">+</button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex items-center justify-between rounded-2xl bg-white p-4 text-sm shadow-sm border border-gray-100">
                <span className="font-bold text-[#686868]">Subtotal</span>
                <span className="font-extrabold text-black">{formatMoney(subtotal)}</span>
              </div>
              <PrimaryButton onClick={() => selectedTickets.length > 0 && setView('customer')} disabled={selectedTickets.length === 0}>
                Continue
              </PrimaryButton>
            </div>
          )}

          {view === 'customer' && (
            <div className="space-y-4">
              <Card className="space-y-4">
                <div className="flex items-center justify-between">
                  <BackButton onClick={() => setView('tickets')} />
                  <h2 className="text-lg font-extrabold text-black">Customer Details</h2>
                </div>
                <p className="text-[11px] font-medium text-gray-500 text-center">Only name and phone needed</p>
                <div className="space-y-2">
                  <label className="text-xs font-bold text-gray-500 uppercase tracking-wider block px-1">Name</label>
                  <input
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Customer name"
                    className="w-full h-12 px-4 bg-white border border-gray-200 focus:border-[#5331EA] rounded-xl text-sm outline-none transition-all text-black"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-bold text-gray-500 uppercase tracking-wider block px-1">Phone</label>
                  <div className="w-full h-12 border border-gray-200 rounded-xl px-4 flex items-center bg-white gap-2 focus-within:border-[#5331EA]">
                    <span className="text-[16px] font-medium text-black">🇮🇳 +91</span>
                    <input
                      type="text"
                      value={customerPhone.replace(/\D/g, '').slice(0, 10)}
                      onChange={(e) => {
                        const val = e.target.value.replace(/\D/g, '').slice(0, 10);
                        setCustomerPhone(val);
                      }}
                      placeholder="Enter 10-digit mobile"
                      maxLength={10}
                      inputMode="numeric"
                      className="flex-grow h-full bg-transparent outline-none text-black font-medium text-sm placeholder:text-gray-400"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-bold text-gray-500 uppercase tracking-wider block px-1">Customer Email (Optional for Receipt)</label>
                  <input
                    type="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="customer@email.com"
                    className="w-full h-12 px-4 bg-white border border-gray-200 focus:border-[#5331EA] rounded-xl text-sm outline-none transition-all text-black"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-gray-500 uppercase tracking-wider block px-1">Payment Method</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('online')}
                      className={`p-3 rounded-xl border text-xs font-bold transition-all flex flex-col items-center gap-1 ${paymentMethod === 'online'
                          ? 'border-[#5331EA] bg-[#f3f0ff] text-[#5331EA] ring-2 ring-[#5331EA]'
                          : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'
                        }`}
                    >
                      <span className="text-base">💳</span>
                      <span>Online Payment (Razorpay Link)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentMethod('offline')}
                      className={`p-3 rounded-xl border text-xs font-bold transition-all flex flex-col items-center gap-1 ${paymentMethod === 'offline'
                          ? 'border-green-600 bg-green-50 text-green-700 ring-2 ring-green-600'
                          : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'
                        }`}
                    >
                      <span className="text-base">💵</span>
                      <span>Offline / Direct Payment</span>
                    </button>
                  </div>
                </div>

                {paymentMethod === 'offline' && (
                  <div className="p-3 bg-gray-50 border border-gray-200 rounded-xl space-y-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-gray-600 uppercase tracking-wider block">Offline Payment Type</label>
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          { id: 'cash', label: '💵 Cash', desc: 'Direct Cash' },
                          { id: 'upi_direct', label: '📱 Direct UPI', desc: 'PhonePe / GPay / Paytm' },
                          { id: 'bank_transfer', label: '🏦 Bank Transfer', desc: 'NEFT / IMPS / RTGS' },
                          { id: 'other', label: '🏷️ Other', desc: 'Custom Payment' },
                        ].map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setOfflinePaymentMode(m.id)}
                            className={`p-2.5 rounded-lg border text-left text-xs font-bold transition-all ${offlinePaymentMode === m.id
                                ? 'border-green-600 bg-white text-green-700 ring-2 ring-green-600 shadow-sm'
                                : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'
                              }`}
                          >
                            <div>{m.label}</div>
                            <div className="text-[10px] font-medium text-gray-400">{m.desc}</div>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-bold text-gray-600 uppercase tracking-wider block">Transaction ID / UTR / Reference (Optional)</label>
                      <input
                        type="text"
                        value={transactionId}
                        onChange={(e) => setTransactionId(e.target.value)}
                        placeholder="e.g. UPI Ref / UTR No. / Receipt ID"
                        className="w-full h-11 px-3 bg-white border border-gray-200 focus:border-green-600 rounded-lg text-sm outline-none transition-all text-black font-mono placeholder:font-sans placeholder:text-gray-400"
                      />
                      <p className="text-[10px] text-gray-400">If the customer paid directly via UPI to your number, enter the UTR or Transaction ID here.</p>
                    </div>
                  </div>
                )}

                <PrimaryButton onClick={() => customerName && customerPhone.length === 10 && setView('review')} disabled={!customerName || customerPhone.length !== 10}>
                  Review
                </PrimaryButton>
              </Card>
            </div>
          )}

          {view === 'review' && (
            <div className="space-y-4">
              <Card className="text-sm">
                <div className="flex justify-between items-center mb-2">
                  <div className="flex items-center gap-3">
                    <BackButton onClick={() => setView('customer')} />
                    <h2 className="text-xl font-extrabold text-black">Order Summary</h2>
                  </div>
                  <div className="w-8 h-8 rounded-full bg-[#0AC655] flex items-center justify-center text-white">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={3} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                  </div>
                </div>
                <div className="border-t border-[#AEAEAE] pt-4 space-y-4">
                  <div>
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-lg font-medium text-black uppercase tracking-normal">Tickets</span>
                      <div className="flex-grow h-[0.5px] bg-[#AEAEAE]" />
                    </div>
                    {selectedTickets.map((t) => (
                      <div key={t.name} className="border border-[#AEAEAE] rounded-2xl p-4 flex justify-between items-start mb-3">
                        <div className="space-y-1">
                          <h4 className="text-base font-bold text-black">{event?.name} | {event?.city}</h4>
                          <p className="text-xs font-bold text-[#686868] uppercase tracking-tight">{t.name}</p>
                          <div className="flex items-baseline gap-1 mt-1">
                            <span className="text-lg font-medium text-black">{t.quantity}</span>
                            <span className="text-sm font-medium text-[#686868] uppercase">tickets</span>
                          </div>
                        </div>
                        <span className="text-lg font-bold text-black mt-auto">{formatMoney(t.price * t.quantity)}</span>
                      </div>
                    ))}
                  </div>
                  <div>
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-lg font-medium text-black uppercase tracking-normal">Payment Details</span>
                      <div className="flex-grow h-[0.5px] bg-[#AEAEAE]" />
                    </div>
                    <div className="space-y-2">
                      <div className="flex justify-between text-black font-medium text-base">
                        <span>Order amount</span>
                        <span>{formatMoney(subtotal)}</span>
                      </div>

                      <div className="flex flex-col border-t border-b border-gray-100 py-2 my-1">
                        <button
                          type="button"
                          className="flex justify-between items-center w-full text-left text-sm font-medium text-gray-600 hover:text-black transition-colors"
                          onClick={() => setShowGstDetails(!showGstDetails)}
                        >
                          <div className="flex items-center gap-1">
                            <span>Booking fee (inc. of GST)</span>
                            <svg
                              className={`w-4 h-4 text-gray-500 transition-transform duration-300 ${showGstDetails ? 'rotate-90' : ''}`}
                              fill="none"
                              stroke="currentColor"
                              strokeWidth={2.5}
                              viewBox="0 0 24 24"
                            >
                              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                            </svg>
                          </div>
                          <span className="font-bold text-black">{formatMoney(BOOKING_FEE)}</span>
                        </button>

                        {showGstDetails && (() => {
                          const basePlatformFee = Math.round((BOOKING_FEE / 1.18) * 100) / 100;
                          const integratedGst = Math.round((BOOKING_FEE - basePlatformFee) * 100) / 100;
                          return (
                            <div className="pl-4 pr-1 mt-2 space-y-1 text-xs text-gray-500 font-medium animate-in slide-in-from-top-1 duration-200">
                              <div className="flex justify-between">
                                <span>Base Platform Fee</span>
                                <span>{formatMoney(basePlatformFee)}</span>
                              </div>
                              <div className="flex justify-between">
                                <span>Integrated GST (18%)</span>
                                <span>{formatMoney(integratedGst)}</span>
                              </div>
                            </div>
                          );
                        })()}
                      </div>

                      <div className="pt-1 flex justify-between items-center">
                        <span className="text-lg font-bold text-black">Grand total</span>
                        <span className="text-2xl font-bold text-[#5331EA]">{formatMoney(grandTotal)}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </Card>

              <Card className="space-y-3">
                <div className="flex justify-between items-center mb-1">
                  <h2 className="text-xl font-extrabold text-black">Billing Details</h2>
                  <div className="w-8 h-8 rounded-full bg-[#0AC655] flex items-center justify-center text-white">
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={3} viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                  </div>
                </div>
                <div className="border-t border-[#AEAEAE] pt-4 space-y-3">
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">Name</p>
                    <p className="text-base font-bold text-black bg-gray-50 rounded-xl px-4 py-3">{customerName}</p>
                  </div>
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">Phone</p>
                    <p className="text-base font-bold text-black bg-gray-50 rounded-xl px-4 py-3">🇮🇳 +91 {customerPhone}</p>
                  </div>
                  {customerEmail && (
                    <div className="space-y-2">
                      <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">Email (Confirmation PDF Sent)</p>
                      <p className="text-base font-bold text-black bg-gray-50 rounded-xl px-4 py-3">{customerEmail}</p>
                    </div>
                  )}
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">Payment Method</p>
                    <div className="bg-gray-50 rounded-xl px-4 py-3 space-y-1">
                      <p className="text-base font-bold text-black flex items-center gap-2">
                        {paymentMethod === 'offline'
                          ? offlinePaymentMode === 'upi_direct'
                            ? '📱 Direct UPI / GPay / PhonePe'
                            : offlinePaymentMode === 'bank_transfer'
                              ? '🏦 Bank Transfer / NEFT'
                              : offlinePaymentMode === 'other'
                                ? '🏷️ Custom Offline Payment'
                                : '💵 Cash Payment'
                          : '💳 Online Payment Link (Razorpay)'}
                      </p>
                      {paymentMethod === 'offline' && transactionId && (
                        <p className="text-xs font-mono font-semibold text-gray-600">
                          Txn / UTR ID: <span className="text-black bg-white border px-2 py-0.5 rounded">{transactionId}</span>
                        </p>
                      )}
                    </div>
                  </div>
                  {event && (
                    <div className="space-y-2">
                      <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">Venue Address</p>
                      <p className="text-sm font-medium text-[#686868] bg-gray-50 rounded-xl px-4 py-3 leading-relaxed">{event.venue_name}<br />{event.venue_address}</p>
                    </div>
                  )}
                </div>
              </Card>
              <PrimaryButton onClick={createBooking} disabled={creating}>
                {creating ? 'Creating Booking...' : paymentMethod === 'offline' ? '💵 CONFIRM OFFLINE BOOKING' : '💳 GENERATE PAYMENT LINK'}
              </PrimaryButton>
            </div>
          )}

          {view === 'pay' && bookingResult && (
            <div className="space-y-4">
              <Card className="text-center space-y-4 py-4">
                <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                  <h2 className="text-base font-extrabold text-black">
                    {paymentStatus === 'booked' ? 'Ticket QR Code' : 'Payment QR Code'}
                  </h2>
                  <button
                    onClick={() => setView('customer')}
                    className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-600 font-bold flex items-center justify-center text-sm transition-all"
                    title="Close QR"
                  >
                    ✕
                  </button>
                </div>

                {paymentStatus === 'booked' ? (
                  <div className="space-y-3">
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-green-100 px-3.5 py-1 text-xs font-extrabold text-green-700">
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={3} viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                      BOOKING CONFIRMED
                    </div>

                    <div className="rounded-2xl border-2 border-[#5331EA]/20 p-2 inline-block bg-white shadow-md">
                      <img
                        src={bookingResult.qr_cloudinary_url || `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent('https://ticpin.in/ticket/' + bookingResult.booking_id)}`}
                        alt="Ticket QR Code"
                        className="rounded-xl w-56 h-56 object-contain mx-auto"
                      />
                    </div>

                    <div className="space-y-0.5">
                      <p className="text-xs font-bold text-gray-500">
                        Booking ID: <span className="text-[#5331EA] font-extrabold text-sm">{bookingResult.booking_id}</span>
                      </p>
                      <p className="text-xl font-black text-black">{formatMoney(bookingResult.grand_total)}</p>
                    </div>

                    <div className="space-y-2 pt-2">
                      <button
                        onClick={() => sendWhatsAppDirect(bookingResult.manual_booking_id)}
                        className="w-full rounded-2xl bg-[#25D366] hover:bg-[#20bd5a] text-white font-bold py-3 text-xs shadow-md active:scale-95 transition-all flex items-center justify-center gap-2"
                      >
                        <span>📲</span> Send WhatsApp Ticket Image (Direct)
                      </button>

                      <button
                        onClick={() => sendToWhatsApp(customerPhone, bookingResult.booking_id, bookingResult.qr_cloudinary_url || bookingResult.qr_image_url, event?.name)}
                        className="w-full rounded-2xl bg-white border border-[#25D366] text-[#25D366] hover:bg-green-50 font-bold py-2.5 text-xs transition-colors flex items-center justify-center gap-2"
                      >
                        <span>💬</span> Open WhatsApp Web Chat
                      </button>

                      <a
                        href={`https://ticpin.in/ticket/${bookingResult.booking_id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="block w-full rounded-2xl bg-purple-50 hover:bg-purple-100 text-[#5331EA] font-bold py-2.5 text-xs text-center border border-purple-200 transition-colors"
                      >
                        📄 View / Print Ticket Page
                      </a>

                      <button
                        onClick={startNewBooking}
                        className="w-full rounded-2xl bg-[#5331EA] hover:bg-[#4020d0] text-white font-bold py-3 text-xs shadow-md active:scale-95 transition-all flex items-center justify-center gap-2"
                      >
                        <span>🔄</span> Generate New QR / Book Another
                      </button>

                      <button
                        onClick={() => setView('customer')}
                        className="w-full rounded-2xl border border-gray-200 bg-gray-50 hover:bg-gray-100 text-gray-700 font-bold py-2 text-xs transition-colors"
                      >
                        ✕ Close
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="text-2xl font-extrabold text-[#5331EA]">{formatMoney(bookingResult.grand_total)}</div>

                    <div className="rounded-2xl border-2 border-[#5331EA]/20 p-2 inline-block bg-white shadow-md">
                      <img
                        src={`https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(bookingResult.payment_link_url || 'https://ticpin.in')}`}
                        alt="Payment QR Code"
                        className="rounded-xl w-56 h-56 object-contain mx-auto"
                      />
                    </div>

                    <p className="text-xs font-bold text-gray-600">Scan QR Code with GPay / PhonePe / Paytm to Pay</p>

                    <div className="space-y-2 pt-2">
                      <a
                        href={bookingResult.payment_link_url || '#'}
                        target="_blank"
                        rel="noreferrer"
                        className="block w-full rounded-2xl bg-[#5331EA] text-white font-bold py-3 text-xs text-center shadow-lg hover:bg-[#4020d0] active:scale-95 transition-all"
                      >
                        💳 Open Razorpay Link Directly
                      </a>

                      <button
                        onClick={async () => {
                          if (!token || !bookingResult) return;
                          try {
                            const r = await manualBookingApi.checkPayment(token, bookingResult.manual_booking_id);
                            if (r.status === 'booked' || r.status === 'confirmed' || r.payment_id) {
                              setPaymentStatus('booked');
                            } else {
                              setError('Payment not yet confirmed. Please complete payment and try again.');
                            }
                          } catch {
                            setError('Could not verify payment. Please wait and try again.');
                          }
                        }}
                        className="w-full rounded-2xl border-2 border-green-600 text-green-700 font-bold py-2.5 text-xs bg-green-50 hover:bg-green-100 transition-colors"
                      >
                        ✅ Check Payment Status
                      </button>

                      <button
                        onClick={startNewBooking}
                        className="w-full rounded-2xl border border-gray-200 bg-gray-50 hover:bg-gray-100 text-gray-700 font-bold py-2.5 text-xs transition-colors flex items-center justify-center gap-1"
                      >
                        <span>🔄</span> Generate New QR / Book Another
                      </button>

                      <button
                        onClick={() => setView('customer')}
                        className="w-full rounded-2xl border border-gray-200 bg-white text-gray-500 font-bold py-2 text-xs hover:bg-gray-50 transition-colors"
                      >
                        ✕ Close
                      </button>
                    </div>
                  </div>
                )}
              </Card>
            </div>
          )}

          {view === 'history' && (
            <div className="space-y-4 pb-8">
              <div className="flex items-center justify-between mb-2">
                <BackButton onClick={() => setView('dashboard')} />
                <h2 className="text-lg font-extrabold text-black">Booking History</h2>
              </div>
              {bookings.length === 0 ? (
                <div className="py-12 text-center text-sm font-bold text-[#686868]">No bookings recorded yet.</div>
              ) : (
                (() => {
                  const ITEMS_PER_PAGE = 5;
                  const totalPages = Math.max(1, Math.ceil(bookings.length / ITEMS_PER_PAGE));
                  const currentPage = Math.min(historyPage, totalPages);
                  const displayedBookings = bookings.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);

                  return (
                    <div className="space-y-3">
                      {displayedBookings.map((b) => (
                        <Card key={b.id} className="text-sm space-y-2">
                          <div className="flex justify-between items-start">
                            <div>
                              <h3 className="font-extrabold text-black text-base">{b.customer_name}</h3>
                              <p className="text-xs font-bold text-gray-500">🇮🇳 +91 {b.customer_phone}</p>
                            </div>
                            <span className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold uppercase ${b.status === 'booked' || b.status === 'confirmed' ? 'bg-green-100 text-green-700 border border-green-200' : 'bg-amber-100 text-amber-700 border border-amber-200'
                              }`}>
                              {b.status}
                            </span>
                          </div>

                          <div className="flex justify-between items-center text-xs border-t border-gray-100 pt-2 text-gray-600">
                            <span className="font-mono font-bold text-black">ID: {b.booking_id}</span>
                            <span className="font-extrabold text-[#5331EA]">{formatMoney(b.grand_total)}</span>
                            <span className="text-[11px] text-gray-400">{new Date(b.created_at).toLocaleDateString()}</span>
                          </div>

                          <div className="grid grid-cols-2 gap-2 pt-1">
                            <button
                              onClick={() => setSelectedBookingModal(b)}
                              className="w-full py-2 bg-purple-50 hover:bg-purple-100 text-[#5331EA] font-extrabold rounded-xl text-xs flex items-center justify-center gap-1 border border-purple-200 transition-colors"
                            >
                              <span>👁️</span> View Details
                            </button>

                            <button
                              onClick={() => sendToWhatsApp(b.customer_phone, b.booking_id, b.qr_cloudinary_url || b.qr_image_url, event?.name)}
                              className="w-full py-2 bg-green-50 hover:bg-green-100 text-green-700 font-extrabold rounded-xl text-xs flex items-center justify-center gap-1 border border-green-200 transition-colors"
                            >
                              <span>💬</span> WhatsApp
                            </button>
                          </div>
                        </Card>
                      ))}

                      {/* Pagination Controls */}
                      {totalPages > 1 && (
                        <div className="flex items-center justify-between pt-2 border-t border-gray-200">
                          <button
                            onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                            disabled={currentPage === 1}
                            className="px-3.5 py-2 rounded-xl border bg-white text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                          >
                            ◀ Prev
                          </button>
                          <span className="text-xs font-extrabold text-gray-600">
                            Page {currentPage} of {totalPages}
                          </span>
                          <button
                            onClick={() => setHistoryPage((p) => Math.min(totalPages, p + 1))}
                            disabled={currentPage >= totalPages}
                            className="px-3.5 py-2 rounded-xl border bg-white text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-30 disabled:cursor-not-allowed transition-all"
                          >
                            Next ▶
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()
              )}
            </div>
          )}
        </section>

        {/* Selected Booking Details Modal */}
        {selectedBookingModal && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl w-full max-w-sm overflow-hidden shadow-2xl space-y-4 p-5 animate-in fade-in zoom-in-95 duration-200 border border-gray-100">
              <div className="flex justify-between items-center border-b pb-3">
                <h3 className="text-base font-extrabold text-black">Booking Ticket Details</h3>
                <button
                  onClick={() => setSelectedBookingModal(null)}
                  className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-600 font-bold flex items-center justify-center text-sm transition-all"
                >
                  ✕
                </button>
              </div>

              <div className="text-center space-y-2">
                <div className="rounded-2xl border border-gray-200 p-2 inline-block bg-white shadow-sm">
                  <img
                    src={selectedBookingModal.qr_cloudinary_url || selectedBookingModal.qr_image_url || `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent('https://ticpin.in/ticket/' + selectedBookingModal.booking_id)}`}
                    alt="Ticket QR Code"
                    className="rounded-xl w-52 h-52 object-contain mx-auto"
                  />
                </div>
                <p className="text-xs font-bold text-gray-500">Booking ID: <span className="text-[#5331EA] font-extrabold">{selectedBookingModal.booking_id}</span></p>
              </div>

              <div className="space-y-2 text-xs border-t pt-3">
                <div className="flex justify-between py-1 border-b border-gray-100">
                  <span className="text-gray-500 font-semibold">Customer:</span>
                  <span className="font-bold text-black">{selectedBookingModal.customer_name}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-gray-100">
                  <span className="text-gray-500 font-semibold">Phone:</span>
                  <span className="font-bold text-black">🇮🇳 +91 {selectedBookingModal.customer_phone}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-gray-100">
                  <span className="text-gray-500 font-semibold">Grand Total:</span>
                  <span className="font-extrabold text-[#5331EA] text-sm">{formatMoney(selectedBookingModal.grand_total)}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-gray-100">
                  <span className="text-gray-500 font-semibold">Status:</span>
                  <span className="font-bold capitalize text-green-600">{selectedBookingModal.status}</span>
                </div>
                {selectedBookingModal.payment_id && (
                  <div className="flex justify-between py-1 border-b border-gray-100">
                    <span className="text-gray-500 font-semibold">Txn / Payment ID:</span>
                    <span className="font-mono text-black font-bold">{selectedBookingModal.payment_id}</span>
                  </div>
                )}
                {selectedBookingModal.tickets && selectedBookingModal.tickets.length > 0 && (
                  <div className="pt-1">
                    <span className="text-gray-500 font-semibold block mb-1">Tickets Allocations:</span>
                    <div className="space-y-1 bg-gray-50 p-2 rounded-xl">
                      {selectedBookingModal.tickets.map((t, idx) => (
                        <div key={idx} className="flex justify-between font-semibold text-black">
                          <span>{t.category} x {t.quantity}</span>
                          <span>{formatMoney(t.price * t.quantity)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-2 pt-2">
                <button
                  onClick={() => sendWhatsAppDirect(selectedBookingModal.id)}
                  className="w-full rounded-2xl bg-[#25D366] hover:bg-[#20bd5a] text-white font-bold py-3 text-xs shadow-md active:scale-95 transition-all flex items-center justify-center gap-2"
                >
                  <span>📲</span> Send WhatsApp Ticket Image (Direct)
                </button>
                <button
                  onClick={() => {
                    sendToWhatsApp(selectedBookingModal.customer_phone, selectedBookingModal.booking_id, selectedBookingModal.qr_cloudinary_url || selectedBookingModal.qr_image_url, event?.name);
                  }}
                  className="w-full rounded-2xl bg-white border border-[#25D366] text-[#25D366] hover:bg-green-50 font-bold py-2.5 text-xs transition-colors flex items-center justify-center gap-2"
                >
                  <span>💬</span> Open WhatsApp Web Chat
                </button>
                <a
                  href={`https://ticpin.in/ticket/${selectedBookingModal.booking_id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="block w-full rounded-2xl bg-purple-50 hover:bg-purple-100 text-[#5331EA] font-bold py-2.5 text-xs text-center border border-purple-200 transition-colors"
                >
                  📄 View / Print Ticket Page
                </a>
                <button
                  onClick={() => setSelectedBookingModal(null)}
                  className="w-full rounded-2xl bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold py-2.5 text-xs transition-colors"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
