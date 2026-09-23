'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useDebounce } from '@/hooks/useDebounce';
import { useRouter } from 'next/navigation';
import { 
  Search, 
  Plus, 
  Edit, 
  Eye, 
  Pause,
  ChevronDown,
  BarChart2,
  Ticket,
  Layers,
  Tag,
  List,
  RefreshCw,
  X,
  Calendar,
  Percent,
  TrendingUp,
  DollarSign,
  Copy,
  Check,
  Send,
  CheckCircle2,
  CheckCircle
} from 'lucide-react';

interface TicketTier {
  name: string;
  price: number;
  capacity: number;
  sold: number;
  remaining: number;
  salesProgress: number;
  status: 'Sold Out' | 'Low Stock' | 'Available';
}

interface OrganizedEvent {
  id: string;
  name: string;
  category: string;
  catType: 'Tech' | 'Sports' | 'Expo' | 'Concert';
  dateTime: string;
  year: string;
  status: 'Approved' | 'Sales Paused' | 'Completed';
  capacity: number;
  sold: number;
  remaining: number;
  tiersCount: number;
  revenue: number;
  totalUserPaid?: number;
  baseTicketSales?: number;
  ticpinBookingFee?: number;
  imageBg: string;
  tiers: TicketTier[];
}

const initialEvents: OrganizedEvent[] = [];

interface BookingItem {
  id: string;
  name: string;
  email: string;
  tier: string;
  qty: number;
  amount: number;
  date: string;
  dateIso: string; 
  time: string;
  status: 'Paid' | 'Pending' | 'Refunded' | 'Cancelled' | 'Expired';
  imageBg: string;
  cancelReason?: string;
  refundAmount?: number;
  refundId?: string;
  isCheckedIn?: boolean;
  paymentMethod?: string;
  tierDetails?: string;
  isEmailSent?: boolean;
}



