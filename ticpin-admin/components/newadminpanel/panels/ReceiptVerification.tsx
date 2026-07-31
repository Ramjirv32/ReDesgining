'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  FileText, Loader2, RefreshCw, Search, CheckCircle, Clock,
  ShieldAlert, DollarSign, MapPin, ExternalLink, Check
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

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://ticpin-backend.politebay-860bc91e.centralindia.azurecontainerapps.io';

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
      const safeRes = Array.isArray(res) ? res : [];
      const unique = safeRes.filter((item, i, self) => self.findIndex(t => t.id === item.id) === i);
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
      setBookings(Array.isArray(res) ? res : []);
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

  const safeBookings = Array.isArray(bookings) ? bookings : [];

  const uniqueStates = useMemo(() =>
    Array.from(new Set((safeBookings || []).map(b => b?.organizer_state).filter(Boolean))),
    [safeBookings]
  );

  const filteredBookings = useMemo(() => {
    return (safeBookings || []).filter(b => {
      if (!b) return false;
      const q = searchQuery.toLowerCase();
      const matchSearch = !q ||
        (b.booking_id || '').toLowerCase().includes(q) ||
        (b.user_name || '').toLowerCase().includes(q) ||
        (b.user_email || '').toLowerCase().includes(q) ||
        (b.user_phone || '').toLowerCase().includes(q);
      const isApproved = b.receipt_verification_status === 'approved';
      const matchStatus = statusFilter === 'all' ||
        (statusFilter === 'approved' && isApproved) ||
        (statusFilter === 'pending' && !isApproved);
      const matchState = stateFilter === 'all' || b.organizer_state === stateFilter;
      return matchSearch && matchStatus && matchState;
    }).sort((a, b) => {
      // Newest first — sort by booked_at descending
      const ta = a?.booked_at ? new Date(a.booked_at).getTime() : 0;
      const tb = b?.booked_at ? new Date(b.booked_at).getTime() : 0;
      return tb - ta;
    }).slice(0, limitFilter);
  }, [safeBookings, searchQuery, statusFilter, stateFilter, limitFilter]);

  const totalCount = safeBookings.length;
  const pendingCount = safeBookings.filter(b => b && b.receipt_verification_status !== 'approved' && b.status !== 'cancelled' && b.status !== 'refunded').length;
  const approvedCount = safeBookings.filter(b => b && b.receipt_verification_status === 'approved').length;
  const totalRevenue = safeBookings
    .filter(b => b && b.receipt_verification_status === 'approved')
    .reduce((s, b) => s + (b.total_payable || 0), 0);

  // Dynamic PDF links based on current category + booking id
  const receiptUrl = (bookingId: string) =>
    newAdminApi.getReceiptPdfUrl(category, bookingId);
  const invoiceUrl = (bookingId: string) =>
    newAdminApi.getInvoicePdfUrl(category, bookingId);

  return (
    <div className="flex h-full flex-col bg-[#eef3f6] font-sans text-[#2a3e4b] w-full">

      {/* Header */}
      <div className="rounded-t-sm border-b border-[#b8c7d0] bg-[#264755] px-6 py-4 text-white shadow-sm flex items-center justify-between shrink-0">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">Receipt Verification Pipeline</h1>
          <p className="text-slate-300 text-xs mt-1">
            State-accurate GST invoicing — approve to dispatch receipt &amp; invoice documents to users.
          </p>
        </div>
        <button
          onClick={fetchBookings}
          disabled={!selectedItemId || loadingBookings}
          className="inline-flex h-12 items-center justify-center rounded-sm bg-[#3a5d6e] px-4 text-sm font-semibold text-white hover:bg-[#43697c] transition gap-1.5 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingBookings ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="border-x border-b border-[#d5dee5] bg-[#eef3f6] p-5 flex-1 space-y-5">

        {/* Alerts */}
        {message && (
          <div className="flex items-center gap-2 rounded-sm border border-[#b9dfcc] bg-[#f1faf4] px-4 py-3 text-sm text-[#256245]">
            <CheckCircle className="w-4 h-4 shrink-0" />
            {message}
          </div>
        )}
        {error && (
          <div className="flex items-center gap-2 rounded-sm border border-[#efc6c6] bg-[#fff5f5] px-4 py-3 text-sm text-[#af4242]">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            {error}
          </div>
        )}

        {/* ── ALL FILTERS IN ONE BAR ── */}
        <div className="rounded-md border border-[#d9e1e6] bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-3">
            {/* Category Selector */}
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-[#455d69]">Category</span>
              <select
                value={category}
                onChange={e => setCategory(e.target.value as Category)}
                className="h-12 rounded-sm border border-[#d4dbe0] bg-white px-4 text-sm text-[#1f3644] outline-none transition focus:border-[#2b5263]"
              >
                <option value="events">Events</option>
                <option value="dining">Dining</option>
                <option value="play">Play (Turfs)</option>
              </select>
              {loadingItems && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#264755]" />}
            </div>

            {/* Listing Selector */}
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-[#455d69]">Listing</span>
              <select
                value={selectedItemId}
                onChange={e => setSelectedItemId(e.target.value)}
                disabled={loadingItems || items.length === 0}
                className="h-12 min-w-[220px] rounded-sm border border-[#d4dbe0] bg-white px-4 text-sm text-[#1f3644] outline-none transition focus:border-[#2b5263] disabled:opacity-60"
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
              <Search className="absolute left-3 top-1/2 w-4 h-4 -translate-y-1/2 text-[#7f96a2]" />
              <input
                type="text"
                placeholder="Search ID, name, email or phone..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="h-12 w-full rounded-sm border border-[#d4dbe0] pl-10 pr-4 text-sm text-[#1f3644] outline-none transition focus:border-[#2b5263] bg-white placeholder:text-[#a0b1ba]"
              />
            </div>

            {/* Status Filter */}
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-[#455d69]">Status</span>
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value as 'all' | 'pending' | 'approved')}
                className="h-12 rounded-sm border border-[#d4dbe0] bg-white px-4 text-sm text-[#1f3644] outline-none transition focus:border-[#2b5263]"
              >
                <option value="all">All Statuses</option>
                <option value="pending">Pending Only</option>
                <option value="approved">Approved Only</option>
              </select>
            </div>

            {/* Supply State Filter */}
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#7f96a2]" />
              <select
                value={stateFilter}
                onChange={e => setStateFilter(e.target.value)}
                className="h-12 rounded-sm border border-[#d4dbe0] bg-white px-4 text-sm text-[#1f3644] outline-none transition focus:border-[#2b5263]"
              >
                <option value="all">All Supply States</option>
                {uniqueStates.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>

            {/* Limit */}
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-[#455d69]">Show</span>
              <select
                value={limitFilter}
                onChange={e => setLimitFilter(Number(e.target.value))}
                className="h-12 rounded-sm border border-[#d4dbe0] bg-white px-4 text-sm text-[#1f3644] outline-none transition focus:border-[#2b5263]"
              >
                <option value={20}>Top 20</option>
                <option value={50}>Top 50</option>
                <option value={100}>Top 100</option>
                <option value={300}>Top 300</option>
              </select>
            </div>

            <div className="text-sm text-[#455d69] bg-[#eef3f6] px-3 py-2 rounded-sm border border-[#d4dbe0] ml-auto whitespace-nowrap">
              {filteredBookings.length} / {totalCount} shown
            </div>
          </div>
        </div>

        {/* Stats Row */}
        {selectedItemId && (
          <div className="grid grid-cols-2 lg:grid-cols-4 overflow-hidden rounded-sm border border-[#d3dde4] bg-white shadow-sm">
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
                    <p className="text-xs font-semibold text-[#7b8f9c]">{stat.label}</p>
                    <p className={`text-xl font-semibold mt-0.5 ${stat.color}`}>{stat.value}</p>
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
          <div className="overflow-hidden rounded-sm border border-[#d3dde4] bg-white p-16 text-center text-sm text-[#657c88] shadow-sm">
            Select a category and listing above to load bookings.
          </div>
        ) : loadingBookings ? (
          <div className="overflow-hidden rounded-sm border border-[#d3dde4] bg-white p-16 flex justify-center items-center shadow-sm">
            <Loader2 className="w-8 h-8 animate-spin text-[#264755]" />
          </div>
        ) : (
          <div className="overflow-hidden rounded-sm border border-[#d3dde4] bg-white shadow-sm">
            <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead className="bg-[#fbfcfd] text-[#213844]">
                <tr className="border-b border-[#e2e8ec]">
                  <th className="px-3 py-4 whitespace-nowrap w-8 font-semibold">#</th>
                  <th className="px-3 py-4 whitespace-nowrap font-semibold">Booking / User</th>
                  <th className="px-3 py-4 whitespace-nowrap font-semibold">Contact</th>
                  <th className="px-3 py-4 whitespace-nowrap font-semibold">GST Breakdown</th>
                  <th className="px-3 py-4 whitespace-nowrap font-semibold">Total Payable</th>
                  <th className="px-3 py-4 whitespace-nowrap font-semibold">Supply State</th>
                  <th className="px-3 py-4 whitespace-nowrap font-semibold">Status</th>
                  <th className="px-3 py-4 whitespace-nowrap text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="bg-white text-[#405864]">
                {(filteredBookings || []).length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-14 text-center text-sm text-[#657c88]">
                      No bookings matched the current filters.
                    </td>
                  </tr>
                ) : (filteredBookings || []).map((b, idx) => {
                  if (!b) return null;
                  const isApproved = b.receipt_verification_status === 'approved';
                  const isProcessing = actionLoading === b.id;
                  const rUrl = receiptUrl(b.id);
                  const iUrl = invoiceUrl(b.id);
                  return (
                    <tr key={b.id || idx} className="border-b border-[#edf1f4] align-top hover:bg-[#fafcfd] transition-colors">
                      {/* S.No */}
                      <td className="px-3 py-4 text-[#24404d]">{idx + 1}</td>

                      {/* Booking / User */}
                      <td className="px-3 py-4">
                        <p className="text-xs text-[#7b8f9c]">{b.booking_id || ''}</p>
                        <p className="font-semibold text-[#23404d] mt-1 leading-tight">{b.user_name || 'Guest User'}</p>
                        <p className="text-xs text-[#7b8f9c] mt-1">
                          {(() => {
                            if (!b.booked_at) return 'N/A';
                            const d = new Date(b.booked_at);
                            if (Number.isNaN(d.getTime())) return b.booked_at;
                            const dateStr = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
                            const timeStr = d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }).toUpperCase();
                            return `${dateStr} · ${timeStr}`;
                          })()}
                        </p>
                        <span className={`inline-block mt-1 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${
                          b.status === 'cancelled' || b.status === 'refunded'
                            ? 'bg-red-50 text-red-600'
                            : b.status === 'checked_in'
                            ? 'bg-green-50 text-green-700'
                            : b.status === 'checked_out'
                            ? 'bg-blue-50 text-blue-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}>{b.status || 'booked'}</span>
                      </td>

                      {/* Contact */}
                      <td className="px-3 py-4">
                        <p className="text-[#405864] truncate max-w-[190px]">{b.user_email || '-'}</p>
                        <p className="text-xs text-[#7b8f9c] mt-1">{b.user_phone || '-'}</p>
                      </td>

                      {/* GST Breakdown */}
                      <td className="px-3 py-4">
                        <div className="text-xs text-[#657c88] space-y-1 min-w-[140px]">
                          <div className="flex justify-between gap-3"><span>Base:</span><span className="text-[#213844]">₹{(b.ticket_price || b.order_amount || 0).toFixed(2)}</span></div>
                          <div className="flex justify-between gap-3"><span>Platform Fee (Base):</span><span className="text-[#213844]">₹{(b.platform_fee || 0).toFixed(2)}</span></div>
                          <div className="flex justify-between gap-3"><span>CGST+SGST:</span><span className="text-[#213844]">₹{((b.cgst||0)+(b.sgst||0)).toFixed(2)}</span></div>
                          <div className="flex justify-between gap-3"><span>IGST:</span><span className="text-[#213844]">₹{(b.igst || 0).toFixed(2)}</span></div>
                        </div>
                      </td>

                      {/* Total Payable */}
                      <td className="px-3 py-4">
                        <span className="font-semibold text-[#23404d]">₹{(b.total_payable || 0).toFixed(2)}</span>
                        <p className="text-xs text-[#7b8f9c] mt-1">GST: ₹{(b.total_gst || 0).toFixed(2)}</p>
                      </td>

                      {/* Supply State */}
                      <td className="px-3 py-4">
                        <span className="inline-flex items-center gap-1 rounded-sm bg-[#e1edf4] px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-[#1b6b93]">
                          <MapPin className="w-2.5 h-2.5" />
                          {b.organizer_state || 'N/A'}
                        </span>
                      </td>

                      {/* Status */}
                      <td className="px-3 py-4">
                        {isApproved ? (
                          <span className="inline-flex items-center gap-1 rounded-sm bg-[#eef9f0] px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-[#1d8a43]">
                            <Check className="w-3 h-3" />
                            Verified
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-sm bg-[#fffbf0] px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-[#b38f36]">
                            <Clock className="w-3 h-3" />
                            Pending
                          </span>
                        )}
                      </td>

                      {/* Actions — compact pill buttons matching reference design */}
                      <td className="px-3 py-4">
                        <div className="flex items-center justify-end gap-1.5 flex-nowrap">
                          <a
                            href={rUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-9 items-center gap-1 rounded-sm border border-[#d4dbe0] bg-white px-3 text-xs font-semibold text-[#506774] hover:bg-[#f6f9fb] transition-colors whitespace-nowrap"
                          >
                            <FileText className="w-3 h-3" />
                            Receipt
                            <ExternalLink className="w-2.5 h-2.5 opacity-50" />
                          </a>
                          <a
                            href={iUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-9 items-center gap-1 rounded-sm border border-[#d4dbe0] bg-white px-3 text-xs font-semibold text-[#506774] hover:bg-[#f6f9fb] transition-colors whitespace-nowrap"
                          >
                            <FileText className="w-3 h-3" />
                            Invoice
                            <ExternalLink className="w-2.5 h-2.5 opacity-50" />
                          </a>
                          {isApproved ? (
                            <span className="inline-flex h-9 items-center gap-1 rounded-sm bg-[#eef9f0] px-3 text-xs font-semibold text-[#1d8a43] whitespace-nowrap">
                              <Check className="w-3 h-3" />
                              Dispatched
                            </span>
                          ) : (
                            <button
                              onClick={() => handleApprove(b.id)}
                              disabled={actionLoading !== null}
                              className="inline-flex h-9 items-center gap-1 rounded-sm bg-[#0bb35f] hover:bg-[#0a9d54] disabled:opacity-60 px-3 text-xs font-semibold text-white transition-colors whitespace-nowrap"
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
          </div>
        )}

      </div>
    </div>
  );
}
