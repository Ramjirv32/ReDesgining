'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  IndianRupee,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Clock,
  Check,
  X,
  Copy,
  Search,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Filter,
  RefreshCw,
  Wallet,
  CheckCheck,
  Building2,
  CheckSquare,
  Square,
  ChevronDown,
  ChevronUp,
  FileText
} from 'lucide-react';
import { BookingData } from './types';

interface FinancialsTabProps {
  bookings: BookingData[];
  selectedBookings: string[];
  setSelectedBookings: React.Dispatch<React.SetStateAction<string[]>>;
  triggeringPayout: boolean;
  payoutMessage: string;
  handleTriggerPayout: (bookingIds?: string[]) => Promise<void>;
}

export default function FinancialsTab({
  bookings,
  selectedBookings: externalSelectedBookings,
  setSelectedBookings: setExternalSelectedBookings,
  triggeringPayout,
  payoutMessage,
  handleTriggerPayout
}: FinancialsTabProps) {
  const [showModal, setShowModal] = useState(false);
  const [activeFilter, setActiveFilter] = useState<'All' | 'Unpaid' | 'Processing' | 'Approved'>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [currentPage, setCurrentPage] = useState(1);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Local selection state for checkboxes
  const [selectedRowIds, setSelectedRowIds] = useState<string[]>([]);

  // Expanded batch accordion rows for Processing & Approved tabs
  const [expandedBatchIds, setExpandedBatchIds] = useState<string[]>([]);

  const toggleBatchExpand = (batchId: string) => {
    setExpandedBatchIds((prev) =>
      prev.includes(batchId) ? prev.filter((id) => id !== batchId) : [...prev, batchId]
    );
  };

  const itemsPerPage = 20;

  // Calculate earliest booking date for datepicker min boundary
  const earliestBookingDate = useMemo(() => {
    if (!bookings || bookings.length === 0) return '';
    let minTimestamp = Infinity;
    bookings.forEach((b) => {
      const ts = new Date(b.booked_at || b.created_at || Date.now()).getTime();
      if (!isNaN(ts) && ts < minTimestamp) {
        minTimestamp = ts;
      }
    });
    if (minTimestamp === Infinity) return '';
    const d = new Date(minTimestamp);
    return d.toISOString().split('T')[0];
  }, [bookings]);

  // Helper copy text
  const handleCopyText = (text: string) => {
    if (!text || text === '-' || text === 'Processing...') return;
    try {
      navigator.clipboard.writeText(text);
      setCopiedId(text);
      setTimeout(() => setCopiedId(null), 2000);
    } catch (err) {
      console.error('Failed to copy text', err);
    }
  };

  // 3 Core KPI Metrics Calculations
  const { totalNetRevenue, totalPaidOut, remainingBalance } = useMemo(() => {
    let rev = 0;
    let paid = 0;
    let rem = 0;

    bookings.forEach((b) => {
      const gross = b.grand_total || b.total_price || 0;
      const net = b.net_payout || b.order_amount || (gross ? gross / 1.06 : 0);

      rev += net;

      const status = (b.payout_status || '').toLowerCase();
      if (status === 'approved' || status === 'completed') {
        paid += net;
      } else if (status === 'none' || status === '' || !b.payout_status) {
        rem += net;
      }
    });

    return {
      totalNetRevenue: rev,
      totalPaidOut: paid,
      remainingBalance: rem
    };
  }, [bookings]);

  // Filtered Bookings for Global Search, Status Tabs, and Date Range
  const filteredBookings = useMemo(() => {
    return bookings.filter((b) => {
      const status = (b.payout_status || '').toLowerCase();

      // 1. Status Filter
      if (activeFilter === 'Unpaid') {
        if (status !== 'none' && status !== '') return false;
      } else if (activeFilter === 'Processing') {
        if (status !== 'pending_approval' && status !== 'processing') return false;
      } else if (activeFilter === 'Approved') {
        if (status !== 'approved' && status !== 'completed') return false;
      }

      // 2. Global Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const bId = (b.booking_id || '').toLowerCase();
        const uName = (b.user_name || '').toLowerCase();
        const uEmail = (b.user_email || '').toLowerCase();
        const uPhone = (b.user_phone || '').toLowerCase();

        const matchesSearch =
          bId.includes(q) || uName.includes(q) || uEmail.includes(q) || uPhone.includes(q);
        if (!matchesSearch) return false;
      }

      // 3. Date Range Filter
      const bDateStr = b.booked_at || b.created_at;
      if (bDateStr) {
        const bTime = new Date(bDateStr).getTime();
        if (startDate) {
          const sTime = new Date(startDate).getTime();
          if (bTime < sTime) return false;
        }
        if (endDate) {
          // Add 23:59:59 to include full end day
          const eTime = new Date(endDate).getTime() + 86399999;
          if (bTime > eTime) return false;
        }
      }

      return true;
    });
  }, [bookings, activeFilter, searchQuery, startDate, endDate]);

  // Grouping logic for Batch Accordions in Processing and Payout Done (Approved) tabs
  const groupedBatches = useMemo(() => {
    if (activeFilter !== 'Processing' && activeFilter !== 'Approved') return [];

    const batchesMap = new Map<string, {
      id: string;
      settlementId: string;
      utrNumber: string;
      status: string;
      date: string;
      totalGross: number;
      totalFee: number;
      totalNet: number;
      bookings: BookingData[];
    }>();

    filteredBookings.forEach((b) => {
      // Group key: settlement_id || utr_number || date batch
      const bDateStr = b.booked_at || b.created_at || '';
      const dateKey = bDateStr ? bDateStr.split('T')[0] : 'batch-1';
      const groupKey = b.settlement_id || (b.utr_number ? `utr-${b.utr_number}` : `batch-${dateKey}`);

      const gross = b.grand_total || b.total_price || 0;
      const net = b.net_payout || b.order_amount || (gross ? gross / 1.06 : 0);
      const fee = b.booking_fee || (gross - net > 0 ? gross - net : 0);

      if (!batchesMap.has(groupKey)) {
        batchesMap.set(groupKey, {
          id: groupKey,
          settlementId: b.settlement_id || `SETL-${groupKey.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-8)}`,
          utrNumber: b.utr_number || '-',
          status: (b.payout_status || '').toLowerCase(),
          date: bDateStr || new Date().toISOString(),
          totalGross: 0,
          totalFee: 0,
          totalNet: 0,
          bookings: []
        });
      }

      const batch = batchesMap.get(groupKey)!;
      batch.totalGross += gross;
      batch.totalFee += fee;
      batch.totalNet += net;
      batch.bookings.push(b);
    });

    return Array.from(batchesMap.values());
  }, [filteredBookings, activeFilter]);

  // Reset pagination on filter or search change
  useEffect(() => {
    setCurrentPage(1);
  }, [activeFilter, searchQuery, startDate, endDate]);

  // Pagination Logic
  const totalPages = Math.max(1, Math.ceil(filteredBookings.length / itemsPerPage));
  const paginatedBookings = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return filteredBookings.slice(start, start + itemsPerPage);
  }, [filteredBookings, currentPage]);

  // Available (unpaid) bookings in the current view
  const availableInView = useMemo(() => {
    return filteredBookings.filter((b) => {
      const status = (b.payout_status || '').toLowerCase();
      return status === 'none' || status === '' || !b.payout_status;
    });
  }, [filteredBookings]);

  // All unpaid bookings overall
  const availableAll = useMemo(() => {
    return bookings.filter((b) => {
      const status = (b.payout_status || '').toLowerCase();
      return status === 'none' || status === '' || !b.payout_status;
    });
  }, [bookings]);

  // Checkbox selection calculations
  const isAllAvailableSelected = useMemo(() => {
    if (availableInView.length === 0) return false;
    return availableInView.every((b) => selectedRowIds.includes(b.id));
  }, [availableInView, selectedRowIds]);

  const toggleSelectAll = () => {
    if (isAllAvailableSelected) {
      // Unselect all available items in current view
      const viewIds = availableInView.map((b) => b.id);
      setSelectedRowIds((prev) => prev.filter((id) => !viewIds.includes(id)));
    } else {
      // Select all available items in current view
      const viewIds = availableInView.map((b) => b.id);
      setSelectedRowIds((prev) => Array.from(new Set([...prev, ...viewIds])));
    }
  };

  const toggleRowSelect = (id: string) => {
    setSelectedRowIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  // Selected Amount Sum
  const selectedNetPayoutSum = useMemo(() => {
    if (selectedRowIds.length === 0) return remainingBalance;
    let sum = 0;
    bookings.forEach((b) => {
      if (selectedRowIds.includes(b.id)) {
        const gross = b.grand_total || b.total_price || 0;
        sum += b.net_payout || b.order_amount || (gross ? gross / 1.06 : 0);
      }
    });
    return sum;
  }, [bookings, selectedRowIds, remainingBalance]);

  const setLast24Hours = () => {
    const now = new Date();
    const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    setStartDate(yesterday.toISOString().split('T')[0]);
    setEndDate(now.toISOString().split('T')[0]);
  };

  const clearDateFilter = () => {
    setStartDate('');
    setEndDate('');
  };

  const onSubmitPayoutRequest = async () => {
    // If specific rows selected, pass selectedRowIds, otherwise pass empty array (which triggers all available)
    const idsToSend = selectedRowIds.length > 0 ? selectedRowIds : availableAll.map((b) => b.id);
    await handleTriggerPayout(idsToSend);
    setSelectedRowIds([]);
    setShowModal(false);
  };

  return (
    <div className="space-y-6 font-sans text-slate-800 pb-8 animate-fadeIn">
      {/* Header Bar */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">
            <Wallet className="text-[#0070e0]" size={26} />
            Payouts & Settlements
          </h1>
          <p className="text-xs text-slate-500 font-semibold mt-1">
            Select bookings with checkboxes and request instant payouts for admin approval.
          </p>
        </div>
        <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 px-3.5 py-2 rounded-xl text-xs font-bold text-slate-700">
          <Building2 size={16} className="text-slate-500" />
          <span>Payout Destination: <strong className="text-slate-900 font-black">Bank Transfer (Admin Approved)</strong></span>
        </div>
      </div>

      {/* 3 Core KPI Metric Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Card 1: Total Net Revenue (94%) */}
        <div className="bg-gradient-to-br from-slate-900 to-slate-800 rounded-2xl p-6 text-white shadow-md flex flex-col justify-between relative overflow-hidden">
          <div className="absolute -right-4 -bottom-4 opacity-10 text-white pointer-events-none">
            <IndianRupee size={120} />
          </div>
          <div>
            <div className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center justify-between">
              <span>Total Net Revenue</span>
              <span className="text-[10px] bg-slate-700 px-2 py-0.5 rounded-full text-slate-200">100% Base Ticket Sales</span>
            </div>
            <div className="mt-3 text-3xl font-black tracking-tight text-white">
              ₹{totalNetRevenue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <p className="text-xs text-slate-300 mt-2 font-medium">
              Net earnings (100% base ticket sales to bank).
            </p>
          </div>
        </div>

        {/* Card 2: Total Paid Out */}
        <div className="bg-white rounded-2xl border border-emerald-200 p-6 shadow-sm flex flex-col justify-between relative bg-emerald-50/30">
          <div>
            <div className="text-xs font-bold text-emerald-800 uppercase tracking-wider flex items-center justify-between">
              <span>Total Paid Out</span>
              <CheckCheck size={18} className="text-emerald-600" />
            </div>
            <div className="mt-3 text-3xl font-black text-emerald-700 tracking-tight">
              ₹{totalPaidOut.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <p className="text-xs text-slate-500 mt-2 font-medium">
              Payouts approved & transferred by Admin.
            </p>
          </div>
        </div>

        {/* Card 3: Remaining Payout Balance */}
        <div className="bg-white rounded-2xl border border-[#0070e0]/30 p-6 shadow-sm flex flex-col justify-between relative bg-blue-50/30">
          <div>
            <div className="text-xs font-bold text-[#0070e0] uppercase tracking-wider flex items-center justify-between">
              <span>Remaining Balance</span>
              <Clock size={18} className="text-[#0070e0]" />
            </div>
            <div className="mt-3 text-3xl font-black text-slate-900 tracking-tight">
              ₹{remainingBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <p className="text-xs text-slate-500 mt-2 font-medium">
              Available to request for payout approval.
            </p>
          </div>

          <button
            onClick={() => setShowModal(true)}
            disabled={remainingBalance <= 0 || triggeringPayout}
            className="mt-5 w-full py-3 bg-[#0070e0] hover:bg-[#0060c0] disabled:opacity-50 text-white rounded-xl text-xs font-black transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>
              {selectedRowIds.length > 0
                ? `Request Payout for (${selectedRowIds.length}) Selected`
                : 'Request Payout for All Available Balance'}
            </span>
            <ArrowRight size={16} />
          </button>
        </div>
      </div>

      {payoutMessage && (
        <div className="p-4 bg-emerald-50 text-emerald-900 border border-emerald-300 rounded-xl text-sm font-bold flex items-center gap-2.5 shadow-xs animate-fadeIn">
          <CheckCircle2 size={20} className="text-emerald-600 shrink-0" />
          <span>{payoutMessage}</span>
        </div>
      )}

      {/* Checkbox Multi-Select Action Bar (Shows when items are checked) */}
      {selectedRowIds.length > 0 && (
        <div className="bg-[#0070e0] text-white p-4 rounded-2xl shadow-md flex items-center justify-between gap-4 animate-fadeIn">
          <div className="flex items-center gap-3 text-xs font-black">
            <CheckSquare size={20} />
            <span>
              {selectedRowIds.length} booking{selectedRowIds.length > 1 ? 's' : ''} selected (Total Net: ₹
              {selectedNetPayoutSum.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })})
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setSelectedRowIds([])}
              className="px-3 py-1.5 bg-white/20 hover:bg-white/30 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
            >
              Deselect All
            </button>
            <button
              onClick={() => setShowModal(true)}
              disabled={triggeringPayout}
              className="px-4 py-1.5 bg-white text-[#0070e0] hover:bg-slate-100 rounded-lg text-xs font-black shadow-xs transition-colors cursor-pointer flex items-center gap-1.5"
            >
              <span>Submit Request ({selectedRowIds.length})</span>
              <ArrowRight size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Main Transactions & Payouts Container */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {/* Status Filters & Search Header */}
        <div className="p-5 border-b border-slate-200 bg-slate-50/50 space-y-4">
          <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
            {/* Status Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto p-1 bg-slate-200/60 rounded-xl">
              {(
                [
                  { key: 'All', label: 'All Transactions' },
                  { key: 'Unpaid', label: 'Unpaid / Available' },
                  { key: 'Processing', label: 'Processing (Pending)' },
                  { key: 'Approved', label: 'Payout Done' }
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setActiveFilter(tab.key)}
                  className={`px-3.5 py-1.5 text-xs font-black rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                    activeFilter === tab.key
                      ? 'bg-white text-[#0070e0] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Global Search Bar */}
            <div className="relative w-full lg:w-72 flex items-center">
              <Search className="absolute left-3 text-slate-400 pointer-events-none shrink-0 z-10" size={16} />
              <input
                type="text"
                placeholder="Search ID, Name, Email, Phone..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-8 h-10 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 placeholder-slate-400 focus:outline-none focus:border-[#0070e0] focus:ring-1 focus:ring-[#0070e0] shadow-2xs"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          {/* Date Filter & Constraints */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/70 text-xs font-bold">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-slate-500 font-bold flex items-center gap-1">
                <Calendar size={14} /> Date Range:
              </span>

              {/* Start Date input with min = earliestBookingDate */}
              <input
                type="date"
                value={startDate}
                min={earliestBookingDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-800 focus:outline-none focus:border-[#0070e0]"
                title={earliestBookingDate ? `Earliest booking date: ${earliestBookingDate}` : ''}
              />
              <span className="text-slate-400">to</span>
              {/* End Date input */}
              <input
                type="date"
                value={endDate}
                min={startDate || earliestBookingDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="px-3 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-800 focus:outline-none focus:border-[#0070e0]"
              />

              <button
                onClick={setLast24Hours}
                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition-colors cursor-pointer"
              >
                Last 24 Hours
              </button>

              {(startDate || endDate) && (
                <button
                  onClick={clearDateFilter}
                  className="px-3 py-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                >
                  Reset Filter
                </button>
              )}
            </div>

            {earliestBookingDate && (
              <span className="text-[11px] text-slate-500 font-semibold bg-slate-100 px-2.5 py-1 rounded-md">
                Min Date Limit: {earliestBookingDate} (First Booking)
              </span>
            )}
          </div>
        </div>

        {/* Table / Accordion Content */}
        {filteredBookings.length === 0 ? (
          <div className="p-16 text-center text-slate-500 text-sm font-bold">
            No payout transactions match your search or filter criteria.
          </div>
        ) : (activeFilter === 'Processing' || activeFilter === 'Approved') ? (
          /* GROUPED BATCHES ACCORDION VIEW FOR PROCESSING & APPROVED TABS */
          <div className="p-4 space-y-4 bg-slate-50/50">
            {groupedBatches.map((batch) => {
              const isExpanded = expandedBatchIds.includes(batch.id);
              const isApproved = activeFilter === 'Approved';

              return (
                <div
                  key={batch.id}
                  className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden transition-all duration-200 hover:border-slate-300"
                >
                  {/* Batch Card Header Bar */}
                  <div
                    onClick={() => toggleBatchExpand(batch.id)}
                    className={`p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 cursor-pointer select-none transition-colors ${
                      isExpanded ? 'bg-slate-50 border-b border-slate-200' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <div className="flex items-center gap-3.5">
                      <div
                        className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border shadow-xs ${
                          isApproved
                            ? 'bg-emerald-100 text-emerald-700 border-emerald-200'
                            : 'bg-amber-100 text-amber-700 border-amber-200'
                        }`}
                      >
                        {isApproved ? <CheckCircle2 size={22} /> : <Clock size={22} />}
                      </div>

                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-black text-slate-900 text-sm sm:text-base">
                            {isApproved ? batch.settlementId : `Request Batch: ${batch.settlementId}`}
                          </span>
                          {isApproved && batch.utrNumber && batch.utrNumber !== '-' && (
                            <span className="text-[11px] font-mono font-bold bg-slate-100 text-slate-700 px-2.5 py-0.5 rounded-md border border-slate-200">
                              UTR: {batch.utrNumber}
                            </span>
                          )}
                          <span className="text-[11px] font-bold bg-blue-50 text-[#0070e0] px-2.5 py-0.5 rounded-full border border-blue-200">
                            {batch.bookings.length} {batch.bookings.length === 1 ? 'Booking' : 'Bookings'}
                          </span>
                        </div>

                        <div className="text-xs text-slate-500 font-semibold mt-1">
                          {isApproved ? 'Payout Completed & Transferred' : 'Payout Requested & Processing'} •{' '}
                          {new Date(batch.date).toLocaleString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                            hour: 'numeric',
                            minute: '2-digit',
                            hour12: true
                          })}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between md:justify-end w-full md:w-auto gap-4 pt-2 md:pt-0 border-t md:border-t-0 border-slate-100">
                      <div className="text-right">
                        <span className="block text-[10px] font-black uppercase text-slate-400 tracking-wider">
                          Net Payout
                        </span>
                        <span className="text-xl sm:text-2xl font-black text-emerald-700">
                          ₹{batch.totalNet.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <div
                          className={`inline-flex items-center gap-1.5 font-black text-xs px-3 py-1.5 rounded-full ${
                            isApproved
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                              : 'bg-amber-100 text-amber-800 border border-amber-300'
                          }`}
                        >
                          {isApproved ? <CheckCircle2 size={14} /> : <Clock size={14} />}
                          <span>{isApproved ? 'Payout Done' : 'Processing'}</span>
                        </div>

                        <div className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 transition-colors">
                          {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Expanded Dropdown Table displaying included bookings */}
                  {isExpanded && (
                    <div className="overflow-x-auto border-t border-slate-100 bg-slate-50/30 p-4">
                      <div className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                        <FileText size={14} className="text-[#0070e0]" />
                        <span>Included Guest Bookings in this Batch ({batch.bookings.length})</span>
                      </div>
                      <table className="w-full text-left text-xs border-collapse bg-white rounded-xl overflow-hidden border border-slate-200 shadow-xs">
                        <thead className="bg-slate-100 text-slate-800 font-black text-[11px] uppercase tracking-wider">
                          <tr>
                            <th className="px-4 py-2.5">Booking Date</th>
                            <th className="px-4 py-2.5">Booking ID</th>
                            <th className="px-4 py-2.5">Customer Name</th>
                            <th className="px-4 py-2.5">Phone</th>
                            <th className="px-4 py-2.5">Email</th>
                            <th className="px-4 py-2.5 text-right">Gross (User Paid)</th>
                            <th className="px-4 py-2.5 text-right">Ticpin Fee (6%)</th>
                            <th className="px-4 py-2.5 text-right">Organizer Net Payout</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                          {batch.bookings.map((b) => {
                            const gross = b.grand_total || b.total_price || 0;
                            const net = b.net_payout || b.order_amount || (gross ? gross / 1.06 : 0);
                            const fee = b.booking_fee || (gross - net > 0 ? gross - net : 0);

                            return (
                              <tr key={b.id} className="hover:bg-slate-50/80">
                                <td className="px-4 py-2.5 whitespace-nowrap text-slate-600">
                                  {new Date(b.booked_at || b.created_at || Date.now()).toLocaleString('en-US', {
                                    month: 'short',
                                    day: 'numeric',
                                    year: 'numeric',
                                    hour: 'numeric',
                                    minute: '2-digit',
                                    hour12: true
                                  })}
                                </td>
                                <td className="px-4 py-2.5 font-mono font-bold text-[#0070e0] whitespace-nowrap">
                                  {b.booking_id}
                                </td>
                                <td className="px-4 py-2.5 whitespace-nowrap font-semibold text-slate-900">
                                  {b.user_name || 'Guest'}
                                </td>
                                <td className="px-4 py-2.5 whitespace-nowrap text-slate-500">
                                  {b.user_phone || '-'}
                                </td>
                                <td className="px-4 py-2.5 whitespace-nowrap text-slate-500">
                                  {b.user_email || '-'}
                                </td>
                                <td className="px-4 py-2.5 text-right font-bold text-slate-900 whitespace-nowrap">
                                  ₹{gross.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </td>
                                <td className="px-4 py-2.5 text-right font-bold text-rose-600 whitespace-nowrap">
                                  -₹{fee.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </td>
                                <td className="px-4 py-2.5 text-right font-black text-emerald-700 whitespace-nowrap">
                                  ₹{net.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          /* STANDARD FLAT TABLE FOR ALL TRANSACTIONS & UNPAID TABS */
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-100/90 border-b border-slate-200 text-slate-900 font-black text-[11px] uppercase tracking-wider">
                <tr>
                  <th className="px-3 py-3 w-10 text-center">
                    <input
                      type="checkbox"
                      checked={isAllAvailableSelected}
                      disabled={availableInView.length === 0}
                      onChange={toggleSelectAll}
                      className="w-4 h-4 rounded text-[#0070e0] border-slate-300 focus:ring-[#0070e0] cursor-pointer disabled:opacity-40"
                      title="Select all available bookings in view"
                    />
                  </th>
                  <th className="px-4 py-3 whitespace-nowrap">Booking Date</th>
                  <th className="px-4 py-3 whitespace-nowrap">Booking ID</th>
                  <th className="px-4 py-3 whitespace-nowrap">Customer Name</th>
                  <th className="px-4 py-3 whitespace-nowrap">Phone</th>
                  <th className="px-4 py-3 whitespace-nowrap">Email</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Gross (User Paid)</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Ticpin Fee (6%)</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">Organizer Net Payout</th>
                  <th className="px-4 py-3 whitespace-nowrap">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-bold text-slate-800 text-xs">
                {paginatedBookings.map((b) => {
                  const status = (b.payout_status || '').toLowerCase();
                  const isApproved = status === 'approved' || status === 'completed';
                  const isProcessing = status === 'pending_approval' || status === 'processing';
                  const isAvailable = !isApproved && !isProcessing;

                  const gross = b.grand_total || b.total_price || 0;
                  const net = b.net_payout || b.order_amount || (gross ? gross / 1.06 : 0);
                  const fee = b.booking_fee || (gross - net > 0 ? gross - net : 0);

                  const isChecked = selectedRowIds.includes(b.id);

                  const displayStatus = isApproved
                    ? 'Payout Done'
                    : isProcessing
                    ? 'Processing'
                    : 'Unpaid';

                  return (
                    <tr
                      key={b.id}
                      className={`transition-colors ${
                        isChecked ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="px-3 py-3 text-center">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          disabled={!isAvailable}
                          onChange={() => toggleRowSelect(b.id)}
                          className="w-4 h-4 rounded text-[#0070e0] border-slate-300 focus:ring-[#0070e0] cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                        />
                      </td>

                      <td className="px-4 py-3 text-slate-600 whitespace-nowrap font-medium">
                        {new Date(b.booked_at || b.created_at || Date.now()).toLocaleString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                          hour12: true
                        })}
                      </td>

                      <td className="px-4 py-3 font-mono font-bold text-[#0070e0] whitespace-nowrap">
                        <span
                          onClick={() => handleCopyText(b.booking_id)}
                          className="inline-flex items-center gap-1 cursor-pointer hover:underline group"
                          title="Click to copy Booking ID"
                        >
                          <span>{b.booking_id}</span>
                          {copiedId === b.booking_id ? (
                            <Check size={12} className="text-emerald-600 shrink-0" />
                          ) : (
                            <Copy
                              size={12}
                              className="opacity-0 group-hover:opacity-100 transition-opacity text-[#0070e0] shrink-0"
                            />
                          )}
                        </span>
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-semibold text-slate-900">{b.user_name || 'Guest'}</div>
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap text-slate-600 font-medium">
                        {b.user_phone || '-'}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap text-slate-600 font-medium">
                        {b.user_email || '-'}
                      </td>

                      <td className="px-4 py-3 text-right font-black text-slate-900 whitespace-nowrap">
                        ₹{gross.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>

                      <td className="px-4 py-3 text-right font-bold text-rose-600 whitespace-nowrap">
                        -₹{fee.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>

                      <td className="px-4 py-3 text-right font-black text-emerald-700 whitespace-nowrap">
                        ₹{net.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <div
                          className={`inline-flex items-center gap-1.5 font-black text-[11px] px-3 py-1 rounded-full ${
                            isApproved
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                              : isProcessing
                              ? 'bg-amber-100 text-amber-800 border border-amber-300'
                              : 'bg-slate-100 text-slate-700 border border-slate-200'
                          }`}
                        >
                          {isApproved && <CheckCircle2 size={13} className="text-emerald-600" />}
                          {isProcessing && <Clock size={13} className="text-amber-600" />}
                          {!isApproved && !isProcessing && <Wallet size={13} className="text-slate-500" />}
                          {displayStatus}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        {filteredBookings.length > 0 && (
          <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs font-bold text-slate-600">
            <div>
              Showing {Math.min((currentPage - 1) * itemsPerPage + 1, filteredBookings.length)} to{' '}
              {Math.min(currentPage * itemsPerPage, filteredBookings.length)} of {filteredBookings.length} records
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage === 1}
                className="p-1.5 rounded-lg border border-slate-300 hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                title="Previous Page"
              >
                <ChevronLeft size={16} />
              </button>

              {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                <button
                  key={page}
                  onClick={() => setCurrentPage(page)}
                  className={`w-8 h-8 rounded-lg text-xs font-black transition-colors cursor-pointer ${
                    currentPage === page
                      ? 'bg-[#0070e0] text-white shadow-xs'
                      : 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {page}
                </button>
              ))}

              <button
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage === totalPages}
                className="p-1.5 rounded-lg border border-slate-300 hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                title="Next Page"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Payout Request Modal */}
      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fadeIn"
          onClick={() => setShowModal(false)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-5 border-b border-slate-200 flex justify-between items-center bg-slate-50">
              <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Wallet className="text-[#0070e0]" size={18} />
                Request Payout Approval
              </h2>
              <button
                onClick={() => setShowModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg hover:bg-slate-200/50"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs font-semibold text-slate-700">
              <p className="text-slate-800">
                You are submitting a payout request for{' '}
                <strong>
                  {selectedRowIds.length > 0
                    ? `${selectedRowIds.length} selected booking(s)`
                    : 'all available bookings'}
                </strong>{' '}
                to the Admin for approval.
              </p>

              <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-2.5">
                <div className="flex justify-between border-b border-slate-200 pb-2 text-slate-600 font-bold">
                  <span>Requested Net Amount</span>
                  <span className="font-black text-slate-900 text-sm">
                    ₹
                    {selectedNetPayoutSum.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2
                    })}
                  </span>
                </div>

                <div className="flex justify-between text-slate-600 font-semibold pt-1">
                  <span>Selected Bookings Count</span>
                  <span className="font-bold text-slate-900">
                    {selectedRowIds.length > 0 ? selectedRowIds.length : availableAll.length}
                  </span>
                </div>

                <div className="flex justify-between text-slate-600 font-semibold">
                  <span>Approval Authority</span>
                  <span className="font-bold text-emerald-700">Ticpin Admin Panel</span>
                </div>
              </div>

              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 font-semibold flex items-start gap-2">
                <Clock size={16} className="text-amber-600 shrink-0 mt-0.5" />
                <span>
                  Once submitted, the status will move to <strong>Processing (Pending Approval)</strong> until approved by the admin.
                </span>
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 flex justify-end gap-2 bg-slate-50">
              <button
                onClick={() => setShowModal(false)}
                className="px-4 py-2.5 text-xs font-black text-slate-700 hover:bg-slate-200/60 rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={onSubmitPayoutRequest}
                disabled={triggeringPayout}
                className="px-6 py-2.5 bg-[#0070e0] hover:bg-[#0060c0] text-white rounded-xl text-xs font-black shadow-sm transition-all disabled:opacity-50 cursor-pointer"
              >
                {triggeringPayout ? 'Submitting Request...' : 'Submit Request'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
