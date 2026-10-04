'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  Search, Plus, Mail, User, Phone, Calendar, MapPin, Loader2, Ticket,
  CheckCircle2, XCircle, Clock, ArrowLeft, Send, QrCode, Printer, Smartphone,
  CreditCard, DollarSign, Building2, Tag, ChevronRight, RefreshCw, Eye, ExternalLink,
  MessageSquare, Maximize2, Check, ArrowRight
} from 'lucide-react';
import {
  manualBookingApi,
  ManualBookingEvent,
  ManualBookingItem,
  TicketCategory
} from '@/lib/api/manualBooking';
import { eventsApi } from '@/lib/api/events';


function formatMoney(n: number) {
  return `₹${n.toFixed(0)}`;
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

export default function ManualBookingTab({ eventId }: { eventId: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Sub-tab view: 'bookings' list vs 'create_booking' wizard
  const [subTab, setSubTab] = useState<'bookings' | 'create_booking'>('bookings');

  // Event Data
  const [fullEvent, setFullEvent] = useState<ManualBookingEvent | null>(null);
  const [loadingFullEvent, setLoadingFullEvent] = useState(false);

  // Bookings List Data
  const [bookings, setBookings] = useState<ManualBookingItem[]>([]);
  const [loadingBookings, setLoadingBookings] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [bookingPage, setBookingPage] = useState(1);
  const [selectedBookingModal, setSelectedBookingModal] = useState<ManualBookingItem | null>(null);

  // Booking Wizard Flow State
  const [portalView, setPortalView] = useState<'tickets' | 'customer' | 'review' | 'pay'>('tickets');
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState(''); // 10-digit number strictly
  const [customerEmail, setCustomerEmail] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'online' | 'offline'>('online');
  const [offlinePaymentMode, setOfflinePaymentMode] = useState<string>('cash');
  const [transactionId, setTransactionId] = useState<string>('');

  const [bookingCreating, setBookingCreating] = useState(false);
  const [sendingWhatsApp, setSendingWhatsApp] = useState(false);
  const [bookingResult, setBookingResult] = useState<{
    manual_booking_id: string;
    booking_id: string;
    grand_total: number;
    payment_link_url: string;
    qr_image_url: string;
    qr_cloudinary_url: string;
    status?: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionSuccessMessage, setActionSuccessMessage] = useState<string | null>(null);

  // Razorpay Polling State
  const [isPollingRazorpay, setIsPollingRazorpay] = useState(false);
  const [pendingPaymentUrl, setPendingPaymentUrl] = useState<string | null>(null);
  const [pendingManualId, setPendingManualId] = useState<string | null>(null);

  // Poll Razorpay payment status when active with timeout
  useEffect(() => {
    if (!isPollingRazorpay || !pendingManualId) return;

    let attempts = 0;
    const maxAttempts = 30; // 30 * 3s = 90s max

    const checkStatus = async () => {
      attempts++;
      try {
        const res = await manualBookingApi.checkPayment(pendingManualId);
        if (res.status === 'booked' || res.status === 'confirmed' || res.status === 'Paid') {
          setIsPollingRazorpay(false);
          setPortalView('pay');
          setActionSuccessMessage('Razorpay payment verified & manual booking confirmed! Confirmation email & WhatsApp sent.');
          fetchBookingsList();
          return;
        } else if (res.status === 'failed' || res.status === 'cancelled') {
          setIsPollingRazorpay(false);
          setError('Payment was not completed or failed.');
          return;
        }
      } catch (err) {
        console.error('Polling payment status error:', err);
      }

      if (attempts >= maxAttempts) {
        setIsPollingRazorpay(false);
        setError('Payment polling timed out. Please refresh the booking list to verify status.');
      }
    };

    checkStatus();
    const interval = setInterval(checkStatus, 3000);
    return () => clearInterval(interval);
  }, [isPollingRazorpay, pendingManualId]);

  // Check URL query parameter action=new
  useEffect(() => {
    if (searchParams.get('action') === 'new') {
      setSubTab('create_booking');
    }
  }, [searchParams]);

  // Load Event Details
  const fetchEventData = async () => {
    if (!eventId) return;
    setLoadingFullEvent(true);
    try {
      const res = await manualBookingApi.getEvent(eventId);
      setFullEvent(res.data);
    } catch (err: any) {
      console.warn('Failed to load event via public manual booking API, trying organizer events API:', err);
      try {
        const orgRes: any = await eventsApi.getById(eventId);
        const evData = orgRes?.data || orgRes;
        if (evData) {
          setFullEvent({
            id: evData.id || evData.ID || eventId,
            name: evData.name || evData.Name || '',
            date: evData.date || evData.Date || '',
            time: evData.time || evData.Time || '',
            city: evData.city || evData.City || '',
            venue_name: evData.venue_name || evData.VenueName || '',
            venue_address: evData.venue_address || evData.VenueAddress || '',
            portrait_image_url: evData.portrait_image_url || evData.PortraitImageURL || '',
            status: evData.status || evData.Status || '',
            is_layout_based: evData.is_layout_based ?? evData.IsLayoutBased ?? false,
            layout_json: typeof evData.layout_json === 'string' ? evData.layout_json : JSON.stringify(evData.layout_json || evData.LayoutJSON || ''),
            ticket_categories: (evData.ticket_categories || evData.TicketCategories || []).map((cat: any) => ({
              id: cat.id || cat.ID,
              name: cat.name || cat.Name,
              price: cat.price ?? cat.Price ?? 0,
              capacity: cat.capacity ?? cat.Capacity ?? 0,
              available: cat.available ?? cat.Available ?? cat.capacity ?? cat.Capacity ?? 0,
            })),
          });
        }
      } catch (fallbackErr) {
        console.error('Failed to load event for manual booking:', fallbackErr);
      }
    } finally {
      setLoadingFullEvent(false);
    }
  };

  // Load Bookings List (Exclusively Manual Bookings)
  const fetchBookingsList = async () => {
    if (!eventId) return;
    setLoadingBookings(true);
    setError(null);
    try {
      const res = await manualBookingApi.listBookings(eventId);
      setBookings(res.data ?? []);
    } catch (err: any) {
      setError(err.message || 'Failed to fetch manual bookings');
    } finally {
      setLoadingBookings(false);
    }
  };

  useEffect(() => {
    fetchEventData();
  }, [eventId]);

  useEffect(() => {
    if (subTab === 'bookings') {
      fetchBookingsList();
    }
  }, [eventId, subTab]);

  // Interactive Layout Elements & Dimensions calculation
  const { canvasWidth, canvasHeight, layoutSections } = useMemo(() => {
    if (!fullEvent?.is_layout_based || !fullEvent.layout_json) {
      return { canvasWidth: 800, canvasHeight: 500, layoutSections: [] };
    }
    try {
      const parsed = JSON.parse(fullEvent.layout_json);
      const elements: LayoutElement[] = Array.isArray(parsed) ? parsed : parsed.elements || [];
      const cw = (parsed && parsed.width) || 800;
      const ch = (parsed && parsed.height) || 500;
      return { canvasWidth: cw, canvasHeight: ch, layoutSections: elements };
    } catch {
      return { canvasWidth: 800, canvasHeight: 500, layoutSections: [] };
    }
  }, [fullEvent]);

  const layoutBounds = useMemo(() => {
    if (!layoutSections.length) return { minX: 0, minY: 0, width: canvasWidth, height: canvasHeight };
    const padding = 16;
    const minX = Math.min(...layoutSections.map((el) => el.x), 0) - padding;
    const minY = Math.min(...layoutSections.map((el) => el.y), 0) - padding;
    const maxX = Math.max(...layoutSections.map((el) => el.x + el.width)) + padding;
    const maxY = Math.max(...layoutSections.map((el) => el.y + el.height)) + padding;
    return { minX, minY, width: maxX - minX, height: maxY - minY };
  }, [canvasWidth, canvasHeight, layoutSections]);

  // Category counts and calculations
  const categories = useMemo(() => fullEvent?.ticket_categories || [], [fullEvent]);

  const handleQtyChange = (catName: string, delta: number, available: number) => {
    setQuantities((prev) => {
      const current = prev[catName] || 0;
      const next = Math.max(0, Math.min(available, current + delta));
      return { ...prev, [catName]: next };
    });
  };

  const selectedItems = useMemo(() => {
    return Object.entries(quantities)
      .filter(([, qty]) => qty > 0)
      .map(([name, quantity]) => {
        const cat = categories.find((c) => c.name === name);
        const price = cat?.price || 0;
        return { category: name, quantity, price, total: price * quantity };
      });
  }, [quantities, categories]);

  const orderAmount = useMemo(() => {
    return selectedItems.reduce((acc, item) => acc + item.total, 0);
  }, [selectedItems]);

  const bookingFee = useMemo(() => {
    return Math.round(orderAmount * 0.06 * 100) / 100;
  }, [orderAmount]);

  const grandTotal = useMemo(() => {
    return Math.round((orderAmount + bookingFee) * 100) / 100;
  }, [orderAmount, bookingFee]);

  // Filtered Bookings for List View (Exclusively Confirmed & Paid Bookings)
  const confirmedBookingsList = useMemo(() => {
    return bookings.filter(
      (b) => b.status === 'booked' || b.status === 'confirmed' || b.status === 'Paid'
    );
  }, [bookings]);

  const filteredBookings = useMemo(() => {
    if (!searchQuery.trim()) return confirmedBookingsList;
    const q = searchQuery.toLowerCase();
    return confirmedBookingsList.filter(
      (b) =>
        b.booking_id.toLowerCase().includes(q) ||
        b.customer_name.toLowerCase().includes(q) ||
        b.customer_phone.includes(q)
    );
  }, [confirmedBookingsList, searchQuery]);

  const bookingsPerPage = 20;
  const totalBookingPages = Math.max(1, Math.ceil(filteredBookings.length / bookingsPerPage));
  const visibleBookings = useMemo(() => {
    const start = (bookingPage - 1) * bookingsPerPage;
    return filteredBookings.slice(start, start + bookingsPerPage);
  }, [filteredBookings, bookingPage]);

  useEffect(() => {
    setBookingPage(1);
  }, [searchQuery]);

  useEffect(() => {
    if (bookingPage > totalBookingPages) setBookingPage(totalBookingPages);
  }, [bookingPage, totalBookingPages]);

  // KPI Calculations
  const totalCount = confirmedBookingsList.length;
  const checkedInCount = confirmedBookingsList.filter((b) => b.verified_status === 'checked_in').length;
  const checkedOutCount = confirmedBookingsList.filter((b) => b.verified_status === 'checked_out').length;
  const notScannedCount = confirmedBookingsList.filter((b) => !b.verified_status || b.verified_status === 'no_checkin').length;

  // Reset wizard form
  const handleResetForm = () => {
    setPortalView('tickets');
    setQuantities({});
    setCustomerName('');
    setCustomerPhone('');
    setCustomerEmail('');
    setPaymentMethod('online');
    setOfflinePaymentMode('cash');
    setTransactionId('');
    setBookingResult(null);
    setError(null);
    setIsPollingRazorpay(false);
    setPendingPaymentUrl(null);
    setPendingManualId(null);
  };

  // Phone input formatting & sanitization (digits only, max 10 chars)
  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, '');
    const sanitized = raw.slice(0, 10);
    setCustomerPhone(sanitized);
  };

  // Validate Step 2 Customer Info
  const handleProceedToPayment = () => {
    setError(null);
    if (!customerName.trim()) {
      setError('Please enter the customer full name');
      return;
    }
    const cleanPhone = customerPhone.replace(/\D/g, '');
    if (cleanPhone.length !== 10) {
      setError('Please enter a valid 10-digit mobile number (e.g. 9876543210)');
      return;
    }
    setPortalView('review');
  };

  // Submit Booking Creation
  const handleCreateBooking = async () => {
    if (!eventId || selectedItems.length === 0) return;
    const cleanPhone = customerPhone.replace(/\D/g, '');
    if (!customerName.trim() || cleanPhone.length !== 10) {
      setError('Please enter valid customer name and 10-digit phone number');
      return;
    }

    setBookingCreating(true);
    setError(null);
    try {
      const payload = {
        customer_name: customerName.trim(),
        customer_phone: `+91${cleanPhone}`,
        customer_email: customerEmail.trim() || undefined,
        payment_method: paymentMethod,
        offline_payment_mode: paymentMethod === 'offline' ? offlinePaymentMode : undefined,
        transaction_id: paymentMethod === 'offline' && transactionId ? transactionId : undefined,
        tickets: selectedItems.map((i) => ({
          category: i.category,
          quantity: i.quantity,
          price: i.price,
        })),
        order_amount: orderAmount,
        booking_fee: bookingFee,
      };

      const res = await manualBookingApi.createBooking(eventId, payload);
      setBookingResult(res);

      if (paymentMethod === 'online') {
        if (res.payment_link_url) {
          window.open(res.payment_link_url, '_blank');
        }
        setPendingPaymentUrl(res.payment_link_url || null);
        setPendingManualId(res.manual_booking_id);
        setIsPollingRazorpay(true);
      } else {
        setPortalView('pay');
        if (subTab === 'bookings') {
          fetchBookingsList();
        }
      }
    } catch (err: any) {
      setError(err.message || 'Failed to create manual booking');
    } finally {
      setBookingCreating(false);
    }
  };

  // Send WhatsApp Receipt
  const handleSendWhatsApp = async (bookingId: string) => {
    setSendingWhatsApp(true);
    setActionSuccessMessage(null);
    try {
      await manualBookingApi.sendWhatsApp(bookingId);
      setActionSuccessMessage('WhatsApp confirmation sent successfully!');
    } catch (err: any) {
      setError(err.message || 'Failed to send WhatsApp message');
    } finally {
      setSendingWhatsApp(false);
    }
  };

  return (
    <div className="space-y-6 font-sans text-slate-800 pb-10 animate-fadeIn">
      {/* Header Container */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-[#0070e0]/10 text-[#0070e0]">
              <Ticket className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-2xl font-black text-slate-900 tracking-tight">Manual Booking Portal</h2>
              <p className="text-xs text-slate-500 font-bold mt-0.5">
                Issue manual tickets, generate QR codes, collect cash/UPI/online payments for guests.
              </p>
            </div>
          </div>
        </div>

        {/* View Switcher Toggle */}
        <div className="flex items-center gap-2 bg-slate-100 p-1.5 rounded-xl border border-slate-200">
          <button
            onClick={() => {
              setSubTab('bookings');
              fetchBookingsList();
            }}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-black transition-all cursor-pointer ${
              subTab === 'bookings'
                ? 'bg-white text-[#0070e0] shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Ticket className="h-4 w-4" />
            <span>Bookings Directory</span>
          </button>
          <button
            onClick={() => {
              handleResetForm();
              setSubTab('create_booking');
            }}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-black transition-all cursor-pointer ${
              subTab === 'create_booking'
                ? 'bg-[#0070e0] text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Plus className="h-4 w-4" />
            <span>+ Create Booking</span>
          </button>
        </div>
      </div>

      {/* Alert Error / Success Messages */}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-800 flex items-center justify-between animate-fadeIn">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-rose-500 hover:text-rose-700 cursor-pointer">
            <XCircle className="h-4 w-4" />
          </button>
        </div>
      )}
      {actionSuccessMessage && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-800 flex items-center justify-between animate-fadeIn">
          <span>{actionSuccessMessage}</span>
          <button onClick={() => setActionSuccessMessage(null)} className="text-emerald-500 hover:text-emerald-700 cursor-pointer">
            <CheckCircle2 className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* SUB-VIEW 1: BOOKINGS LIST */}
      {subTab === 'bookings' && (
        <div className="space-y-6">
          {/* Stats KPI Summary Cards */}
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Manual Bookings</div>
              <div className="mt-2 text-3xl font-black text-slate-900">{totalCount}</div>
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 shadow-xs">
              <div className="text-xs font-bold text-emerald-800 uppercase tracking-wider">Checked In</div>
              <div className="mt-2 text-3xl font-black text-emerald-700">{checkedInCount}</div>
            </div>
            <div className="rounded-2xl border border-sky-200 bg-sky-50/50 p-5 shadow-xs">
              <div className="text-xs font-bold text-sky-800 uppercase tracking-wider">Checked Out</div>
              <div className="mt-2 text-3xl font-black text-[#0070e0]">{checkedOutCount}</div>
            </div>
            <div className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-5 shadow-xs">
              <div className="text-xs font-bold text-indigo-800 uppercase tracking-wider">Not Scanned Yet</div>
              <div className="mt-2 text-3xl font-black text-indigo-700">{notScannedCount}</div>
            </div>
          </div>

          {/* Table Container & Filter Row */}
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
            <div className="p-4 border-b border-slate-200 bg-slate-50/80 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="relative w-full sm:w-80">
                <Search size={18} className="absolute left-3.5 top-3 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search Booking ID, Guest Name, Phone..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full h-10 pl-10 pr-4 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 focus:border-[#0070e0] outline-none shadow-xs"
                />
              </div>

              <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
                <button
                  onClick={fetchBookingsList}
                  disabled={loadingBookings}
                  className="flex items-center gap-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 px-4 py-2.5 text-xs font-black text-slate-700 shadow-xs transition-all cursor-pointer"
                >
                  {loadingBookings ? <Loader2 className="h-4 w-4 animate-spin text-[#0070e0]" /> : <RefreshCw className="h-4 w-4" />}
                  <span>Refresh</span>
                </button>
                <button
                  onClick={() => {
                    handleResetForm();
                    setSubTab('create_booking');
                  }}
                  className="flex items-center gap-2 rounded-xl bg-[#0070e0] hover:bg-[#0060c0] px-4 py-2.5 text-xs font-black text-white shadow-xs transition-all cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>+ Create Booking</span>
                </button>
              </div>
            </div>

            {loadingBookings ? (
              <div className="flex items-center justify-center p-12 text-slate-500 text-xs font-bold">
                <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#0070e0]" /> Loading manual bookings...
              </div>
            ) : filteredBookings.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-12 text-slate-400">
                <Ticket className="mb-2 h-10 w-10 text-slate-300" />
                <p className="text-sm font-bold text-slate-500">No manual bookings recorded for this event yet.</p>
                <button
                  onClick={() => {
                    handleResetForm();
                    setSubTab('create_booking');
                  }}
                  className="mt-4 px-4 py-2 bg-[#0070e0] text-white text-xs font-black rounded-xl hover:bg-[#0060c0] shadow-sm transition-all"
                >
                  + Add First Booking
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left border-collapse">
                  <thead className="bg-slate-100 border-b border-slate-200 text-slate-900 font-black text-xs uppercase tracking-wider">
                    <tr>
                      <th className="px-4 py-3.5">Booking ID</th>
                      <th className="px-4 py-3.5">Customer Details</th>
                      <th className="px-4 py-3.5">Amount (₹)</th>
                      <th className="px-4 py-3.5">Discount</th>
                      <th className="px-4 py-3.5">Payment Status</th>
                      <th className="px-4 py-3.5">Check-in Status</th>
                      <th className="px-4 py-3.5">Gate</th>
                      <th className="px-4 py-3.5">Created Date</th>
                      <th className="px-4 py-3.5 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-800 font-semibold">
                    {visibleBookings.map((b) => (
                      <tr key={b.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="px-4 py-3.5 font-mono text-xs font-black text-slate-900">{b.booking_id}</td>
                        <td className="px-4 py-3.5">
                          <div className="font-extrabold text-slate-900 text-xs">{b.customer_name}</div>
                          <div className="text-[11px] text-slate-500 font-medium mt-0.5">{b.customer_phone}</div>
                        </td>
                        <td className="px-4 py-3.5 font-black text-slate-900 text-xs">₹{b.grand_total.toFixed(0)}</td>
                        <td className="px-4 py-3.5">
                          {b.discount_amount && b.discount_amount > 0 ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold border border-emerald-200">
                              <Tag className="h-2.5 w-2.5" /> -₹{b.discount_amount.toFixed(0)}
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`inline-block rounded-full px-3 py-1 text-[11px] font-bold ${
                              b.status === 'booked' || b.status === 'Paid'
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                : b.status === 'pending'
                                ? 'bg-amber-100 text-amber-800 border border-amber-300'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {b.status}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          {b.verified_status === 'checked_in' ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-extrabold border border-emerald-300">
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> {b.check_in_time_str || 'Checked in'}
                            </span>
                          ) : b.verified_status === 'checked_out' ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-100 text-sky-800 text-[11px] font-extrabold border border-sky-300">
                              <Clock className="h-3.5 w-3.5 text-[#0070e0]" /> Out: {b.check_out_time_str || '-'}
                            </span>
                          ) : b.verified_status ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 text-slate-800 text-[11px] font-bold">
                              <XCircle className="h-3.5 w-3.5 text-slate-400" /> {b.verified_status}
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-500 font-medium">Not scanned</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-xs font-semibold text-slate-700">{b.verified_gate || '-'}</td>
                        <td className="px-4 py-3.5 text-xs text-slate-600 font-medium">
                          {new Date(b.created_at).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' })}
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          <button
                            onClick={() => setSelectedBookingModal(b)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-black text-slate-700 hover:bg-[#0070e0] hover:text-white transition-all cursor-pointer shadow-2xs"
                          >
                            <Eye size={14} /> View QR
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {totalBookingPages > 1 && (
                  <div className="flex flex-wrap items-center justify-center gap-2 border-t border-slate-200 px-4 py-4">
                    <button
                      onClick={() => setBookingPage((page) => Math.max(1, page - 1))}
                      disabled={bookingPage === 1}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-black text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Previous
                    </button>
                    {Array.from({ length: totalBookingPages }, (_, index) => index + 1).map((page) => (
                      <button
                        key={page}
                        onClick={() => setBookingPage(page)}
                        className={`min-w-9 rounded-lg border px-3 py-2 text-xs font-black ${
                          page === bookingPage
                            ? 'border-[#0070e0] bg-[#0070e0] text-white'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {page}
                      </button>
                    ))}
                    <button
                      onClick={() => setBookingPage((page) => Math.min(totalBookingPages, page + 1))}
                      disabled={bookingPage === totalBookingPages}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-black text-slate-700 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Next
                    </button>
                    <span className="ml-2 text-xs font-bold text-slate-500">
                      Page {bookingPage} of {totalBookingPages} ({filteredBookings.length} bookings)
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-VIEW 2: CREATE BOOKING WIZARD */}
      {subTab === 'create_booking' && (
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-6">
          {/* Wizard Header & Progress Bar */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between pb-5 border-b border-slate-200 gap-4">
            <div>
              <button
                onClick={() => setSubTab('bookings')}
                className="inline-flex items-center gap-1.5 text-xs font-black text-slate-500 hover:text-slate-900 mb-2 cursor-pointer transition-colors"
              >
                <ArrowLeft size={16} /> Back to Bookings Directory
              </button>
              <h3 className="text-xl font-black text-slate-900">Issue Manual Ticket</h3>
              <p className="text-xs text-slate-500 font-bold mt-0.5">
                Event: <span className="text-[#0070e0]">{fullEvent?.name || 'Loading...'}</span>
              </p>
            </div>

            {/* Stepper indicator */}
            <div className="flex items-center gap-2 text-xs font-black">
              {[
                { id: 'tickets', label: '1. Select Tickets' },
                { id: 'customer', label: '2. Guest Info' },
                { id: 'review', label: '3. Payment' },
                { id: 'pay', label: '4. Confirmation' },
              ].map((step, idx) => {
                const isActive = portalView === step.id;
                return (
                  <React.Fragment key={step.id}>
                    {idx > 0 && <ChevronRight size={14} className="text-slate-300" />}
                    <span
                      className={`px-3 py-1.5 rounded-xl border text-xs ${
                        isActive
                          ? 'bg-[#0070e0] text-white border-[#0070e0] font-black'
                          : 'bg-slate-50 text-slate-600 border-slate-200 font-bold'
                      }`}
                    >
                      {step.label}
                    </span>
                  </React.Fragment>
                );
              })}
            </div>
          </div>

          {loadingFullEvent ? (
            <div className="flex items-center justify-center p-12 text-slate-500 text-xs font-bold">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#0070e0]" /> Fetching event details & ticket availability...
            </div>
          ) : (
            <>
              {/* STEP 1: SELECT TICKETS / SEAT LAYOUT */}
              {portalView === 'tickets' && (
                <div className="space-y-6">
                  {/* Interactive Seat Layout Canvas (for layout-based events) */}
                  {fullEvent?.is_layout_based && layoutSections.length > 0 ? (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <h4 className="text-sm font-black text-slate-900 uppercase tracking-wider">Interactive Venue Layout Canvas</h4>
                          <p className="text-xs text-slate-500 font-medium mt-0.5">Click any section directly on the layout to select tickets.</p>
                        </div>
                        <span className="text-xs font-black text-purple-700 bg-purple-100 px-3 py-1 rounded-full border border-purple-300">
                          Layout-Based Event
                        </span>
                      </div>

                      {/* Responsive SVG canvas uses the same viewBox strategy as the ticket admin. */}
                      <div className="venue-layout-shell border border-slate-200 rounded-2xl overflow-hidden bg-white p-2 sm:p-4 shadow-sm">
                        <svg
                          viewBox={`${layoutBounds.minX} ${layoutBounds.minY} ${layoutBounds.width} ${layoutBounds.height}`}
                          preserveAspectRatio="xMidYMid meet"
                          className="block w-full h-auto max-h-[calc(100vh-300px)] min-h-[260px] rounded-xl bg-white select-none"
                          role="img"
                          aria-label="Interactive venue layout"
                        >
                          {layoutSections.map((el) => {
                              const isStage = el.type === 'stage';
                              const activeCat = categories.find((c) => c.name === el.name);
                              const avail = activeCat?.available ?? el.available ?? 100;
                              const currentQty = quantities[el.name] || 0;
                              const soldOut = !isStage && avail === 0;

                              return (
                                <g
                                  key={el.id}
                                  onClick={() => !isStage && !soldOut && handleQtyChange(el.name, 1, avail)}
                                  className={!isStage && !soldOut ? 'cursor-pointer transition-opacity hover:opacity-80' : 'pointer-events-none'}
                                >
                                  <rect x={el.x} y={el.y} width={el.width} height={el.height} rx={10}
                                    fill={el.color || (isStage ? '#d4d4d4' : '#3b82f6')}
                                    stroke={el.borderColor || (isStage ? '#a3a3a3' : '#1d4ed8')}
                                    strokeWidth={2} opacity={soldOut ? 0.4 : 1} />
                                  <text x={el.x + el.width / 2} y={el.y + el.height / 2 - (isStage ? 0 : Math.min(el.height * 0.12, 18))}
                                    textAnchor="middle" dominantBaseline="middle" fill={el.textColor || (isStage ? '#111827' : '#fff')}
                                    fontFamily="var(--font-anek-latin)" fontSize={Math.max(12, Math.min(30, (el.fontSize || 18) * 1.25))}
                                    fontWeight="600" className="pointer-events-none">
                                    {el.name}
                                  </text>
                                  {!isStage && (
                                    <text x={el.x + el.width / 2} y={el.y + el.height / 2 + Math.min(el.height * 0.18, 22)}
                                      textAnchor="middle" dominantBaseline="middle" fill={el.textColor || '#fff'}
                                      fontFamily="var(--font-anek-latin)" fontSize={Math.max(10, Math.min(20, (el.fontSize || 14) * 0.85))}
                                      fontWeight="700" className="pointer-events-none">
                                      {soldOut ? 'SOLD OUT' : currentQty > 0 ? `${currentQty} Selected` : `₹${el.price ?? activeCat?.price ?? 0}`}
                                    </text>
                                  )}
                                  {!isStage && currentQty > 0 && (
                                    <g className="pointer-events-none">
                                      <circle cx={el.x + el.width - 14} cy={el.y + 14} r={12} fill="#0f172a" stroke="#fff" />
                                      <text x={el.x + el.width - 14} y={el.y + 14} textAnchor="middle" dominantBaseline="middle" fill="#fff" fontSize="11" fontWeight="700">{currentQty}</text>
                                    </g>
                                  )}
                                </g>
                              );
                            })}
                        </svg>
                      </div>
                    </div>
                  ) : null}

                  {/* Standard Ticket Categories List Pickers */}
                  <div className="space-y-3">
                    <span className="text-xs font-black text-slate-800 uppercase tracking-wider">Select Ticket Tiers</span>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {categories.map((cat) => {
                        const qty = quantities[cat.name] || 0;
                        const avail = cat.available ?? cat.capacity ?? 100;
                        return (
                          <div
                            key={cat.name}
                            className={`p-5 rounded-2xl border transition-all ${
                              qty > 0
                                ? 'border-[#0070e0] bg-[#0070e0]/5 shadow-sm'
                                : 'border-slate-200 bg-white hover:border-slate-300'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <div>
                                <h4 className="text-base font-black text-slate-900">{cat.name}</h4>
                                <div className="text-lg font-black text-[#0070e0] mt-1">₹{cat.price}</div>
                                <div className="text-[11px] text-slate-500 font-bold mt-1">
                                  Available: <span className="text-slate-800 font-black">{avail} tickets</span>
                                </div>
                              </div>

                              {/* Quantity Counter Buttons */}
                              <div className="flex items-center gap-3 bg-slate-100 p-1.5 rounded-xl border border-slate-200">
                                <button
                                  type="button"
                                  onClick={() => handleQtyChange(cat.name, -1, avail)}
                                  disabled={qty <= 0}
                                  className="w-8 h-8 rounded-lg bg-white text-slate-800 font-black text-sm border border-slate-300 disabled:opacity-40 hover:bg-slate-50 transition-all flex items-center justify-center cursor-pointer"
                                >
                                  -
                                </button>
                                <span className="w-6 text-center font-black text-slate-900 text-sm">{qty}</span>
                                <button
                                  type="button"
                                  onClick={() => handleQtyChange(cat.name, 1, avail)}
                                  disabled={qty >= avail}
                                  className="w-8 h-8 rounded-lg bg-[#0070e0] text-white font-black text-sm disabled:opacity-40 hover:bg-[#0060c0] transition-all flex items-center justify-center cursor-pointer shadow-2xs"
                                >
                                  +
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Summary Bar & Next Button */}
                  <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
                    <div>
                      <div className="text-xs text-slate-500 font-bold uppercase tracking-wider">Total Selected</div>
                      <div className="text-2xl font-black text-slate-900 mt-0.5">
                        ₹{orderAmount} <span className="text-xs text-slate-500 font-normal">({selectedItems.reduce((a, b) => a + b.quantity, 0)} tickets)</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={selectedItems.length === 0}
                      onClick={() => setPortalView('customer')}
                      className="flex items-center gap-2 px-6 py-3 rounded-xl bg-[#0070e0] text-white font-black text-xs hover:bg-[#0060c0] disabled:opacity-50 transition-all cursor-pointer shadow-sm"
                    >
                      <span>Continue to Customer Info</span>
                      <ArrowRight size={16} />
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 2: CUSTOMER INFO WITH STRICT +91 & 10-DIGIT VALIDATION */}
              {portalView === 'customer' && (
                <div className="space-y-6 max-w-xl mx-auto py-2">
                  <div className="text-center space-y-1">
                    <h4 className="text-lg font-black text-slate-900">Guest Contact Information</h4>
                    <p className="text-xs text-slate-500 font-bold">Details for issuing the ticket & sending WhatsApp confirmation.</p>
                  </div>

                  <div className="space-y-4">
                    <div>
                      <label className="block text-xs font-black text-slate-700 uppercase tracking-wider mb-1.5">
                        Customer Full Name <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative">
                        <User size={18} className="absolute left-3.5 top-3.5 text-slate-400" />
                        <input
                          type="text"
                          placeholder="e.g. Rahul Sharma"
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          className="w-full h-11 pl-10 pr-4 bg-white border border-slate-300 rounded-xl text-sm font-bold text-slate-900 focus:border-[#0070e0] outline-none shadow-xs"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-black text-slate-700 uppercase tracking-wider mb-1.5">
                        Mobile Number <span className="text-rose-500">*</span> (10 Digits)
                      </label>
                      <div className="flex items-center rounded-xl border border-slate-300 overflow-hidden bg-white focus-within:border-[#0070e0] shadow-xs">
                        <div className="px-3.5 py-3 bg-slate-100 border-r border-slate-200 flex items-center gap-1.5 text-xs font-black text-slate-700 select-none">
                          <Phone size={15} className="text-slate-500" />
                          <span>+91</span>
                        </div>
                        <input
                          type="tel"
                          inputMode="numeric"
                          maxLength={10}
                          placeholder="9876543210"
                          value={customerPhone}
                          onChange={handlePhoneChange}
                          className="w-full h-11 px-3.5 bg-white text-sm font-bold text-slate-900 outline-none"
                        />
                      </div>
                      <p className="text-[11px] text-slate-500 font-medium mt-1">Enter 10-digit mobile number without +91 prefix.</p>
                    </div>

                    <div>
                      <label className="block text-xs font-black text-slate-700 uppercase tracking-wider mb-1.5">
                        Email Address (Optional)
                      </label>
                      <div className="relative">
                        <Mail size={18} className="absolute left-3.5 top-3.5 text-slate-400" />
                        <input
                          type="email"
                          placeholder="e.g. customer@example.com"
                          value={customerEmail}
                          onChange={(e) => setCustomerEmail(e.target.value)}
                          className="w-full h-11 pl-10 pr-4 bg-white border border-slate-300 rounded-xl text-sm font-bold text-slate-900 focus:border-[#0070e0] outline-none shadow-xs"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setPortalView('tickets')}
                      className="px-5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 font-black text-xs hover:bg-slate-50 transition-all cursor-pointer"
                    >
                      Back
                    </button>

                    <button
                      type="button"
                      onClick={handleProceedToPayment}
                      className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#0070e0] text-white font-black text-xs hover:bg-[#0060c0] transition-all cursor-pointer shadow-sm"
                    >
                      <span>Proceed to Payment</span>
                      <ArrowRight size={16} />
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 3: REVIEW & PAYMENT METHOD */}
              {portalView === 'review' && (
                <div className="space-y-6 max-w-xl mx-auto py-2">
                  <div className="text-center space-y-1">
                    <h4 className="text-lg font-black text-slate-900">Review & Payment Method</h4>
                    <p className="text-xs text-slate-500 font-bold">Select how payment was collected for this manual booking.</p>
                  </div>

                  {/* Order Summary Box */}
                  <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3">
                    <span className="text-xs font-black text-slate-700 uppercase tracking-wider">Order Summary</span>
                    {selectedItems.map((item) => (
                      <div key={item.category} className="flex justify-between text-xs font-bold text-slate-800">
                        <span>{item.category} ({item.quantity}x)</span>
                        <span className="font-black text-slate-900">₹{item.total}</span>
                      </div>
                    ))}
                    <div className="flex justify-between text-xs font-bold text-slate-600">
                      <span>Booking Fee (6% incl. GST)</span>
                      <span className="font-black text-slate-700">₹{bookingFee.toFixed(2)}</span>
                    </div>
                    <div className="pt-2 border-t border-slate-200 flex justify-between text-sm font-black text-slate-900">
                      <span>Grand Total</span>
                      <span className="text-lg text-[#0070e0]">₹{grandTotal.toFixed(2)}</span>
                    </div>
                  </div>

                  {/* Customer Preview */}
                  <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-800 flex justify-between">
                    <span>Customer: <span className="text-slate-900 font-black">{customerName}</span></span>
                    <span>Phone: <span className="text-[#0070e0] font-black">+91 {customerPhone}</span></span>
                  </div>

                  {/* Payment Mode Selection */}
                  <div className="space-y-3">
                    <span className="text-xs font-black text-slate-700 uppercase tracking-wider">Select Payment Type</span>
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => setPaymentMethod('offline')}
                        className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                          paymentMethod === 'offline'
                            ? 'border-[#0070e0] bg-[#0070e0]/5 shadow-xs'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <DollarSign className={`h-6 w-6 mb-2 ${paymentMethod === 'offline' ? 'text-[#0070e0]' : 'text-slate-400'}`} />
                        <div className="font-black text-xs text-slate-900">Offline Payment</div>
                        <div className="text-[11px] text-slate-500 font-medium mt-0.5">Cash, UPI, POS, Card on Counter</div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPaymentMethod('online')}
                        className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                          paymentMethod === 'online'
                            ? 'border-[#0070e0] bg-[#0070e0]/5 shadow-xs'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <CreditCard className={`h-6 w-6 mb-2 ${paymentMethod === 'online' ? 'text-[#0070e0]' : 'text-slate-400'}`} />
                        <div className="font-black text-xs text-slate-900">Razorpay Payment Link</div>
                        <div className="text-[11px] text-slate-500 font-medium mt-0.5">Generate online payment link</div>
                      </button>
                    </div>
                  </div>

                  {/* Offline Mode Details */}
                  {paymentMethod === 'offline' && (
                    <div className="space-y-3 p-4 bg-slate-50 rounded-2xl border border-slate-200">
                      <div>
                        <label className="block text-xs font-black text-slate-700 uppercase tracking-wider mb-1.5">Offline Payment Mode</label>
                        <select
                          value={offlinePaymentMode}
                          onChange={(e) => setOfflinePaymentMode(e.target.value)}
                          className="w-full h-10 px-3.5 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none"
                        >
                          <option value="cash">Cash</option>
                          <option value="upi">UPI (GPay / PhonePe)</option>
                          <option value="card">Card Reader / POS</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-black text-slate-700 uppercase tracking-wider mb-1.5">Transaction / Reference ID (Optional)</label>
                        <input
                          type="text"
                          placeholder="e.g. UPI-REF-9988123"
                          value={transactionId}
                          onChange={(e) => setTransactionId(e.target.value)}
                          className="w-full h-10 px-3.5 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none"
                        />
                      </div>
                    </div>
                  )}

                  <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setPortalView('customer')}
                      className="px-5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 font-black text-xs hover:bg-slate-50 transition-all cursor-pointer"
                    >
                      Back
                    </button>

                    <button
                      type="button"
                      disabled={bookingCreating}
                      onClick={handleCreateBooking}
                      className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#0070e0] text-white font-black text-xs hover:bg-[#0060c0] disabled:opacity-50 transition-all cursor-pointer shadow-sm"
                    >
                      {bookingCreating ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Issuing Ticket...</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="h-4 w-4" />
                          <span>Confirm & Issue Ticket</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 4: BOOKING CONFIRMATION & RECEIPT */}
              {portalView === 'pay' && bookingResult && (
                <div className="space-y-6 max-w-lg mx-auto py-2 text-center">
                  <div className="inline-flex p-3 rounded-full bg-emerald-100 text-emerald-600 mb-1">
                    <CheckCircle2 size={40} />
                  </div>
                  <div>
                    <h4 className="text-xl font-black text-slate-900">Manual Booking Confirmed!</h4>
                    <p className="text-xs text-slate-500 font-bold mt-1">Ticket has been issued successfully.</p>
                  </div>

                  {/* Ticket Details Card */}
                  <div className="bg-slate-50 p-6 rounded-2xl border border-slate-200 text-left space-y-4 shadow-xs">
                    <div className="flex justify-between items-center pb-3 border-b border-slate-200">
                      <span className="text-xs font-black text-slate-500 uppercase tracking-wider">Booking ID</span>
                      <span className="font-mono text-sm font-black text-slate-900">{bookingResult.booking_id}</span>
                    </div>

                    <div className="flex justify-between items-center text-xs font-bold text-slate-800">
                      <span>Customer</span>
                      <span className="font-black text-slate-900">{customerName} (+91 {customerPhone})</span>
                    </div>

                    <div className="flex justify-between items-center text-xs font-bold text-slate-800">
                      <span>Total Amount</span>
                      <span className="font-black text-[#0070e0] text-sm">₹{bookingResult.grand_total}</span>
                    </div>

                    {/* QR Code Image Preview (Always shown below Total Amount) */}
                    <div className="pt-3 border-t border-slate-200 flex flex-col items-center justify-center">
                      <span className="text-xs font-black text-slate-600 uppercase tracking-wider mb-2">Ticket QR Code</span>
                      <img
                        src={
                          bookingResult.qr_cloudinary_url ||
                          bookingResult.qr_image_url ||
                          `https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=${encodeURIComponent(`https://ticpin.in/ticket/${bookingResult.booking_id}`)}`
                        }
                        alt="Ticket QR Code"
                        className="w-40 h-40 object-contain rounded-xl border border-slate-300 bg-white p-2 shadow-xs"
                      />
                    </div>
                  </div>

                  <div className="pt-4 border-t border-slate-200">
                    <button
                      type="button"
                      onClick={() => setSubTab('bookings')}
                      className="px-6 py-2.5 rounded-xl bg-[#0070e0] text-white text-xs font-black hover:bg-[#0060c0] transition-all cursor-pointer shadow-sm"
                    >
                      Return to Bookings Directory
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* RAZORPAY PAYMENT POLLING OVERLAY MODAL */}
      {isPollingRazorpay && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-slate-200 shadow-2xl text-center space-y-5">
            <div className="inline-flex p-3 rounded-full bg-[#0070e0]/10 text-[#0070e0]">
              <Loader2 className="h-8 w-8 animate-spin" />
            </div>
            <div>
              <h3 className="text-xl font-black text-slate-900">Waiting for Razorpay Payment...</h3>
              <p className="text-xs text-slate-500 font-bold mt-1">
                A Razorpay payment link was opened in a new tab. Please complete the payment.
              </p>
            </div>

            {pendingPaymentUrl && (
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 break-all text-left">
                <span className="text-slate-500 block mb-1">Payment Link:</span>
                <a
                  href={pendingPaymentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#0070e0] underline hover:text-[#0050b0] flex items-center gap-1 font-mono text-[11px]"
                >
                  {pendingPaymentUrl} <ExternalLink size={12} />
                </a>
              </div>
            )}

            <div className="space-y-2 pt-2">
              {pendingPaymentUrl && (
                <button
                  type="button"
                  onClick={() => window.open(pendingPaymentUrl, '_blank')}
                  className="w-full py-2.5 rounded-xl bg-[#0070e0] hover:bg-[#0060c0] text-white text-xs font-black transition-all cursor-pointer shadow-xs flex items-center justify-center gap-2"
                >
                  <ExternalLink size={14} /> Open Payment Link Again
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  if (!pendingManualId) return;
                  try {
                    const res = await manualBookingApi.checkPayment(pendingManualId);
                    if (res.status === 'booked' || res.status === 'confirmed' || res.status === 'Paid') {
                      setIsPollingRazorpay(false);
                      setPortalView('pay');
                      setActionSuccessMessage('Payment verified! Booking confirmed.');
                      fetchBookingsList();
                    } else {
                      setError('Payment not detected yet. Please complete the payment on Razorpay.');
                    }
                  } catch (err: any) {
                    setError(err.message || 'Payment check failed');
                  }
                }}
                className="w-full py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-black transition-all cursor-pointer shadow-2xs"
              >
                Check Payment Status Now
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsPollingRazorpay(false);
                  setPendingManualId(null);
                  setPendingPaymentUrl(null);
                }}
                className="w-full py-2 text-xs font-bold text-rose-600 hover:text-rose-800 transition-colors cursor-pointer"
              >
                Cancel / Change Payment Method
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VIEW BOOKING DETAILS MODAL */}
      {selectedBookingModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-slate-200 shadow-2xl space-y-5 relative">
            <button
              onClick={() => setSelectedBookingModal(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <XCircle className="h-6 w-6" />
            </button>

            <div className="text-left space-y-1">
              <span className="text-[11px] font-black text-[#0070e0] uppercase tracking-wider">Manual Booking Details</span>
              <h3 className="text-xl font-black text-slate-900 font-mono">{selectedBookingModal.booking_id}</h3>
            </div>

            <div className="space-y-3 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs font-bold text-slate-800">
              <div className="flex justify-between">
                <span className="text-slate-500">Customer Name</span>
                <span className="text-slate-900 font-black">{selectedBookingModal.customer_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Customer Phone</span>
                <span className="text-slate-900 font-black">{selectedBookingModal.customer_phone}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Grand Total</span>
                <span className="text-[#0070e0] font-black">₹{selectedBookingModal.grand_total}</span>
              </div>
              {selectedBookingModal.discount_amount && selectedBookingModal.discount_amount > 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Discount Applied</span>
                  <span className="text-emerald-600 font-black">-₹{selectedBookingModal.discount_amount}</span>
                </div>
              )}
              {selectedBookingModal.offer_title && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Offer</span>
                  <span className="text-purple-600 font-black">{selectedBookingModal.offer_title}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-500">Payment Status</span>
                <span className={`font-black uppercase text-xs ${selectedBookingModal.status === 'booked' || selectedBookingModal.status === 'Paid' ? 'text-emerald-600' : 'text-amber-600'}`}>
                  {selectedBookingModal.status}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Check-in Status</span>
                <span className="text-slate-900 font-black">{selectedBookingModal.verified_status || 'Not scanned'}</span>
              </div>
            </div>

            {/* Pending Payment Actions */}
            {selectedBookingModal.status === 'pending' && (
              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-xs font-bold text-amber-900 space-y-2">
                <p>Payment is currently pending for this Razorpay booking link.</p>
                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  {selectedBookingModal.payment_link_url && (
                    <button
                      type="button"
                      onClick={() => window.open(selectedBookingModal.payment_link_url, '_blank')}
                      className="flex-1 py-2 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <ExternalLink size={13} /> Pay Now
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const res = await manualBookingApi.checkPayment(selectedBookingModal.id);
                        if (res.status === 'booked' || res.status === 'confirmed' || res.status === 'Paid') {
                          setActionSuccessMessage('Payment verified! Booking updated to Booked and confirmation sent.');
                          setSelectedBookingModal(null);
                          fetchBookingsList();
                        } else {
                          setError('Payment is still pending on Razorpay.');
                        }
                      } catch (err: any) {
                        setError(err.message || 'Failed to check payment status');
                      }
                    }}
                    className="flex-1 py-2 px-3 rounded-lg border border-amber-300 bg-white hover:bg-amber-100 text-amber-900 font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw size={13} /> Check Status
                  </button>
                </div>
              </div>
            )}

            {/* QR Code in Modal */}
            {(selectedBookingModal.qr_cloudinary_url || selectedBookingModal.qr_image_url) ? (
              <div className="flex flex-col items-center justify-center py-2">
                <span className="text-xs font-black text-slate-600 uppercase tracking-wider mb-2">Ticket QR Code</span>
                <img
                  src={selectedBookingModal.qr_cloudinary_url || selectedBookingModal.qr_image_url}
                  alt="Ticket QR Code"
                  className="w-40 h-40 object-contain rounded-xl border border-slate-300 bg-white p-2 shadow-sm"
                />
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-4 text-slate-400">
                <QrCode className="h-10 w-10 text-slate-300 mb-1" />
                <span className="text-xs font-bold">QR code image not generated</span>
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <button
                onClick={() => setSelectedBookingModal(null)}
                className="px-5 py-2 rounded-xl bg-slate-900 text-white font-black text-xs hover:bg-slate-800 transition-all cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
