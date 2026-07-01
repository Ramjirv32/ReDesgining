'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  FileText, Loader2, RefreshCw, Search, CheckCircle, Clock,
  ShieldAlert, DollarSign, MapPin, ExternalLink, Check, SlidersHorizontal
} from 'lucide-react';
import { newAdminApi } from '@/lib/api/admin';

type Category = 'events' | 'dining' | 'play';

interface ReceiptItem { id: string; name: string; }
interface Booking {
  id: string;
  booking_id: string;
  user_email: string;
  user_name: string;
  user_phone: string;
  booked_at: string;
  event_name: string;
  ticket_price: number;
  order_amount?: number;
  platform_fee: number;
  cgst: number;
  sgst: number;
  igst: number;
  total_gst: number;
  total_payable: number;
  organizer_state: string;
  status: string;
  receipt_verification_status: string;
}

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://go-backend.itzrvm2337.workers.dev';

export default function ReceiptVerificationPanel() {
  const [category, setCategory] = useState<Category>('events');
  const [items, setItems] = useState<ReceiptItem[]>([]);
  const [selectedItemId, setSelectedItemId] = useState<string>('');
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loadingItems, setLoadingItems] = useState(false);
  const [loadingBookings, setLoadingBookings] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'approved'>('all');
  const [stateFilter, setStateFilter] = useState('all');
  const [limitFilter, setLimitFilter] = useState(20);

  // Load items when category changes
  const fetchItems = useCallback(async () => {
    setLoadingItems(true);
    setSelectedItemId('');
    setBookings([]);
    setError(null);
    try {
      const res = await newAdminApi.getReceiptVerificationItems(category);
      const unique = res.filter((item, i, self) => self.findIndex(t => t.id === item.id) === i);
      setItems(unique);
      if (unique.length > 0) setSelectedItemId(unique[0].id);
    } catch (err: any) {
      setError(err.message || 'Failed to load items');
    } finally {
      setLoadingItems(false);
    }
  }, [category]);

  useEffect(() => { fetchItems(); }, [fetchItems]);

  // Load bookings when item changes
  const fetchBookings = useCallback(async () => {
    if (!selectedItemId) return;
    setLoadingBookings(true);
    setError(null);
    try {
      const res = await newAdminApi.getReceiptVerificationBookings(category, selectedItemId);
      setBookings(res || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load bookings');
    } finally {
      setLoadingBookings(false);
    }
  }, [category, selectedItemId]);

  useEffect(() => { fetchBookings(); }, [fetchBookings]);

  const handleApprove = async (bookingId: string) => {
    setActionLoading(bookingId);
    setError(null);
    setMessage(null);
    try {
      const res = await newAdminApi.approveReceiptVerification(category, bookingId);
      setMessage(res.message || 'Approved & documents dispatched successfully');
      await fetchBookings();
    } catch (err: any) {
      setError(err.message || 'Failed to approve');
    } finally {
      setActionLoading(null);
    }
  };

  const uniqueStates = useMemo(() =>
    Array.from(new Set(bookings.map(b => b.organizer_state).filter(Boolean))),
    [bookings]
  );

  const filteredBookings = useMemo(() => {
    return bookings.filter(b => {
      const q = searchQuery.toLowerCase();
      const matchSearch = !q ||
        b.booking_id?.toLowerCase().includes(q) ||
        b.user_name?.toLowerCase().includes(q) ||
        b.user_email?.toLowerCase().includes(q) ||
        b.user_phone?.toLowerCase().includes(q);
      const isApproved = b.receipt_verification_status === 'approved';
      const matchStatus = statusFilter === 'all' ||
        (statusFilter === 'approved' && isApproved) ||
        (statusFilter === 'pending' && !isApproved);
      const matchState = stateFilter === 'all' || b.organizer_state === stateFilter;
      return matchSearch && matchStatus && matchState;
    }).slice(0, limitFilter);
  }, [bookings, searchQuery, statusFilter, stateFilter, limitFilter]);

  const totalCount = bookings.length;
  const pendingCount = bookings.filter(b => b.receipt_verification_status !== 'approved').length;
  const approvedCount = bookings.filter(b => b.receipt_verification_status === 'approved').length;
  const totalRevenue = bookings
    .filter(b => b.receipt_verification_status === 'approved')
    .reduce((s, b) => s + (b.total_payable || 0), 0);

  const selectedItemName = items.find(i => i.id === selectedItemId)?.name || '';

  // Dynamic PDF links based on current category + booking id
  const receiptUrl = (bookingId: string) =>
    `${BACKEND_URL}/api/admin/receipt-verification/receipt/${category}/${bookingId}`;
  const invoiceUrl = (bookingId: string) =>
    `${BACKEND_URL}/api/admin/receipt-verification/invoice/${category}/${bookingId}`;

  return (
    <div className="flex h-full flex-col bg-[#eef3f6] font-sans text-[#2a3e4b] w-full overflow-y-auto">

      {/* Header */}
      <div className="border-b border-[#b8c7d0] bg-[#264755] px-5 py-4 text-white shadow-sm flex items-center justify-between shrink-0">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">Receipt Verification Pipeline</h1>
          <p className="text-slate-300 text-xs mt-1">
            State-accurate GST invoicing — approve to dispatch receipt &amp; invoice documents to users.
          </p>
        </div>
        <button
          onClick={fetchBookings}
          disabled={!selectedItemId || loadingBookings}
          className="inline-flex h-9 items-center justify-center rounded-sm bg-[#3a5d6e] px-4 text-xs font-semibold text-white hover:bg-[#43697c] transition gap-1.5 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingBookings ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="bg-[#eef3f6] flex-1 space-y-0">

        {/* Alerts */}
        {message && (
          <div className="flex items-center gap-2 bg-emerald-50 border-b border-emerald-200 text-emerald-800 px-5 py-3 text-xs font-semibold">
            <CheckCircle className="w-4 h-4 shrink-0" />
            {message}
          </div>
        )}
        {error && (
          <div className="flex items-center gap-2 bg-red-50 border-b border-red-200 text-red-800 px-5 py-3 text-xs font-semibold">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        {/* ── ALL FILTERS IN ONE BAR ── */}
        <div className="border-b border-[#d9e1e6] bg-white px-5 py-3">
          <div className="flex flex-wrap items-center gap-3">
            {/* Category Selector */}
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#728994]">Category:</span>
              <select
                value={category}
                onChange={e => setCategory(e.target.value as Category)}
                className="h-10 rounded-sm border border-[#d4dbe0] bg-white px-3 text-xs font-semibold text-[#1f3644] outline-none focus:border-[#2b5263]"
              >
                <option value="events">Events</option>
                <option value="dining">Dining</option>
                <option value="play">Play (Turfs)</option>
              </select>
              {loadingItems && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#264755]" />}
            </div>

            {/* Listing Selector */}
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#728994]">Listing:</span>
              <select
                value={selectedItemId}
                onChange={e => setSelectedItemId(e.target.value)}
                disabled={loadingItems || items.length === 0}
                className="h-10 min-w-[200px] rounded-sm border border-[#d4dbe0] bg-white px-3 text-xs font-semibold text-[#1f3644] outline-none focus:border-[#2b5263] disabled:opacity-60"
              >
                {items.length === 0
                  ? <option value="">No listings found</option>
                  : items.map(item => (
                    <option key={item.id} value={item.id}>{item.name}</option>
                  ))
                }
              </select>
            </div>

            <div className="h-6 w-px bg-[#d4dbe0] mx-1" />

            {/* Search */}
            <div className="relative min-w-[200px] flex-1">
              <Search className="absolute left-3 top-3 w-4 h-4 text-[#8a9ca5]" />
              <input
                type="text"
                placeholder="Search ID, name, email or phone..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="h-10 w-full rounded-sm border border-[#d4dbe0] pl-9 pr-3 text-xs font-semibold text-[#1f3644] outline-none focus:border-[#2b5263] bg-white placeholder:text-[#a0b1ba]"
              />
            </div>

            {/* Status Filter */}
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#728994]">Status:</span>
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value as any)}
                className="h-10 rounded-sm border border-[#d4dbe0] bg-white px-3 text-xs font-semibold text-[#1f3644] outline-none focus:border-[#2b5263]"
              >
                <option value="all">All Statuses</option>
                <option value="pending">Pending Only</option>
                <option value="approved">Approved Only</option>
              </select>
            </div>

            {/* Supply State Filter */}
            <div className="flex items-center gap-2">
              <MapPin className="w-3.5 h-3.5 text-[#8a9ca5]" />
              <select
                value={stateFilter}
                onChange={e => setStateFilter(e.target.value)}
                className="h-10 rounded-sm border border-[#d4dbe0] bg-white px-3 text-xs font-semibold text-[#1f3644] outline-none focus:border-[#2b5263]"
              >
                <option value="all">All Supply States</option>
                {uniqueStates.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>

            {/* Limit */}
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#728994]">Show:</span>
              <select
                value={limitFilter}
                onChange={e => setLimitFilter(Number(e.target.value))}
                className="h-10 rounded-sm border border-[#d4dbe0] bg-white px-3 text-xs font-semibold text-[#1f3644] outline-none focus:border-[#2b5263]"
              >
                <option value={20}>Top 20</option>
                <option value={50}>Top 50</option>
                <option value={100}>Top 100</option>
                <option value={300}>Top 300</option>
              </select>
            </div>

            <div className="text-xs text-[#506774] font-semibold bg-[#eef3f6] px-3 py-2 rounded-sm border border-[#d4dbe0] ml-auto whitespace-nowrap">
              {filteredBookings.length} / {totalCount} shown
            </div>
          </div>
        </div>

        {/* Stats Row */}
        {selectedItemId && (
          <div className="grid grid-cols-2 lg:grid-cols-4 border-b border-[#d5dee5]">
            {[
              { label: 'Total Bookings', value: String(totalCount), icon: FileText, color: 'text-[#264755]', bg: 'bg-[#eef3f6]' },
              { label: 'Pending Approval', value: String(pendingCount), icon: Clock, color: 'text-amber-600', bg: 'bg-amber-50' },
              { label: 'Verified & Sent', value: String(approvedCount), icon: CheckCircle, color: 'text-emerald-600', bg: 'bg-emerald-50' },
              { label: 'Approved Revenue', value: `₹${totalRevenue.toFixed(2)}`, icon: DollarSign, color: 'text-blue-600', bg: 'bg-blue-50' },
            ].map((stat, i) => {
              const Icon = stat.icon;
              return (
                <div key={stat.label} className={`bg-white px-5 py-4 flex items-center justify-between ${i < 3 ? 'border-r border-[#d5dee5]' : ''}`}>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#8aa0ad]">{stat.label}</p>
                    <p className={`text-2xl font-black mt-0.5 ${stat.color}`}>{stat.value}</p>
                  </div>
                  <div className={`p-2.5 ${stat.bg} rounded-sm border border-[#dbe5eb]`}>
                    <Icon className={`w-5 h-5 ${stat.color}`} />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Table */}
        {!selectedItemId ? (
          <div className="bg-white p-16 text-center text-xs font-semibold text-[#8aa0ad] border-t border-[#d5dee5]">
            Select a category and listing above to load bookings.
          </div>
        ) : loadingBookings ? (
          <div className="bg-white p-16 flex justify-center items-center border-t border-[#d5dee5]">
            <Loader2 className="w-8 h-8 animate-spin text-[#264755]" />
          </div>
        ) : (
          <div className="overflow-x-auto bg-white">
            <table className="w-full text-left text-sm border-collapse">
              <thead className="bg-[#264755] text-[10px] font-bold uppercase tracking-wider text-white">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap w-8">#</th>
                  <th className="px-4 py-3 whitespace-nowrap">Booking / User</th>
                  <th className="px-4 py-3 whitespace-nowrap">Contact</th>
                  <th className="px-4 py-3 whitespace-nowrap">GST Breakdown</th>
                  <th className="px-4 py-3 whitespace-nowrap">Total Payable</th>
                  <th className="px-4 py-3 whitespace-nowrap">Supply State</th>
                  <th className="px-4 py-3 whitespace-nowrap">Status</th>
                  <th className="px-4 py-3 whitespace-nowrap text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf1f4] bg-white text-[#2f4350]">
                {filteredBookings.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-12 text-center text-xs font-semibold text-[#8aa0ad]">
                      No bookings matched the current filters.
                    </td>
                  </tr>
                ) : filteredBookings.map((b, idx) => {
                  const isApproved = b.receipt_verification_status === 'approved';
                  const isProcessing = actionLoading === b.id;
                  const rUrl = receiptUrl(b.id);
                  const iUrl = invoiceUrl(b.id);
                  return (
                    <tr key={b.id} className="hover:bg-[#f8fafb] transition-colors">
                      {/* S.No */}
                      <td className="px-4 py-3 text-[11px] font-bold text-[#8aa0ad]">{idx + 1}</td>

                      {/* Booking / User */}
                      <td className="px-4 py-3">
                        <p className="font-mono text-[10px] font-bold text-[#8aa0ad] uppercase tracking-wide">{b.booking_id}</p>
                        <p className="font-bold text-[12px] text-[#1f3644] mt-0.5 leading-tight">{b.user_name}</p>
                        <p className="text-[10px] text-[#9ab0bb] mt-0.5">
                          {new Date(b.booked_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </p>
                      </td>

                      {/* Contact */}
                      <td className="px-4 py-3">
                        <p className="text-[11px] font-semibold text-[#445f6f] truncate max-w-[170px]">{b.user_email}</p>
                        <p className="text-[10px] text-[#9ab0bb] mt-0.5">{b.user_phone}</p>
                      </td>

                      {/* GST Breakdown */}
                      <td className="px-4 py-3">
                        <div className="text-[10px] font-semibold text-[#6b8694] space-y-0.5 min-w-[130px]">
                          <div className="flex justify-between gap-3"><span>Base:</span><span className="text-[#213844]">₹{(b.ticket_price || b.order_amount || 0).toFixed(2)}</span></div>
                          <div className="flex justify-between gap-3"><span>Platform (6%):</span><span className="text-[#213844]">₹{b.platform_fee?.toFixed(2)}</span></div>
                          <div className="flex justify-between gap-3"><span>CGST+SGST:</span><span className="text-[#213844]">₹{((b.cgst||0)+(b.sgst||0)).toFixed(2)}</span></div>
                          <div className="flex justify-between gap-3"><span>IGST:</span><span className="text-[#213844]">₹{b.igst?.toFixed(2)}</span></div>
                        </div>
                      </td>

                      {/* Total Payable */}
                      <td className="px-4 py-3">
                        <span className="font-black text-[13px] text-[#213844]">₹{b.total_payable?.toFixed(2)}</span>
                        <p className="text-[10px] text-[#9ab0bb] mt-0.5">GST: ₹{b.total_gst?.toFixed(2)}</p>
                      </td>

                      {/* Supply State */}
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-sm text-[10px] font-black uppercase bg-[#e1edf4] text-[#1b6b93]">
                          <MapPin className="w-2.5 h-2.5" />
                          {b.organizer_state || 'N/A'}
                        </span>
                      </td>

                      {/* Status */}
                      <td className="px-4 py-3">
                        {isApproved ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm text-[10px] font-black uppercase bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <Check className="w-3 h-3" />
                            Verified
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm text-[10px] font-black uppercase bg-amber-50 text-amber-700 border border-amber-200">
                            <Clock className="w-3 h-3" />
                            Pending
                          </span>
                        )}
                      </td>

                      {/* Actions — compact pill buttons matching reference design */}
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1.5 flex-nowrap">
                          <a
                            href={rUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-7 items-center gap-1 rounded border border-[#c8d5dd] bg-white px-2.5 text-[10px] font-bold text-[#3a5a6e] hover:bg-[#eef3f6] hover:border-[#3a5a6e] transition-colors whitespace-nowrap shadow-sm"
                          >
                            <FileText className="w-3 h-3" />
                            Receipt
                            <ExternalLink className="w-2.5 h-2.5 opacity-50" />
                          </a>
                          <a
                            href={iUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-7 items-center gap-1 rounded border border-[#c8d5dd] bg-white px-2.5 text-[10px] font-bold text-[#3a5a6e] hover:bg-[#eef3f6] hover:border-[#3a5a6e] transition-colors whitespace-nowrap shadow-sm"
                          >
                            <FileText className="w-3 h-3" />
                            Invoice
                            <ExternalLink className="w-2.5 h-2.5 opacity-50" />
                          </a>
                          {isApproved ? (
                            <span className="inline-flex h-7 items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2.5 text-[10px] font-bold text-emerald-700 whitespace-nowrap">
                              <Check className="w-3 h-3" />
                              Dispatched
                            </span>
                          ) : (
                            <button
                              onClick={() => handleApprove(b.id)}
                              disabled={actionLoading !== null}
                              className="inline-flex h-7 items-center gap-1 rounded bg-[#17a84d] hover:bg-[#129441] active:bg-[#0f7a38] disabled:opacity-60 px-3 text-[10px] font-bold text-white transition-colors whitespace-nowrap shadow-sm"
                            >
                              {isProcessing ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                              {isProcessing ? 'Processing...' : '✓ Approve & Send'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

      </div>
    </div>
  );
}
