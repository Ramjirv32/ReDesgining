'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Search, Plus, Trash2, Mail, User, Calendar, MapPin, Loader2, Ticket,
  CheckCircle2, XCircle, Clock, ArrowLeft, Send, QrCode, Printer, Smartphone,
  CreditCard, DollarSign, Building2, Tag, ChevronDown, ChevronRight, RefreshCw, Eye, ExternalLink, MessageSquare, Maximize2
} from 'lucide-react';
import {
  manualBookingApi,
  ManualBookingAdmin,
  ManualBookingEvent,
  ManualBookingWithStatus,
  TicketCategory,
  ManualBookingTicketItem
} from '@/lib/api/manualBooking';

const BOOKING_FEE = 0;

function formatMoney(n: number) {
  return `₹${n.toFixed(2)}`;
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

export default function ManualBookingPanel() {
  const [search, setSearch] = useState('');
  const [events, setEvents] = useState<ManualBookingEvent[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<ManualBookingEvent | null>(null);
  const [fullEvent, setFullEvent] = useState<ManualBookingEvent | null>(null);
  const [loadingFullEvent, setLoadingFullEvent] = useState(false);

  const [subTab, setSubTab] = useState<'create_booking' | 'admins' | 'bookings'>('create_booking');

  // Admins state
  const [admins, setAdmins] = useState<ManualBookingAdmin[]>([]);
  const [loadingAdmins, setLoadingAdmins] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ email: '', name: '' });
  const [creating, setCreating] = useState(false);

  // Bookings state
  const [bookings, setBookings] = useState<ManualBookingWithStatus[]>([]);
  const [loadingBookings, setLoadingBookings] = useState(false);
  const [selectedBookingModal, setSelectedBookingModal] = useState<ManualBookingWithStatus | null>(null);

  // Booking Portal Flow State
  const [portalView, setPortalView] = useState<'tickets' | 'customer' | 'review' | 'pay'>('tickets');
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'online' | 'offline'>('online');
  const [offlinePaymentMode, setOfflinePaymentMode] = useState<string>('cash');
  const [transactionId, setTransactionId] = useState<string>('');
  const [showGstDetails, setShowGstDetails] = useState<boolean>(false);

  // In-Page Razorpay Card Modal State
  const [showRazorpayModal, setShowRazorpayModal] = useState<boolean>(false);

  const [bookingCreating, setBookingCreating] = useState(false);
  const [bookingResult, setBookingResult] = useState<{
    manual_booking_id: string;
    booking_id: string;
    grand_total: number;
    payment_link_url: string;
    qr_image_url: string;
    qr_cloudinary_url: string;
    status?: string;
  } | null>(null);
  const [paymentStatus, setPaymentStatus] = useState<string>('pending');
  const [error, setError] = useState<string | null>(null);
  const [actionSuccessMessage, setActionSuccessMessage] = useState<string | null>(null);

  // Load event list
  useEffect(() => {
    setLoadingEvents(true);
    manualBookingApi
      .listEvents(search)
      .then((res) => setEvents(res.data ?? []))
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoadingEvents(false));
  }, [search]);

  // Load detailed event data when selectedEvent changes
  useEffect(() => {
    if (!selectedEvent) {
      setFullEvent(null);
      return;
    }
    setLoadingFullEvent(true);
    manualBookingApi
      .getEvent(selectedEvent.id)
      .then((res) => setFullEvent(res.data ?? selectedEvent))
      .catch(() => setFullEvent(selectedEvent))
      .finally(() => setLoadingFullEvent(false));
  }, [selectedEvent]);

  // Load admins when subTab === 'admins'
  useEffect(() => {
    if (!selectedEvent || subTab !== 'admins') return;
    setLoadingAdmins(true);
    manualBookingApi
      .listAdmins(selectedEvent.id)
      .then((res) => setAdmins(res.data ?? []))
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoadingAdmins(false));
  }, [selectedEvent, subTab]);

  // Load bookings when subTab === 'bookings'
  useEffect(() => {
    if (!selectedEvent || subTab !== 'bookings') return;
    setLoadingBookings(true);
    manualBookingApi
      .listBookings(selectedEvent.id)
      .then((res) => setBookings(res.data ?? []))
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoadingBookings(false));
  }, [selectedEvent, subTab]);

  // Poll payment status if in 'pay' view or if Razorpay modal is open
  useEffect(() => {
    if (portalView !== 'pay' || !bookingResult || paymentStatus === 'booked') return;
    const id = bookingResult.manual_booking_id;
    const interval = setInterval(() => {
      manualBookingApi
        .checkPayment(null, id)
        .then((r) => {
          if (r.status === 'booked' || r.status === 'confirmed' || r.payment_id) {
            setPaymentStatus('booked');
            setShowRazorpayModal(false);
            setActionSuccessMessage('🎉 Payment Confirmed via Razorpay!');
            clearInterval(interval);
          }
        })
        .catch(() => { });
    }, 3000);
    return () => clearInterval(interval);
  }, [portalView, bookingResult, paymentStatus]);

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvent || !form.email) return;
    setCreating(true);
    setError(null);
    try {
      const res = await manualBookingApi.createAdmin(selectedEvent.id, form);
      setAdmins((prev) => [res.admin, ...prev]);
      setForm({ email: '', name: '' });
      setShowCreate(false);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteAdmin = async (id: string) => {
    setDeletingId(id);
    try {
      await manualBookingApi.deleteAdmin(id);
      setAdmins((prev) => prev.filter((a) => a.id !== id));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setDeletingId(null);
    }
  };

  // Active Ticket Categories calculation (supports both layout-based & non-layout)
  const activeCategories = useMemo<TicketOption[]>(() => {
    const ev = fullEvent || selectedEvent;
    if (!ev) return [];
    if (ev.is_layout_based && ev.layout_json) {
      try {
        const layout = JSON.parse(ev.layout_json) as { elements?: LayoutElement[] };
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
        // fallback to ticket_categories
      }
    }
    return (ev.ticket_categories || []).map((cat, i) => ({
      id: String(i),
      name: cat.name,
      price: cat.price,
      capacity: cat.capacity,
      available: cat.available ?? cat.capacity,
      color: '#f3f4f6',
      borderColor: '#d1d5db',
      textColor: '#111827',
    }));
  }, [fullEvent, selectedEvent]);

  const selectedTickets = useMemo(() => {
    return activeCategories
      .map((cat) => ({ ...cat, quantity: quantities[cat.name] || 0 }))
      .filter((t) => t.quantity > 0);
  }, [activeCategories, quantities]);

  const subtotal = useMemo(() => selectedTickets.reduce((sum, t) => sum + t.price * t.quantity, 0), [selectedTickets]);
  const grandTotal = subtotal + BOOKING_FEE;

  const addTicket = (name: string) => {
    const cat = activeCategories.find((c) => c.name === name);
    if (!cat) return;
    const current = quantities[name] || 0;
    if (current >= cat.available) return;
    setQuantities((q) => ({ ...q, [name]: current + 1 }));
  };

  const removeTicket = (name: string) => {
    const current = quantities[name] || 0;
    if (current === 0) return;
    setQuantities((q) => ({ ...q, [name]: current - 1 }));
  };

  const layoutSections = useMemo<LayoutElement[]>(() => {
    const ev = fullEvent || selectedEvent;
    if (!ev || !ev.is_layout_based || !ev.layout_json) return [];
    try {
      const layout = JSON.parse(ev.layout_json) as { elements?: LayoutElement[] };
      if (!layout || !Array.isArray(layout.elements)) return [];
      return layout.elements.filter((el) => el.visible !== false);
    } catch {
      return [];
    }
  }, [fullEvent, selectedEvent]);

  const canvasWidth = 1600;
  const canvasHeight = 1200;

  const createBooking = async () => {
    const ev = fullEvent || selectedEvent;
    if (!ev || selectedTickets.length === 0 || !customerName || !customerPhone) return;
    setBookingCreating(true);
    setError(null);
    const token = typeof window !== 'undefined'
      ? window.sessionStorage.getItem('ticpin_newadmin_token') || window.localStorage.getItem('ticpin_newadmin_token')
      : null;
    try {
      const res = await manualBookingApi.createBooking(token, ev.id, {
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
        setShowRazorpayModal(false);
      } else {
        setPaymentStatus('pending');
        // Auto-open in-page Razorpay popup card for online payment!
        if (paymentMethod === 'online' && res.payment_link_url) {
          setShowRazorpayModal(true);
        }
      }
      setPortalView('pay');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBookingCreating(false);
    }
  };

  const sendToWhatsApp = (phone: string, bookingId: string, qrUrl?: string, eventName?: string) => {
    let cleanPhone = phone.replace(/\D/g, '');
    if (cleanPhone.length === 10) cleanPhone = '91' + cleanPhone;
    const qr = qrUrl || `https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=${encodeURIComponent('https://ticpin.in/ticket/' + bookingId)}`;
    const message = `Hi! Here is your ticket for ${eventName || selectedEvent?.name || 'Ticpin Event'}.\nBooking ID: ${bookingId}\nTicket QR:\n${qr}`;

    const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
    const url = isMobile
      ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`
      : `https://web.whatsapp.com/send?phone=${cleanPhone}&text=${encodeURIComponent(message)}`;

    window.open(url, '_blank');
  };

  const sendWhatsAppDirect = async (manualBookingId: string) => {
    try {
      setActionSuccessMessage(null);
      setError(null);
      const token = typeof window !== 'undefined'
        ? window.sessionStorage.getItem('ticpin_newadmin_token') || window.localStorage.getItem('ticpin_newadmin_token')
        : null;
      await manualBookingApi.sendWhatsApp(token, manualBookingId);
      setActionSuccessMessage('✅ Ticket QR photo message sent directly to customer WhatsApp via Twilio!');
    } catch (err: any) {
      setError(err.message || 'Failed to send WhatsApp message');
    }
  };

  const resetBookingPortal = () => {
    setQuantities({});
    setCustomerName('');
    setCustomerPhone('');
    setCustomerEmail('');
    setPaymentMethod('online');
    setOfflinePaymentMode('cash');
    setTransactionId('');
    setBookingResult(null);
    setPaymentStatus('pending');
    setShowRazorpayModal(false);
    setError(null);
    setActionSuccessMessage(null);
    if (selectedEvent) {
      manualBookingApi.getEvent(selectedEvent.id).then((r) => {
        if (r.data) setFullEvent(r.data);
      }).catch(() => { });
    }
    setPortalView('tickets');
  };

  const filteredEvents = useMemo(
    () => events.filter((ev) => ev.name.toLowerCase().includes(search.toLowerCase()) || ev.city.toLowerCase().includes(search.toLowerCase())),
    [events, search]
  );

  const activeEv = fullEvent || selectedEvent;

  return (
    <div className="h-full space-y-5 overflow-y-auto p-6 bg-[#f8fafc]">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold text-[#213844]">Manual Booking Console</h2>
        <p className="text-sm text-[#607986]">
          Book layout-based & standard tickets for customers, issue direct payment receipts/QR codes, and manage sub-admins.
        </p>
      </div>

      {error && (
        <div className="rounded-sm border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center justify-between">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-xs font-bold text-red-700 hover:underline ml-2">Dismiss</button>
        </div>
      )}

      {actionSuccessMessage && (
        <div className="rounded-sm border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700 flex items-center justify-between">
          <span>{actionSuccessMessage}</span>
          <button onClick={() => setActionSuccessMessage(null)} className="text-xs font-bold text-green-700 hover:underline ml-2">Dismiss</button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Left Column: Event List */}
        <div className="rounded-sm border border-[#d5dee5] bg-white shadow-sm lg:col-span-1 flex flex-col h-[780px]">
          <div className="border-b border-[#d5dee5] p-4 bg-[#fbfcfd]">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7f96a2]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search approved events..."
                className="h-10 w-full rounded-sm border border-[#d4dbe0] bg-white pl-10 pr-3 text-sm outline-none focus:border-[#2b5263]"
              />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-[#eef3f6]">
            {loadingEvents ? (
              <div className="flex items-center justify-center p-8 text-[#607986]">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading events...
              </div>
            ) : filteredEvents.length === 0 ? (
              <div className="p-6 text-sm text-[#607986]">No events found.</div>
            ) : (
              filteredEvents.map((ev) => {
                const isSelected = selectedEvent?.id === ev.id;
                const isEnded = (() => {
                  if (!ev.date) return false;
                  try {
                    const d = new Date(ev.date);
                    d.setHours(23, 59, 59, 999);
                    return new Date() > d;
                  } catch {
                    return false;
                  }
                })();
                return (
                  <button
                    key={ev.id}
                    onClick={() => {
                      setSelectedEvent(ev);
                      setShowCreate(false);
                      setError(null);
                      setActionSuccessMessage(null);
                      setQuantities({});
                      setPortalView('tickets');
                    }}
                    className={`w-full p-4 text-left transition-colors hover:bg-[#fbfcfd] ${isSelected ? 'bg-[#eef3f6] border-l-4 border-l-[#2b5263]' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-[#213844] text-sm leading-tight">{ev.name}</div>
                      <div className="flex items-center gap-1 shrink-0">
                        {isEnded && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-red-100 text-red-700 border border-red-200">
                            Ended
                          </span>
                        )}
                        {ev.is_layout_based && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-purple-100 text-purple-700 border border-purple-200">
                            Layout
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="mt-1 flex items-center gap-3 text-xs text-[#607986]">
                      <span className="flex items-center gap-1"><Calendar className="h-3 w-3" /> {ev.date}</span>
                      <span className="flex items-center gap-1"><MapPin className="h-3 w-3" /> {ev.city || ev.venue_name}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Main Content (Portal Wizard / Admins / Bookings) */}
        <div className="rounded-sm border border-[#d5dee5] bg-white shadow-sm lg:col-span-2 flex flex-col h-[780px] overflow-hidden">
          {/* Header & Sub-tabs */}
          <div className="flex flex-wrap items-center justify-between border-b border-[#d5dee5] p-4 bg-[#fbfcfd] gap-3 shrink-0">
            <div>
              <h3 className="font-semibold text-[#213844] text-base flex items-center gap-2">
                {selectedEvent ? selectedEvent.name : 'Select an Event'}
                {selectedEvent && (() => {
                  if (!selectedEvent.date) return false;
                  try {
                    const d = new Date(selectedEvent.date);
                    d.setHours(23, 59, 59, 999);
                    return new Date() > d;
                  } catch { return false; }
                })() ? (
                  <span className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 px-2 py-0.5 rounded">
                    Event Ended
                  </span>
                ) : activeEv?.is_layout_based ? (
                  <span className="text-xs font-normal text-purple-700 bg-purple-50 border border-purple-200 px-2 py-0.5 rounded">
                    Layout-based Seating
                  </span>
                ) : selectedEvent ? (
                  <span className="text-xs font-normal text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                    Standard Tickets
                  </span>
                ) : null}
              </h3>
              <p className="text-xs text-[#607986]">
                {selectedEvent ? `${selectedEvent.date} • ${selectedEvent.venue_name}, ${selectedEvent.city}` : 'Choose an event from the list on the left to start.'}
              </p>
            </div>

            {selectedEvent && (
              <div className="flex gap-1 rounded bg-[#eef3f6] p-1 border border-[#d5dee5]">
                <button
                  onClick={() => setSubTab('create_booking')}
                  className={`rounded px-3 py-1.5 text-xs font-medium transition-colors flex items-center gap-1.5 ${subTab === 'create_booking' ? 'bg-[#2b5263] text-white shadow-sm font-semibold' : 'text-[#607986] hover:text-[#213844]'}`}
                >
                  <Ticket className="h-3.5 w-3.5" /> Book Ticket
                </button>
                <button
                  onClick={() => setSubTab('bookings')}
                  className={`rounded px-3 py-1.5 text-xs font-medium transition-colors flex items-center gap-1.5 ${subTab === 'bookings' ? 'bg-[#2b5263] text-white shadow-sm font-semibold' : 'text-[#607986] hover:text-[#213844]'}`}
                >
                  <Eye className="h-3.5 w-3.5" /> View Bookings
                </button>
                <button
                  onClick={() => setSubTab('admins')}
                  className={`rounded px-3 py-1.5 text-xs font-medium transition-colors flex items-center gap-1.5 ${subTab === 'admins' ? 'bg-[#2b5263] text-white shadow-sm font-semibold' : 'text-[#607986] hover:text-[#213844]'}`}
                >
                  <User className="h-3.5 w-3.5" /> Admins
                </button>
              </div>
            )}
          </div>

          {!selectedEvent ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-[#607986]">
              <Ticket className="h-12 w-12 text-[#9bb0bc] mb-3 stroke-[1.5]" />
              <p className="font-semibold text-base text-[#213844]">No Event Selected</p>
              <p className="text-sm max-w-sm mt-1">Please select an event from the left panel to issue tickets or view bookings.</p>
            </div>
          ) : subTab === 'create_booking' && (() => {
            if (!selectedEvent.date) return false;
            try {
              const d = new Date(selectedEvent.date);
              d.setHours(23, 59, 59, 999);
              return new Date() > d;
            } catch { return false; }
          })() ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-slate-50">
              <XCircle className="h-12 w-12 text-red-500 mb-3" />
              <h4 className="font-semibold text-lg text-slate-800">Event Date Has Passed</h4>
              <p className="text-sm text-slate-600 max-w-md mt-1">
                This event ended on <strong>{selectedEvent.date}</strong>. Manual ticket creation and seating bookings are closed for past events.
              </p>
              <button
                onClick={() => setSubTab('bookings')}
                className="mt-4 px-5 py-2 bg-[#2b5263] hover:bg-[#1f3b47] text-white rounded text-xs font-semibold shadow-sm transition-colors"
              >
                View Existing Bookings
              </button>
            </div>
          ) : subTab === 'create_booking' ? (
            /* SUBTAB 1: CREATE BOOKING PORTAL WIZARD */
            <div className="flex-1 flex flex-col overflow-hidden bg-white">
              {/* Wizard Steps Header */}
              <div className="border-b border-[#eef3f6] bg-[#fdfefe] px-6 py-3 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2">
                  <span className={`h-6 w-6 rounded-full text-xs font-bold flex items-center justify-center ${portalView === 'tickets' ? 'bg-[#2b5263] text-white' : 'bg-gray-100 text-gray-600'}`}>1</span>
                  <span className={`text-xs font-semibold ${portalView === 'tickets' ? 'text-[#213844]' : 'text-gray-400'}`}>Select Tickets</span>
                  <ChevronRight className="h-3.5 w-3.5 text-gray-300" />
                  <span className={`h-6 w-6 rounded-full text-xs font-bold flex items-center justify-center ${portalView === 'customer' ? 'bg-[#2b5263] text-white' : 'bg-gray-100 text-gray-600'}`}>2</span>
                  <span className={`text-xs font-semibold ${portalView === 'customer' ? 'text-[#213844]' : 'text-gray-400'}`}>Customer Details</span>
                  <ChevronRight className="h-3.5 w-3.5 text-gray-300" />
                  <span className={`h-6 w-6 rounded-full text-xs font-bold flex items-center justify-center ${portalView === 'review' ? 'bg-[#2b5263] text-white' : 'bg-gray-100 text-gray-600'}`}>3</span>
                  <span className={`text-xs font-semibold ${portalView === 'review' ? 'text-[#213844]' : 'text-gray-400'}`}>Review Order</span>
                  <ChevronRight className="h-3.5 w-3.5 text-gray-300" />
                  <span className={`h-6 w-6 rounded-full text-xs font-bold flex items-center justify-center ${portalView === 'pay' ? 'bg-green-600 text-white' : 'bg-gray-100 text-gray-600'}`}>4</span>
                  <span className={`text-xs font-semibold ${portalView === 'pay' ? 'text-[#213844]' : 'text-gray-400'}`}>Receipt & QR</span>
                </div>

                {portalView !== 'tickets' && (
                  <button
                    onClick={() => {
                      if (portalView === 'customer') setPortalView('tickets');
                      else if (portalView === 'review') setPortalView('customer');
                      else if (portalView === 'pay') setPortalView('customer');
                    }}
                    className="flex items-center gap-1 text-xs font-semibold text-[#2b5263] hover:underline"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" /> Back
                  </button>
                )}
              </div>

              {/* Wizard Content Body */}
              <div className="flex-1 overflow-y-auto p-6 space-y-6">
                {/* STEP 1: CHOOSE TICKETS */}
                {portalView === 'tickets' && (
                  <div className="space-y-5">
                    {loadingFullEvent ? (
                      <div className="flex items-center justify-center py-12 text-[#607986]">
                        <Loader2 className="h-5 w-5 animate-spin mr-2" /> Loading event categories & layout...
                      </div>
                    ) : activeEv?.is_layout_based ? (
                      /* Layout-Based Event Ticket Selector */
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <h4 className="text-sm font-semibold text-[#213844]">Interactive Layout Canvas & Sections</h4>
                          <span className="text-xs text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-200 font-medium">
                            Layout-Based Seating
                          </span>
                        </div>

                        {/* Layout Canvas View */}
                        <div className="border border-gray-200 rounded-lg overflow-hidden bg-white shadow-inner">
                          <div className="relative w-full" style={{ paddingTop: `${(canvasHeight / canvasWidth) * 100}%` }}>
                            <div className="absolute inset-0 p-2">
                              {layoutSections.map((el) => {
                                const isStage = el.type === 'stage';
                                const isCat = activeCategories.some((c) => c.name === el.name);
                                const currentQty = quantities[el.name] || 0;
                                const activeCat = activeCategories.find((c) => c.name === el.name);
                                const soldOut = isCat && (activeCat ? activeCat.available === 0 : (el.available === 0));
                                return (
                                  <button
                                    key={el.id}
                                    type="button"
                                    onClick={() => !isStage && !soldOut && addTicket(el.name)}
                                    disabled={isStage || soldOut}
                                    className="absolute flex flex-col items-center justify-center overflow-hidden border-2 transition-all active:scale-95 disabled:cursor-not-allowed rounded-md shadow-sm"
                                    style={{
                                      left: `${(el.x / canvasWidth) * 100}%`,
                                      top: `${(el.y / canvasHeight) * 100}%`,
                                      width: `${(el.width / canvasWidth) * 100}%`,
                                      height: `${(el.height / canvasHeight) * 100}%`,
                                      backgroundColor: el.color || '#ffffff',
                                      borderColor: el.borderColor || '#000000',
                                      color: el.textColor || '#000000',
                                      fontSize: Math.min(14, el.fontSize ? el.fontSize / 2 : 12),
                                      opacity: soldOut ? 0.5 : 1,
                                    }}
                                  >
                                    <div className="font-bold leading-tight text-center px-1 w-full truncate">{el.name}</div>
                                    {!isStage && isCat && (
                                      <div className="mt-0.5 text-[11px] font-semibold leading-none">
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
                        </div>

                        {/* Layout Categories List Pickers */}
                        <div className="space-y-3 pt-2">
                          <h5 className="text-xs font-semibold text-[#607986] uppercase tracking-wider">Available Layout Categories</h5>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {activeCategories.map((cat) => {
                              const current = quantities[cat.name] || 0;
                              const soldOut = cat.available === 0;
                              return (
                                <div
                                  key={cat.id}
                                  className="flex items-center justify-between rounded-lg border p-3.5 shadow-sm transition-all"
                                  style={{ backgroundColor: cat.color, borderColor: cat.borderColor, color: cat.textColor }}
                                >
                                  <div>
                                    <div className="font-bold text-sm">{cat.name}</div>
                                    <div className="text-xs font-medium opacity-90">
                                      {soldOut ? <span className="font-bold text-red-600">SOLD OUT</span> : `${cat.available} available`} &middot; {formatMoney(cat.price)}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => removeTicket(cat.name)}
                                      disabled={current === 0}
                                      className="h-8 w-8 rounded bg-white/90 text-black font-bold active:scale-95 disabled:opacity-30 flex items-center justify-center border shadow-xs"
                                    >
                                      −
                                    </button>
                                    <span className="w-5 text-center font-extrabold text-sm">{current}</span>
                                    <button
                                      type="button"
                                      onClick={() => addTicket(cat.name)}
                                      disabled={soldOut || current >= cat.available}
                                      className="h-8 w-8 rounded bg-white/90 text-black font-bold active:scale-95 disabled:opacity-30 flex items-center justify-center border shadow-xs"
                                    >
                                      +
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    ) : (
                      /* Non-Layout Event Standard Ticket Selector */
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <h4 className="text-sm font-semibold text-[#213844]">Standard Ticket Categories</h4>
                          <span className="text-xs text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200 font-medium">
                            Non-Layout Event
                          </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {activeCategories.map((cat) => {
                            const current = quantities[cat.name] || 0;
                            const soldOut = cat.available === 0;
                            return (
                              <div
                                key={cat.id}
                                className={`flex items-center justify-between rounded-lg border p-4 shadow-sm transition-all ${soldOut ? 'border-red-200 bg-red-50/50' : 'border-gray-200 bg-white'}`}
                              >
                                <div>
                                  <div className="font-bold text-sm text-[#213844]">{cat.name}</div>
                                  <div className="text-xs font-semibold text-[#2b5263] flex items-center gap-1.5 mt-1">
                                    <span>{formatMoney(cat.price)}</span>
                                    <span>&middot;</span>
                                    {soldOut ? (
                                      <span className="text-red-700 font-bold text-[10px] bg-red-100 px-2 py-0.5 rounded border border-red-200 uppercase">
                                        SOLD OUT
                                      </span>
                                    ) : (
                                      <span className="text-gray-500 font-normal">{cat.available} left</span>
                                    )}
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => removeTicket(cat.name)}
                                    disabled={current === 0}
                                    className="h-8 w-8 rounded border border-gray-300 text-sm font-bold text-[#2b5263] bg-white active:scale-95 disabled:opacity-30 flex items-center justify-center"
                                  >
                                    −
                                  </button>
                                  <span className="w-5 text-center font-extrabold text-sm text-[#213844]">{current}</span>
                                  <button
                                    type="button"
                                    onClick={() => addTicket(cat.name)}
                                    disabled={soldOut || current >= cat.available}
                                    className="h-8 w-8 rounded border border-gray-300 text-sm font-bold text-[#2b5263] bg-white active:scale-95 disabled:opacity-30 flex items-center justify-center"
                                  >
                                    +
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Subtotal Summary & Next Action */}
                    <div className="border-t border-gray-200 pt-4 flex items-center justify-between bg-[#fbfcfd] p-4 rounded-lg">
                      <div>
                        <span className="text-xs text-[#607986] font-medium block">Total Selected</span>
                        <span className="text-base font-bold text-[#213844]">
                          {selectedTickets.reduce((acc, t) => acc + t.quantity, 0)} Tickets &middot; {formatMoney(subtotal)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => selectedTickets.length > 0 && setPortalView('customer')}
                        disabled={selectedTickets.length === 0}
                        className="px-6 py-2.5 bg-[#2b5263] hover:bg-[#213844] text-white font-semibold text-sm rounded shadow-sm disabled:opacity-40 disabled:cursor-not-allowed transition-all"
                      >
                        Continue to Customer Info →
                      </button>
                    </div>
                  </div>
                )}

                {/* STEP 2: CUSTOMER DETAILS */}
                {portalView === 'customer' && (
                  <div className="max-w-xl mx-auto space-y-5">
                    <h4 className="text-sm font-semibold text-[#213844] border-b pb-2">Customer & Payment Method Details</h4>

                    <div className="space-y-4 bg-white p-5 border border-gray-200 rounded-lg shadow-sm">
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-[#213844]">Customer Name *</label>
                        <input
                          type="text"
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          placeholder="e.g. Rahul Sharma"
                          className="w-full h-10 px-3 border border-[#d4dbe0] rounded text-sm outline-none focus:border-[#2b5263]"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-[#213844]">Customer Mobile Phone *</label>
                        <div className="flex items-center h-10 border border-[#d4dbe0] rounded px-3 bg-white focus-within:border-[#2b5263]">
                          <span className="text-sm font-medium text-gray-500 mr-2">🇮🇳 +91</span>
                          <input
                            type="text"
                            value={customerPhone.replace(/\D/g, '').slice(0, 10)}
                            onChange={(e) => setCustomerPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                            placeholder="10-digit mobile number"
                            maxLength={10}
                            className="w-full bg-transparent text-sm outline-none text-black font-medium"
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-[#213844]">Customer Email (Optional for Receipt PDF)</label>
                        <input
                          type="email"
                          value={customerEmail}
                          onChange={(e) => setCustomerEmail(e.target.value)}
                          placeholder="customer@example.com"
                          className="w-full h-10 px-3 border border-[#d4dbe0] rounded text-sm outline-none focus:border-[#2b5263]"
                        />
                      </div>

                      <div className="space-y-2 pt-2">
                        <label className="text-xs font-semibold text-[#213844] block">Payment Method</label>
                        <div className="grid grid-cols-2 gap-3">
                          <button
                            type="button"
                            onClick={() => setPaymentMethod('online')}
                            className={`p-3 rounded border text-xs font-semibold transition-all flex flex-col items-center gap-1.5 ${paymentMethod === 'online'
                              ? 'border-[#2b5263] bg-[#eef3f6] text-[#2b5263] ring-2 ring-[#2b5263]'
                              : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'
                              }`}
                          >
                            <CreditCard className="h-5 w-5 text-[#2b5263]" />
                            <span>Online Payment (Razorpay Popup)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setPaymentMethod('offline')}
                            className={`p-3 rounded border text-xs font-semibold transition-all flex flex-col items-center gap-1.5 ${paymentMethod === 'offline'
                              ? 'border-green-600 bg-green-50 text-green-700 ring-2 ring-green-600'
                              : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'
                              }`}
                          >
                            <DollarSign className="h-5 w-5 text-green-700" />
                            <span>Offline / Direct Payment</span>
                          </button>
                        </div>
                      </div>

                      {paymentMethod === 'offline' && (
                        <div className="p-4 bg-gray-50 border border-gray-200 rounded space-y-3 mt-3">
                          <div className="space-y-1.5">
                            <label className="text-xs font-semibold text-gray-700">Offline Payment Mode</label>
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
                                  className={`p-2.5 rounded border text-left text-xs font-semibold transition-all ${offlinePaymentMode === m.id
                                    ? 'border-green-600 bg-white text-green-700 ring-2 ring-green-600 shadow-xs'
                                    : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'
                                    }`}
                                >
                                  <div>{m.label}</div>
                                  <div className="text-[10px] font-normal text-gray-500">{m.desc}</div>
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="space-y-1">
                            <label className="text-xs font-semibold text-gray-700">Transaction ID / UTR / Reference (Optional)</label>
                            <input
                              type="text"
                              value={transactionId}
                              onChange={(e) => setTransactionId(e.target.value)}
                              placeholder="e.g. UTR12345678 / Receipt No."
                              className="w-full h-9 px-3 bg-white border border-gray-300 rounded text-xs outline-none focus:border-green-600 font-mono"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between border-t pt-4">
                      <button
                        type="button"
                        onClick={() => setPortalView('tickets')}
                        className="px-4 py-2 border border-gray-300 rounded text-xs font-semibold text-gray-700 hover:bg-gray-50"
                      >
                        ← Back to Tickets
                      </button>
                      <button
                        type="button"
                        onClick={() => customerName && customerPhone.length === 10 && setPortalView('review')}
                        disabled={!customerName || customerPhone.length !== 10}
                        className="px-6 py-2.5 bg-[#2b5263] hover:bg-[#213844] text-white font-semibold text-sm rounded shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        Review Order Summary →
                      </button>
                    </div>
                  </div>
                )}

                {/* STEP 3: REVIEW ORDER */}
                {portalView === 'review' && (
                  <div className="max-w-xl mx-auto space-y-5">
                    <h4 className="text-sm font-semibold text-[#213844] border-b pb-2">Order Summary & Confirmation</h4>

                    <div className="space-y-4 bg-white p-5 border border-gray-200 rounded-lg shadow-sm">
                      {/* Ticket breakdown */}
                      <div className="space-y-2">
                        <div className="text-xs font-semibold text-[#607986] uppercase tracking-wider">Tickets Breakdown</div>
                        {selectedTickets.map((t) => (
                          <div key={t.name} className="flex justify-between items-center p-3 bg-gray-50 rounded border border-gray-200 text-sm">
                            <div>
                              <div className="font-bold text-[#213844]">{t.name}</div>
                              <div className="text-xs text-gray-500">{t.quantity} tickets x {formatMoney(t.price)}</div>
                            </div>
                            <span className="font-bold text-[#213844]">{formatMoney(t.price * t.quantity)}</span>
                          </div>
                        ))}
                      </div>

                      {/* Pricing summary */}
                      <div className="border-t pt-3 space-y-2 text-sm">
                        <div className="flex justify-between text-gray-700">
                          <span>Order Amount</span>
                          <span>{formatMoney(subtotal)}</span>
                        </div>

                        <div className="flex flex-col border-t border-b py-2 my-1">
                          <button
                            type="button"
                            onClick={() => setShowGstDetails(!showGstDetails)}
                            className="flex justify-between items-center text-xs text-gray-600 hover:text-black"
                          >
                            <span className="flex items-center gap-1 font-medium">
                              Booking Fee (inc. GST)
                              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showGstDetails ? 'rotate-180' : ''}`} />
                            </span>
                            <span className="font-semibold text-black">{formatMoney(BOOKING_FEE)}</span>
                          </button>
                          {showGstDetails && (
                            <div className="pl-3 mt-1.5 space-y-1 text-[11px] text-gray-500 font-medium border-l-2 border-gray-200">
                              <div className="flex justify-between">
                                <span>Base Platform Fee</span>
                                <span>{formatMoney(Math.round((BOOKING_FEE / 1.18) * 100) / 100)}</span>
                              </div>
                              <div className="flex justify-between">
                                <span>Integrated GST (18%)</span>
                                <span>{formatMoney(Math.round((BOOKING_FEE - Math.round((BOOKING_FEE / 1.18) * 100) / 100) * 100) / 100)}</span>
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="flex justify-between text-base font-bold text-[#213844] pt-1">
                          <span>Grand Total</span>
                          <span className="text-[#2b5263]">{formatMoney(grandTotal)}</span>
                        </div>
                      </div>

                      {/* Customer & Billing Info */}
                      <div className="border-t pt-3 space-y-2 text-xs">
                        <div className="text-xs font-semibold text-[#607986] uppercase tracking-wider">Customer Info</div>
                        <div className="bg-gray-50 p-3 rounded space-y-1 text-gray-700">
                          <div><strong>Name:</strong> {customerName}</div>
                          <div><strong>Phone:</strong> +91 {customerPhone}</div>
                          {customerEmail && <div><strong>Email:</strong> {customerEmail}</div>}
                          <div>
                            <strong>Payment Method:</strong> {paymentMethod === 'offline' ? `Offline (${offlinePaymentMode.toUpperCase()})` : 'Online Razorpay Link'}
                          </div>
                          {paymentMethod === 'offline' && transactionId && (
                            <div><strong>Txn / UTR Ref:</strong> {transactionId}</div>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between border-t pt-4">
                      <button
                        type="button"
                        onClick={() => setPortalView('customer')}
                        className="px-4 py-2 border border-gray-300 rounded text-xs font-semibold text-gray-700 hover:bg-gray-50"
                      >
                        ← Edit Customer Details
                      </button>
                      <button
                        type="button"
                        onClick={createBooking}
                        disabled={bookingCreating}
                        className="px-6 py-2.5 bg-green-600 hover:bg-green-700 text-white font-bold text-sm rounded shadow-sm disabled:opacity-50 flex items-center gap-2"
                      >
                        {bookingCreating ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" /> Creating Booking...
                          </>
                        ) : paymentMethod === 'offline' ? (
                          '💵 Confirm & Issue Ticket'
                        ) : (
                          '💳 Launch Razorpay In-Page Card'
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {/* STEP 4: RECEIPT & TICKET QR SCREEN */}
                {portalView === 'pay' && bookingResult && (
                  <div className="max-w-md mx-auto space-y-5 text-center">
                    <div className="bg-white p-6 border border-gray-200 rounded-lg shadow-sm space-y-4">
                      <div className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold bg-green-100 text-green-800 border border-green-200">
                        <CheckCircle2 className="h-4 w-4 text-green-700" />
                        {paymentStatus === 'booked' ? 'BOOKING CONFIRMED' : 'RAZORPAY LINK GENERATED'}
                      </div>

                      {/* In-Page Razorpay Launch Button for Online Mode */}
                      {paymentMethod === 'online' && paymentStatus !== 'booked' && (
                        <div className="bg-blue-50 border border-blue-200 p-4 rounded-lg space-y-2 text-left">
                          <div className="flex items-center gap-2 text-blue-900 font-bold text-xs">
                            <CreditCard className="h-4 w-4 text-blue-700" /> Razorpay In-Page Payment Popup
                          </div>
                          <p className="text-[11px] text-blue-700">
                            You can complete payment directly inside this admin card without opening external pages.
                          </p>
                          <button
                            type="button"
                            onClick={() => setShowRazorpayModal(true)}
                            className="w-full py-2.5 bg-[#2b5263] hover:bg-[#213844] text-white font-bold text-xs rounded shadow-xs flex items-center justify-center gap-2"
                          >
                            <CreditCard className="h-4 w-4" /> Open In-Page Razorpay Card Popup
                          </button>
                        </div>
                      )}

                      <div className="p-3 border-2 border-gray-200 rounded-lg inline-block bg-white shadow-xs">
                        <img
                          src={
                            bookingResult.qr_cloudinary_url ||
                            bookingResult.qr_image_url ||
                            `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(
                              paymentStatus === 'booked'
                                ? `https://ticpin.in/ticket/${bookingResult.booking_id}`
                                : bookingResult.payment_link_url || 'https://ticpin.in'
                            )}`
                          }
                          alt="Ticket / Payment QR"
                          className="w-52 h-52 object-contain mx-auto rounded"
                        />
                      </div>

                      <div>
                        <div className="text-xs text-gray-500 font-medium">Booking ID</div>
                        <div className="text-base font-mono font-bold text-[#2b5263]">{bookingResult.booking_id}</div>
                        <div className="text-xl font-extrabold text-[#213844] mt-1">{formatMoney(bookingResult.grand_total)}</div>
                      </div>

                      {/* Instant Action Buttons */}
                      <div className="space-y-2 pt-2 border-t">
                        <button
                          type="button"
                          onClick={() => sendToWhatsApp(customerPhone, bookingResult.booking_id, bookingResult.qr_cloudinary_url || bookingResult.qr_image_url, activeEv?.name)}
                          className="w-full py-2 bg-white border border-[#25D366] text-[#25D366] hover:bg-green-50 font-semibold text-xs rounded flex items-center justify-center gap-2"
                        >
                          <MessageSquare className="h-3.5 w-3.5" /> Open WhatsApp Web Chat
                        </button>



                        {paymentMethod === 'online' && paymentStatus !== 'booked' && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const r = await manualBookingApi.checkPayment(null, bookingResult.manual_booking_id);
                                if (r.status === 'booked' || r.status === 'confirmed' || r.payment_id) {
                                  setPaymentStatus('booked');
                                  setActionSuccessMessage('Payment verified successfully!');
                                } else {
                                  setError('Payment pending. Ask customer to complete Razorpay payment.');
                                }
                              } catch {
                                setError('Payment check failed.');
                              }
                            }}
                            className="w-full py-2 bg-amber-50 text-amber-800 border border-amber-200 font-semibold text-xs rounded flex items-center justify-center gap-1"
                          >
                            <RefreshCw className="h-3.5 w-3.5" /> Check Payment Status
                          </button>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={resetBookingPortal}
                      className="w-full py-3 bg-[#2b5263] hover:bg-[#213844] text-white font-bold text-sm rounded shadow-sm"
                    >
                      🔄 Book Another Ticket
                    </button>
                  </div>
                )}
              </div>
            </div>
          ) : subTab === 'admins' ? (
            /* SUBTAB 2: SUB-ADMINS MANAGEMENT */
            <div className="flex-1 flex flex-col overflow-hidden">
              <div className="p-4 border-b bg-[#fdfefe] flex items-center justify-between">
                <div>
                  <h4 className="font-semibold text-sm text-[#213844]">Manual Booking Admins</h4>
                  <p className="text-xs text-[#607986]">Users authorized to access the manual booking app for this event.</p>
                </div>
                <button
                  onClick={() => setShowCreate(!showCreate)}
                  className="flex items-center gap-1.5 rounded bg-[#264755] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1d3843]"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Admin
                </button>
              </div>

              {showCreate && (
                <form onSubmit={handleCreateAdmin} className="border-b border-[#d5dee5] bg-[#fbfcfd] p-4">
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    <input
                      required
                      type="email"
                      placeholder="Admin email"
                      value={form.email}
                      onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                      className="h-9 rounded border border-[#d4dbe0] px-3 text-xs outline-none focus:border-[#2b5263]"
                    />
                    <input
                      placeholder="Display name (optional)"
                      value={form.name}
                      onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                      className="h-9 rounded border border-[#d4dbe0] px-3 text-xs outline-none focus:border-[#2b5263]"
                    />
                    <button
                      type="submit"
                      disabled={creating}
                      className="flex h-9 items-center justify-center rounded bg-[#2b5263] text-xs font-semibold text-white hover:bg-[#213844] disabled:opacity-60"
                    >
                      {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Create Admin'}
                    </button>
                  </div>
                </form>
              )}

              <div className="flex-1 overflow-y-auto">
                {loadingAdmins ? (
                  <div className="flex items-center justify-center p-8 text-[#607986]">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading admins...
                  </div>
                ) : admins.length === 0 ? (
                  <div className="p-8 text-center text-sm text-[#607986]">No manual booking admins for this event yet.</div>
                ) : (
                  <table className="w-full text-sm text-left">
                    <thead className="bg-[#eef3f6] text-[#607986]">
                      <tr>
                        <th className="px-4 py-3 font-medium text-xs">Admin Name</th>
                        <th className="px-4 py-3 font-medium text-xs">Email</th>
                        <th className="px-4 py-3 font-medium text-xs">Created</th>
                        <th className="px-4 py-3 font-medium text-xs">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eef3f6]">
                      {admins.map((admin) => (
                        <tr key={admin.id} className="hover:bg-[#fbfcfd]">
                          <td className="px-4 py-3 text-xs font-medium text-[#213844]">
                            <div className="flex items-center gap-2">
                              <User className="h-3.5 w-3.5 text-[#7f96a2]" />
                              {admin.name || '-'}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-[#213844]">
                            <div className="flex items-center gap-2">
                              <Mail className="h-3.5 w-3.5 text-[#7f96a2]" />
                              {admin.email}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-[#607986]">
                            {new Date(admin.created_at).toLocaleDateString()}
                          </td>
                          <td className="px-4 py-3">
                            <button
                              onClick={() => handleDeleteAdmin(admin.id)}
                              disabled={deletingId === admin.id}
                              className="flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-xs text-red-700 hover:bg-red-50 disabled:opacity-60"
                            >
                              {deletingId === admin.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                              Delete
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          ) : (
            /* SUBTAB 3: BOOKINGS LIST & DETAILS MODAL */
            <div className="flex-1 flex flex-col overflow-hidden">
              <div className="p-4 border-b bg-[#fdfefe] flex items-center justify-between">
                <div>
                  <h4 className="font-semibold text-sm text-[#213844]">Event Bookings History</h4>
                  <p className="text-xs text-[#607986]">View all manual bookings issued for this event along with gate check-in status.</p>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto">
                {loadingBookings ? (
                  <div className="flex items-center justify-center p-8 text-[#607986]">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading bookings...
                  </div>
                ) : bookings.length === 0 ? (
                  <div className="p-8 text-center text-sm text-[#607986]">No manual bookings issued for this event yet.</div>
                ) : (
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#eef3f6] text-[#607986] font-medium">
                      <tr>
                        <th className="px-3 py-3 font-semibold">Booking ID</th>
                        <th className="px-3 py-3 font-semibold">Customer</th>
                        <th className="px-3 py-3 font-semibold">Amount</th>
                        <th className="px-3 py-3 font-semibold">Discount</th>
                        <th className="px-3 py-3 font-semibold">Payment Status</th>
                        <th className="px-3 py-3 font-semibold">Check-in Status</th>
                        <th className="px-3 py-3 font-semibold">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eef3f6]">
                      {bookings.map((b) => (
                        <tr key={b.id} className="hover:bg-[#fbfcfd]">
                          <td className="px-3 py-3 font-mono font-semibold text-[#213844]">{b.booking_id}</td>
                          <td className="px-3 py-3">
                            <div className="font-semibold text-[#213844]">{b.customer_name}</div>
                            <div className="text-[11px] text-[#607986]">+91 {b.customer_phone}</div>
                          </td>
                          <td className="px-3 py-3 font-bold text-[#213844]">₹{b.grand_total.toFixed(0)}</td>
                          <td className="px-3 py-3">
                            {b.discount_amount && b.discount_amount > 0 ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-50 text-green-700 text-[10px] font-bold border border-green-200">
                                <Tag className="h-2.5 w-2.5" /> -₹{b.discount_amount.toFixed(0)}
                              </span>
                            ) : (
                              <span className="text-[11px] text-[#607986]">—</span>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${b.status === 'booked' || b.status === 'confirmed' ? 'bg-[#eef3f6] text-green-800 border border-green-200' : 'bg-yellow-100 text-yellow-800 border border-yellow-200'}`}>
                              {b.status}
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            {b.verified_status === 'checked_in' ? (
                              <span className="flex items-center gap-1 text-[11px] text-green-700 font-semibold"><CheckCircle2 className="h-3 w-3" /> {b.check_in_time_str || 'Checked in'}</span>
                            ) : b.verified_status === 'checked_out' ? (
                              <span className="flex items-center gap-1 text-[11px] text-blue-700 font-semibold"><Clock className="h-3 w-3" /> Out: {b.check_out_time_str || '-'}</span>
                            ) : b.verified_status ? (
                              <span className="flex items-center gap-1 text-[11px] text-[#607986]"><XCircle className="h-3 w-3" /> {b.verified_status}</span>
                            ) : (
                              <span className="text-[11px] text-[#607986]">Not scanned</span>
                            )}
                          </td>
                          <td className="px-3 py-3">
                            <button
                              type="button"
                              onClick={() => setSelectedBookingModal(b)}
                              className="px-2.5 py-1 bg-purple-50 hover:bg-purple-100 text-purple-700 font-semibold rounded border border-purple-200 text-xs flex items-center gap-1"
                            >
                              <Eye className="h-3 w-3" /> Details
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* RAZORPAY IN-PAGE POPUP CARD MODAL */}
      {showRazorpayModal && bookingResult?.payment_link_url && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl w-full max-w-xl h-[680px] overflow-hidden shadow-2xl flex flex-col border border-gray-200 animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="bg-[#1e293b] text-white p-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-[#2b5263] flex items-center justify-center text-white">
                  <CreditCard className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold leading-tight">Razorpay Online Payment Card</h3>
                  <p className="text-[11px] text-gray-300 flex items-center gap-1.5 mt-0.5">
                    <span className="w-2 h-2 rounded-full bg-green-400 animate-ping inline-block" />
                    Listening for payment completion... ({bookingResult.booking_id})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRazorpayModal(false)}
                className="w-8 h-8 rounded-full bg-slate-700 hover:bg-slate-600 text-white font-bold flex items-center justify-center text-xs transition-colors"
                title="Close Payment Card"
              >
                ✕
              </button>
            </div>

            {/* Modal Body: Embedded Razorpay Payment Iframe */}
            <div className="flex-1 bg-slate-50 relative overflow-hidden flex flex-col">
              <iframe
                src={(() => {
                  const rawUrl = bookingResult.payment_link_url;
                  if (!rawUrl) return '';
                  const cleanPhone = (customerPhone || '').replace(/\D/g, '').slice(-10);
                  const delim = rawUrl.includes('?') ? '&' : '?';
                  return `${rawUrl}${delim}contact=${encodeURIComponent(cleanPhone)}&email=${encodeURIComponent(customerEmail || '')}&name=${encodeURIComponent(customerName || '')}`;
                })()}
                className="w-full h-full border-0 bg-white"
                allow="payment *"
                title="Razorpay Payment Checkout"
              />
            </div>

            {/* Modal Footer Controls */}
            <div className="bg-white border-t p-3 flex items-center justify-between shrink-0">
              <div className="text-xs font-semibold text-gray-700">
                Amount: <span className="text-[#2b5263] font-bold text-sm">{formatMoney(bookingResult.grand_total)}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const r = await manualBookingApi.checkPayment(null, bookingResult.manual_booking_id);
                      if (r.status === 'booked' || r.status === 'confirmed' || r.payment_id) {
                        setPaymentStatus('booked');
                        setShowRazorpayModal(false);
                        setActionSuccessMessage('🎉 Payment Verified Successfully!');
                      } else {
                        setError('Payment not yet received on server.');
                      }
                    } catch {
                      setError('Could not verify status.');
                    }
                  }}
                  className="px-3.5 py-1.5 bg-green-600 hover:bg-green-700 text-white font-semibold text-xs rounded flex items-center gap-1"
                >
                  <RefreshCw className="h-3 w-3" /> Check Payment Status
                </button>
                <button
                  type="button"
                  onClick={() => setShowRazorpayModal(false)}
                  className="px-3.5 py-1.5 border border-gray-300 text-gray-700 font-semibold text-xs rounded hover:bg-gray-50"
                >
                  Close Modal
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* BOOKING DETAILS MODAL */}
      {selectedBookingModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-lg w-full max-w-md overflow-hidden shadow-2xl space-y-4 p-5 border border-gray-200">
            <div className="flex justify-between items-center border-b pb-3">
              <h3 className="text-base font-bold text-[#213844]">Ticket & Booking Details</h3>
              <button
                onClick={() => setSelectedBookingModal(null)}
                className="w-7 h-7 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-600 font-bold flex items-center justify-center text-xs"
              >
                ✕
              </button>
            </div>

            <div className="text-center space-y-2">
              <div className="p-2 border border-gray-200 rounded inline-block bg-white shadow-xs">
                <img
                  src={
                    selectedBookingModal.qr_cloudinary_url ||
                    selectedBookingModal.qr_image_url ||
                    `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(
                      'https://ticpin.in/ticket/' + selectedBookingModal.booking_id
                    )}`
                  }
                  alt="Ticket QR Code"
                  className="w-48 h-48 object-contain mx-auto rounded"
                />
              </div>
              <p className="text-xs font-semibold text-gray-500">
                Booking ID: <span className="text-[#2b5263] font-bold font-mono">{selectedBookingModal.booking_id}</span>
              </p>
            </div>

            <div className="space-y-2 text-xs border-t pt-3 text-gray-700">
              <div className="flex justify-between py-1 border-b border-gray-100">
                <span className="font-semibold text-gray-500">Customer:</span>
                <span className="font-bold text-[#213844]">{selectedBookingModal.customer_name}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-gray-100">
                <span className="font-semibold text-gray-500">Phone:</span>
                <span className="font-bold text-[#213844]">+91 {selectedBookingModal.customer_phone}</span>
              </div>
              {selectedBookingModal.discount_amount && selectedBookingModal.discount_amount > 0 && (
                <div className="flex justify-between py-1 border-b border-gray-100">
                  <span className="font-semibold text-gray-500">Discount Applied:</span>
                  <span className="font-bold text-green-600 text-sm">-{formatMoney(selectedBookingModal.discount_amount)}</span>
                </div>
              )}
              {selectedBookingModal.offer_title && (
                <div className="flex justify-between py-1 border-b border-gray-100">
                  <span className="font-semibold text-gray-500">Offer:</span>
                  <span className="font-bold text-purple-600 text-sm">{selectedBookingModal.offer_title}</span>
                </div>
              )}
              <div className="flex justify-between py-1 border-b border-gray-100">
                <span className="font-semibold text-gray-500">Grand Total:</span>
                <span className="font-bold text-[#2b5263] text-sm">{formatMoney(selectedBookingModal.grand_total)}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-gray-100">
                <span className="font-semibold text-gray-500">Status:</span>
                <span className="font-bold uppercase text-green-700">{selectedBookingModal.status}</span>
              </div>
              {selectedBookingModal.payment_id && (
                <div className="flex justify-between py-1 border-b border-gray-100">
                  <span className="font-semibold text-gray-500">Payment Ref / Txn ID:</span>
                  <span className="font-mono text-black font-bold">{selectedBookingModal.payment_id}</span>
                </div>
              )}
              {selectedBookingModal.tickets && selectedBookingModal.tickets.length > 0 && (
                <div className="pt-1">
                  <span className="font-semibold text-gray-500 block mb-1">Tickets Allocations:</span>
                  <div className="space-y-1 bg-gray-50 p-2.5 rounded border border-gray-200">
                    {selectedBookingModal.tickets.map((t, idx) => (
                      <div key={idx} className="flex justify-between font-medium text-black">
                        <span>{t.category} x {t.quantity}</span>
                        <span>{formatMoney(t.price * t.quantity)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2 pt-2 border-t">
              <button
                type="button"
                onClick={() => sendToWhatsApp(selectedBookingModal.customer_phone, selectedBookingModal.booking_id, selectedBookingModal.qr_cloudinary_url || selectedBookingModal.qr_image_url, selectedBookingModal.event_name)}
                className="w-full py-2 bg-white border border-[#25D366] text-[#25D366] hover:bg-green-50 font-semibold text-xs rounded flex items-center justify-center gap-2"
              >
                <MessageSquare className="h-3.5 w-3.5" /> Open WhatsApp Web Chat
              </button>

              <button
                type="button"
                onClick={() => setSelectedBookingModal(null)}
                className="w-full py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold text-xs rounded"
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
