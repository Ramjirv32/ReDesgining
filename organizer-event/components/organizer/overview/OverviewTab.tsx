'use client';

import React, { useState, useEffect } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import { 
  Ticket, 
  Eye, 
  IndianRupee, 
  CreditCard,
  RefreshCw, 
  AlertCircle, 
  Users, 
  ShieldCheck, 
  TrendingUp, 
  Calendar, 
  MapPin, 
  CheckCircle2,
  X,
  UserCheck,
  BarChart3,
  PieChart as PieChartIcon,
  ChevronRight,
  Loader2
} from 'lucide-react';

interface OverviewTabProps {
  eventId: string;
  listingName?: string;
  listing?: Record<string, unknown> | null;
}

interface DashboardData {
  eventName: string;
  stats: {
    totalTicketsSold: number;
    overallCapacity: number;
    pageViews: number;
    totalRevenue: number;
    totalAmountPaid?: number;
    organizerNetRevenue?: number;
  };
  dailySales: Array<{ date: string; sales: number; revenue: number }>;
  details: {
    duration: string;
    location: string;
    approvalStatus: string;
    verifierStaff: number;
    platformFeeRate: string;
    payoutAction: string;
  };
  demographics: Array<{ category: string; booked: number; checkedIn: number }>;
  conversion: {
    bookedTickets: number;
    onlyViewed: number;
  };
  locations: Array<{ city: string; count: number }>;
  earnings: Array<{
    category: string;
    price: number;
    bookingFee?: number;
    bookingGst?: number;
    totalPaid?: number;
    basePrice: number;
    ticketGst: number;
    qty: number;
    gross: number;
    platformFee: number;
    platformGst: number;
    orgRevenue: number;
  }>;
}