export default function EventDetailsTab({ eventId }: { eventId?: string }) {
  const router = useRouter();
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const defaultFromDate = new Date(today);
  defaultFromDate.setDate(today.getDate() - 7);
  const formatDateInput = (date: Date) => date.toISOString().slice(0, 10);
  const yesterdayLabel = yesterday.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  const [events, setEvents] = useState<OrganizedEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>(eventId || '');
  const [searchQuery, setSearchQuery] = useState<string>('');
  
  // Details Toggle Accordion State
  const [isDetailsOpen, setIsDetailsOpen] = useState<boolean>(true);
  
  // Category Multi-select Filter
  const [selectedCategories, setSelectedCategories] = useState<string[]>(['Tech', 'Sports', 'Expo', 'Concert']);
  
  // Guest Directory Filter States
  const [bookingSearch, setBookingSearch] = useState<string>('');
  const [selectedTierFilter, setSelectedTierFilter] = useState<string>('All');
  const [selectedDateFilter, setSelectedDateFilter] = useState<string>('All');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>('All');
  const [customFromDate, setCustomFromDate] = useState<string>(formatDateInput(defaultFromDate));
  const [customToDate, setCustomToDate] = useState<string>(formatDateInput(today));
  
  const [bookingLimit, setBookingLimit] = useState<number>(10);
  const [guestPage, setGuestPage] = useState<number>(1);

  // Debounce search input — only fires API after 400ms of inactivity
  const debouncedSearch = useDebounce(bookingSearch, 400);

  // Active ticket modal & auto scroll ref
  const [activeTicketBooking, setActiveTicketBooking] = useState<BookingItem | null>(null);
  const ticketPassRef = useRef<HTMLDivElement>(null);
  const [selectedEmailFilter, setSelectedEmailFilter] = useState<'All' | 'Sent' | 'Not Sent'>('All');

  // Toast state
  const [notification, setNotification] = useState<string | null>(null);

  // API Loading & Data States
  const [loadingEvents, setLoadingEvents] = useState<boolean>(true);
  const [loadingBookings, setLoadingBookings] = useState<boolean>(false);
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [totalBookingsCount, setTotalBookingsCount] = useState<number>(0);
  const [totalTicketsQty, setTotalTicketsQty] = useState<number>(0);
  const [totalAmountCollected, setTotalAmountCollected] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);

  const triggerNotification = (msg: string) => {
    setNotification(msg);
    setTimeout(() => {
      setNotification(null);
    }, 3000);
  };

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [sentConfirmations, setSentConfirmations] = useState<Set<string>>(new Set());

  const handleCopyText = (text: string, label = 'Booking ID') => {
    if (!text) return;
    try {
      navigator.clipboard.writeText(text);
      setCopiedId(text);
      triggerNotification(`Copied ${label}: ${text}`);
      setTimeout(() => setCopiedId(null), 2000);
    } catch (err) {
      console.error('Failed to copy text', err);
    }
  };

  const handleSendConfirmation = async (bookingId: string, email: string) => {
    try {
      triggerNotification(`Sending ticket confirmation email to ${email}...`);
      const res = await fetch('/backend/api/organizer/overview/myevents/resend-confirmation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ bookingId })
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to send confirmation email');
      }
      setSentConfirmations(prev => new Set(prev).add(bookingId));
      setBookings(prev => prev.map(b => b.id === bookingId ? { ...b, isEmailSent: true } : b));
      triggerNotification(`Ticket confirmation email successfully sent to ${email}`);
    } catch (err: any) {
      console.error('Resend confirmation failed', err);
      triggerNotification(`Failed to send email: ${err.message || 'Error occurred'}`);
    }
  };

  const handleSelectBooking = (b: BookingItem) => {
    setActiveTicketBooking(b);
    setTimeout(() => {
      ticketPassRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 100);
  };

  const fetchEvents = async () => {
    setLoadingEvents(true);
    try {
      const res = await fetch('/backend/api/organizer/overview/myevents', {
        credentials: 'include'
      });
      if (!res.ok) throw new Error('Failed to load events');
      const json = await res.json();
      if (json.success && json.data.events) {
        setEvents(json.data.events);
        if (json.data.events.length > 0) {
          const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
          const targetId = eventId || urlParams?.get('id');
          const match = targetId && json.data.events.find((e: any) => e.id === targetId);
          setSelectedEventId(match ? targetId : json.data.events[0].id);
        }
      }
    } catch (err: any) {
      triggerNotification(err.message || 'Error fetching events list');
    } finally {
      setLoadingEvents(false);
    }
  };


  const fetchBookings = useCallback(async () => {
    if (!selectedEventId) return;
    setLoadingBookings(true);
    try {
      const url = `/backend/api/organizer/overview/myevents/bookings?eventId=${encodeURIComponent(selectedEventId)}&query=${encodeURIComponent(debouncedSearch)}&tier=${encodeURIComponent(selectedTierFilter)}&status=${encodeURIComponent(selectedStatusFilter)}&emailStatus=${encodeURIComponent(selectedEmailFilter)}&datePeriod=${encodeURIComponent(selectedDateFilter)}&fromDate=${encodeURIComponent(customFromDate)}&toDate=${encodeURIComponent(customToDate)}&page=${guestPage}&limit=${bookingLimit}`;
      const res = await fetch(url, { credentials: 'include' });
      if (!res.ok) throw new Error('Failed to load guest bookings');
      const json = await res.json();
      if (json.success && json.data) {
        setBookings(json.data.bookings || []);
        setTotalBookingsCount(json.data.totalRecords || 0);
        setTotalTicketsQty(json.data.totalQty || 0);
        setTotalAmountCollected(json.data.totalAmount || 0);
        setTotalPages(json.data.totalPages || 1);
      }
    } catch (err: any) {
      triggerNotification(err.message || 'Error fetching guest bookings');
    } finally {
      setLoadingBookings(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedEventId, debouncedSearch, selectedTierFilter, selectedStatusFilter, selectedEmailFilter, selectedDateFilter, customFromDate, customToDate, guestPage, bookingLimit]);

  useEffect(() => {
    fetchEvents();
  }, []);

  useEffect(() => {
    fetchBookings();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedEventId, debouncedSearch, selectedTierFilter, selectedStatusFilter, selectedEmailFilter, selectedDateFilter, customFromDate, customToDate, guestPage, bookingLimit]);

  // Reset guest page index whenever filter changes (excluding page itself)
  useEffect(() => {
    setGuestPage(1);
  }, [debouncedSearch, selectedTierFilter, selectedDateFilter, selectedStatusFilter, selectedEmailFilter, customFromDate, customToDate, bookingLimit, selectedEventId]);

  const selectedEvent = events.find(e => e.id === selectedEventId) || events[0];

  const handleToggleCategory = (cat: string) => {
    setSelectedCategories(prev => 
      prev.includes(cat) ? prev.filter(c => c !== cat) : [...prev, cat]
    );
  };

  const handleEyeIconClick = (eventId: string) => {
    if (selectedEventId === eventId) {
      setIsDetailsOpen(prev => !prev);
    } else {
      setSelectedEventId(eventId);
      setIsDetailsOpen(true);
      setSelectedTierFilter('All');
      setGuestPage(1); // Reset guest page on change
    }
  };

  // Event list filters
  const filteredEvents = events.filter(evt => {
    const matchesSearch = evt.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          evt.id.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = selectedCategories.includes(evt.catType);
    return matchesSearch && matchesCategory;
  });

  const visibleBookings = bookings.filter(b => {
    const isSent = Boolean(b.isEmailSent || sentConfirmations.has(b.id));
    if (selectedEmailFilter === 'Sent') return isSent;
    if (selectedEmailFilter === 'Not Sent') return !isSent;
    return true;
  });

  // Overall event total base sales (from selectedEvent, invariant to Guest Directory search/filter)
  const totalEventUserPaid = selectedEvent ? (selectedEvent.totalUserPaid || selectedEvent.revenue || 0) : 0;
  const totalEventBaseSales = selectedEvent ? (selectedEvent.baseTicketSales || 0) : 0;
  const totalEventTicpinFee = selectedEvent ? (selectedEvent.ticpinBookingFee || 0) : 0;
  const totalEventOrganizerPayout = totalEventBaseSales;

  if (loadingEvents) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px]">
        <RefreshCw className="animate-spin text-[#5331EA] mb-2" size={28} />
        <p className="text-zinc-600 font-semibold text-xs animate-pulse">Loading Organized Events...</p>
      </div>
    );
  }

  if (events.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] border border-dashed border-zinc-200 rounded-[15px] bg-white p-6 text-center text-zinc-500 font-medium">
        <p>No events found. Create your first event to get started!</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 text-black pb-6 p-6 rounded-[15px] bg-[#D3CBF5]/10" style={{ fontFamily: 'var(--font-anek-latin), var(--font-inter), sans-serif' }}>
      
      {/* Toast Alert popup */}
      {notification && (
        <div className="fixed top-5 right-5 bg-slate-900 text-white text-xs font-bold px-4 py-3 rounded-lg shadow-2xl z-50 flex items-center gap-2 border border-slate-700 animate-fadeIn">
          <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
          <span>{notification}</span>
        </div>
      )}



      {/* Accordion Panels for Tiers & Guests */}
      {isDetailsOpen && (
        <div className="space-y-6 animate-fadeIn">
          
          {/* Detailed Ticket Tier Breakdown */}
          <div className="space-y-3">
            <h3 className="text-base sm:text-lg font-black text-slate-800 uppercase tracking-wider">
              Detailed Ticket Tier Breakdown & Logistics: {selectedEvent.name}
            </h3>
            
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              
              {/* Left Card: Overall Metrics */}
              <div className="bg-white rounded-[15px] p-6 border border-[#AEAEAE] shadow-sm flex flex-col justify-between space-y-6">
                <div>
                  <h4 className="text-lg font-black text-slate-900 mb-6">Overall Metrics for {selectedEvent.name.split(' ')[0]}</h4>
                  
                  <div className="grid grid-cols-2 gap-x-5 gap-y-5">
                    <div className="flex items-center gap-3.5">
                      <div className="w-13 h-13 bg-sky-100 text-[#0070e0] rounded-xl flex items-center justify-center shrink-0 border border-sky-200 shadow-sm">
                        <BarChart2 size={24} />
                      </div>
                      <div>
                        <span className="block text-xs font-semibold text-slate-600 uppercase tracking-wider">Total Capacity</span>
                        <span className="text-2xl font-bold text-slate-900">{selectedEvent.capacity}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3.5">
                      <div className="w-13 h-13 bg-slate-50 rounded-xl flex items-center justify-center shrink-0 border border-slate-200 relative shadow-sm">
                        <svg className="w-9 h-9 transform -rotate-90">
                          <circle cx="18" cy="18" r="13" stroke="#e5e7eb" strokeWidth="3" fill="transparent" />
                          <circle cx="18" cy="18" r="13" stroke="#0070e0" strokeWidth="3" fill="transparent" strokeDasharray={81} strokeDashoffset={18} />
                        </svg>
                        <span className="absolute text-xs font-black text-[#0070e0]">%</span>
                      </div>
                      <div>
                        <span className="block text-xs font-semibold text-slate-600 uppercase tracking-wider">Overall Remaining</span>
                        <span className="text-2xl font-bold text-slate-900">{selectedEvent.remaining}</span>
                        <span className="block text-xs text-slate-500 font-semibold mt-0.5">({Math.round((selectedEvent.remaining / (selectedEvent.capacity || 1)) * 100)}% remaining)</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3.5">
                      <div className="w-13 h-13 bg-sky-100 text-[#0070e0] rounded-xl flex items-center justify-center shrink-0 border border-sky-200 shadow-sm">
                        <Ticket size={24} />
                      </div>
                      <div>
                        <span className="block text-xs font-semibold text-slate-600 uppercase tracking-wider">Overall Sold</span>
                        <span className="text-2xl font-bold text-slate-900">{selectedEvent.sold}</span>
                        <span className="block text-xs text-slate-500 font-semibold mt-0.5">({Math.round((selectedEvent.sold / (selectedEvent.capacity || 1)) * 100)}% sold)</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3.5">
                      <div className="w-13 h-13 bg-sky-100 text-[#0070e0] rounded-xl flex items-center justify-center shrink-0 border border-sky-200 shadow-sm">
                        <Tag size={24} />
                      </div>
                      <div>
                        <span className="block text-xs font-semibold text-slate-600 uppercase tracking-wider">Avg Ticket Price</span>
                        <span className="text-2xl font-bold text-slate-900">
                          ₹{Math.round(selectedEvent.revenue / (selectedEvent.sold || 1)).toLocaleString()}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3.5">
                      <div className="w-13 h-13 bg-sky-100 text-[#0070e0] rounded-xl flex items-center justify-center shrink-0 border border-sky-200 shadow-sm">
                        <Layers size={24} />
                      </div>
                      <div>
                        <span className="block text-xs font-semibold text-slate-600 uppercase tracking-wider">Available Tiers</span>
                        <span className="text-2xl font-bold text-slate-900">{selectedEvent.tiersCount}</span>
                      </div>
                    </div>

                  </div>
                </div>

                {/* Progress bar */}
                <div className="mt-5 pt-4 border-t border-slate-200">
                  <div className="flex justify-between text-xs text-slate-700 mb-2 font-black uppercase tracking-wider">
                    <span>Overall Sales Pace</span>
                    <span className="text-[#0070e0] font-black text-sm">{Math.round((selectedEvent.sold / (selectedEvent.capacity || 1)) * 100)}%</span>
                  </div>
                  <div className="w-full h-3.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                    <div 
                      className="h-full bg-[#0070e0] rounded-full transition-all duration-300"
                      style={{ width: `${(selectedEvent.sold / (selectedEvent.capacity || 1)) * 100}%` }}
                    ></div>
                  </div>
                </div>

              </div>

              {/* Right Card: Event Ticket Tiers detailed breakdown */}
              <div className="lg:col-span-2 bg-white rounded-xl p-6 border border-slate-200 shadow-sm">
                <h4 className="text-lg font-bold text-slate-900 mb-6">Event Ticket Tiers Detailed Breakdown</h4>
                
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-100 border-b-2 border-slate-200 text-slate-800 font-bold text-xs sm:text-sm uppercase tracking-wider">
                        <th className="py-3.5 px-4 rounded-l-md">Tier Name</th>
                        <th className="py-3.5 px-4">Price (₹)</th>
                        <th className="py-3.5 px-4 text-center">Capacity</th>
                        <th className="py-3.5 px-4 text-center">Sold</th>
                        <th className="py-3.5 px-4 text-center">Remaining</th>
                        <th className="py-3.5 px-4 text-left">Sales Progress</th>
                        <th className="py-3.5 px-4 text-center rounded-r-md">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-800 font-semibold text-sm">
                      {selectedEvent.tiers.map((tier, idx) => {
                        let statusColor = 'bg-amber-100 text-amber-900 border border-amber-300'; 
                        if (tier.status === 'Sold Out') statusColor = 'bg-rose-100 text-rose-900 border border-rose-300';
                        else if (tier.status === 'Available') statusColor = 'bg-emerald-100 text-emerald-900 border border-emerald-300';

                        return (
                          <tr key={idx} className="hover:bg-slate-50/80 transition-colors">
                            <td className="py-3.5 px-4 font-bold text-slate-900 text-sm">{tier.name}</td>
                            <td className="py-3.5 px-4 font-bold text-slate-900 text-sm">₹{tier.price.toLocaleString()}</td>
                            <td className="py-3.5 px-4 text-center font-semibold text-sm">{tier.capacity}</td>
                            <td className="py-3.5 px-4 text-center font-bold text-emerald-700 text-sm">{tier.sold}</td>
                            <td className="py-3.5 px-4 text-center font-semibold text-slate-700 text-sm">{tier.remaining}</td>
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-3 w-[150px]">
                                <div className="w-[85px] h-2.5 bg-slate-100 rounded-full overflow-hidden shrink-0 border border-slate-200">
                                  <div 
                                    className="h-full bg-[#0070e0] rounded-full" 
                                    style={{ width: `${tier.salesProgress}%` }}
                                  ></div>
                                </div>
                                <span className="text-xs text-slate-800 font-bold">{tier.salesProgress}%</span>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-center">
                              <span className={`inline-block px-3 py-1 rounded-full text-xs font-bold ${statusColor}`}>
                                {tier.status}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

            </div>
          </div>

          {/* Pricing & GST breakdown summary - Light Theme */}
          <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm text-slate-800 space-y-4">
            <div className="flex items-center gap-2.5 mb-2">
              <TrendingUp size={22} className="text-[#0070e0]" />
              <h3 className="text-base sm:text-lg font-black uppercase tracking-wider text-slate-900">
                Financial Split & Platform Fee Breakdown (Gated Booking Data)
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Financial Box 1: Total Paid by Users */}
              <div className="bg-slate-900 text-white p-5 rounded-2xl border border-slate-800 shadow-sm relative overflow-hidden">
                <span className="block text-xs font-black text-slate-300 uppercase tracking-wider">Total Amount Paid by Users</span>
                <span className="text-3xl font-black block mt-1.5 text-white">₹{totalEventUserPaid.toLocaleString()}</span>
                <span className="text-xs text-slate-400 block mt-1.5 font-medium">Base Ticket Sales + Ticpin Booking Fee</span>
              </div>
              {/* Financial Box 2: Base Ticket Sales */}
              <div className="bg-slate-50 p-5 rounded-2xl border border-slate-300 shadow-xs">
                <span className="block text-xs font-black text-slate-600 uppercase tracking-wider">Base Ticket Sales (Organizer Revenue)</span>
                <span className="text-3xl font-black block mt-1.5 text-slate-900">₹{totalEventBaseSales.toLocaleString()}</span>
                <span className="text-xs text-slate-600 block mt-1.5 font-bold">Ticket Subtotal before fees</span>
              </div>
              {/* Financial Box 3: Ticpin Booking Fee */}
              <div className="bg-[#D3CBF5]/25 p-5 rounded-2xl border border-[#AC9BF7] relative overflow-hidden shadow-xs">
                <div className="absolute right-2 bottom-1 text-[#5331EA]/20 font-black text-4xl select-none">6%</div>
                <span className="block text-xs font-black text-slate-700 uppercase tracking-wider">Ticpin Booking Fee</span>
                <span className="text-3xl font-black block mt-1.5 text-[#5331EA]">₹{totalEventTicpinFee.toLocaleString()}</span>
                <span className="text-xs text-slate-700 block mt-1.5 font-bold">6% Standard commission fee</span>
              </div>
              {/* Financial Box 4: Organizer Net Payout */}
              <div className="bg-emerald-50 p-5 rounded-2xl border border-emerald-300 shadow-xs">
                <span className="block text-xs font-black text-emerald-800 uppercase tracking-wider">Organizer Net Payout</span>
                <span className="text-3xl font-black block mt-1.5 text-emerald-800">₹{totalEventOrganizerPayout.toLocaleString()}</span>
                <span className="text-xs text-emerald-800 block mt-1.5 font-bold">100% Base Ticket Sales to Bank</span>
              </div>
            </div>
            
            <div className="mt-4 pt-4 border-t border-slate-200 flex flex-col sm:flex-row justify-between items-start sm:items-center text-sm text-slate-700 gap-2 font-bold">
              <div>
                * Total amount charged to customers = Ticket subtotal (₹{totalEventBaseSales.toLocaleString()}) + Ticpin booking fee (₹{totalEventTicpinFee.toLocaleString()}) = <span className="text-slate-900 font-black text-base">₹{totalEventUserPaid.toLocaleString()}</span>
              </div>
            </div>
          </div>

          {/* Guest Directory */}
          <div className="bg-white rounded-[15px] p-6 border border-[#AEAEAE] shadow-sm space-y-5">
            
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
              <div>
                <h3 className="text-xl sm:text-2xl font-black text-slate-900">
                  Guest Directory: {selectedEvent.name}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 font-extrabold mt-1 uppercase tracking-wider">
                  TOTAL BOOKINGS: {totalBookingsCount}
                </p>
              </div>
              <div className="text-xs sm:text-sm text-slate-900 font-black uppercase bg-slate-100 border border-slate-300 px-4 py-2 rounded-xl shadow-xs">
                Page {guestPage} of {totalPages}
              </div>
            </div>

            {/* Filter controls panel */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 p-5 bg-slate-50 border border-slate-300 rounded-[15px] text-sm">
              
              {/* Search input - triggers complete filter scan */}
              <div className="space-y-1.5">
                <span className="block text-xs font-bold text-slate-700 uppercase tracking-wider">Search Guests</span>
                <div className="relative flex items-center">
                  <input
                    type="text"
                    placeholder="Search name, ID..."
                    value={bookingSearch}
                    onChange={(e) => setBookingSearch(e.target.value)}
                    className="w-full h-11 pl-10 pr-3 bg-white border border-slate-300 rounded-xl text-sm outline-none focus:border-[#0070e0] text-slate-900 font-semibold shadow-xs"
                  />
                  <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                </div>
              </div>

              {/* Ticket category dropdown filter */}
              <div className="space-y-1.5">
                <span className="block text-xs font-black text-slate-700 uppercase tracking-wider">Ticket Category</span>
                <select
                  value={selectedTierFilter}
                  onChange={(e) => setSelectedTierFilter(e.target.value)}
                  className="w-full h-11 px-3.5 bg-white border border-slate-300 rounded-xl text-sm outline-none focus:border-[#5331EA] font-bold text-slate-900 shadow-xs"
                >
                  <option value="All">All Tiers</option>
                  {selectedEvent.tiers.map((t, idx) => (
                    <option key={idx} value={t.name}>{t.name}</option>
                  ))}
                </select>
              </div>

              {/* Confirmation Email Status Filter */}
              <div className="space-y-1.5">
                <span className="block text-xs font-black text-slate-700 uppercase tracking-wider">Confirmation Status</span>
                <select
                  value={selectedEmailFilter}
                  onChange={(e) => setSelectedEmailFilter(e.target.value as 'All' | 'Sent' | 'Not Sent')}
                  className="w-full h-11 px-3.5 bg-white border border-slate-300 rounded-xl text-sm outline-none focus:border-[#5331EA] font-bold text-slate-900 shadow-xs"
                >
                  <option value="All">All Email Status</option>
                  <option value="Sent">Confirmation Sent</option>
                  <option value="Not Sent">Not Sent</option>
                </select>
              </div>

              {/* Date Filter Selection */}
              <div className="space-y-1.5">
                <span className="block text-xs font-black text-slate-700 uppercase tracking-wider">Date Period</span>
                <select
                  value={selectedDateFilter}
                  onChange={(e) => setSelectedDateFilter(e.target.value)}
                  className="w-full h-11 px-3.5 bg-white border border-slate-300 rounded-xl text-sm outline-none focus:border-[#5331EA] font-bold text-slate-900 shadow-xs"
                >
                  <option value="All">All Time</option>
                  <option value="Yesterday">Yesterday ({yesterdayLabel})</option>
                  <option value="Prev3Days">Previous 3 Days</option>
                  <option value="LastWeek">Last Week</option>
                  <option value="Custom">Custom Range</option>
                </select>
              </div>

              {/* Max rows page capacity */}
              <div className="space-y-1.5">
                <span className="block text-xs font-black text-slate-700 uppercase tracking-wider">Rows per page</span>
                <select
                  value={bookingLimit}
                  onChange={(e) => setBookingLimit(Number(e.target.value))}
                  className="w-full h-11 px-3.5 bg-white border border-slate-300 rounded-xl text-sm outline-none focus:border-[#5331EA] font-bold text-slate-900 shadow-xs"
                >
                  <option value={10}>10 Rows</option>
                  <option value={20}>20 Rows</option>
                  <option value={50}>50 Rows</option>
                  <option value={100}>100 Rows</option>
                  <option value={200}>200 Rows (All)</option>
                </select>
              </div>

              {/* Custom Date Picker inputs */}
              <div className="space-y-1.5">
                <span className="block text-xs font-black text-slate-700 uppercase tracking-wider">
                  {selectedDateFilter === 'Custom' ? 'Custom Date Range' : 'Ticket Date Span'}
                </span>
                {selectedDateFilter === 'Custom' ? (
                  <div className="flex gap-1.5 items-center animate-fadeIn">
                    <input
                      type="date"
                      value={customFromDate}
                      onChange={(e) => setCustomFromDate(e.target.value)}
                      className="w-1/2 h-11 px-2.5 bg-white border border-slate-300 rounded-xl text-xs font-bold shadow-xs"
                    />
                    <span className="text-xs text-slate-600 font-black">to</span>
                    <input
                      type="date"
                      value={customToDate}
                      onChange={(e) => setCustomToDate(e.target.value)}
                      className="w-1/2 h-11 px-2.5 bg-white border border-slate-300 rounded-xl text-xs font-bold shadow-xs"
                    />
                  </div>
                ) : (
                  <div className="h-11 flex items-center gap-2 text-slate-700 font-bold px-3.5 bg-slate-100 rounded-xl border border-slate-200 select-none text-xs">
                    <Calendar size={16} />
                    <span>Jun 01 - Jun 21, 2026</span>
                  </div>
                )}
              </div>

              {/* Add Manual Booking Quick Action */}
              <div className="space-y-1.5 flex flex-col justify-end">
                <span className="block text-xs font-black text-slate-700 uppercase tracking-wider hidden sm:block">Action</span>
                <button
                  type="button"
                  onClick={() => {
                    const eventId = selectedEvent?.id || selectedEventId || '';
                    router.push(`/organizer/overview?id=${eventId}&vertical=events&tab=manual-booking&action=new`);
                  }}
                  className="h-11 w-full flex items-center justify-center gap-2 rounded-xl bg-[#0070e0] hover:bg-[#0060c0] text-white text-xs font-black px-4 shadow-sm transition-all cursor-pointer"
                >
                  <Plus size={16} />
                  <span>Add Booking</span>
                </button>
              </div>

            </div>

            {/* Table guest directory list */}
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-slate-100 border-b-2 border-slate-300 text-slate-900 font-black text-[11px] uppercase tracking-wider">
                    <th className="py-2.5 px-3 whitespace-nowrap">Attendee Name</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Booking ID</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Contact Email</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Booked Tier</th>
                    <th className="py-2.5 px-3 text-center whitespace-nowrap">Quantity</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Amount Paid</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Payment Method</th>
                    <th className="py-2.5 px-3 text-center whitespace-nowrap">Check-In Status</th>
                    <th className="py-2.5 px-3 text-center whitespace-nowrap">Confirmation Status</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Booking Date</th>
                    <th className="py-2.5 px-3 text-center w-[70px] whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-slate-900 font-bold text-xs">
                  {visibleBookings.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-8 text-center text-slate-500 italic font-semibold text-xs">
                        No attendee records found matching the active filters (Tier: {selectedTierFilter}, Period: {selectedDateFilter}).
                      </td>
                    </tr>
                  ) : (
                    visibleBookings.map((b) => (
                      <tr key={b.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-2.5 px-3 font-black">
                          <div className="flex items-center gap-2">
                            <div className={`w-7 h-7 rounded-full ${b.imageBg} text-white flex items-center justify-center font-black text-xs shrink-0 border border-white/20 shadow-xs`}>
                              {b.name.charAt(0)}
                            </div>
                            <div className="text-xs font-black text-slate-900 whitespace-nowrap">{b.name}</div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold text-slate-900 text-xs">
                          <div 
                            onClick={() => handleCopyText(b.id, 'Booking ID')}
                            className="inline-flex items-center gap-1 hover:text-[#5331EA] cursor-pointer group bg-slate-50 border border-slate-200 px-2 py-0.5 rounded-md"
                            title="Click to copy Booking ID"
                          >
                            <span>{b.id}</span>
                            {copiedId === b.id ? (
                              <Check size={11} className="text-emerald-600 shrink-0" />
                            ) : (
                              <Copy size={11} className="opacity-0 group-hover:opacity-100 transition-opacity text-[#5331EA] shrink-0" />
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-700 text-xs truncate max-w-[170px]" title={b.email}>{b.email}</td>
                        <td className="py-2.5 px-3">
                          <span className="font-black text-slate-900 bg-slate-100 border border-slate-300 px-2.5 py-0.5 rounded-md text-[11px] whitespace-nowrap">
                            {b.tierDetails || (b.qty > 1 ? `${b.tier} (${b.qty}x)` : b.tier)}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center font-black text-slate-900 text-xs">{b.qty}</td>
                        <td className="py-2.5 px-3 text-right font-black text-slate-900 text-xs whitespace-nowrap">₹{b.amount.toLocaleString()}</td>
                        <td className="py-2.5 px-3 font-bold text-slate-700 text-[11px] whitespace-nowrap">
                          <span className="bg-slate-100 text-slate-800 border border-slate-200 px-2 py-0.5 rounded-md">
                            {b.paymentMethod || 'Online / UPI'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          {b.isCheckedIn ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-900 border border-emerald-300">
                              <CheckCircle size={11} className="text-emerald-600" />
                              Checked In
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-300">
                              Not Checked In
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                          {b.isEmailSent || sentConfirmations.has(b.id) ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 text-emerald-900 border border-emerald-300">
                              <CheckCircle size={11} className="text-emerald-600" />
                              Sent
                            </span>
                          ) : (
                            <button
                              onClick={() => handleSendConfirmation(b.id, b.email)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#0070e0] hover:bg-[#005bb5] text-white text-[10px] font-black rounded-lg transition-all shadow-xs cursor-pointer"
                              title="Send ticket confirmation email"
                            >
                              <Send size={11} />
                              <span>Send</span>
                            </button>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-slate-700 text-xs whitespace-nowrap">{b.date}</td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center justify-center">
                            <button 
                              onClick={() => handleSelectBooking(b)}
                              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg border border-slate-300 shadow-xs transition-colors" 
                              title="View Ticket Details & QR"
                            >
                              <Eye size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Total Summary Footer */}
            <div className="flex flex-col md:flex-row justify-between items-stretch md:items-center gap-4 pt-4 border-t border-slate-200">
              <div className="grid grid-cols-3 gap-6 bg-slate-50 border border-slate-300 rounded-[15px] p-4 md:px-6 md:py-3 shadow-xs">
                <div>
                  <span className="block text-xs font-bold text-slate-500 uppercase tracking-wider">Filtered Bookings</span>
                  <span className="text-base font-black text-slate-900 mt-0.5 block">{totalBookingsCount}</span>
                </div>
                <div className="border-l border-slate-200 pl-6">
                  <span className="block text-xs font-bold text-slate-500 uppercase tracking-wider">Tickets Distributed</span>
                  <span className="text-base font-black text-slate-900 mt-0.5 block">{totalTicketsQty}</span>
                </div>
                <div className="border-l border-slate-200 pl-6">
                  <span className="block text-xs font-bold text-slate-500 uppercase tracking-wider">Filtered Amount Paid</span>
                  <span className="text-base font-black text-[#5331EA] mt-0.5 block">₹{totalAmountCollected.toLocaleString()}</span>
                </div>
              </div>

              {/* Functional table pagination */}
              <div className="flex justify-end items-center gap-1.5 text-sm text-slate-600 font-semibold select-none shrink-0">
                <button 
                  onClick={() => setGuestPage(prev => Math.max(prev - 1, 1))}
                  disabled={guestPage === 1}
                  className={`px-3 py-1.5 rounded-lg border border-slate-300 text-slate-800 transition-colors ${guestPage === 1 ? 'opacity-40 cursor-not-allowed' : 'hover:bg-slate-100 bg-white shadow-xs'}`}
                >
                  Previous
                </button>
                
                {Array.from({ length: Math.min(totalPages, 5) }).map((_, idx) => {
                  const pgNum = idx + 1;
                  return (
                    <button
                      key={pgNum}
                      onClick={() => setGuestPage(pgNum)}
                      className={`w-8 h-8 rounded-lg font-extrabold flex items-center justify-center shadow-xs border transition-all ${guestPage === pgNum ? 'bg-[#5331EA] text-white border-[#5331EA]' : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-300'}`}
                    >
                      {pgNum}
                    </button>
                  );
                })}
                
                {totalPages > 5 && <span className="px-1 text-slate-400 font-bold">...</span>}

                <button 
                  onClick={() => setGuestPage(prev => Math.min(prev + 1, totalPages))}
                  disabled={guestPage === totalPages}
                  className={`px-3 py-1.5 rounded-lg border border-slate-300 text-slate-800 transition-colors ${guestPage === totalPages ? 'opacity-40 cursor-not-allowed' : 'hover:bg-slate-100 bg-white shadow-xs'}`}
                >
                  Next
                </button>
              </div>
            </div>

            {/* Inline Boarding Pass / Ticket Detail Section */}
            {activeTicketBooking && (
              <div ref={ticketPassRef} className="mt-5 p-6 bg-white text-slate-800 rounded-[15px] border border-slate-300 shadow-md relative animate-fadeIn">
                <button 
                  onClick={() => setActiveTicketBooking(null)}
                  className="absolute right-5 top-5 text-slate-400 hover:text-slate-700 p-1.5 hover:bg-slate-100 rounded-lg transition-colors"
                  title="Close Details"
                >
                  <X size={20} />
                </button>

                <div className="flex items-center gap-3 mb-5 pb-4 border-b border-slate-200">
                  <div className="w-8 h-8 rounded-lg bg-[#5331EA] text-xs font-black flex items-center justify-center text-white shadow-xs">
                    TIC
                  </div>
                  <h4 className="text-sm font-black uppercase tracking-wider text-slate-900">
                    Selected Ticket Pass Detail (Inline view)
                  </h4>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {/* Col 1: Attendee Info */}
                  <div className="space-y-4">
                    <div>
                      <span className="block text-xs font-bold text-slate-500 uppercase tracking-wider">Event Name</span>
                      <span className="text-sm font-black text-slate-900 mt-0.5 block">{selectedEvent.name}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <span className="block text-xs font-bold text-slate-500 uppercase tracking-wider">Attendee</span>
                        <span className="text-sm font-extrabold text-slate-900 mt-0.5 block">{activeTicketBooking.name}</span>
                      </div>
                      <div>
                        <span className="block text-xs font-bold text-slate-500 uppercase tracking-wider">Ticket Category</span>
                        <span className="text-sm font-extrabold text-[#5331EA] mt-0.5 block">{activeTicketBooking.tier}</span>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <span className="block text-xs font-bold text-slate-500 uppercase tracking-wider">Booking Ref</span>
                        <div 
                          onClick={() => handleCopyText(activeTicketBooking.id, 'Booking Ref')}
                          className="text-sm font-mono font-bold text-slate-900 mt-0.5 flex items-center gap-1.5 hover:text-[#5331EA] cursor-pointer group"
                          title="Click to copy Booking Ref"
                        >
                          <span>{activeTicketBooking.id}</span>
                          {copiedId === activeTicketBooking.id ? (
                            <Check size={14} className="text-emerald-600 shrink-0" />
                          ) : (
                            <Copy size={14} className="text-[#5331EA] opacity-60 group-hover:opacity-100 shrink-0" />
                          )}
                        </div>
                      </div>
                      <div>
                        <span className="block text-xs font-bold text-slate-500 uppercase tracking-wider">Qty / Price</span>
                        <span className="text-sm font-bold text-slate-900 mt-0.5 block">{activeTicketBooking.qty} Ticket(s) / ₹{activeTicketBooking.amount.toLocaleString()}</span>
                      </div>
                    </div>
                    {/* Additional Details & Timestamp */}
                    <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-200">
                      <div>
                        <span className="block text-xs font-bold text-slate-500 uppercase tracking-wider">Contact Email</span>
                        <span className="text-xs font-semibold text-slate-700 truncate block mt-0.5 max-w-[160px]" title={activeTicketBooking.email}>
                          {activeTicketBooking.email}
                        </span>
                      </div>
                      <div>
                        <span className="block text-xs font-bold text-slate-500 uppercase tracking-wider">Booking Time</span>
                        <span className="text-xs font-bold text-slate-700 block mt-0.5">
                          {activeTicketBooking.date} at {activeTicketBooking.time}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Col 2: Cancel/Refund Info */}
                  <div className="flex flex-col justify-center">
                    {activeTicketBooking.status === 'Cancelled' || activeTicketBooking.status === 'Refunded' || activeTicketBooking.status === 'Expired' ? (
                      <div className="bg-red-50 border border-red-200 rounded-[15px] p-4 space-y-3">
                        <div className="flex items-center gap-2 text-red-600 font-black text-xs uppercase tracking-wider">
                          <span className="w-2 h-2 rounded-full bg-red-600 animate-pulse"></span>
                          <span>Cancellation / Refund Details</span>
                        </div>
                        <div className="grid grid-cols-2 gap-3 text-xs">
                          <div>
                            <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">Refund Amt</span>
                            <span className="font-extrabold text-slate-900 text-sm">
                              {activeTicketBooking.refundAmount && activeTicketBooking.refundAmount > 0 
                                ? `₹${activeTicketBooking.refundAmount.toLocaleString()}` 
                                : '₹0 (No Refund)'}
                            </span>
                          </div>
                          {activeTicketBooking.refundId && (
                            <div>
                              <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">Refund ID</span>
                              <span className="font-mono text-xs font-bold text-slate-900">{activeTicketBooking.refundId}</span>
                            </div>
                          )}
                        </div>
                        <div className="pt-2 border-t border-red-100">
                          <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">Revocation Reason</span>
                          <span className="block text-xs font-medium text-slate-700 italic mt-1">
                            "{activeTicketBooking.cancelReason || 'No reason provided.'}"
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="bg-[#0AC655]/10 border border-[#0AC655]/30 rounded-[15px] p-5 flex flex-col justify-center items-center text-center space-y-2">
                        <span className="inline-block px-3 py-1 rounded-md text-xs font-black bg-[#0AC655]/20 text-[#0AC655] border border-[#0AC655]/40">
                          ACTIVE BOOKING
                        </span>
                        <p className="text-xs text-slate-600 font-semibold mt-1">
                          This booking is fully active and verified on the blockchain registry.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Col 3: Real Dynamic QR Code */}
                  <div className="flex flex-col items-center justify-center">
                    <div className="bg-white p-4 border border-slate-300 rounded-[15px] w-full max-w-[220px] flex flex-col items-center justify-center gap-2 relative shadow-xs">
                      {/* Real Dynamic QR Code Container with inner padding to prevent clipped corners */}
                      <div className="p-2 bg-white rounded-lg border border-slate-200 flex items-center justify-center">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&margin=2&data=${encodeURIComponent(activeTicketBooking.id)}`}
                          alt={`QR Code for ${activeTicketBooking.id}`}
                          className="w-28 h-28 shrink-0 object-contain block"
                        />
                      </div>
                      <span className="text-xs font-mono font-extrabold text-slate-700 uppercase tracking-widest mt-1">
                        * {activeTicketBooking.id} *
                      </span>
                      <span className="text-[10px] font-black text-[#5331EA] bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 rounded-full">
                        {activeTicketBooking.tierDetails || `${activeTicketBooking.qty}x ${activeTicketBooking.tier}`}
                      </span>
                      
                      {(activeTicketBooking.status === 'Cancelled' || activeTicketBooking.status === 'Refunded' || activeTicketBooking.status === 'Expired') && (
                        <div className="absolute inset-0 bg-red-600/90 backdrop-blur-[1px] flex items-center justify-center rotate-6 scale-110 shadow-lg border-y border-dashed border-white rounded-[15px]">
                          <span className="text-white font-black text-base tracking-widest uppercase select-none">
                            {activeTicketBooking.status === 'Expired' ? 'EXPIRED' : 'VOIDED'}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

          </div>

        </div>
      )}



    </div>
  );
}
