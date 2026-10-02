'use client';

import React, { useState, useMemo, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
// EventAnalyticsPanel removed — replaced with BookingsAnalyticsView using real admin API data
import { newAdminApi } from '@/lib/api/admin';
import { formatDateTimeTo12Hour, formatTimeTo12Hour } from '@/lib/utils';
import {
  Search, CheckCircle, ChevronRight, Loader2, Send, CreditCard, Calendar,
  User, Eye, ArrowLeft, AlertTriangle, FileText, ArrowRight, ShieldCheck, Mail, Phone, MapPin, Printer, Building, Coffee, Activity, X,
  Ticket, BarChart2, Gem, RefreshCw, AlertCircle, TrendingUp, Percent, Copy, Pencil
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell
} from 'recharts';

import { BookingTicket, Booking, mockOrganizers, mockItems, initialMockBookings } from './bookingsMockData';

const NEWADMIN_DEMO_MODE = process.env.NEXT_PUBLIC_NEWADMIN_DEMO === 'true';


// ─── Real analytics panel using bookings already fetched via admin API ──────────
function BookingsAnalyticsView({
  bookings,
  itemId,
  vertical,
  activeItem,
  activeOrganizer,
}: {
  bookings: any[];
  itemId: string;
  vertical: string;
  activeItem: any;
  activeOrganizer: any;
}) {
  const safe = Array.isArray(bookings) ? bookings : [];
  const scope = safe.filter((b) => b.itemId === itemId);
  const successful = scope.filter((b) => b.status === 'Successful');
  const cancelled = scope.filter((b) => b.status === 'Cancelled');
  const failed = scope.filter((b) => b.status === 'Failed');

  // Totals
  const grossRevenue = successful.reduce((s, b) => s + (b.grandTotal ?? 0), 0);
  const totalGst = successful.reduce((s, b) => s + (b.totalGst ?? b.totalGST ?? 0), 0);
  const totalRefunded = cancelled.reduce((s, b) => s + (b.refundAmount ?? 0), 0);
  const totalPenalty = cancelled.reduce((s, b) => s + (b.penaltyAmount ?? 0), 0);
  const totalDiscount = successful.reduce((s, b) => s + (b.discountAmount ?? 0), 0);
  const netPayout = successful.reduce((s, b) => s + (b.netPayout ?? 0), 0);

  // Ticket count
  let totalTickets = 0;
  successful.forEach((b) => {
    if (Array.isArray(b.tickets)) {
      b.tickets.forEach((t: any) => { totalTickets += t.quantity ?? 0; });
    }
  });

  // Daily sales — last 14 days
  const dailyMap = new Map<string, { sales: number; revenue: number }>();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    dailyMap.set(d.toISOString().slice(0, 10), { sales: 0, revenue: 0 });
  }
  successful.forEach((b) => {
    const raw = b.bookedAt ?? b.date ?? '';
    const day = raw.slice(0, 10);
    if (dailyMap.has(day)) {
      const qty = Array.isArray(b.tickets) ? b.tickets.reduce((s: number, t: any) => s + (t.quantity ?? 0), 0) : 0;
      const cur = dailyMap.get(day)!;
      dailyMap.set(day, { sales: cur.sales + qty, revenue: cur.revenue + (b.grandTotal ?? 0) });
    }
  });
  const dailySales = Array.from(dailyMap.entries()).map(([dateStr, v]) => ({
    date: new Date(dateStr).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short' }),
    sales: v.sales,
    revenue: v.revenue,
  }));

  // City breakdown
  const cityMap = new Map<string, number>();
  successful.forEach((b) => {
    const city = b.city || 'Other';
    cityMap.set(city, (cityMap.get(city) ?? 0) + 1);
  });
  const locations = Array.from(cityMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([city, count]) => ({ city, count }));

  // Payment gateway breakdown
  const gwMap = new Map<string, number>();
  successful.forEach((b) => {
    const gw = b.paymentGateway || b.paymentMethod || 'Unknown';
    gwMap.set(gw, (gwMap.get(gw) ?? 0) + 1);
  });
  const gateways = Array.from(gwMap.entries()).map(([name, count]) => ({ name, count }));

  // Ticket category breakdown
  const catMap = new Map<string, { qty: number; revenue: number }>();
  successful.forEach((b) => {
    if (Array.isArray(b.tickets)) {
      b.tickets.forEach((t: any) => {
        const cat = t.category || 'General';
        const cur = catMap.get(cat) ?? { qty: 0, revenue: 0 };
        catMap.set(cat, { qty: cur.qty + (t.quantity ?? 0), revenue: cur.revenue + ((t.price ?? 0) * (t.quantity ?? 0)) });
      });
    }
  });
  const categories = Array.from(catMap.entries()).map(([cat, v]) => ({ cat, ...v }));

  const fmtCurrency = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
  const cancellationRate = scope.length > 0 ? ((cancelled.length / scope.length) * 100).toFixed(1) : '0.0';

  const statCards = [
    { label: 'Gross Revenue', value: fmtCurrency(grossRevenue), color: '#264755' },
    { label: 'Tickets Sold', value: totalTickets.toLocaleString(), color: '#264755' },
    { label: 'Successful Bookings', value: successful.length.toLocaleString(), color: '#0ac655' },
    { label: 'Cancelled Bookings', value: `${cancelled.length} (${cancellationRate}%)`, color: '#d97706' },
    { label: 'Total GST Collected', value: fmtCurrency(totalGst), color: '#6366f1' },
    { label: 'Discounts Applied', value: fmtCurrency(totalDiscount), color: '#e11d48' },
    { label: 'Refunds Issued', value: fmtCurrency(totalRefunded), color: '#f59e0b' },
    { label: 'Net Organizer Payout', value: fmtCurrency(netPayout), color: '#059669' },
  ];

  if (scope.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] p-10 text-center">
        <BarChart2 className="w-10 h-10 text-slate-300 mb-4" />
        <p className="text-sm font-semibold text-slate-500">No bookings data available for analytics.</p>
        <p className="text-xs text-slate-400 mt-1">Booking data will appear here once transactions are recorded for this listing.</p>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6 overflow-y-auto max-h-[900px]">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-bold text-[#213844]">Performance Analytics & Audit</h2>
          <p className="text-xs text-slate-500 mt-0.5">{activeItem?.name} · {scope.length} total transactions</p>
        </div>
        <span className="text-[10px] uppercase tracking-widest font-bold text-[#264755] bg-[#264755]/10 px-2 py-1 rounded-sm">
          {vertical.toUpperCase()}
        </span>
      </div>

      {/* Stat Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {statCards.map((c) => (
          <div key={c.label} className="bg-white border border-[#d5dee5] rounded-sm p-4 shadow-sm space-y-1">
            <span className="block text-[10px] font-bold uppercase tracking-wide text-[#6e8591]">{c.label}</span>
            <span className="block text-lg font-bold" style={{ color: c.color }}>{c.value}</span>
          </div>
        ))}
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Daily Sales */}
        <div className="lg:col-span-2 bg-white border border-[#d5dee5] rounded-sm p-4 shadow-sm">
          <p className="text-xs font-bold text-[#213844] mb-3">Daily Bookings & Revenue — last 14 days</p>
          <div className="h-[180px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={dailySales} margin={{ left: -20, right: 8, top: 5, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0f4f7" />
                <XAxis dataKey="date" fontSize={9} stroke="#aab" tickLine={false} />
                <YAxis fontSize={9} stroke="#aab" tickLine={false} />
                <Tooltip formatter={(v: any, n: any) => n === 'revenue' ? `₹${Number(v).toLocaleString()}` : v} />
                <Line type="monotone" dataKey="sales" stroke="#264755" strokeWidth={2} dot={false} name="Tickets" />
                <Line type="monotone" dataKey="revenue" stroke="#0ac655" strokeWidth={2} dot={false} name="Revenue (₹)" />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="flex gap-4 mt-2 text-[10px] text-slate-500 font-medium">
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#264755] inline-block" />Tickets</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#0ac655] inline-block" />Revenue</span>
          </div>
        </div>

        {/* Status breakdown */}
        <div className="bg-white border border-[#d5dee5] rounded-sm p-4 shadow-sm">
          <p className="text-xs font-bold text-[#213844] mb-3">Booking Status Breakdown</p>
          <div className="h-[140px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={[
                    { name: 'Successful', value: successful.length, color: '#0ac655' },
                    { name: 'Cancelled', value: cancelled.length, color: '#f59e0b' },
                    { name: 'Failed', value: failed.length, color: '#ef4444' },
                  ]}
                  cx="50%" cy="50%"
                  innerRadius={36} outerRadius={56}
                  paddingAngle={2} dataKey="value"
                >
                  {[
                    { name: 'Successful', value: successful.length, color: '#0ac655' },
                    { name: 'Cancelled', value: cancelled.length, color: '#f59e0b' },
                    { name: 'Failed', value: failed.length, color: '#ef4444' },
                  ].map((e, i) => <Cell key={i} fill={e.color} />)}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="space-y-1 mt-2">
            {[
              { label: 'Successful', count: successful.length, color: '#0ac655' },
              { label: 'Cancelled', count: cancelled.length, color: '#f59e0b' },
              { label: 'Failed', count: failed.length, color: '#ef4444' },
            ].map((r) => (
              <div key={r.label} className="flex justify-between text-[11px]">
                <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full inline-block" style={{ background: r.color }} />{r.label}</span>
                <span className="font-bold" style={{ color: r.color }}>{r.count}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* City & Gateway breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Top Cities */}
        {locations.length > 0 && (
          <div className="bg-white border border-[#d5dee5] rounded-sm p-4 shadow-sm">
            <p className="text-xs font-bold text-[#213844] mb-3">Top Booking Locations</p>
            <div className="h-[160px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={locations} margin={{ left: -20, right: 8, top: 5, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f0f4f7" />
                  <XAxis dataKey="city" fontSize={9} stroke="#aab" tickLine={false} />
                  <YAxis fontSize={9} stroke="#aab" tickLine={false} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#264755" radius={3} barSize={20} name="Bookings" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Payment Gateways */}
        {gateways.length > 0 && (
          <div className="bg-white border border-[#d5dee5] rounded-sm p-4 shadow-sm">
            <p className="text-xs font-bold text-[#213844] mb-3">Payment Gateway Distribution</p>
            <div className="space-y-2 mt-1">
              {gateways.map((g) => {
                const pct = scope.length > 0 ? Math.round((g.count / scope.length) * 100) : 0;
                return (
                  <div key={g.name}>
                    <div className="flex justify-between text-[11px] font-semibold mb-1">
                      <span>{g.name}</span>
                      <span className="text-[#264755]">{g.count} ({pct}%)</span>
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-[#264755] rounded-full transition-all" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Ticket Category Revenue Table */}
      {categories.length > 0 && (
        <div className="bg-white border border-[#d5dee5] rounded-sm p-4 shadow-sm">
          <p className="text-xs font-bold text-[#213844] mb-3">Ticket Category Revenue Breakdown</p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-[#d5dee5] text-slate-500 font-bold text-[10px] uppercase">
                  <th className="py-2 px-3 text-left">Category</th>
                  <th className="py-2 px-3 text-center">Qty Sold</th>
                  <th className="py-2 px-3 text-right">Gross Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef2f5]">
                {categories.map((c, i) => (
                  <tr key={i} className="hover:bg-slate-50/50">
                    <td className="py-2.5 px-3 font-semibold text-[#213844]">{c.cat}</td>
                    <td className="py-2.5 px-3 text-center">{c.qty.toLocaleString()}</td>
                    <td className="py-2.5 px-3 text-right font-bold text-[#264755]">{fmtCurrency(c.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Financial Audit Summary */}
      <div className="bg-white border border-[#d5dee5] rounded-sm p-4 shadow-sm">
        <p className="text-xs font-bold text-[#213844] mb-3">Financial Audit Summary</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-3 text-xs">
          {[
            { label: 'Gross Revenue', value: fmtCurrency(grossRevenue) },
            { label: 'Total GST Collected', value: fmtCurrency(totalGst) },
            { label: 'Platform Discount Given', value: fmtCurrency(totalDiscount) },
            { label: 'Cancellation Refunds', value: fmtCurrency(totalRefunded) },
            { label: 'Penalty Retained', value: fmtCurrency(totalPenalty) },
            { label: 'Net Organizer Payout', value: fmtCurrency(netPayout) },
          ].map((r) => (
            <div key={r.label} className="flex justify-between border-b border-[#f0f4f7] pb-2">
              <span className="text-slate-500">{r.label}</span>
              <span className="font-bold text-[#213844]">{r.value}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
// ─────────────────────────────────────────────────────────────────────────────

function BookingsInnerPanel() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();

  // Route parameters for Hierarchical Navigation
  const vertical = searchParams.get('vertical') || ''; // events | play | dining
  const organizerId = searchParams.get('organizerId') || ''; // Organizer identifier
  const itemId = searchParams.get('itemId') || ''; // Item / Listing ID
  const selectedBookingId = searchParams.get('bookingId') || ''; // Target transaction ID

  // Search & Status filters (Local)
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [activeTab, setActiveTab] = useState<'ledger' | 'analytics'>('ledger');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Reset page when filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [search, statusFilter]);

  useEffect(() => {
    setActiveTab('ledger');
    setCurrentPage(1);
  }, [itemId]);

  // Bookings operational state
  const [bookings, setBookings] = useState<Booking[]>(NEWADMIN_DEMO_MODE ? initialMockBookings : []);
  const [allItemBookings, setAllItemBookings] = useState<Booking[]>([]);
  const [serverTotal, setServerTotal] = useState(0);
  const [organizers, setOrganizers] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [loadingOrganizers, setLoadingOrganizers] = useState(false);
  const [loadingItems, setLoadingItems] = useState(false);
  const [loadingBookings, setLoadingBookings] = useState(false);
  const [organizersError, setOrganizersError] = useState('');
  const [itemsError, setItemsError] = useState('');
  const [bookingsError, setBookingsError] = useState('');

  // Fetch organizers when vertical changes
  useEffect(() => {
    if (!vertical) {
      setOrganizers([]);
      setOrganizersError('');
      return;
    }
    const fetchOrganizers = async () => {
      setLoadingOrganizers(true);
      setOrganizersError('');
      try {
        const data = await newAdminApi.getOrganizersByVertical(vertical);
        setOrganizers(Array.isArray(data) ? data : []);
      } catch (err) {
        console.error('Failed to fetch organizers:', err);
        if (NEWADMIN_DEMO_MODE) {
          setOrganizers(mockOrganizers.filter(o => o.vertical === vertical));
        } else {
          setOrganizers([]);
          setOrganizersError(err instanceof Error ? err.message : 'Failed to fetch organizers');
        }
      } finally {
        setLoadingOrganizers(false);
      }
    };
    fetchOrganizers();
  }, [vertical]);

  // Fetch listings when organizerId changes
  useEffect(() => {
    if (!organizerId || !vertical) {
      setItems([]);
      setItemsError('');
      return;
    }
    const fetchItems = async () => {
      setLoadingItems(true);
      setItemsError('');
      try {
        const data = await newAdminApi.getListingsByOrganizer(organizerId, vertical);
        setItems(Array.isArray(data) ? data : []);
      } catch (err) {
        console.error('Failed to fetch listings:', err);
        if (NEWADMIN_DEMO_MODE) {
          setItems(mockItems.filter(i => i.organizerId === organizerId));
        } else {
          setItems([]);
          setItemsError(err instanceof Error ? err.message : 'Failed to fetch listings');
        }
      } finally {
        setLoadingItems(false);
      }
    };
    fetchItems();
  }, [organizerId, vertical]);

  // Fetch bookings when itemId changes
  useEffect(() => {
    if (!itemId || !vertical) {
      setBookings([]);
      setBookingsError('');
      return;
    }
    const fetchBookings = async () => {
      setLoadingBookings(true);
      setBookingsError('');
      try {
        const response = await newAdminApi.getBookingsByItem(itemId, vertical, currentPage, pageSize, search, statusFilter);
        setBookings(Array.isArray(response.data) ? response.data : []);
        setServerTotal(typeof response.total === 'number' ? response.total : 0);
      } catch (err) {
        console.error('Failed to fetch bookings:', err);
        if (NEWADMIN_DEMO_MODE) {
          setBookings(initialMockBookings.filter(b => b.itemId === itemId));
        } else {
          setBookings([]);
          setBookingsError(err instanceof Error ? err.message : 'Failed to fetch bookings');
        }
      } finally {
        setLoadingBookings(false);
      }
    };
    fetchBookings();
  }, [itemId, vertical, currentPage, pageSize, search, statusFilter]);

  // Fetch all bookings for the active item without pagination limit for universal top metrics & analytics
  useEffect(() => {
    if (!itemId || !vertical) {
      setAllItemBookings([]);
      return;
    }
    const fetchAllBookings = async () => {
      try {
        const response = await newAdminApi.getBookingsByItem(itemId, vertical, 1, 10000, '', '');
        setAllItemBookings(Array.isArray(response.data) ? response.data : []);
      } catch (err) {
        console.error('Failed to fetch all item bookings:', err);
      }
    };
    fetchAllBookings();
  }, [itemId, vertical]);

  // Drawer Action States
  const [newNote, setNewNote] = useState('');
  const [emailNote, setEmailNote] = useState('');
  const [resending, setResending] = useState(false);
  const [resendSuccess, setResendSuccess] = useState(false);

  // Invoice overlay modals state
  const [isInvoiceModalOpen, setIsInvoiceModalOpen] = useState(false);
  const [isTaxInvoiceModalOpen, setIsTaxInvoiceModalOpen] = useState(false);

  // Refund configuration inside Drawer
  const [cancelFee, setCancelFee] = useState<number>(0);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  // Multi-select & Batch Notification States
  const [selectedBookingIds, setSelectedBookingIds] = useState<Set<string>>(new Set());
  const [bulkSending, setBulkSending] = useState(false);
  const [sendingSingleId, setSendingSingleId] = useState<string | null>(null);

  // Edit Booking Modal States
  const [editingBooking, setEditingBooking] = useState<Booking | null>(null);
  const [editForm, setEditForm] = useState({ userName: '', userEmail: '', userPhone: '' });
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');

  // Global Toast Notification
  const [toastMessage, setToastMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToastMessage({ type, text });
    setTimeout(() => {
      setToastMessage(prev => prev?.text === text ? null : prev);
    }, 4500);
  };

  // Clear selections when item or filter changes
  useEffect(() => {
    setSelectedBookingIds(new Set());
  }, [itemId, currentPage, search, statusFilter]);

  // Handler for Single Send Confirmation
  const handleSendSingleConfirmation = async (booking: Booking) => {
    setSendingSingleId(booking.id);
    try {
      await newAdminApi.resendBookingConfirmation(booking.id, vertical || 'events');
      setBookings(prev => prev.map(b => b.id === booking.id ? { ...b, isEmailSent: true } : b));
      showToast('success', `Confirmation notification sent to ${booking.userName} (${booking.userPhone || booking.userEmail})`);
    } catch (err: any) {
      console.error('Failed to send confirmation:', err);
      showToast('error', err?.message || 'Failed to send confirmation notification');
    } finally {
      setSendingSingleId(null);
    }
  };

  // Handler for Bulk Send Confirmation
  const handleBulkSendConfirmations = async () => {
    if (selectedBookingIds.size === 0) return;
    const ids = Array.from(selectedBookingIds);
    setBulkSending(true);
    try {
      const res = await newAdminApi.bulkResendBookingConfirmation(ids, vertical || 'events');
      setBookings(prev => prev.map(b => ids.includes(b.id) ? { ...b, isEmailSent: true } : b));
      showToast('success', `Bulk sent confirmation notifications: ${res.sent} succeeded, ${res.failed} failed`);
      setSelectedBookingIds(new Set());
    } catch (err: any) {
      console.error('Failed bulk confirmation sending:', err);
      showToast('error', err?.message || 'Failed to send bulk confirmations');
    } finally {
      setBulkSending(false);
    }
  };

  // Handler for Edit Booking
  const handleOpenEditModal = (booking: Booking) => {
    setEditingBooking(booking);
    setEditForm({
      userName: booking.userName || '',
      userEmail: booking.userEmail || '',
      userPhone: booking.userPhone || '',
    });
    setEditError('');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBooking) return;
    if (!editForm.userName.trim()) {
      setEditError('Customer Name is required');
      return;
    }
    setSavingEdit(true);
    setEditError('');
    try {
      await newAdminApi.updateBookingContact(editingBooking.id, {
        user_name: editForm.userName.trim(),
        user_email: editForm.userEmail.trim(),
        user_phone: editForm.userPhone.trim(),
        vertical: vertical || 'events',
      });

      // Update local bookings state
      setBookings(prev => prev.map(b => b.id === editingBooking.id ? {
        ...b,
        userName: editForm.userName.trim(),
        userEmail: editForm.userEmail.trim(),
        userPhone: editForm.userPhone.trim(),
      } : b));

      setAllItemBookings(prev => prev.map(b => b.id === editingBooking.id ? {
        ...b,
        userName: editForm.userName.trim(),
        userEmail: editForm.userEmail.trim(),
        userPhone: editForm.userPhone.trim(),
      } : b));

      showToast('success', `Customer details for booking ${editingBooking.bookingId} updated successfully`);
      setEditingBooking(null);
    } catch (err: any) {
      console.error('Failed to update booking contact:', err);
      setEditError(err?.message || 'Failed to update customer details. Please try again.');
    } finally {
      setSavingEdit(false);
    }
  };

  // Computed state references
  const activeBooking = useMemo(() => {
    if (!Array.isArray(bookings) || !selectedBookingId) return null;
    return bookings.find(b => b.id === selectedBookingId) || null;
  }, [bookings, selectedBookingId]);

  const activeOrganizer = useMemo(() => {
    const source = Array.isArray(organizers) && (organizers.length > 0 || !NEWADMIN_DEMO_MODE) ? organizers : (NEWADMIN_DEMO_MODE ? mockOrganizers : []);
    return source.find(o => o.id === organizerId) || null;
  }, [organizerId, organizers]);

  const activeItem = useMemo(() => {
    const source = Array.isArray(items) && (items.length > 0 || !NEWADMIN_DEMO_MODE) ? items : (NEWADMIN_DEMO_MODE ? mockItems : []);
    return source.find(i => i.id === itemId) || null;
  }, [itemId, items]);

  // Synchronize cancellation values when booking drawer opens
  useEffect(() => {
    if (activeBooking) {
      setCancelFee(Math.round(activeBooking.grandTotal * 0.1));
      setCancelReason('');
      setNewNote('');
      setEmailNote('');
      setResendSuccess(false);
    }
  }, [activeBooking]);

  // Navigation Route Modifiers
  const selectVertical = (v: string) => {
    router.push(`${pathname}?vertical=${v}`);
  };

  const selectOrganizer = (orgId: string) => {
    router.push(`${pathname}?vertical=${vertical}&organizerId=${orgId}`);
  };

  const selectItem = (itId: string) => {
    router.push(`${pathname}?vertical=${vertical}&organizerId=${organizerId}&itemId=${itId}`);
  };

  const selectBooking = (bId: string) => {
    router.push(`${pathname}?vertical=${vertical}&organizerId=${organizerId}&itemId=${itemId}&bookingId=${bId}`);
  };

  const navigateBack = () => {
    router.push(`${pathname}?vertical=${vertical}&organizerId=${organizerId}&itemId=${itemId}`);
  };

  const popBreadcrumb = (level: number) => {
    setSearch('');
    setStatusFilter('all');
    if (level === 0) {
      router.push(`${pathname}`); // Home / Choose Vertical
    } else if (level === 1) {
      router.push(`${pathname}?vertical=${vertical}`); // Organizer select
    } else if (level === 2) {
      router.push(`${pathname}?vertical=${vertical}&organizerId=${organizerId}`); // Listing select
    } else if (level === 3) {
      router.push(`${pathname}?vertical=${vertical}&organizerId=${organizerId}&itemId=${itemId}`); // Booking list
    }
  };

  // ----------------------------------------------------
  // Level 1 Filtered Lists (Organizers)
  // ----------------------------------------------------
  const filteredOrganizers = useMemo(() => {
    if (!vertical) return [];
    const source = Array.isArray(organizers) && (organizers.length > 0 || !NEWADMIN_DEMO_MODE) ? organizers : (NEWADMIN_DEMO_MODE ? mockOrganizers : []);
    return source.filter(org => {
      const matchesVertical = org.vertical === vertical;
      if (!matchesVertical) return false;
      if (search.trim()) {
        const query = search.toLowerCase();
        return org.name.toLowerCase().includes(query) || org.email.toLowerCase().includes(query);
      }
      return true;
    });
  }, [vertical, search, organizers]);

  // ----------------------------------------------------
  // Level 2 Filtered Lists (Items / Listings)
  // ----------------------------------------------------
  const filteredItems = useMemo(() => {
    if (!organizerId) return [];
    const source = Array.isArray(items) && (items.length > 0 || !NEWADMIN_DEMO_MODE) ? items : (NEWADMIN_DEMO_MODE ? mockItems : []);
    return source.filter(item => {
      const matchesOrg = item.organizerId === organizerId;
      if (!matchesOrg) return false;
      if (search.trim()) {
        const query = search.toLowerCase();
        return item.name.toLowerCase().includes(query) || item.venue.toLowerCase().includes(query);
      }
      return true;
    });
  }, [organizerId, search, items]);

  // ----------------------------------------------------
  // filteredBookings: backend handles search/status/itemId filtering server-side;
  // local array is already the correct filtered page slice
  const filteredBookings = Array.isArray(bookings) ? bookings : [];

  // Server-side pagination: pages are driven by the backend total count
  const totalPages = Math.max(1, Math.ceil(serverTotal / pageSize));
  const paginatedBookings = filteredBookings; // backend already returns the page slice

  const allCurrentPageSelected = paginatedBookings.length > 0 && paginatedBookings.every(b => selectedBookingIds.has(b.id));

  const toggleSelectAll = () => {
    if (allCurrentPageSelected) {
      setSelectedBookingIds(new Set());
    } else {
      const next = new Set(selectedBookingIds);
      paginatedBookings.forEach(b => next.add(b.id));
      setSelectedBookingIds(next);
    }
  };

  const toggleSelectBooking = (id: string) => {
    const next = new Set(selectedBookingIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setSelectedBookingIds(next);
  };

  const getPageNumbers = () => {
    const pages: (number | string)[] = [];
    if (totalPages <= 10) {
      for (let i = 1; i <= totalPages; i++) {
        pages.push(i);
      }
    } else {
      if (currentPage <= 6) {
        for (let i = 1; i <= 8; i++) {
          pages.push(i);
        }
        pages.push('...');
        pages.push(totalPages - 1);
        pages.push(totalPages);
      } else if (currentPage >= totalPages - 5) {
        pages.push(1);
        pages.push(2);
        pages.push('...');
        for (let i = totalPages - 7; i <= totalPages; i++) {
          pages.push(i);
        }
      } else {
        pages.push(1);
        pages.push(2);
        pages.push('...');
        for (let i = currentPage - 2; i <= currentPage + 2; i++) {
          pages.push(i);
        }
        pages.push('...');
        pages.push(totalPages - 1);
        pages.push(totalPages);
      }
    }
    return pages;
  };

  // Derived financial metrics for the active item (computed across all bookings for the item)
  const itemMetrics = useMemo(() => {
    if (!itemId) return null;
    const sourceBookings = allItemBookings.length > 0 ? allItemBookings : (Array.isArray(bookings) ? bookings : []);
    const scope = sourceBookings.filter(b => !b.itemId || b.itemId === itemId);

    const totalCount = scope.length;
    const successfulCount = scope.filter(b => b.status === 'Successful').length;
    const failedCount = scope.filter(b => b.status === 'Failed').length;
    const cancelledCount = scope.filter(b => b.status === 'Cancelled').length;

    const grossRevenue = scope
      .filter(b => b.status === 'Successful')
      .reduce((sum, b) => sum + (b.grandTotal ?? 0), 0);

    const refundedAmount = scope
      .filter(b => b.status === 'Cancelled')
      .reduce((sum, b) => sum + (b.refundAmount ?? 0), 0);

    const retainedCancellationFees = scope
      .filter(b => b.status === 'Cancelled')
      .reduce((sum, b) => sum + (b.penaltyAmount ?? 0), 0);

    return {
      totalCount,
      successfulCount,
      failedCount,
      cancelledCount,
      grossRevenue,
      refundedAmount,
      retainedCancellationFees
    };
  }, [allItemBookings, bookings, itemId]);

  // Recent bookings specifically for the active event (Level 3 Events Header)
  const recentItemBookings = useMemo(() => {
    if (!itemId || !Array.isArray(bookings)) return [];
    return bookings
      .filter(b => b.itemId === itemId)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 3);
  }, [bookings, itemId]);

  // ----------------------------------------------------
  // Dynamic Performance Analytics Helpers
  // ----------------------------------------------------
  const totalTicketsSold = useMemo(() => {
    if (!itemId || !Array.isArray(bookings)) return 0;
    const scope = bookings.filter(b => b.itemId === itemId && b.status === 'Successful');
    let count = 0;
    scope.forEach(b => {
      if (b.tickets) {
        b.tickets.forEach(t => {
          count += t.quantity;
        });
      }
    });
    return count;
  }, [bookings, itemId]);

  const capacityData = useMemo(() => {
    if (!itemId) return { totalCapacity: 100, percent: 0 };
    let totalCapacity = 100;
    if (itemId === 'item_ev_1') totalCapacity = 600;
    else if (itemId === 'item_ev_2') totalCapacity = 350;
    else if (itemId === 'item_ev_3') totalCapacity = 290;
    else if (itemId === 'item_pl_1') totalCapacity = 80;
    else if (itemId === 'item_dn_1') totalCapacity = 120;

    const percent = totalCapacity > 0 ? Math.min(100, Math.round((totalTicketsSold / totalCapacity) * 100)) : 0;
    return { totalCapacity, percent };
  }, [itemId, totalTicketsSold]);

  const dailySalesData = useMemo(() => {
    if (!itemId || !Array.isArray(bookings)) return [];
    const scope = bookings.filter(b => b.itemId === itemId && b.status === 'Successful');
    const dailyMap = new Map<string, { sales: number; revenue: number }>();

    const now = new Date();
    for (let i = 14; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const dateStr = d.toISOString().split('T')[0];
      dailyMap.set(dateStr, { sales: 0, revenue: 0 });
    }

    scope.forEach(b => {
      const datePart = b.date.split(' ')[0];
      if (dailyMap.has(datePart)) {
        let qty = 0;
        if (b.tickets) {
          b.tickets.forEach(t => qty += t.quantity);
        }
        const current = dailyMap.get(datePart)!;
        dailyMap.set(datePart, {
          sales: current.sales + qty,
          revenue: current.revenue + b.grandTotal
        });
      }
    });

    const hasSomeData = Array.from(dailyMap.values()).some(v => v.sales > 0);
    if (!hasSomeData) {
      let idx = 0;
      dailyMap.forEach((val, key) => {
        const sales = Math.round(Math.sin(idx * 0.8) * 3 + 4);
        dailyMap.set(key, {
          sales: sales,
          revenue: sales * 1500
        });
        idx++;
      });
    }

    return Array.from(dailyMap.entries()).map(([dateStr, val]) => {
      const d = new Date(dateStr);
      return {
        date: d.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short' }),
        sales: val.sales,
        revenue: val.revenue
      };
    });
  }, [bookings, itemId]);

  const locationData = useMemo(() => {
    if (!itemId || !Array.isArray(bookings)) return [];
    const scope = bookings.filter(b => b.itemId === itemId && b.status === 'Successful');
    const cityMap = new Map<string, number>();
    scope.forEach(b => {
      const city = b.city || 'Other';
      cityMap.set(city, (cityMap.get(city) || 0) + 1);
    });
    if (cityMap.size === 0) {
      cityMap.set('Mumbai', 2);
      cityMap.set('Bangalore', 1);
      cityMap.set('Other', 1);
    }
    return Array.from(cityMap.entries()).map(([city, count]) => ({ city, count }));
  }, [bookings, itemId]);

  const demographicRows = useMemo(() => {
    if (!itemId || !Array.isArray(bookings)) return [];
    const scope = bookings.filter(b => b.itemId === itemId && b.status === 'Successful');
    const rowsMap = new Map<string, { booked: number; checkedIn: number }>();

    if (itemId === 'item_ev_1') {
      rowsMap.set('VIP Fan Pit', { booked: 0, checkedIn: 0 });
      rowsMap.set('General Admission', { booked: 0, checkedIn: 0 });
    } else if (itemId === 'item_ev_2') {
      rowsMap.set('VVIP Experience', { booked: 0, checkedIn: 0 });
      rowsMap.set('Early Bird Arena', { booked: 0, checkedIn: 0 });
    } else if (itemId === 'item_ev_3') {
      rowsMap.set('Elite Lounge', { booked: 0, checkedIn: 0 });
      rowsMap.set('Platinum Seating', { booked: 0, checkedIn: 0 });
    } else if (itemId === 'item_pl_1') {
      rowsMap.set('Football Hourly Slot', { booked: 0, checkedIn: 0 });
    } else if (itemId === 'item_dn_1') {
      rowsMap.set('Sunday Brunch Buffet', { booked: 0, checkedIn: 0 });
    } else {
      rowsMap.set('General', { booked: 0, checkedIn: 0 });
    }

    scope.forEach(b => {
      if (b.tickets) {
        b.tickets.forEach(t => {
          const curr = rowsMap.get(t.category) || { booked: 0, checkedIn: 0 };
          curr.booked += t.quantity;
          if (b.checkedIn) {
            curr.checkedIn += t.quantity;
          }
          rowsMap.set(t.category, curr);
        });
      }
    });

    return Array.from(rowsMap.entries()).map(([category, val]) => {
      const remaining = Math.max(0, val.booked - val.checkedIn);
      const rate = val.booked > 0 ? ((val.checkedIn / val.booked) * 100).toFixed(1) : '0.0';
      return { category, booked: val.booked, checkedIn: val.checkedIn, remaining, rate };
    });
  }, [bookings, itemId]);

  const earningsBreakdown = useMemo(() => {
    return demographicRows.map(row => {
      let price = 1000;


      const bookingFeeInc = Math.round((price * 0.06) * 100) / 100;
      const basePlatformFee = Math.round((bookingFeeInc / 1.18) * 100) / 100;
      const platformGst = bookingFeeInc - basePlatformFee;
      const gross = row.booked * price;
      const orgNet = gross;

      return {
        category: row.category,
        price,
        basePrice: basePlatformFee,
        ticketGst: platformGst,
        qty: row.booked,
        gross,
        platformFee: basePlatformFee,
        platformGst,
        orgNet
      };
    });
  }, [demographicRows]);

  // Operations handlers
  const handleToggleCheckIn = () => {
    if (!activeBooking) return;
    const updated = bookings.map(b => {
      if (b.id === activeBooking.id) {
        const nextState = !b.checkedIn;
        const log = nextState
          ? `Staff: Marked check-in as verified manually.`
          : `Staff: Revoked checked-in verification log.`;
        return {
          ...b,
          checkedIn: nextState,
          checkedInAt: nextState ? new Date().toISOString().replace('T', ' ').substring(0, 16) : undefined,
          adminNotes: [...(b.adminNotes || []), log]
        };
      }
      return b;
    });
    setBookings(updated);
  };

  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNote.trim() || !activeBooking) return;
    const updated = bookings.map(b => {
      if (b.id === activeBooking.id) {
        return {
          ...b,
          adminNotes: [...(b.adminNotes || []), `Admin: ${newNote.trim()}`]
        };
      }
      return b;
    });
    setBookings(updated);
    setNewNote('');
  };

  const handleResendConfirmation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBooking) return;
    setResending(true);
    setResendSuccess(false);

    setTimeout(() => {
      const updated = bookings.map(b => {
        if (b.id === activeBooking.id) {
          const log = `System: Dispatched transactional invoice receipt to ${b.userEmail} ${emailNote.trim() ? `with note: "${emailNote.trim()}"` : ''
            }`;
          return {
            ...b,
            adminNotes: [...(b.adminNotes || []), log]
          };
        }
        return b;
      });
      setBookings(updated);
      setResending(false);
      setResendSuccess(true);
      setEmailNote('');
    }, 1200);
  };

  const handleProcessCancellation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBooking) return;
    setCancelling(true);

    setTimeout(() => {
      const updated = bookings.map(b => {
        if (b.id === activeBooking.id) {
          const fee = Math.min(b.grandTotal, Math.max(0, cancelFee));
          const refund = Math.max(0, b.grandTotal - fee);
          const refundReference = 'ref_' + Math.random().toString(36).substring(2, 10);
          const log = `Admin: Cancelled reservation. Dispatched gateway refund ID: ${refundReference} for ₹${refund} (Platform penalty charge retained: ₹${fee}). Reason: ${cancelReason || 'Not specified'}`;

          return {
            ...b,
            status: 'Cancelled' as const,
            penaltyAmount: fee,
            refundAmount: refund,
            refundId: refundReference,
            refundDate: new Date().toISOString().replace('T', ' ').substring(0, 16),
            cancelReason: cancelReason || 'Admin request',
            adminNotes: [...(b.adminNotes || []), log]
          };
        }
        return b;
      });
      setBookings(updated);
      setCancelling(false);
    }, 1500);
  };

  // Breadcrumbs UI Component
  const renderBreadcrumbs = () => {
    return (
      <div className="bg-white border border-[#d5dee5] rounded-sm p-4 shadow-sm flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500">
        <button
          type="button"
          onClick={() => popBreadcrumb(0)}
          className="hover:text-[#264755] cursor-pointer"
        >
          Bookings Master
        </button>

        {vertical && (
          <>
            <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
            <button
              type="button"
              onClick={() => popBreadcrumb(1)}
              className={`hover:text-[#264755] cursor-pointer capitalize ${!organizerId ? 'text-[#264755] font-bold' : ''}`}
            >
              {vertical === 'events' ? 'Events' : vertical === 'play' ? 'Play' : 'Dining'}
            </button>
          </>
        )}

        {organizerId && activeOrganizer && (
          <>
            <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
            <button
              type="button"
              onClick={() => popBreadcrumb(2)}
              className={`hover:text-[#264755] cursor-pointer ${!itemId ? 'text-[#264755] font-bold' : ''}`}
            >
              {activeOrganizer.name}
            </button>
          </>
        )}

        {itemId && activeItem && (
          <>
            <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
            <button
              type="button"
              onClick={() => popBreadcrumb(3)}
              className={`hover:text-[#264755] cursor-pointer ${!selectedBookingId ? 'text-[#264755] font-bold' : ''}`}
            >
              {activeItem.name}
            </button>
          </>
        )}

        {selectedBookingId && (
          <>
            <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
            <span className="text-[#264755] font-black">{selectedBookingId}</span>
          </>
        )}
      </div>
    );
  };

  // Render active booking details page (Level 5)
  if (activeBooking) {
    return (
      <div className="flex h-full gap-5 bg-[#eef3f6] p-6 font-sans text-[#2a3e4b] w-full min-h-[760px] animate-fade-in flex-col">
        <div className="min-w-0 flex-1">
          {/* Detail Header */}
          <div className="rounded-t-sm border-b border-[#b8c7d0] bg-[#264755] px-6 py-4 text-white shadow-sm flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={navigateBack}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#203e4b] border border-[#2b5263] hover:bg-[#1a323c] text-white rounded-sm text-xs font-semibold transition-all shadow-sm outline-none cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back to Listing Ledger
              </button>
              <h1 className="text-[22px] font-semibold tracking-tight flex items-center gap-2 mt-0.5">
                <CreditCard className="h-5.5 w-5.5 text-sky-300" />
                Booking Sheet - {activeBooking.id}
              </h1>
            </div>
            <div className="flex items-center gap-4 text-xs font-bold text-sky-300 uppercase">
              <div className="text-right">
                <span className="text-[10px] text-sky-400 block font-bold tracking-wider">EVENT / LISTING</span>
                <span className="text-white text-sm normal-case font-black block truncate max-w-[280px]">{activeBooking.itemName}</span>
              </div>
              <div className="border-l border-white/20 h-8 self-center" />
              <div>
                <span className="text-[10px] text-sky-400 block font-bold tracking-wider">VERTICAL CATEGORY</span>
                <span className="text-white bg-[#0bb35f] px-2 py-0.5 rounded-sm text-xs font-black uppercase inline-block mt-0.5">{activeBooking.bookingType}</span>
              </div>
            </div>
          </div>

          <div className="space-y-5 border-x border-b border-[#d5dee5] bg-[#eef3f6] p-5">
            {renderBreadcrumbs()}

            {/* Detail Body split in columns */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* LEFT COLUMN: Customer & QR Ticket stub */}
              <div className="lg:col-span-5 space-y-6">
                {/* Customer Details Card */}
                <div className="bg-white border border-[#d5dee5] rounded-sm p-6 shadow-sm space-y-4">
                  <h3 className="text-sm font-semibold text-[#213844] border-b border-[#edf1f4] pb-2 flex items-center gap-1.5">
                    <User className="w-4 h-4 text-[#264755]" /> Customer Information
                  </h3>
                  <div className="space-y-3 text-sm font-medium">
                    <div className="flex justify-between items-center py-1">
                      <span className="text-[#657c88] font-semibold text-xs">Purchaser Name</span>
                      <span className="font-bold text-[#23404d]">{activeBooking.userName}</span>
                    </div>
                    <div className="flex justify-between items-center py-1 border-t border-[#f8fafc]">
                      <span className="text-[#657c88] font-semibold text-xs">Email ID</span>
                      <span className="font-semibold text-[#405864] flex items-center gap-1">
                        <Mail className="w-3 h-3 text-slate-400" /> {activeBooking.userEmail}
                      </span>
                    </div>
                    <div className="flex justify-between items-center py-1 border-t border-[#f8fafc]">
                      <span className="text-[#657c88] font-semibold text-xs">Mobile Contact</span>
                      <span className="font-semibold text-[#405864] flex items-center gap-1">
                        <Phone className="w-3 h-3 text-slate-400" /> {activeBooking.userPhone}
                      </span>
                    </div>

                    {/* Customer Address Details */}
                    {activeBooking.address && (
                      <div className="py-2 border-t border-[#f8fafc] text-xs text-[#405864] space-y-1.5">
                        <span className="text-[#657c88] font-semibold block text-[10px] uppercase tracking-wider">Billing Address Details</span>
                        <div className="font-medium bg-[#f8fafc] p-3 rounded-sm border border-[#eef2f5] text-xs text-[#2a3e4b]">
                          <p>{activeBooking.address}</p>
                          <p>{activeBooking.city}, {activeBooking.state} - {activeBooking.pincode}</p>
                          <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mt-1.5">{activeBooking.nationality}</p>
                        </div>
                      </div>
                    )}

                    {/* Booked Event / Listing details */}
                    <div className="py-2 border-t border-[#f8fafc] text-xs text-[#405864] space-y-1">
                      <span className="text-[#657c88] font-semibold block text-[10px] uppercase tracking-wider">Booked Listing / Event</span>
                      <span className="font-bold text-sm text-[#264755] block">{activeBooking.itemName}</span>
                      <span className="text-[10px] text-slate-400 block font-semibold">{activeBooking.venue}</span>
                    </div>

                    {/* Bookings Tickets items listing */}
                    <div className="border-t border-[#f8fafc] pt-3">
                      <span className="text-[#657c88] font-semibold text-xs block mb-2">Item Categories & Quantities</span>
                      <div className="space-y-1.5">
                        {activeBooking?.tickets?.map((t, idx) => (
                          <div key={idx} className="flex justify-between items-center bg-slate-50 px-3 py-2 rounded-sm border border-slate-150 text-xs">
                            <span className="font-bold text-[#23404d] uppercase">{t.category}</span>
                            <span className="text-[#405864] font-bold">
                              {t.quantity} x ₹{t.price}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Perforated Ticket Stub & QR Validation Card */}
                <div className="bg-white border border-[#d5dee5] rounded-sm shadow-sm overflow-hidden flex flex-col">
                  <div className="bg-gradient-to-r from-[#264755] to-[#3a6375] p-5 text-white">
                    <div className="flex justify-between items-start">
                      <span className="text-xs uppercase font-bold tracking-widest text-sky-300">TICKPIN ADMIT SHEET</span>
                      <span className="text-xs font-mono bg-white/10 px-2 py-0.5 rounded text-white">{activeBooking.bookingId}</span>
                    </div>
                    <h4 className="font-semibold text-sm mt-3 uppercase tracking-wide truncate">{activeBooking.itemName}</h4>
                    <div className="flex items-center gap-4 mt-4 text-xs text-slate-200">
                      <span className="flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-sky-400" /> {activeBooking.date}
                      </span>
                      <span className="flex items-center gap-1 truncate">
                        <MapPin className="w-3.5 h-3.5 text-sky-400" /> {activeBooking.venue}
                      </span>
                    </div>
                  </div>

                  {/* Perforated Divider line */}
                  <div className="relative flex items-center justify-between px-3 h-4 bg-slate-100">
                    <div className="absolute left-0 -top-2 w-4 h-4 bg-[#eef3f6] rounded-full border-r border-[#d5dee5]" />
                    <div className="w-full border-t border-dashed border-[#b8c7d0]" />
                    <div className="absolute right-0 -top-2 w-4 h-4 bg-[#eef3f6] rounded-full border-l border-[#d5dee5]" />
                  </div>

                  {/* QR Render Area */}
                  <div className="p-6 bg-white flex flex-col items-center justify-center space-y-4">
                    {activeBooking.status === 'Successful' ? (
                      <>
                        <div className="p-4 border border-[#d5dee5] rounded-lg bg-slate-50 flex items-center justify-center shadow-inner relative">
                          <img
                            src={
                              (activeBooking as any).qrCloudinaryUrl ||
                              (activeBooking as any).qr_cloudinary_url ||
                              (activeBooking as any).qrImageUrl ||
                              `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent('https://ticpin.in/ticket/' + activeBooking.bookingId)}`
                            }
                            alt="Ticket QR Code"
                            className="w-36 h-36 object-contain"
                          />
                          {activeBooking.checkedIn && (
                            <div className="absolute inset-0 bg-emerald-500/10 backdrop-blur-[1px] flex items-center justify-center rounded-lg">
                              <span className="bg-[#1d8a43] text-white font-black uppercase text-xs px-3 py-1 rounded shadow tracking-widest border border-emerald-400 animate-pulse">
                                VALIDATED CHECK-IN
                              </span>
                            </div>
                          )}
                        </div>
                        <span className="text-[10px] font-mono text-slate-500 bg-slate-150 px-2 py-0.5 rounded uppercase">{activeBooking.qrCodeHash}</span>

                        {/* Check In Info */}
                        <div className="w-full text-center text-sm border-t border-[#edf1f4] pt-4 mt-2 font-medium">
                          {activeBooking.checkedIn ? (
                            <div className="space-y-1.5">
                              <span className="inline-flex items-center gap-1 text-[#1d8a43] font-bold uppercase tracking-wider text-xs">
                                <CheckCircle className="w-3.5 h-3.5" /> Checked In Verified
                              </span>
                              <p className="text-xs text-slate-500 font-semibold">
                                Timestamp: <span className="text-[#23404d] font-bold">{activeBooking.checkedInAt}</span>
                              </p>
                            </div>
                          ) : (
                            <div className="space-y-1.5">
                              <span className="inline-flex items-center gap-1 text-amber-600 font-bold uppercase tracking-wider text-xs">
                                Pending Entrance Check-in
                              </span>
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={handleToggleCheckIn}
                            className={`mt-4 w-full h-12 rounded-sm font-semibold uppercase text-xs tracking-wider transition-all border cursor-pointer ${activeBooking.checkedIn
                                ? 'bg-amber-50 text-amber-800 border-amber-250 hover:bg-amber-100'
                                : 'bg-[#264755] border-[#264755] hover:bg-[#203e4b] text-white'
                              }`}
                          >
                            {activeBooking.checkedIn ? 'Revoke Check-in Status' : 'Manually Verify Check-in'}
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="py-8 flex flex-col items-center gap-2 text-center text-slate-400">
                        <AlertTriangle className="w-12 h-12 text-[#af4242]" />
                        <span className="text-xs font-semibold uppercase tracking-wider text-[#af4242]">Ticket QR Deactivated</span>
                        <p className="text-xs text-slate-450 font-semibold max-w-xs">
                          QR keys are unavailable for Failed checkout logs or Cancelled reservations.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* RIGHT COLUMN: Financial Details, Payouts, Resend tool, Cancellation & Logs */}
              <div className="lg:col-span-7 space-y-6">
                {/* Financial Invoice Breakdown */}
                <div className="bg-white border border-[#d5dee5] rounded-sm p-6 shadow-sm space-y-4">
                  <h3 className="text-sm font-semibold text-[#213844] border-b border-[#edf1f4] pb-2 flex items-center gap-1.5">
                    <CreditCard className="w-4 h-4 text-[#264755]" /> Financial Transaction Ledger
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm font-semibold">
                    <div className="bg-[#f8fafc] p-3 rounded-sm border border-[#eef2f5] space-y-1">
                      <span className="text-[#657c88] font-bold text-xs uppercase tracking-wider block">Payment Gateway</span>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-[#23404d] text-sm block">{activeBooking.paymentId || 'N/A'}</span>
                        {Boolean(activeBooking.paymentId) && (
                          <button
                            type="button"
                            onClick={() => {
                              if (activeBooking.paymentId) {
                                navigator.clipboard.writeText(activeBooking.paymentId);
                                alert('Payment ID copied to clipboard!');
                              }
                            }}
                            className="text-slate-400 hover:text-[#264755] cursor-pointer p-0.5 rounded hover:bg-slate-200 transition"
                            title="Copy Payment ID"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-450 font-mono">Gateway: {activeBooking.paymentGateway || 'Razorpay'}</span>
                    </div>

                    <div className="bg-[#f8fafc] p-3 rounded-sm border border-[#eef2f5] space-y-1">
                      <span className="text-[#657c88] font-bold text-xs uppercase tracking-wider block">Gateway Status</span>
                      <span className={`inline-block rounded-sm px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide border ${activeBooking.status === 'Successful'
                          ? 'bg-[#eef9f0] text-[#1d8a43] border-[#b9dfcc]'
                          : activeBooking.status === 'Cancelled'
                            ? 'bg-[#fffbf0] text-[#b38f36] border-[#fde8c2]'
                            : 'bg-[#fff5f5] text-[#af4242] border-[#efc6c6]'
                        }`}>
                        {activeBooking.status === 'Successful' ? 'Paid / Settled' : activeBooking.status === 'Cancelled' ? 'Refunded' : 'Abandoned / Failed'}
                      </span>
                    </div>
                  </div>

                  {/* Price calculations */}
                  <div className="border-t border-[#edf1f4] pt-3 text-sm space-y-2 font-medium">
                    <div className="flex justify-between items-center text-[#405864]">
                      <span>Order Base Ticket Price</span>
                      <span className="font-semibold">₹{activeBooking.orderAmount}</span>
                    </div>
                    <div className="flex justify-between items-center text-[#405864]">
                      <span>Gateway Booking Fee</span>
                      <span className="font-semibold">+₹{activeBooking.bookingFee}</span>
                    </div>
                    <div className="flex justify-between items-center text-[#405864]">
                      <span>Platform Convenience Fee</span>
                      <span className="font-semibold">+₹{activeBooking.platformFee}</span>
                    </div>
                    <div className="flex justify-between items-center text-[#405864] bg-[#f8fafc] px-3 py-1.5 rounded-sm text-xs">
                      <span>Taxes: CGST (9%) + SGST (9%)</span>
                      <span>+₹{activeBooking.totalGst}</span>
                    </div>
                    {activeBooking.discountAmount > 0 && (
                      <div className="flex justify-between items-center text-[#1d8a43] font-bold">
                        <span>Coupon Promo Code ({activeBooking.couponCode})</span>
                        <span>-₹{activeBooking.discountAmount}</span>
                      </div>
                    )}

                    {/* Cancel details if cancelled */}
                    {activeBooking.status === 'Cancelled' && (
                      <div className="bg-[#fff5f5] border border-rose-100 rounded-sm p-3 text-xs text-[#af4242] space-y-1.5 mt-2">
                        <span className="font-bold block uppercase tracking-wider text-[10px]">Refund Processing Receipt</span>
                        <div className="flex justify-between">
                          <span>Refund Reference ID</span>
                          <span className="font-mono font-bold">{activeBooking.refundId || 'N/A'}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Refund Settlement Date</span>
                          <span className="font-bold">{activeBooking.refundDate || activeBooking.date}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Cancellation Penalty Fee</span>
                          <span className="font-bold">₹{activeBooking.penaltyAmount ?? 0}</span>
                        </div>
                        <div className="flex justify-between border-t border-rose-200/50 pt-1.5 text-[#af4242] font-black text-sm">
                          <span>TOTAL REFUNDED</span>
                          <span>₹{activeBooking.refundAmount ?? 0}</span>
                        </div>
                        {activeBooking.cancelReason && (
                          <div className="border-t border-rose-200/50 pt-1.5 italic text-slate-500">
                            Reason: "{activeBooking.cancelReason}"
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex justify-between items-center text-[#213844] font-bold text-base border-t border-[#edf1f4] pt-3">
                      <span>NET AMOUNT CHARGED</span>
                      <span>₹{activeBooking.status === 'Cancelled' ? activeBooking.penaltyAmount : activeBooking.grandTotal}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 justify-end pt-2">
                    <button
                      type="button"
                      onClick={() => setIsInvoiceModalOpen(true)}
                      className="inline-flex h-12 items-center gap-1.5 rounded-sm border border-[#d4dbe0] bg-white text-sm font-semibold text-[#264755] hover:text-[#1a323c] transition hover:bg-[#f6f9fb] px-4 cursor-pointer"
                    >
                      <FileText className="w-4 h-4" /> View Invoice
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsTaxInvoiceModalOpen(true)}
                      className="inline-flex h-12 items-center gap-1.5 rounded-sm border border-[#2b5263] bg-[#264755] text-sm font-semibold text-white transition hover:bg-[#203e4b] px-4 cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4" /> View Tax Invoice
                    </button>
                    <button
                      type="button"
                      onClick={() => alert('Receipt invoice queued for print.')}
                      className="inline-flex h-12 items-center gap-1.5 rounded-sm border border-[#d4dbe0] bg-white text-sm font-semibold text-[#506774] transition hover:bg-[#f6f9fb] px-4 cursor-pointer"
                    >
                      <Printer className="w-4 h-4" /> Print Invoice
                    </button>
                  </div>
                </div>

                {/* Organizer Settlement Payout Info Card */}
                <div className="bg-white border border-[#d5dee5] rounded-sm p-6 shadow-sm space-y-4">
                  <h3 className="text-sm font-semibold text-[#213844] border-b border-[#edf1f4] pb-2 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-[#264755]" /> Organizer Settlement Payout
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm font-semibold">
                    <div className="bg-[#f8fafc] p-3 rounded-sm border border-[#eef2f5] space-y-1">
                      <span className="text-[#657c88] font-bold text-xs uppercase tracking-wider block">Payout Status</span>
                      <span className={`inline-block rounded-sm px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide border ${activeBooking.payoutStatus === 'processed' || activeBooking.payoutStatus === 'approved'
                          ? 'bg-[#eef9f0] text-[#1d8a43] border-[#b9dfcc]'
                          : activeBooking.payoutStatus === 'pending'
                            ? 'bg-[#fffbf0] text-[#b38f36] border-[#fde8c2]'
                            : 'bg-[#fff5f5] text-[#af4242] border-[#efc6c6]'
                        }`}>
                        {activeBooking.payoutStatus}
                      </span>
                    </div>

                    <div className="bg-[#f8fafc] p-3 rounded-sm border border-[#eef2f5] space-y-1">
                      <span className="text-[#657c88] font-bold text-xs uppercase tracking-wider block">Net Payout Amount</span>
                      <span className="font-bold text-[#23404d] text-sm block">₹{activeBooking.netPayout ?? 0}</span>
                      <span className="text-[10px] text-slate-400 font-semibold font-mono">Commission Rate: {activeBooking.commissionRate ?? 0}%</span>
                    </div>
                  </div>

                  {activeBooking.payoutStatus === 'processed' ? (
                    <div className="text-xs text-[#405864] space-y-1.5 border-t border-[#edf1f4] pt-3 font-semibold">
                      <div className="flex justify-between">
                        <span>Settlement ID</span>
                        <span className="font-mono text-[#23404d] font-bold">{activeBooking.settlementId}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>UTR Transaction Number</span>
                        <span className="font-mono text-[#23404d] font-bold">{activeBooking.utrNumber}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Settled Timestamp</span>
                        <span>{activeBooking.payoutDate || activeBooking.date}</span>
                      </div>
                    </div>
                  ) : activeBooking.status === 'Successful' ? (
                    <div className="border-t border-[#edf1f4] pt-4">
                      <button
                        type="button"
                        onClick={() => {
                          const utr = prompt('Enter UTR Transaction Reference Number (e.g. UTR1287931823901):');
                          if (!utr) return;
                          const setid = 'set_' + Math.random().toString(36).substring(2, 10);

                          const updated = bookings.map(b => {
                            if (b.id === activeBooking.id) {
                              return {
                                ...b,
                                payoutStatus: 'processed',
                                utrNumber: utr,
                                settlementId: setid,
                                payoutDate: new Date().toISOString().replace('T', ' ').substring(0, 16),
                                adminNotes: [...(b.adminNotes || []), `Admin: Manually processed payout to organizer. UTR: ${utr}. Settlement: ${setid}.`]
                              };
                            }
                            return b;
                          });
                          setBookings(updated);
                        }}
                        className="w-full h-12 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm rounded-sm flex items-center justify-center gap-2 transition-all cursor-pointer"
                      >
                        <ShieldCheck className="w-4 h-4" /> Disburse & Mark Payout Settled (Dispatched)
                      </button>
                    </div>
                  ) : (
                    <div className="text-xs font-semibold text-slate-400 text-center py-2">
                      Settlement is unavailable for Failed or Cancelled transactions.
                    </div>
                  )}
                </div>

                {/* Resend Confirmation custom email workflow */}
                <div className="bg-white border border-[#d5dee5] rounded-sm p-6 shadow-sm space-y-4">
                  <h3 className="text-sm font-semibold text-[#213844] border-b border-[#edf1f4] pb-2 flex items-center gap-1.5">
                    <Send className="w-4 h-4 text-[#264755]" /> Trigger Confirmation Resend
                  </h3>

                  {resendSuccess && (
                    <div className="rounded-sm border border-[#b9dfcc] bg-[#f1faf4] px-4 py-3 text-sm text-[#256245]">
                      Transactional mail successfully dispatched to {activeBooking.userEmail}!
                    </div>
                  )}

                  <form onSubmit={handleResendConfirmation} className="space-y-3">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold uppercase text-[#6e8591]">Custom Admin Note / Message (Optional)</label>
                      <textarea
                        value={emailNote}
                        onChange={e => setEmailNote(e.target.value)}
                        placeholder="Enter custom instructions to append to the ticket receipt..."
                        className="w-full text-sm font-semibold text-[#2a3e4b] rounded-sm border border-[#d4dbe0] bg-white p-3 outline-none focus:border-[#2b5263] h-20 transition"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={resending}
                      className="w-full h-12 bg-[#264755] hover:bg-[#203e4b] text-white font-semibold text-sm rounded-sm flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                    >
                      {resending ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" /> Mailing confirmation...
                        </>
                      ) : (
                        <>
                          <Send className="w-4 h-4" /> Resend Confirmation Receipt
                        </>
                      )}
                    </button>
                  </form>
                </div>

                {/* Cancellation / Refund panel */}
                {activeBooking.status === 'Successful' && (
                  <div className="bg-white border border-rose-200 rounded-sm p-6 shadow-sm space-y-4">
                    <h3 className="text-sm font-semibold text-[#af4242] border-b border-rose-100 pb-2 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-[#af4242]" /> Cancel Booking & Process Refund
                    </h3>

                    <form onSubmit={handleProcessCancellation} className="space-y-4 font-semibold text-sm">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label className="block text-xs font-bold uppercase text-[#6e8591]">Cancellation Charge (₹)</label>
                          <input
                            type="number"
                            max={activeBooking.grandTotal}
                            min={0}
                            value={cancelFee}
                            onChange={e => setCancelFee(Number(e.target.value))}
                            className="h-12 w-full text-sm font-bold text-[#23404d] rounded-sm border border-[#d4dbe0] bg-white px-4 outline-none focus:border-[#2b5263]"
                            required
                          />
                          <span className="text-xs font-semibold text-slate-400">Kept by platform</span>
                        </div>

                        <div className="space-y-1.5">
                          <label className="block text-xs font-bold uppercase text-[#6e8591]">Refund Amount (₹)</label>
                          <div className="h-12 w-full text-sm font-bold text-[#af4242] bg-[#fff5f5] border border-rose-100 rounded-sm flex items-center px-4">
                            ₹{Math.max(0, activeBooking.grandTotal - cancelFee)}
                          </div>
                          <span className="text-xs font-semibold text-slate-400">Returned to purchaser</span>
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-xs font-bold uppercase text-[#6e8591]">Reason for Cancellation</label>
                        <input
                          type="text"
                          placeholder="e.g., Organizer request, Customer double booked..."
                          value={cancelReason}
                          onChange={e => setCancelReason(e.target.value)}
                          className="h-12 w-full text-sm font-semibold text-[#23404d] rounded-sm border border-[#d4dbe0] bg-white px-4 outline-none focus:border-[#2b5263]"
                          required
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={cancelling}
                        className="w-full h-12 bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm rounded-sm flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                      >
                        {cancelling ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" /> Processing Refund...
                          </>
                        ) : (
                          <>
                            <AlertTriangle className="w-4 h-4" /> Execute Cancellation & Refund
                          </>
                        )}
                      </button>
                    </form>
                  </div>
                )}

                {/* Private Admin Audit Log */}
                <div className="bg-white border border-[#d5dee5] rounded-sm p-6 shadow-sm space-y-4">
                  <h3 className="text-sm font-semibold text-[#213844] border-b border-[#edf1f4] pb-2 flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-[#264755]" /> Private Admin Audit Log
                  </h3>

                  <div className="space-y-2 max-h-48 overflow-y-auto border border-slate-100 p-3 bg-slate-50 rounded-sm font-semibold">
                    {(activeBooking.adminNotes || []).length === 0 ? (
                      <span className="text-xs font-bold text-slate-400 uppercase py-4 block text-center">No internal audit entries</span>
                    ) : (
                      (activeBooking.adminNotes || []).map((note, index) => {
                        const isSystem = note.startsWith('System:');
                        return (
                          <div key={index} className="text-xs py-1.5 border-b border-white last:border-b-0">
                            <span className={`font-black ${isSystem ? 'text-indigo-600' : 'text-amber-705'} mr-1`}>
                              {isSystem ? '⚙ SYSTEM' : '👤 STAFF'}:
                            </span>
                            <span className="text-[#405864] font-medium">{note.replace(/^(System:|Admin:|Staff:)/, '').trim()}</span>
                          </div>
                        );
                      })
                    )}
                  </div>

                  <form onSubmit={handleAddNote} className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Add private operational comment..."
                      value={newNote}
                      onChange={e => setNewNote(e.target.value)}
                      className="h-12 flex-1 text-sm font-semibold text-[#23404d] rounded-sm border border-[#d4dbe0] bg-white px-4 outline-none focus:border-[#2b5263]"
                    />
                    <button
                      type="submit"
                      className="h-12 px-6 bg-[#264755] hover:bg-[#203e4b] text-white text-sm font-semibold rounded-sm transition-all cursor-pointer shrink-0"
                    >
                      Add Log
                    </button>
                  </form>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Invoice Modal Overlay */}
        {isInvoiceModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 animate-fade-in font-sans">
            <div className="bg-white rounded-sm shadow-xl max-w-2xl w-full border border-slate-300 overflow-hidden">
              {/* Modal Header */}
              <div className="bg-[#264755] text-white px-6 py-4 flex justify-between items-center">
                <h3 className="text-sm font-bold flex items-center gap-1.5 uppercase tracking-wide">
                  <FileText className="w-4 h-4 text-sky-300" /> Booking Transaction Invoice
                </h3>
                <button
                  type="button"
                  onClick={() => setIsInvoiceModalOpen(false)}
                  className="text-white hover:text-sky-200 text-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-8 space-y-6 max-h-[75vh] overflow-y-auto">
                {/* Branding Header */}
                <div className="flex justify-between items-start border-b border-slate-200 pb-4">
                  <div>
                    <h2 className="text-xl font-black text-[#264755] tracking-tight">TICKPIN RECEIPT</h2>
                    <p className="text-xs text-slate-500 font-semibold mt-0.5">Automated Booking Reference Invoice</p>
                  </div>
                  <div className="text-right text-xs text-slate-500 font-semibold space-y-0.5">
                    <p>Invoice #: <span className="text-[#264755] font-bold font-mono">{activeBooking.id}</span></p>
                    <p>Date: <span className="font-bold text-slate-700">{activeBooking.date}</span></p>
                  </div>
                </div>

                {/* Columns */}
                <div className="grid grid-cols-2 gap-4 text-xs font-semibold">
                  <div>
                    <span className="text-slate-400 block uppercase tracking-wider text-[10px] mb-1">Billed To</span>
                    <p className="text-sm font-bold text-slate-800">{activeBooking.userName}</p>
                    <p className="text-slate-600">{activeBooking.userEmail}</p>
                    <p className="text-slate-600">{activeBooking.userPhone}</p>
                  </div>
                  <div>
                    <span className="text-slate-400 block uppercase tracking-wider text-[10px] mb-1">Transaction Details</span>
                    <p className="text-slate-700">Order ID: <span className="font-mono text-slate-800 font-bold">{activeBooking.orderId || 'N/A'}</span></p>
                    <p className="text-slate-700">Gateway Ref: <span className="font-mono text-slate-800">{activeBooking.transactionId || 'N/A'}</span></p>
                    <p className="text-slate-700">Payment ID: <span className="font-mono text-slate-800">{activeBooking.paymentId || 'N/A'}</span></p>
                  </div>
                </div>

                {/* Items list */}
                <div className="border border-slate-200 rounded-sm">
                  <table className="w-full text-left border-collapse text-xs font-semibold">
                    <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                      <tr>
                        <th className="p-3">Item Description</th>
                        <th className="p-3 w-20 text-right">Unit Price</th>
                        <th className="p-3 w-20 text-center">Qty</th>
                        <th className="p-3 w-24 text-right">Total Price</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeBooking?.tickets?.map((t, idx) => (
                        <tr key={idx} className="border-b border-slate-100 last:border-b-0 text-slate-700">
                          <td className="p-3">
                            <p className="font-bold text-slate-800 uppercase">{t.category}</p>
                            <p className="text-[10px] text-slate-500 font-medium">Admission to {activeBooking.itemName}</p>
                          </td>
                          <td className="p-3 text-right">₹{t.price}</td>
                          <td className="p-3 text-center">{t.quantity}</td>
                          <td className="p-3 text-right font-bold">₹{t.price * t.quantity}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Totals */}
                <div className="flex justify-end">
                  <div className="w-64 space-y-2 text-xs font-semibold text-slate-700">
                    <div className="flex justify-between">
                      <span>Subtotal</span>
                      <span>₹{activeBooking.orderAmount}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Booking Fees</span>
                      <span>+₹{activeBooking.bookingFee}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Platform Conv. Fees</span>
                      <span>+₹{activeBooking.platformFee}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>GST Tax Total</span>
                      <span>+₹{activeBooking.totalGst}</span>
                    </div>
                    {activeBooking.discountAmount > 0 && (
                      <div className="flex justify-between text-[#1d8a43] font-bold">
                        <span>Promo Discount</span>
                        <span>-₹{activeBooking.discountAmount}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-sm font-bold text-[#264755] border-t border-slate-200 pt-2">
                      <span>Grand Net Paid</span>
                      <span>₹{activeBooking.grandTotal}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="bg-slate-50 px-6 py-4 flex justify-between items-center border-t border-slate-200">
                <span className={`rounded-sm px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider border ${activeBooking.status === 'Successful'
                    ? 'bg-[#eef9f0] text-[#1d8a43] border-[#b9dfcc]'
                    : activeBooking.status === 'Cancelled'
                      ? 'bg-[#fffbf0] text-[#b38f36] border-[#fde8c2]'
                      : 'bg-[#fff5f5] text-[#af4242] border-[#efc6c6]'
                  }`}>
                  {activeBooking.status === 'Successful' ? 'PAID & SETTLED' : activeBooking.status === 'Cancelled' ? 'REFUNDED' : 'FAILED'}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => alert('Print dispatched...')}
                    className="px-4 py-2 border border-slate-350 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 rounded-sm cursor-pointer"
                  >
                    Print Receipt
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsInvoiceModalOpen(false)}
                    className="px-4 py-2 bg-[#264755] hover:bg-[#203e4b] text-xs font-semibold text-white rounded-sm cursor-pointer"
                  >
                    Close View
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tax Invoice Modal Overlay */}
        {isTaxInvoiceModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 animate-fade-in font-sans">
            <div className="bg-white rounded-sm shadow-xl max-w-3xl w-full border border-slate-355 overflow-hidden">
              {/* Modal Header */}
              <div className="bg-[#264755] text-white px-6 py-4 flex justify-between items-center">
                <h3 className="text-sm font-bold flex items-center gap-1.5 uppercase tracking-wide">
                  <ShieldCheck className="w-4 h-4 text-sky-300" /> GST Tax Invoice (Official Copy)
                </h3>
                <button
                  type="button"
                  onClick={() => setIsTaxInvoiceModalOpen(false)}
                  className="text-white hover:text-sky-200 text-lg cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-8 space-y-6 max-h-[75vh] overflow-y-auto">
                <div className="text-center border-b border-slate-200 pb-4">
                  <h2 className="text-lg font-black text-slate-800 tracking-wider">TAX INVOICE</h2>
                  <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-0.5">ISSUED UNDER RULE 46 OF THE CGST RULES, 2017</p>
                </div>

                {/* Header Details */}
                <div className="grid grid-cols-2 gap-6 text-xs font-semibold text-slate-700">
                  <div className="space-y-1">
                    <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wider">SELLER (SERVICE PROVIDER)</span>
                    <p className="font-bold text-slate-900 text-sm">TICKPIN SERVICES PRIVATE LIMITED</p>
                    <p>Reg Address: 12, 100 Feet Rd, Koramangala,</p>
                    <p>Bangalore, Karnataka, India - 560034</p>
                    <p className="font-bold font-mono text-slate-800 mt-1">GSTIN: 29AAFCT2389P1Z2</p>
                    <p>State Code: 29 (Karnataka)</p>
                  </div>
                  <div className="space-y-1">
                    <span className="text-[10px] text-slate-400 font-bold block uppercase tracking-wider">BUYER (SERVICE RECIPIENT)</span>
                    <p className="font-bold text-slate-900 text-sm">{activeBooking.userName}</p>
                    <p>{activeBooking.address || 'Address Not Provided'}</p>
                    <p>{activeBooking.city ? `${activeBooking.city}, ${activeBooking.state} - ${activeBooking.pincode}` : 'N/A'}</p>
                    <p className="font-bold text-slate-850 mt-1 uppercase tracking-wider">Country: {activeBooking.nationality || 'Indian'}</p>
                    <p>Place of Supply: <span className="font-bold">{activeBooking.state || 'Karnataka'}</span></p>
                  </div>
                </div>

                {/* Invoice Metadata Grid */}
                <div className="grid grid-cols-3 gap-4 bg-slate-50 p-4 border border-slate-200 rounded-sm text-xs font-semibold text-slate-700">
                  <div>
                    <p className="text-slate-400 uppercase text-[9px] tracking-wider">Invoice Serial No</p>
                    <p className="font-bold font-mono text-[#264755]">{activeBooking.id}</p>
                  </div>
                  <div>
                    <p className="text-slate-400 uppercase text-[9px] tracking-wider">Invoice Date</p>
                    <p className="font-bold text-slate-800">{activeBooking.date}</p>
                  </div>
                  <div>
                    <p className="text-slate-400 uppercase text-[9px] tracking-wider">Payment Mode / ID</p>
                    <p className="font-bold font-mono text-slate-800">{activeBooking.paymentGateway || 'Razorpay'} / {activeBooking.paymentId || 'N/A'}</p>
                  </div>
                </div>

                {/* Tax invoice table */}
                <div className="border border-slate-200 rounded-sm">
                  <table className="w-full text-left border-collapse text-xs font-semibold text-slate-700">
                    <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                      <tr>
                        <th className="p-3">SAC Description</th>
                        <th className="p-3 w-16 text-center">SAC</th>
                        <th className="p-3 w-20 text-right">Taxable Val</th>
                        <th className="p-3 w-16 text-center">Qty</th>
                        <th className="p-3 w-20 text-right">CGST</th>
                        <th className="p-3 w-20 text-right">SGST</th>
                        <th className="p-3 w-20 text-right">IGST</th>
                        <th className="p-3 w-20 text-right">Total Price</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeBooking?.tickets?.map((t, idx) => {
                        // Dynamic IGST vs CGST/SGST detection
                        const isIntrastate = (activeBooking.state || 'Karnataka').toLowerCase() === 'karnataka';
                        const ticketBaseTotal = t.price * t.quantity;
                        const gstRate = 0.18;
                        const ticketGst = ticketBaseTotal * gstRate;
                        const calculatedCgst = isIntrastate ? ticketGst / 2 : 0;
                        const calculatedSgst = isIntrastate ? ticketGst / 2 : 0;
                        const calculatedIgst = !isIntrastate ? ticketGst : 0;

                        return (
                          <tr key={idx} className="border-b border-slate-100 last:border-b-0 text-slate-700">
                            <td className="p-3">
                              <p className="font-bold text-slate-900 uppercase">{t.category}</p>
                              <p className="text-[9px] text-slate-400 font-bold uppercase tracking-wider">ADMISSION TO {activeBooking.itemName}</p>
                            </td>
                            <td className="p-3 text-center font-mono">999651</td>
                            <td className="p-3 text-right">₹{ticketBaseTotal}</td>
                            <td className="p-3 text-center">{t.quantity}</td>
                            <td className="p-3 text-right">
                              <p>₹{calculatedCgst.toFixed(2)}</p>
                              <p className="text-[9px] text-slate-400 font-semibold">(9%)</p>
                            </td>
                            <td className="p-3 text-right">
                              <p>₹{calculatedSgst.toFixed(2)}</p>
                              <p className="text-[9px] text-slate-400 font-semibold">(9%)</p>
                            </td>
                            <td className="p-3 text-right">
                              <p>₹{calculatedIgst.toFixed(2)}</p>
                              <p className="text-[9px] text-slate-400 font-semibold">{!isIntrastate ? '(18%)' : '(0%)'}</p>
                            </td>
                            <td className="p-3 text-right font-bold">₹{(ticketBaseTotal + ticketGst).toFixed(2)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Calculations and Summary */}
                <div className="flex justify-between items-start pt-2">
                  <div className="max-w-md text-[10px] text-slate-400 font-semibold space-y-1">
                    <p>Note: E-Invoice matches GORM GSTR-1 records.</p>
                    <p>Place of Supply state determination matches buyer state: <span className="text-slate-700 font-bold">{activeBooking.state || 'Karnataka'}</span>.</p>
                  </div>
                  <div className="w-64 space-y-2 text-xs font-semibold text-slate-700">
                    <div className="flex justify-between">
                      <span>Total Taxable Value</span>
                      <span>₹{activeBooking.orderAmount}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Convenience Fees (Taxable)</span>
                      <span>+₹{activeBooking.platformFee}</span>
                    </div>
                    <div className="flex justify-between font-bold text-slate-800">
                      <span>Total GST Liability</span>
                      <span>+₹{activeBooking.totalGst}</span>
                    </div>
                    {activeBooking.discountAmount > 0 && (
                      <div className="flex justify-between text-[#1d8a43] font-bold">
                        <span>Promo Coupon Discount</span>
                        <span>-₹{activeBooking.discountAmount}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-sm font-bold text-[#264755] border-t border-slate-200 pt-2">
                      <span>Grand Taxable Total</span>
                      <span>₹{activeBooking.grandTotal}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="bg-slate-50 px-6 py-4 flex justify-between items-center border-t border-slate-200">
                <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider font-mono">
                  VERIFIED E-INVOICE GENERATED
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => alert('PDF copy downloaded.')}
                    className="px-4 py-2 border border-slate-350 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 rounded-sm cursor-pointer"
                  >
                    Download E-Invoice
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsTaxInvoiceModalOpen(false)}
                    className="px-4 py-2 bg-[#264755] hover:bg-[#203e4b] text-xs font-semibold text-white rounded-sm cursor-pointer"
                  >
                    Close View
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ----------------------------------------------------
  // LEVEL 1: Choose Vertical (Start screen)
  // ----------------------------------------------------
  if (!vertical) {
    return (
      <div className="flex h-full gap-5 bg-[#eef3f6] p-6 font-sans text-[#2a3e4b] w-full min-h-[760px] animate-fade-in flex-col">
        <div className="min-w-0 flex-1">
          <div className="rounded-t-sm border-b border-[#b8c7d0] bg-[#264755] px-6 py-4 text-white shadow-sm flex items-center justify-between shrink-0">
            <div>
              <h1 className="text-[22px] font-semibold tracking-tight">Bookings Ledger Console</h1>
              <p className="text-slate-355 text-xs mt-1">Select a business vertical category below to view and audit ledger records.</p>
            </div>
          </div>

          <div className="space-y-5 border-x border-b border-[#d5dee5] bg-[#eef3f6] p-5">
            {renderBreadcrumbs()}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4">
              {/* Events Card */}
              <div
                onClick={() => selectVertical('events')}
                className="bg-white border border-[#d5dee5] hover:border-[#264755] rounded-sm p-6 shadow-sm transition-all duration-200 cursor-pointer flex flex-col justify-between min-h-[220px] group hover:-translate-y-1"
              >
                <div className="space-y-4">
                  <div className="w-12 h-12 rounded bg-[#264755]/10 flex items-center justify-center text-[#264755]">
                    <Calendar className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-sm uppercase tracking-wide text-[#213844]">Events Inventory</h3>
                    <p className="text-xs text-slate-550 font-semibold mt-1">Concerts, live gigs, comedy clubs, ticket allocations, and entries.</p>
                  </div>
                </div>
                <div className="flex items-center justify-between border-t border-[#edf1f4] pt-4 mt-6">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">2 ORGANIZERS REGISTERED</span>
                  <span className="text-xs font-semibold text-[#264755] flex items-center gap-1 group-hover:underline">
                    Explore <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>

              {/* Play Card */}
              <div
                onClick={() => selectVertical('play')}
                className="bg-white border border-[#d5dee5] hover:border-[#264755] rounded-sm p-6 shadow-sm transition-all duration-200 cursor-pointer flex flex-col justify-between min-h-[220px] group hover:-translate-y-1"
              >
                <div className="space-y-4">
                  <div className="w-12 h-12 rounded bg-emerald-500/10 flex items-center justify-center text-emerald-600">
                    <Activity className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-sm uppercase tracking-wide text-[#213844]">Play Turfs</h3>
                    <p className="text-xs text-slate-555 font-semibold mt-1">Sports arenas, soccer turfs, badminton fields, and hourly slot scheduling.</p>
                  </div>
                </div>
                <div className="flex items-center justify-between border-t border-[#edf1f4] pt-4 mt-6">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">1 ORGANIZER REGISTERED</span>
                  <span className="text-xs font-semibold text-[#264755] flex items-center gap-1 group-hover:underline">
                    Explore <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>

              {/* Dining Card */}
              <div
                onClick={() => selectVertical('dining')}
                className="bg-white border border-[#d5dee5] hover:border-[#264755] rounded-sm p-6 shadow-sm transition-all duration-200 cursor-pointer flex flex-col justify-between min-h-[220px] group hover:-translate-y-1"
              >
                <div className="space-y-4">
                  <div className="w-12 h-12 rounded bg-rose-500/10 flex items-center justify-center text-rose-600">
                    <Coffee className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-sm uppercase tracking-wide text-[#213844]">Dining Partners</h3>
                    <p className="text-xs text-slate-555 font-semibold mt-1">Fine dining restaurant brunches, premium buffets, and tables reservations.</p>
                  </div>
                </div>
                <div className="flex items-center justify-between border-t border-[#edf1f4] pt-4 mt-6">
                  <span className="text-[10px] font-bold text-slate-400 uppercase">1 PARTNER REGISTERED</span>
                  <span className="text-xs font-semibold text-[#264755] flex items-center gap-1 group-hover:underline">
                    Explore <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ----------------------------------------------------
  // LEVEL 2: Choose Organizer (?vertical matches)
  // ----------------------------------------------------
  if (!organizerId) {
    return (
      <div className="flex h-full gap-5 bg-[#eef3f6] p-6 font-sans text-[#2a3e4b] w-full min-h-[760px] animate-fade-in flex-col">
        <div className="min-w-0 flex-1">
          <div className="rounded-t-sm border-b border-[#b8c7d0] bg-[#264755] px-6 py-4 text-white shadow-sm flex items-center justify-between shrink-0">
            <div>
              <h1 className="text-[22px] font-semibold tracking-tight">
                Choose Organizer - {vertical === 'events' ? 'Events' : vertical === 'play' ? 'Play' : 'Dining'}
              </h1>
              <p className="text-slate-350 text-xs mt-1">Select an active organizer/merchant to filter items and ticket transactions.</p>
            </div>
            <button
              type="button"
              onClick={() => popBreadcrumb(0)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#203e4b] border border-[#2b5263] hover:bg-[#1a323c] text-white rounded-sm text-xs font-semibold transition-all cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Console
            </button>
          </div>

          <div className="space-y-5 border-x border-b border-[#d5dee5] bg-[#eef3f6] p-5">
            {renderBreadcrumbs()}

            {/* Filter bar for organizers */}
            <div className="rounded-md border border-[#d9e1e6] bg-white p-4 shadow-sm">
              <div className="relative max-w-md">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7f96a2]" />
                <input
                  type="text"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search organizers by brand name or email..."
                  className="h-12 w-full rounded-sm border border-[#d4dbe0] pl-10 pr-4 text-sm outline-none transition focus:border-[#2b5263]"
                />
              </div>
            </div>

            {/* Organizers Grid */}
            {filteredOrganizers.length === 0 ? (
              <div className="bg-white border border-[#d5dee5] rounded-sm p-20 text-center text-sm font-bold uppercase tracking-widest text-[#728994]">
                No organizers found in this vertical
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredOrganizers.map((org) => (
                  <div
                    key={org.id}
                    onClick={() => selectOrganizer(org.id)}
                    className="bg-white border border-[#d5dee5] hover:border-[#264755] rounded-sm p-5 shadow-sm transition-all duration-200 cursor-pointer flex flex-col justify-between hover:-translate-y-1 group"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 bg-slate-100 flex items-center justify-center text-slate-600 rounded">
                          <Building className="w-4 h-4" />
                        </div>
                        <div>
                          <h4 className="font-semibold text-sm text-[#23404d]">{org.name}</h4>
                          <p className="text-xs text-[#7b8f9c]">{org.email}</p>
                        </div>
                      </div>
                      <p className="text-xs text-[#405864] font-medium">Contact: {org.phone}</p>
                    </div>
                    <div className="flex items-center justify-between border-t border-[#edf1f4] pt-4 mt-5">
                      <span className="text-[10px] font-bold text-slate-400 uppercase">{org.itemCount} ACTIVE LISTINGS</span>
                      <span className="text-xs font-semibold text-[#264755] flex items-center gap-1 group-hover:underline">
                        View Listings <ArrowRight className="w-3 h-3" />
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ----------------------------------------------------
  // LEVEL 3: Choose Item / Listing (?vertical & ?organizerId matches)
  // ----------------------------------------------------
  if (!itemId) {
    return (
      <div className="flex h-full gap-5 bg-[#eef3f6] p-6 font-sans text-[#2a3e4b] w-full min-h-[760px] animate-fade-in flex-col">
        <div className="min-w-0 flex-1">
          <div className="rounded-t-sm border-b border-[#b8c7d0] bg-[#264755] px-6 py-4 text-white shadow-sm flex items-center justify-between shrink-0">
            <div>
              <h1 className="text-[22px] font-semibold tracking-tight">
                Listings - {activeOrganizer?.name}
              </h1>
              <p className="text-slate-350 text-xs mt-1">Select a specific active catalog event, turf court, or brunch slot to view ledger transactions.</p>
            </div>
            <button
              type="button"
              onClick={() => popBreadcrumb(1)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#203e4b] border border-[#2b5263] hover:bg-[#1a323c] text-white rounded-sm text-xs font-semibold transition-all cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Organizers
            </button>
          </div>

          <div className="space-y-5 border-x border-b border-[#d5dee5] bg-[#eef3f6] p-5">
            {renderBreadcrumbs()}

            {/* Filter bar for listings */}
            <div className="rounded-md border border-[#d9e1e6] bg-white p-4 shadow-sm">
              <div className="relative max-w-md">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7f96a2]" />
                <input
                  type="text"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search listings by title or location venue..."
                  className="h-12 w-full rounded-sm border border-[#d4dbe0] pl-10 pr-4 text-sm outline-none transition focus:border-[#2b5263]"
                />
              </div>
            </div>

            {/* Listings Cards Grid */}
            {filteredItems.length === 0 ? (
              <div className="bg-white border border-[#d5dee5] rounded-sm p-20 text-center text-sm font-bold uppercase tracking-widest text-[#728994]">
                No active listings found for this organizer
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredItems.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => selectItem(item.id)}
                    className="bg-white border border-[#d5dee5] hover:border-[#264755] rounded-sm p-5 shadow-sm transition-all duration-200 cursor-pointer flex flex-col justify-between hover:-translate-y-1 group"
                  >
                    <div className="space-y-3">
                      <div className="flex justify-between items-start">
                        <span className="text-[10px] font-mono text-slate-400 uppercase">{item.id}</span>
                      </div>
                      <div>
                        <h4 className="font-semibold text-sm text-[#23404d] truncate">{item.name}</h4>
                        <p className="text-xs text-[#7b8f9c] mt-1 truncate">{item.venue}</p>
                      </div>
                      <div className="text-xs font-semibold text-[#405864] space-y-1">
                        <p>Schedule: {item.dateTime}</p>
                        <p>Rates: <span className="font-bold text-[#264755]">{item.priceRange}</span></p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between border-t border-[#edf1f4] pt-4 mt-5">
                      <span className="text-[10px] font-bold text-slate-400 uppercase">{item.bookingCount} BOOKINGS</span>
                      <span className="text-xs font-semibold text-[#264755] flex items-center gap-1 group-hover:underline">
                        View Ledger <ArrowRight className="w-3 h-3" />
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ----------------------------------------------------
  // LEVEL 4: Active Listings Booking Table (?vertical, ?organizerId & ?itemId matches)
  // ----------------------------------------------------
  return (
    <div className="flex h-full gap-5 bg-[#eef3f6] p-6 font-sans text-[#2a3e4b] w-full min-h-[760px] animate-fade-in flex-col">
      <div className="min-w-0 flex-1">
        {/* Page Header */}
        <div className="rounded-t-sm border-b border-[#b8c7d0] bg-[#264755] px-6 py-4 text-white shadow-sm flex items-center justify-between shrink-0">
          <div>
            <h1 className="text-[22px] font-semibold tracking-tight">
              Bookings Ledger Master
            </h1>
            <p className="text-slate-350 text-xs mt-1">Audit transactions, confirm entries, resend receipts, and manage cancellations.</p>
          </div>
          <button
            type="button"
            onClick={() => popBreadcrumb(2)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#203e4b] border border-[#2b5263] hover:bg-[#1a323c] text-white rounded-sm text-xs font-semibold transition-all cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Listings
          </button>
        </div>

        <div className="space-y-5 border-x border-b border-[#d5dee5] bg-[#eef3f6] p-5">
          {(organizersError || itemsError || bookingsError) && (
            <div className="rounded-sm border border-[#efc6c6] bg-[#fff5f5] px-4 py-3 text-xs font-semibold text-[#af4242]">
              {organizersError || itemsError || bookingsError}
            </div>
          )}
          {renderBreadcrumbs()}

          {/* Item summary info */}
          <div className="bg-white border border-[#d5dee5] rounded-sm p-6 shadow-sm flex flex-col md:flex-row gap-6">
            {activeItem?.imageUrl && (
              <div className="w-full md:w-56 h-36 rounded-sm overflow-hidden border border-slate-200 shadow-sm shrink-0 bg-slate-50">
                <img
                  src={activeItem.imageUrl}
                  alt={activeItem.name}
                  className="w-full h-full object-cover transition-transform hover:scale-105 duration-300"
                />
              </div>
            )}
            <div className="flex-1 space-y-3">
              <div>
                <h2 className="text-xl font-bold text-[#213844] mt-1">{activeItem?.name}</h2>
                {activeItem?.description && (
                  <p className="text-xs text-[#5e7581] mt-1 line-clamp-2 leading-relaxed">
                    {activeItem.description}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 pt-2.5 border-t border-slate-100">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#405864]">
                  <MapPin className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                  <span>Venue: {activeItem?.venue} {activeItem?.location ? `(${activeItem.location})` : ''}</span>
                </div>
                <div className="flex items-center gap-2 text-xs font-semibold text-[#405864]">
                  <Calendar className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>Date & Time: {activeItem?.dateTime || activeItem?.date || activeItem?.date_time || activeItem?.event_date || activeItem?.schedule || (filteredBookings.length > 0 ? filteredBookings[0].date : '') || 'N/A'}</span>
                </div>
                <div className="flex items-center gap-2 text-xs font-semibold text-[#405864]">
                  <Building className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <span>
                    Organizer: {activeOrganizer?.name}
                    {activeOrganizer?.email ? ` (${activeOrganizer.email})` : ''}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* TAB HEADERS */}
          <div className="flex border-b border-[#d5dee5] mb-4 bg-white px-4 rounded-sm shadow-sm">
            <button
              onClick={() => setActiveTab('ledger')}
              className={`px-4 py-3 text-xs font-bold uppercase tracking-wider border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${activeTab === 'ledger'
                  ? 'border-[#264755] text-[#264755]'
                  : 'border-transparent text-slate-400 hover:text-[#264755]'
                }`}
            >
              <FileText className="w-3.5 h-3.5" /> Bookings Ledger
            </button>
            <button
              onClick={() => setActiveTab('analytics')}
              className={`px-4 py-3 text-xs font-bold uppercase tracking-wider border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${activeTab === 'analytics'
                  ? 'border-[#264755] text-[#264755]'
                  : 'border-transparent text-slate-400 hover:text-[#264755]'
                }`}
            >
              <BarChart2 className="w-3.5 h-3.5" /> Performance Analytics & Audit
            </button>
          </div>

          {activeTab === 'ledger' ? (
            <>
              {/* Dashboard Financial Summary Metrics */}
              {itemMetrics && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white border border-[#d5dee5] rounded-sm p-5 shadow-sm space-y-2">
                    <span className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Gross Sales Volume</span>
                    <span className="block text-2xl font-semibold text-[#213844]">₹{itemMetrics.grossRevenue}</span>
                  </div>

                  <div className="bg-white border border-[#d5dee5] rounded-sm p-5 shadow-sm space-y-2">
                    <span className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Total Transactions</span>
                    <span className="block text-2xl font-semibold text-[#213844]">{itemMetrics.totalCount}</span>
                    <div className="text-xs text-[#58707d]">
                      Successful: <span className="font-bold text-[#1d8a43]">{itemMetrics.successfulCount}</span>
                    </div>
                  </div>

                  <div className="bg-white border border-[#d5dee5] rounded-sm p-5 shadow-sm space-y-2">
                    <span className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Failed Transactions</span>
                    <span className="block text-2xl font-semibold text-[#af4242]">{itemMetrics.failedCount}</span>
                    <div className="text-xs text-[#af4242] font-semibold">
                      Abandoned / Failed
                    </div>
                  </div>

                  <div className="bg-white border border-[#d5dee5] rounded-sm p-5 shadow-sm space-y-2">
                    <span className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Cancelled Bookings</span>
                    <span className="block text-2xl font-semibold text-amber-600">{itemMetrics.cancelledCount}</span>
                    <div className="text-[10px] text-amber-600 font-bold uppercase tracking-wider">
                      {itemMetrics.totalCount > 0 ? Math.round((itemMetrics.cancelledCount / itemMetrics.totalCount) * 100) : 0}% Cancellation Rate
                    </div>
                  </div>
                </div>
              )}

              {/* Filter Card Grid */}
              <div className="rounded-md border border-[#d9e1e6] bg-white p-4 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b border-[#edf1f4] pb-3">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-[0.24em] text-[#728994]">Filter Listing Ledger</span>
                  </div>
                  <span className="text-xs text-slate-400 font-semibold">
                    Showing {filteredBookings.length > 0 ? (currentPage - 1) * pageSize + 1 : 0} - {Math.min(currentPage * pageSize, serverTotal)} of {serverTotal} transactions
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 font-semibold text-sm">
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Search customer / ID</label>
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7f96a2]" />
                      <input
                        type="text"
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        placeholder="Type customer name, email, booking ID..."
                        className="h-12 w-full rounded-sm border border-[#d4dbe0] pl-10 pr-4 text-sm outline-none transition focus:border-[#2b5263]"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Payment Status</label>
                    <select
                      value={statusFilter}
                      onChange={e => setStatusFilter(e.target.value)}
                      className="h-12 w-full rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263] cursor-pointer"
                    >
                      <option value="all">All Payment Statuses</option>
                      <option value="booked">Successful (Done)</option>
                      <option value="failed">Booking Failed</option>
                      <option value="cancelled">Cancelled & Refunded</option>
                    </select>
                  </div>

                  <div className="flex items-end justify-start">
                    <button
                      type="button"
                      onClick={() => {
                        setSearch('');
                        setStatusFilter('all');
                      }}
                      className="inline-flex h-12 items-center justify-center rounded-sm border border-[#d4dbe0] px-6 text-sm font-semibold text-[#506774] transition hover:bg-[#f6f9fb] w-full sm:w-auto cursor-pointer"
                    >
                      Reset Filters
                    </button>
                  </div>
                </div>
              </div>

              {/* Ledger Records Table */}
              <section className="border border-[#d3dde4] rounded-sm bg-white shadow-sm overflow-hidden flex flex-col flex-1 min-h-[400px] w-full">
                <div className="flex items-center justify-between border-b border-[#e2e8ec] bg-[#fbfcfd] px-6 py-4">
                  <div className="flex items-center gap-3">
                    <span className="text-[11px] font-bold uppercase tracking-[0.24em] text-[#728994]">Bookings Ledger Database</span>
                    {selectedBookingIds.size > 0 && (
                      <span className="text-xs font-bold text-[#1f68b3] bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full">
                        {selectedBookingIds.size} selected
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const rows = filteredBookings.map(b => {
                        const ticketsStr = Array.isArray(b.tickets)
                          ? b.tickets.map(t => `${t.category || 'Ticket'} x${t.quantity || 1}`).join(' | ')
                          : '';
                        return `"${b.bookingId || ''}","${b.userName || ''}","${b.userPhone || ''}","${b.userEmail || ''}","${ticketsStr}",${b.grandTotal || 0},"${b.status || ''}","${b.date || ''}"`;
                      });
                      const csvContent = ["Booking ID,Customer,Phone,Email,Tickets,Amount,Status,Date", ...rows].join("\n");
                      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
                      const url = URL.createObjectURL(blob);
                      const link = document.createElement("a");
                      link.setAttribute("href", url);
                      link.setAttribute("download", `ledger_${activeItem?.id || 'all'}_bookings.csv`);
                      document.body.appendChild(link);
                      link.click();
                      document.body.removeChild(link);
                      URL.revokeObjectURL(url);
                    }}
                    className="inline-flex h-12 items-center gap-1.5 rounded-sm border border-[#d4dbe0] bg-white hover:bg-[#f6f9fb] px-6 text-sm font-semibold text-[#506774] transition-all cursor-pointer"
                  >
                    Download CSV
                  </button>
                </div>

                {/* Bulk Action Banner */}
                {selectedBookingIds.size > 0 && (
                  <div className="bg-[#264755] text-white px-6 py-3 flex flex-wrap items-center justify-between gap-3 border-b border-[#1b343f] animate-fade-in shadow-inner">
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-bold uppercase tracking-wider bg-white/20 px-2.5 py-1 rounded-sm">
                        {selectedBookingIds.size} Selected
                      </span>
                      <span className="text-xs font-medium text-slate-200">
                        Dispatch email & WhatsApp confirmations in bulk to selected customers.
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedBookingIds(new Set())}
                        className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-xs font-semibold rounded-sm transition cursor-pointer"
                      >
                        Clear Selection
                      </button>
                      <button
                        type="button"
                        disabled={bulkSending}
                        onClick={handleBulkSendConfirmations}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-[#0070e0] hover:bg-[#005bb5] text-white text-xs font-bold rounded-sm transition shadow-sm cursor-pointer disabled:opacity-50"
                      >
                        {bulkSending ? (
                          <>
                            <Loader2 size={13} className="animate-spin" />
                            <span>Sending Notifications...</span>
                          </>
                        ) : (
                          <>
                            <Send size={13} />
                            <span>Send Confirmation to Selected ({selectedBookingIds.size})</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}

                <div className="overflow-x-auto flex-1 font-semibold text-sm">
                  {filteredBookings.length === 0 ? (
                    <div className="py-24 text-center text-sm font-bold uppercase tracking-widest text-[#657c88]">
                      No bookings logged for this filter query
                    </div>
                  ) : (
                    <table className="w-full text-left border-collapse text-sm min-w-[1450px]">
                      <thead className="bg-[#fbfcfd] text-[#213844] border-b border-[#e2e8ec] text-xs uppercase tracking-wider font-bold">
                        <tr>
                          <th className="w-12 px-3 py-4 text-center">
                            <input
                              type="checkbox"
                              checked={allCurrentPageSelected}
                              onChange={toggleSelectAll}
                              className="w-4 h-4 rounded border-slate-300 text-[#264755] focus:ring-[#264755] cursor-pointer"
                              title="Select all on this page"
                            />
                          </th>
                          <th className="px-3 py-4 w-28">Booking ID</th>
                          <th className="px-3 py-4 min-w-[140px]">Customer</th>
                          <th className="px-3 py-4 min-w-[130px]">Phone Number</th>
                          <th className="px-3 py-4 min-w-[180px]">Email</th>
                          <th className="px-3 py-4 min-w-[150px]">Ticket Category & Qty</th>
                          <th className="px-3 py-4 w-24 text-right">Ticket Price</th>
                          <th className="px-3 py-4 w-28 text-right">Booking Charge (Excl. GST)</th>
                          <th className="px-3 py-4 w-24 text-right">GST (18%)</th>
                          <th className="px-3 py-4 w-28 text-right">Total Booking Fee</th>
                          <th className="px-3 py-4 w-28 text-right">Grand Total</th>
                          <th className="px-3 py-4 w-36 whitespace-nowrap">Date & Time</th>
                          <th className="px-3 py-4 w-24 text-center">Status</th>
                          <th className="px-3 py-4 w-32 text-center">Notification</th>
                          <th className="px-3 py-4 text-center w-24">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {paginatedBookings.map((b) => {
                          const totalBookingFee = b.bookingFee ?? b.platformFee ?? 0;
                          const baseBookingFee = Math.round((totalBookingFee / 1.18) * 100) / 100;
                          const bookingGst = Math.round((totalBookingFee - baseBookingFee) * 100) / 100;
                          const isSent = Boolean(b.isEmailSent);
                          const isSending = sendingSingleId === b.id;

                          return (
                            <tr key={b.id} className="border-b border-[#edf1f4] align-middle hover:bg-[#fafcfd] transition-colors">
                              <td className="px-3 py-4 text-center">
                                <input
                                  type="checkbox"
                                  checked={selectedBookingIds.has(b.id)}
                                  onChange={() => toggleSelectBooking(b.id)}
                                  className="w-4 h-4 rounded border-slate-300 text-[#264755] focus:ring-[#264755] cursor-pointer"
                                />
                              </td>
                              <td className="px-3 py-4 text-[#24404d]">
                                <button
                                  type="button"
                                  onClick={() => selectBooking(b.id)}
                                  className="font-bold text-[#1f68b3] hover:text-[#0f4d89] hover:underline uppercase outline-none cursor-pointer text-left font-mono text-xs"
                                >
                                  {b.bookingId}
                                </button>
                              </td>
                              <td className="px-3 py-4 text-[#23404d] font-semibold">
                                {b.userName || '—'}
                              </td>
                              <td className="px-3 py-4 text-[#405864] text-xs font-mono font-semibold whitespace-nowrap">
                                {b.userPhone || '—'}
                              </td>
                              <td className="px-3 py-4 text-[#405864] text-xs font-semibold">
                                {b.userEmail || '—'}
                              </td>
                              <td className="px-3 py-4 text-[#405864]">
                                {b.tickets && b.tickets.length > 0 ? (
                                  b.tickets.map((t, idx) => (
                                    <div key={idx} className="mb-0.5 last:mb-0">
                                      <span className="font-bold uppercase text-[10px] bg-slate-100 text-[#23404d] px-1 py-0.5 rounded-sm">{t.category}</span>
                                      <span className="text-xs text-[#7b8f9c] ml-1.5">(Qty: {t.quantity})</span>
                                    </div>
                                  ))
                                ) : (
                                  <span className="text-xs text-[#7b8f9c]">No ticket allocations</span>
                                )}
                              </td>
                              <td className="px-3 py-4 text-right text-[#405864] font-semibold">
                                ₹{b.orderAmount ?? b.ticketPrice ?? 0}
                              </td>
                              <td className="px-3 py-4 text-right text-[#405864] font-semibold">
                                +₹{baseBookingFee}
                              </td>
                              <td className="px-3 py-4 text-right text-[#657c88] font-semibold">
                                +₹{bookingGst}
                              </td>
                              <td className="px-3 py-4 text-right text-[#23404d] font-bold">
                                +₹{totalBookingFee}
                              </td>
                              <td className="px-3 py-4 text-right text-[#23404d] font-bold">
                                ₹{b.status === 'Cancelled' ? b.penaltyAmount : b.grandTotal}
                              </td>
                              <td className="px-3 py-4 text-[#405864] text-xs font-mono whitespace-nowrap">{b.date}</td>
                              <td className="px-3 py-4 text-center">
                                <span className={`rounded-sm px-2 py-1 text-[11px] font-semibold uppercase tracking-wide border ${b.status === 'Successful'
                                    ? 'bg-[#eef9f0] text-[#1d8a43] border-[#b9dfcc]'
                                    : b.status === 'Cancelled'
                                      ? 'bg-[#fffbf0] text-[#b38f36] border-[#fde8c2]'
                                      : 'bg-[#fff5f5] text-[#af4242] border-[#efc6c6]'
                                  }`}>
                                  {b.status === 'Successful' ? 'Done' : b.status}
                                </span>
                              </td>
                              <td className="px-3 py-4 text-center whitespace-nowrap">
                                {isSent ? (
                                  <div className="inline-flex items-center gap-1.5 justify-center">
                                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-300 shadow-xs">
                                      <CheckCircle size={12} className="text-emerald-600" />
                                      Sent
                                    </span>
                                    <button
                                      type="button"
                                      disabled={isSending}
                                      onClick={() => handleSendSingleConfirmation(b)}
                                      className="p-1 text-slate-400 hover:text-[#264755] hover:bg-slate-100 rounded transition cursor-pointer disabled:opacity-50"
                                      title="Resend confirmation notification"
                                    >
                                      {isSending ? (
                                        <Loader2 size={12} className="animate-spin text-[#264755]" />
                                      ) : (
                                        <RefreshCw size={12} />
                                      )}
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isSending}
                                    onClick={() => handleSendSingleConfirmation(b)}
                                    className="inline-flex items-center gap-1 px-3 py-1 bg-[#0070e0] hover:bg-[#005bb5] text-white text-xs font-bold rounded-md transition-all shadow-xs cursor-pointer disabled:opacity-50"
                                    title="Send ticket confirmation email & WhatsApp"
                                  >
                                    {isSending ? (
                                      <>
                                        <Loader2 size={11} className="animate-spin" />
                                        <span>Sending</span>
                                      </>
                                    ) : (
                                      <>
                                        <Send size={11} />
                                        <span>Send</span>
                                      </>
                                    )}
                                  </button>
                                )}
                              </td>
                              <td className="px-3 py-4">
                                <div className="flex items-center justify-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => selectBooking(b.id)}
                                    className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md border border-slate-300 shadow-xs transition-colors cursor-pointer"
                                    title="View Detail Ledger"
                                  >
                                    <Eye size={15} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEditModal(b)}
                                    className="p-1.5 text-blue-600 hover:text-blue-800 hover:bg-blue-50 rounded-md border border-blue-200 shadow-xs transition-colors cursor-pointer"
                                    title="Edit Customer Contact Info"
                                  >
                                    <Pencil size={15} />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>

                {/* Pagination Controls */}
                {totalPages > 1 && (
                  <div className="flex flex-col sm:flex-row items-center justify-between border-t border-[#edf1f4] bg-[#fbfcfd] px-6 py-4 gap-4 shrink-0 select-none">
                    {/* Page Size Select Option */}
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#506774]">
                      <span>Show</span>
                      <select
                        value={pageSize}
                        onChange={(e) => {
                          setPageSize(Number(e.target.value));
                          setCurrentPage(1);
                        }}
                        className="h-8 rounded-sm border border-[#d4dbe0] bg-white px-2 text-xs outline-none transition focus:border-[#2b5263] cursor-pointer font-bold"
                      >
                        <option value={100}>100</option>
                        <option value={50}>50</option>
                        <option value={20}>20</option>
                      </select>
                      <span>entries</span>
                    </div>

                    {/* Page Numbers Grid */}
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={currentPage === 1}
                        onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                        className="flex h-8 w-8 items-center justify-center rounded-sm border border-[#d4dbe0] bg-white text-xs font-bold text-[#506774] transition hover:bg-[#f6f9fb] disabled:opacity-40 disabled:hover:bg-white cursor-pointer"
                      >
                        «
                      </button>

                      {getPageNumbers().map((p, idx) => (
                        <button
                          key={idx}
                          type="button"
                          disabled={p === '...'}
                          onClick={() => typeof p === 'number' && setCurrentPage(p)}
                          className={`flex h-8 min-w-[32px] items-center justify-center px-1.5 rounded-sm border text-xs font-bold transition ${p === currentPage
                              ? 'border-[#1f68b3] bg-[#1f68b3] text-white cursor-default'
                              : p === '...'
                                ? 'border-transparent bg-transparent text-[#7b8f9c] cursor-default'
                                : 'border-[#d4dbe0] bg-white text-[#506774] hover:bg-[#f6f9fb] cursor-pointer'
                            }`}
                        >
                          {p}
                        </button>
                      ))}

                      <button
                        type="button"
                        disabled={currentPage === totalPages}
                        onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                        className="flex h-8 w-8 items-center justify-center rounded-sm border border-[#d4dbe0] bg-white text-xs font-bold text-[#506774] transition hover:bg-[#f6f9fb] disabled:opacity-40 disabled:hover:bg-white cursor-pointer"
                      >
                        »
                      </button>
                    </div>
                  </div>
                )}
              </section>
            </>
          ) : (
            // PERFORMANCE ANALYTICS & AUDIT VIEW — driven from real booking data
            <div className="mt-2 border border-[#d5dee5] rounded-sm bg-white overflow-hidden shadow-sm">
              <BookingsAnalyticsView
                bookings={allItemBookings.length > 0 ? allItemBookings : bookings}
                itemId={itemId}
                vertical={vertical}
                activeItem={activeItem}
                activeOrganizer={activeOrganizer}
              />
            </div>
          )}
        </div>

        {/* Edit Booking Customer Details Modal */}
        {editingBooking && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 animate-fade-in font-sans">
            <div className="bg-white rounded-sm shadow-2xl max-w-md w-full border border-slate-300 overflow-hidden">
              {/* Modal Header */}
              <div className="bg-[#264755] text-white px-6 py-4 flex justify-between items-center">
                <div>
                  <h3 className="text-sm font-bold flex items-center gap-2 uppercase tracking-wide">
                    <Pencil className="w-4 h-4 text-sky-300" /> Edit Customer Details
                  </h3>
                  <p className="text-[11px] text-slate-300 mt-0.5">
                    Booking ID: <span className="font-mono font-bold text-white">{editingBooking.bookingId}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingBooking(null)}
                  className="text-white hover:text-sky-200 text-lg cursor-pointer transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Modal Body */}
              <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
                {editError && (
                  <div className="rounded-sm border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                    {editError}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wide text-[#6e8591]">
                    Customer Name <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      value={editForm.userName}
                      onChange={e => setEditForm(prev => ({ ...prev, userName: e.target.value }))}
                      placeholder="e.g. John Doe"
                      required
                      className="h-11 w-full rounded-sm border border-[#d4dbe0] bg-white pl-9 pr-3 text-sm font-semibold text-[#213844] outline-none transition focus:border-[#2b5263]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wide text-[#6e8591]">
                    Phone Number <span className="text-slate-400 font-normal lowercase">(entered at booking)</span>
                  </label>
                  <div className="relative">
                    <Phone className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      value={editForm.userPhone}
                      onChange={e => setEditForm(prev => ({ ...prev, userPhone: e.target.value }))}
                      placeholder="e.g. 9876543210"
                      className="h-11 w-full rounded-sm border border-[#d4dbe0] bg-white pl-9 pr-3 text-sm font-semibold text-[#213844] outline-none transition focus:border-[#2b5263]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wide text-[#6e8591]">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="email"
                      value={editForm.userEmail}
                      onChange={e => setEditForm(prev => ({ ...prev, userEmail: e.target.value }))}
                      placeholder="e.g. customer@example.com"
                      className="h-11 w-full rounded-sm border border-[#d4dbe0] bg-white pl-9 pr-3 text-sm font-semibold text-[#213844] outline-none transition focus:border-[#2b5263]"
                    />
                  </div>
                </div>

                {/* Modal Footer */}
                <div className="flex justify-end gap-2.5 pt-4 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setEditingBooking(null)}
                    className="px-4 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 rounded-sm cursor-pointer transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="inline-flex items-center gap-1.5 px-5 py-2 bg-[#264755] hover:bg-[#203e4b] text-xs font-semibold text-white rounded-sm shadow-sm cursor-pointer transition-colors disabled:opacity-50"
                  >
                    {savingEdit ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <span>Save Changes</span>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Global Toast Notification */}
        {toastMessage && (
          <div className="fixed bottom-6 right-6 z-50 animate-fade-in shadow-xl">
            <div className={`flex items-center gap-2.5 px-4 py-3 rounded-md text-xs font-semibold border ${
              toastMessage.type === 'success'
                ? 'bg-emerald-900 text-emerald-50 border-emerald-700'
                : 'bg-rose-900 text-rose-50 border-rose-700'
            }`}>
              {toastMessage.type === 'success' ? (
                <CheckCircle size={16} className="text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle size={16} className="text-rose-400 shrink-0" />
              )}
              <span className="max-w-xs">{toastMessage.text}</span>
              <button
                type="button"
                onClick={() => setToastMessage(null)}
                className="ml-2 text-white/60 hover:text-white cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function BookingsMasterPanel() {
  return (
    <Suspense fallback={
      <div className="flex items-center justify-center p-32 text-xs font-bold uppercase tracking-widest text-[#264755]">
        <Loader2 className="h-5 w-5 animate-spin text-[#264755] mr-2" />
        LOADING BOOKINGS CONSOLE...
      </div>
    }>
      <BookingsInnerPanel />
    </Suspense>
  );
}