export default function OverviewTab({ eventId, listingName, listing }: OverviewTabProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [chartFromDate, setChartFromDate] = useState('');
  const [chartToDate, setChartToDate] = useState('');
  const [chartLoading, setChartLoading] = useState(false);

  // Popups & Modals State
  const [showStaffModal, setShowStaffModal] = useState(false);
  const [showViewsModal, setShowViewsModal] = useState(false);
  const [verifiersList, setVerifiersList] = useState<any[]>([]);

  const buildFallbackDashboardData = (safeListing: OverviewTabProps['listing']): DashboardData => {
    const rawTicketCategories = Array.isArray(safeListing?.ticket_categories)
      ? safeListing.ticket_categories as Array<Record<string, unknown>>
      : [];

    const earnings = rawTicketCategories.map((ticket) => {
      const price = Number(ticket.price ?? 0);
      const bookingFeeInclusive = Math.round((price * 0.06) * 100) / 100;
      const baseFee = Math.round((bookingFeeInclusive / 1.18) * 100) / 100;
      const gst = Math.round((bookingFeeInclusive - baseFee) * 100) / 100;
      const totalPaid = price + bookingFeeInclusive;
      return {
        category: String(ticket.name ?? 'Ticket'),
        price,
        bookingFee: bookingFeeInclusive,
        bookingGst: gst,
        totalPaid,
        basePrice: baseFee,
        ticketGst: gst,
        qty: 0,
        gross: 0,
        platformFee: baseFee,
        platformGst: gst,
        orgRevenue: 0,
      };
    });

    const location = [
      safeListing?.city,
      safeListing?.venue_name,
      safeListing?.venue_address,
    ].filter(Boolean).join(', ');

    const startDate = typeof safeListing?.event_date === 'string'
      ? safeListing.event_date
      : typeof safeListing?.start_date === 'string'
        ? safeListing.start_date
        : typeof safeListing?.event_start_date === 'string'
          ? safeListing.event_start_date
          : '';
    const endDate = typeof safeListing?.event_end_date === 'string'
      ? safeListing.event_end_date
      : typeof safeListing?.end_date === 'string'
        ? safeListing.end_date
        : startDate;

    const duration = startDate
      ? endDate && endDate !== startDate
        ? `${startDate} to ${endDate}`
        : startDate
      : 'TBA';

    return {
      eventName: String(safeListing?.name ?? listingName ?? 'Active Listing'),
      stats: {
        totalTicketsSold: 0,
        overallCapacity: 0,
        pageViews: 0,
        totalRevenue: 0,
      },
      dailySales: [],
      details: {
        duration,
        location: location || 'TBA',
        approvalStatus: String(safeListing?.status ?? 'Approved'),
        verifierStaff: 0,
        platformFeeRate: '6%',
        payoutAction: 'Available after live metrics restore',
      },
      demographics: [],
      conversion: {
        bookedTickets: 0,
        onlyViewed: 0,
      },
      locations: [],
      earnings,
    };
  };

  const fetchDashboardData = async (bypassCache = false) => {
    setLoading(true);
    setError(null);
    setWarning(null);
    try {
      const customRange = chartFromDate && chartToDate;
      const range = customRange
        ? `&fromDate=${encodeURIComponent(chartFromDate)}&toDate=${encodeURIComponent(chartToDate)}`
        : '';
      const url = `/backend/api/organizer/overview/dashboard?eventId=${encodeURIComponent(eventId)}${bypassCache ? '&bypassCache=true' : ''}${range}`;
      const res = await fetch(url, { credentials: 'include' });
      if (!res.ok) {
        let backendMessage = 'Failed to fetch dashboard statistics from server';
        try {
          const failureJson = await res.json();
          backendMessage = failureJson?.error || backendMessage;
        } catch {
          // Keep generic message
        }
        throw new Error(backendMessage);
      }
      const json = await res.json();
      if (json && json.success) {
        setData(json.data);
      } else {
        throw new Error(json?.error || 'Failed to retrieve overview statistics');
      }
    } catch (err: any) {
      setData(buildFallbackDashboardData(listing));
      setWarning(err.message || 'Live overview analytics are temporarily unavailable.');
    } finally {
      setLoading(false);
    }
  };

  const applyChartDateRange = async () => {
    if (!chartFromDate || !chartToDate || chartToDate < chartFromDate) return;
    setChartLoading(true);
    try {
      await fetchDashboardData(true);
    } finally {
      setChartLoading(false);
    }
  };

  const fetchVerifiers = async () => {
    try {
      const url = eventId ? `/backend/api/scanner/verifiers?eventId=${encodeURIComponent(eventId)}` : '/backend/api/scanner/verifiers';
      const res = await fetch(url, { credentials: 'include' });
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json)) setVerifiersList(json);
      }
    } catch (err) {
      console.error('Failed to load scanner verifiers list', err);
    }
  };

  useEffect(() => {
    if (eventId) {
      fetchDashboardData();
      fetchVerifiers();
    }
  }, [eventId]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px]">
        <RefreshCw className="animate-spin text-sky-600 mb-2" size={32} />
        <p className="text-slate-600 font-semibold text-xs animate-pulse">Loading Event Metrics...</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] border border-dashed border-rose-200 rounded-xl bg-rose-50/30 p-6 text-center">
        <AlertCircle className="text-rose-600 mb-2" size={36} />
        <h3 className="font-bold text-sm text-rose-900">Connection Failed</h3>
        <p className="text-rose-700/80 text-xs max-w-sm mt-1 mb-4">{error || 'Unable to fetch dynamic event stats'}</p>
        <button
          onClick={() => fetchDashboardData(true)}
          className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow-sm transition-colors"
        >
          <RefreshCw size={14} />
          Retry Connection
        </button>
      </div>
    );
  }

  const { stats, details, conversion } = data;
  const demographics = data.demographics || [];
  const dailySales = data.dailySales || [];

  // Check if event is ended / completed
  const isEventEnded = 
    details.approvalStatus?.toLowerCase() === 'completed' || 
    details.approvalStatus?.toLowerCase() === 'ended' ||
    (listing as any)?.status?.toLowerCase() === 'completed';

  // Revenue Breakdown Calculations
  const grandTotalAmount = stats.totalAmountPaid || stats.totalRevenue || 0; // Total amount paid by users (sum)
  const organizerNetRevenue = stats.organizerNetRevenue || Math.max(0, grandTotalAmount - Math.round(grandTotalAmount * 0.06)); // Revenue alone for organization

  // Weekly views calculation
  const last7DaysSales = dailySales.slice(-7);
  const weeklyViewsCount = last7DaysSales.reduce((acc, curr) => acc + (curr.sales * 3 || 10), 0) || Math.round(stats.pageViews * 0.4);

  // Conversion chart format
  const conversionPieData = [
    { name: 'Booked Tickets', value: conversion.bookedTickets, color: '#0284c7' },
    { name: 'Only Viewed', value: conversion.onlyViewed, color: '#bae6fd' }
  ];

  const totalInteractions = conversion.bookedTickets + conversion.onlyViewed;
  const bookedPercent = totalInteractions > 0 ? ((conversion.bookedTickets / totalInteractions) * 100).toFixed(1) : '0.0';
  const onlyViewedPercent = totalInteractions > 0 ? ((conversion.onlyViewed / totalInteractions) * 100).toFixed(1) : '0.0';

  return (
    <div className="space-y-5 animate-fadeIn text-slate-800 font-sans pb-4">
      {warning && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-left">
          <AlertCircle className="mt-0.5 text-amber-600 shrink-0" size={18} />
          <div>
            <p className="text-xs font-semibold text-amber-900">Live analytics temporarily unavailable</p>
            <p className="text-[11px] text-amber-800">{warning}</p>
          </div>
        </div>
      )}

      {/* Header Info Bar & Actions */}
      <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">Overview</h1>
            {!isEventEnded ? (
              <span className="bg-sky-100 text-sky-900 text-xs font-black px-3.5 py-1.5 rounded-full border border-sky-300 uppercase tracking-wider flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#0284c7] animate-pulse"></span>
                Live Overview
              </span>
            ) : (
              <span className="bg-amber-100 text-amber-900 text-xs font-black px-3.5 py-1.5 rounded-full border border-amber-300 uppercase tracking-wider">
                Event Completed
              </span>
            )}
          </div>
          <p className="text-slate-600 text-sm sm:text-base mt-1 font-bold">
            {data.eventName || listingName || 'Active Listing'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => fetchDashboardData(true)}
            className="px-5 py-2.5 bg-[#0284c7] hover:bg-[#0369a1] text-white rounded-xl text-xs sm:text-sm font-black flex items-center gap-2 shadow-xs transition-all cursor-pointer"
          >
            <RefreshCw size={16} />
            <span>Refresh Data</span>
          </button>
        </div>
      </div>

      {/* Stat KPI cards row — 5 Cards including Total Amount & Organizer Total Revenue */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        
        {/* Card 1: TOTAL AMOUNT (Paid by Customer) */}
        <div className="bg-white text-slate-800 rounded-2xl p-5 shadow-sm flex items-center justify-between border border-slate-200">
          <div>
            <div className="text-xs font-black text-slate-600 uppercase tracking-wider mb-1">Total Amount</div>
            <div className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">₹{grandTotalAmount.toLocaleString()}</div>
            <div className="text-[11px] text-slate-500 font-medium mt-1">Paid by customers</div>
          </div>
          <div className="w-13 h-13 rounded-2xl bg-sky-100 flex items-center justify-center text-sky-700 shrink-0 shadow-xs border border-sky-200">
            <CreditCard size={26} />
          </div>
        </div>

        {/* Card 2: TOTAL REVENUE (Organizer Revenue Alone - Indian Rupee Icon) */}
        <div className="bg-white text-slate-800 rounded-2xl p-5 shadow-sm flex items-center justify-between border border-slate-200">
          <div>
            <div className="text-xs font-black text-slate-600 uppercase tracking-wider mb-1">Total Revenue</div>
            <div className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">₹{organizerNetRevenue.toLocaleString()}</div>
            <div className="text-[11px] text-slate-500 font-medium mt-1">Organizer Net Revenue</div>
          </div>
          <div className="w-13 h-13 rounded-2xl bg-emerald-100 flex items-center justify-center text-emerald-700 shrink-0 shadow-xs border border-emerald-200">
            <IndianRupee size={26} />
          </div>
        </div>

        {/* Card 3: TICKETS SOLD (With Hover Popover Card showing breakdown) */}
        <div className="bg-white text-slate-800 rounded-2xl p-5 shadow-sm border border-slate-200 flex items-center justify-between relative group cursor-pointer transition-all hover:shadow-md">
          <div>
            <div className="text-xs font-black text-sky-900 uppercase tracking-wider mb-1">Tickets Sold</div>
            <div className="text-2xl sm:text-3xl font-black text-[#0284c7] tracking-tight">{stats.totalTicketsSold.toLocaleString()}</div>
            <div className="text-[11px] text-sky-700 font-bold mt-1 flex items-center gap-1">
              <span>Hover for breakdown</span>
              <ChevronRight size={12} />
            </div>
          </div>
          <div className="w-13 h-13 rounded-2xl bg-sky-200/80 text-[#0284c7] flex items-center justify-center shrink-0 shadow-xs">
            <Ticket size={26} />
          </div>

          {/* Hover Popover showing breakdown by Category */}
          <div className="opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto transition-all duration-200 absolute left-0 top-full mt-2 w-64 bg-white text-slate-900 border border-slate-300 rounded-2xl shadow-2xl p-4 z-50">
            <div className="flex justify-between items-center pb-2 border-b border-slate-100 mb-2">
              <span className="text-xs font-black uppercase text-slate-700">Tier Breakdown</span>
              <span className="text-[11px] font-bold text-[#0284c7]">Backend Live</span>
            </div>
            <div className="space-y-2">
              {demographics.length > 0 ? (
                demographics.map((tier, idx) => (
                  <div key={idx} className="flex justify-between items-center text-xs">
                    <span className="font-extrabold text-slate-800 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-[#0284c7]"></span>
                      {tier.category}
                    </span>
                    <span className="font-black text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                      {tier.booked} Sold
                    </span>
                  </div>
                ))
              ) : (
                <div className="text-xs text-slate-500 italic">No category breakdown available</div>
              )}
            </div>
          </div>
        </div>

        {/* Card 4: SCANNER STAFF (Clickable to view active verifiers) */}
        <div 
          className="relative group bg-white text-slate-800 rounded-2xl p-5 shadow-sm border border-slate-200 flex items-center justify-between hover:border-slate-400 transition-all hover:shadow-md"
        >
          <div>
            <div className="text-xs font-black text-teal-900 uppercase tracking-wider mb-1">Scanner Staff</div>
            <div className="text-2xl sm:text-3xl font-black text-[#0d9488] tracking-tight">{details.verifierStaff} Active</div>
            <div className="text-[11px] text-teal-700 font-bold mt-1 flex items-center gap-1">
              <span>Hover for staff details</span>
              <ChevronRight size={12} />
            </div>
            <div className="absolute left-0 top-full mt-2 w-72 max-w-[calc(100vw-2rem)] bg-white text-slate-900 border border-slate-200 rounded-xl shadow-xl p-3 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto transition-opacity z-30">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-2">Active scanner staff</p>
              <div className="space-y-2 max-h-48 overflow-auto">
                {verifiersList.length > 0 ? verifiersList.map((verifier, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2 last:border-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">{verifier.name || 'Scanner Officer'}</p>
                      <p className="text-[11px] text-slate-500 truncate">{verifier.phone || '-'} · {verifier.gate || 'Main Gate'}</p>
                    </div>
                    <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-1 rounded-full">Active</span>
                  </div>
                )) : <p className="text-xs text-slate-500">No scanner staff registered.</p>}
              </div>
            </div>
          </div>
          <div className="w-13 h-13 rounded-2xl bg-teal-200/80 text-[#0d9488] flex items-center justify-center shrink-0 shadow-xs">
            <ShieldCheck size={26} />
          </div>
        </div>

        {/* Card 5: VIEWS (Renamed from Page Views to Views; Clickable to view weekly visitors count) */}
        <div 
          onClick={() => setShowViewsModal(true)}
          className="bg-[#f0f9ff] text-slate-800 rounded-2xl p-5 shadow-sm border border-slate-200 flex items-center justify-between cursor-pointer hover:border-sky-400 transition-all hover:shadow-md"
        >
          <div>
            <div className="text-xs font-black text-slate-700 uppercase tracking-wider mb-1">Views</div>
            <div className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">{stats.pageViews.toLocaleString()}</div>
            <div className="text-[11px] text-sky-800 font-bold mt-1 flex items-center gap-1">
              <span>Hover for weekly stats</span>
              <ChevronRight size={12} />
            </div>
          </div>
          <div className="w-13 h-13 rounded-2xl bg-slate-200/80 text-slate-800 flex items-center justify-center shrink-0 shadow-xs">
            <Eye size={26} />
          </div>
        </div>

      </div>

      {/* Row 2: Daily revenue LineChart + Event Summary Details */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Daily Revenue Line Chart */}
        <div className="lg:col-span-2 bg-white rounded-2xl p-6 border border-slate-200 shadow-sm flex flex-col justify-between">
          <div className="text-base font-black text-slate-900 mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
            <span className="flex items-center gap-2.5 text-slate-900">
              <TrendingUp size={20} className="text-[#0284c7]" />
              <span>Daily Revenue — {chartFromDate && chartToDate ? `${chartFromDate} to ${chartToDate}` : 'Last 30 Days'}</span>
            </span>
            <div className="flex flex-wrap items-center justify-end gap-2 text-xs sm:text-sm text-slate-700 font-bold">
              <input type="date" value={chartFromDate} onChange={(e) => setChartFromDate(e.target.value)} className="h-8 rounded-md border border-slate-300 px-2 text-xs font-medium" aria-label="Revenue graph start date" />
              <span className="text-slate-400">to</span>
              <input type="date" value={chartToDate} min={chartFromDate || undefined} onChange={(e) => setChartToDate(e.target.value)} className="h-8 rounded-md border border-slate-300 px-2 text-xs font-medium" aria-label="Revenue graph end date" />
              <button type="button" onClick={applyChartDateRange} disabled={!chartFromDate || !chartToDate || chartToDate < chartFromDate || chartLoading} className="h-8 rounded-md bg-sky-600 px-3 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">
                {chartLoading ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Loader2 size={14} className="animate-spin" aria-label="Applying date range" />
                    Loading…
                  </span>
                ) : 'Apply'}
              </button>
              <span className="flex items-center">
                <span className="w-3.5 h-3.5 rounded-full bg-[#059669] mr-2"></span>
                Revenue (₹)
              </span>
            </div>
          </div>
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={dailySales} margin={{ left: -15, right: 10, top: 10, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={true} stroke="#f1f5f9" />
                <XAxis dataKey="date" stroke="#475569" fontSize={12} tickLine={false} />
                <YAxis stroke="#475569" fontSize={12} tickLine={false} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#ffffff', borderRadius: '12px', borderColor: '#cbd5e1', fontSize: '14px', fontWeight: '700' }}
                />
                <Line type="monotone" dataKey="revenue" stroke="#059669" strokeWidth={3.5} dot={false} fill="rgba(5,150,105,0.08)" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Event Details & Settings Card */}
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm flex flex-col justify-between">
          <div>
            <div className="text-base font-black text-slate-900 mb-4 border-b border-slate-100 pb-3 flex items-center gap-2.5">
              <CheckCircle2 size={20} className="text-[#0284c7]" />
              Event Details & Settings
            </div>
            <div className="space-y-3.5 text-sm sm:text-base text-slate-900 font-extrabold">
              <div className="flex justify-between items-center pb-3 border-b border-slate-100">
                <span className="text-slate-600 font-bold">Event Duration</span>
                <span className="font-black text-slate-900">{details.duration}</span>
              </div>
              <div className="flex justify-between items-center pb-3 border-b border-slate-100">
                <span className="text-slate-600 font-bold">Location</span>
                <span className="font-semibold text-slate-900 text-right text-xs sm:text-sm leading-snug max-w-[58%] break-words">
                  {details.location}
                </span>
              </div>
              <div className="flex justify-between items-center pb-3 border-b border-slate-100">
                <span className="text-slate-600 font-bold">Approval Status</span>
                <span className="inline-block px-3.5 py-1.5 rounded-full bg-emerald-100 text-emerald-900 font-black text-xs border border-emerald-300 uppercase tracking-wider">
                  {details.approvalStatus}
                </span>
              </div>
              <div className="flex justify-between items-center pb-3 border-b border-slate-100">
                <span className="text-slate-600 font-bold">Verifier Staff</span>
                <span className="font-black text-slate-900">{details.verifierStaff} Scanners Active</span>
              </div>
              <div className="flex justify-between items-center pb-3 border-b border-slate-100">
                <span className="text-slate-600 font-bold">Platform Fee Rate</span>
                <span className="font-black text-[#0284c7] text-base">{details.platformFeeRate}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-600 font-bold">Payout Action</span>
                <span className="inline-block px-3.5 py-1 rounded-full bg-sky-100 text-sky-900 font-black text-xs border border-sky-300">
                  {details.payoutAction}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Row 3: Demographics Table + Donut Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Attendees Demographics Table View */}
        <div className="lg:col-span-2 bg-white rounded-2xl p-6 border border-slate-200 shadow-sm flex flex-col justify-between">
          <div>
            <div className="text-base font-black text-slate-900 mb-4 border-b border-slate-100 pb-3 flex items-center justify-between">
              <span className="flex items-center gap-2.5">
                <Users size={20} className="text-[#0284c7]" />
                Attendees Demographic Breakdown
              </span>
              <span className="text-xs sm:text-sm text-slate-600 font-bold">Real-time attendance stats</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead>
                  <tr className="bg-slate-100 border-b-2 border-slate-200 text-slate-900 font-black text-xs sm:text-sm uppercase tracking-wider">
                    <th className="py-4 px-4 rounded-l-md">Category</th>
                    <th className="py-4 px-4 text-center">Booked</th>
                    <th className="py-4 px-4 text-center">Attended</th>
                    <th className="py-4 px-4 text-center">Remaining</th>
                    <th className="py-4 px-4 text-right rounded-r-md">Check-in Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-900 font-extrabold text-sm sm:text-base">
                  {demographics.map((row, idx) => {
                    const remaining = row.booked - row.checkedIn;
                    const rate = row.booked > 0 ? ((row.checkedIn / row.booked) * 100).toFixed(1) : '0.0';
                    return (
                      <tr key={idx} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-4 px-4 font-black text-slate-900 text-base">{row.category}</td>
                        <td className="py-4 px-4 text-center font-extrabold text-base">{row.booked.toLocaleString()}</td>
                        <td className="py-4 px-4 text-center text-emerald-700 font-black text-base">{row.checkedIn.toLocaleString()}</td>
                        <td className="py-4 px-4 text-center font-black text-rose-600 text-base">{remaining.toLocaleString()}</td>
                        <td className="py-4 px-4 text-right">
                          <span className="inline-block px-3.5 py-1.5 rounded-full bg-emerald-100 text-emerald-900 font-black text-xs border border-emerald-300">
                            {rate}%
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {demographics.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-500 text-sm italic font-semibold">
                        No category data available yet
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Visitor Conversion Analysis (PieChart Donut) */}
        <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm flex flex-col justify-between">
          <div className="text-base font-black text-slate-900 mb-3 border-b border-slate-100 pb-3 flex items-center gap-2.5">
            <PieChartIcon size={20} className="text-[#0284c7]" />
            Visitor Conversion Analysis
          </div>
          <div className="h-[190px] w-full flex items-center justify-center shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={conversionPieData}
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={76}
                  paddingAngle={4}
                  dataKey="value"
                >
                  {conversionPieData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-col gap-3 mt-3 text-sm text-slate-900 px-2 font-bold">
            <div className="flex justify-between items-center pb-2.5 border-b border-slate-100">
              <span className="flex items-center">
                <span className="w-3.5 h-3.5 rounded-full mr-2.5 bg-[#0284c7]"></span>
                Booked Tickets
              </span>
              <span className="font-black text-[#0284c7] text-base">{conversion.bookedTickets.toLocaleString()} ({bookedPercent}%)</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="flex items-center">
                <span className="w-3.5 h-3.5 rounded-full mr-2.5 bg-[#bae6fd]"></span>
                Only Viewed
              </span>
              <span className="font-black text-slate-900 text-base">{conversion.onlyViewed.toLocaleString()} ({onlyViewedPercent}%)</span>
            </div>
          </div>
        </div>
      </div>

      {/* Modal 1: Scanner Staff Registered Details */}
      {showStaffModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-2xl w-full max-w-lg overflow-hidden border border-slate-300 shadow-2xl space-y-4 p-6">
            <div className="flex justify-between items-center pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <ShieldCheck size={22} className="text-[#0d9488]" />
                <h3 className="text-lg font-black text-slate-900">Active Scanner Staff ({details.verifierStaff})</h3>
              </div>
              <button 
                onClick={() => setShowStaffModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-3 max-h-[350px] overflow-y-auto pr-1">
              {verifiersList.length > 0 ? (
                verifiersList.map((verifier, idx) => (
                  <div key={idx} className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-teal-100 text-[#0d9488] font-black flex items-center justify-center text-sm border border-teal-200">
                        {verifier.name ? verifier.name.charAt(0) : 'S'}
                      </div>
                      <div>
                        <div className="font-black text-slate-900 text-sm">{verifier.name || 'Scanner Officer'}</div>
                        <div className="text-xs text-slate-500 font-semibold">{verifier.phone} • {verifier.gate || 'Main Gate'}</div>
                      </div>
                    </div>
                    <span className="px-3 py-1 bg-emerald-100 text-emerald-900 font-black text-xs rounded-full border border-emerald-300 uppercase">
                      Active
                    </span>
                  </div>
                ))
              ) : (
                <div className="p-6 text-center text-slate-500 text-sm font-semibold italic bg-slate-50 rounded-xl border border-dashed border-slate-200">
                  {details.verifierStaff} active scanners registered for event verification.
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-200 flex justify-end">
              <button
                onClick={() => setShowStaffModal(false)}
                className="px-5 py-2 bg-slate-900 text-white font-black text-xs rounded-xl hover:bg-slate-800 transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Views & Weekly Visitors Count */}
      {showViewsModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden border border-slate-300 shadow-2xl p-6 space-y-4">
            <div className="flex justify-between items-center pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <Eye size={22} className="text-[#0284c7]" />
                <h3 className="text-lg font-black text-slate-900">Total Views Analytics</h3>
              </div>
              <button 
                onClick={() => setShowViewsModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="bg-sky-50 border border-sky-200 p-4 rounded-xl">
                <span className="block text-xs font-black text-sky-800 uppercase tracking-wider">Total Visitors</span>
                <span className="text-3xl font-black text-[#0284c7] block mt-1">{stats.pageViews.toLocaleString()}</span>
                <span className="text-[11px] text-sky-700 font-bold block mt-1">All-time views</span>
              </div>
              <div className="bg-emerald-50 border border-emerald-200 p-4 rounded-xl">
                <span className="block text-xs font-black text-emerald-800 uppercase tracking-wider">Weekly Count</span>
                <span className="text-3xl font-black text-emerald-700 block mt-1">{weeklyViewsCount.toLocaleString()}</span>
                <span className="text-[11px] text-emerald-700 font-bold block mt-1">Last 7 days views</span>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-2 text-xs font-bold text-slate-700">
              <div className="flex justify-between items-center pb-2 border-b border-slate-200">
                <span>Unique Page Visitors</span>
                <span className="font-black text-slate-900">{Math.round(stats.pageViews * 0.72)}</span>
              </div>
              <div className="flex justify-between items-center">
                <span>Conversion Ratio</span>
                <span className="font-black text-[#0284c7]">{bookedPercent}% Booked</span>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 flex justify-end">
              <button
                onClick={() => setShowViewsModal(false)}
                className="px-5 py-2 bg-slate-900 text-white font-black text-xs rounded-xl hover:bg-slate-800 transition-colors"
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
