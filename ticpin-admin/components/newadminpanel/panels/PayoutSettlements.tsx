'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  IndianRupee, ChevronRight, ChevronLeft,
  Search, ArrowRight, Building2, MapPin, Inbox, RefreshCw,
  Gamepad2, Music, Utensils, CheckCircle
} from 'lucide-react';
import { newAdminApi } from '@/lib/api/admin';

type Step = 'categories' | 'organizers' | 'items' | 'detail';
type Vertical = 'play' | 'event' | 'dining';

interface Organizer {
  id: string;
  name: string;
  email: string;
}

interface Item {
  id: string;
  name: string;
}

interface PayoutSummary {
  organizer_id: string;
  organizer_name: string;
  organizer_email: string;
  status: string;
  totalAmount: number;
  netPayout: number;
  booking_count: number;
  requested_at: string;
}

export default function PayoutSettlementsPanel() {
  const [step, setStep] = useState<Step>('categories');
  const [selectedCategory, setSelectedCategory] = useState<Vertical>('play');
  
  // Selection state
  const [selectedOrg, setSelectedOrg] = useState<Organizer | null>(null);
  const [selectedItem, setSelectedItem] = useState<Item | null>(null);
  const [selectedBookings, setSelectedBookings] = useState<string[]>([]);
  
  // Data lists
  const [organizers, setOrganizers] = useState<Organizer[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [orgBookings, setOrgBookings] = useState<any[]>([]);
  const [payoutSummary, setPayoutSummary] = useState<PayoutSummary | null>(null);

  // Loading / processing indicators
  const [loading, setLoading] = useState(false);
  const [processing, setProcessing] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [bookingSearch, setBookingSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const getID = (id: any): string => {
    if (!id) return '';
    if (typeof id === 'string') return id;
    if (id?.$oid) return id.$oid;
    return String(id);
  };

  // Helper to update the browser URL params without triggers full Next.js page remounts
  const updateUrlParams = (newParams: Record<string, string | null>) => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    Object.entries(newParams).forEach(([key, val]) => {
      if (val === null) {
        url.searchParams.delete(key);
      } else {
        url.searchParams.set(key, val);
      }
    });
    window.history.pushState(null, '', url.pathname + url.search);
  };

  // 1. Fetch Organizers by selected Category/Vertical
  const fetchOrganizers = useCallback(async (category = selectedCategory) => {
    setLoading(true);
    try {
      const data = await newAdminApi.payoutGetOrganizers(category);
      setOrganizers(data?.organizers || []);
    } catch (err) {
      console.error(err);
      setOrganizers([]);
    } finally {
      setLoading(false);
    }
  }, [selectedCategory]);

  // 2. Fetch Items (Venues / Events) by Organizer & Category
  const fetchItems = async (org: Organizer, category = selectedCategory) => {
    setLoading(true);
    setSelectedOrg(org);
    try {
      const data = await newAdminApi.payoutGetItems(getID(org.id), category);
      setItems(data?.items || []);
      setStep('items');
      updateUrlParams({
        step: 'items',
        vertical: category,
        organizer_id: getID(org.id),
        item_id: null
      });
    } catch (err) {
      console.error(err);
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  // 3. Fetch Detailed Bookings breakdown
  const fetchBookings = useCallback(async (item: Item | null, org = selectedOrg, category = selectedCategory) => {
    if (!org) return;
    setLoading(true);
    setSelectedItem(item);
    try {
      const data = await newAdminApi.payoutGetBreakdown({
        organizer_id: getID(org.id),
        category,
        item_id: item ? item.id : undefined,
        date_filter: dateFilter,
        start_date: dateFilter === 'custom' && startDate ? startDate : undefined,
        end_date: dateFilter === 'custom' && endDate ? endDate : undefined,
      });
      const bookingsList = data?.bookings || [];
      setOrgBookings(bookingsList);

      // Summarize amounts
      const grossTotal = bookingsList.reduce((sum: number, b: any) => sum + (b.grand_total || 0), 0);
      const netTotal = bookingsList.reduce((sum: number, b: any) => sum + (b.net_payout || 0), 0);
      
      if (org) {
        setPayoutSummary({
          organizer_id: getID(org.id),
          organizer_name: org.name || 'Unnamed Organizer',
          organizer_email: org.email || '',
          status: bookingsList.length > 0 ? (bookingsList[0]?.payout_status || 'pending_approval') : 'none',
          totalAmount: grossTotal,
          netPayout: netTotal,
          booking_count: bookingsList.length,
          requested_at: ''
        });
      }

      // Pre-select all bookings that are still pending payout
      const pendingIds = bookingsList
        .filter((b: any) => b && (b.payout_status === 'pending_approval' || !b.payout_status || b.payout_status === 'none'))
        .map((b: any) => b?.id)
        .filter(Boolean);
      setSelectedBookings(pendingIds);

      setStep('detail');
      updateUrlParams({
        step: 'detail',
        vertical: category,
        organizer_id: getID(org.id),
        item_id: item ? item.id : 'all'
      });
    } catch (err) {
      console.error(err);
      alert('Error fetching detailed payouts breakdown');
    } finally {
      setLoading(false);
    }
  }, [selectedOrg, selectedCategory, dateFilter, startDate, endDate]);

  // Initializing state from URL search parameters on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const initFromUrl = async () => {
      const params = new URLSearchParams(window.location.search);
      const qStep = params.get('step') as Step | null;
      const qVertical = params.get('vertical') as Vertical | null;
      const qOrgId = params.get('organizer_id');
      const qItemId = params.get('item_id');

      if (!qStep) {
        // Update default URL parameters if none exist
        updateUrlParams({ step: 'categories', vertical: 'play' });
        return;
      }

      setStep(qStep);
      if (qVertical) setSelectedCategory(qVertical);

      if (qStep === 'organizers' || qStep === 'items' || qStep === 'detail') {
        setLoading(true);
        try {
          const orgData = await newAdminApi.payoutGetOrganizers(qVertical || 'play');
          const list = orgData?.organizers || [];
          setOrganizers(list);

          if (qOrgId) {
            const matchedOrg = list.find((o: any) => getID(o.id) === qOrgId);
            if (matchedOrg) {
              setSelectedOrg(matchedOrg);

              const itemsData = await newAdminApi.payoutGetItems(qOrgId, qVertical || 'play');
              const itemsList = itemsData?.items || [];
              setItems(itemsList);

              if (qItemId) {
                const matchedItem = itemsList.find((i: any) => i.id === qItemId);
                const selectedItemObj = matchedItem || null;
                setSelectedItem(selectedItemObj);

                if (qStep === 'detail') {
                  const bData = await newAdminApi.payoutGetBreakdown({
                    organizer_id: qOrgId,
                    category: qVertical || 'play',
                    item_id: matchedItem ? matchedItem.id : undefined,
                    date_filter: dateFilter,
                  });
                  const bookingsList = bData?.bookings || [];
                  setOrgBookings(bookingsList);

                  const grossTotal = bookingsList.reduce((sum: number, b: any) => sum + (b.grand_total || 0), 0);
                  const netTotal = bookingsList.reduce((sum: number, b: any) => sum + (b.net_payout || 0), 0);
                  
                  setPayoutSummary({
                    organizer_id: qOrgId,
                    organizer_name: matchedOrg.name || 'Unnamed Organizer',
                    organizer_email: matchedOrg.email || '',
                    status: bookingsList.length > 0 ? (bookingsList[0]?.payout_status || 'pending_approval') : 'none',
                    totalAmount: grossTotal,
                    netPayout: netTotal,
                    booking_count: bookingsList.length,
                    requested_at: ''
                  });

                  const pendingIds = bookingsList
                    .filter((b: any) => b && (b.payout_status === 'pending_approval' || !b.payout_status || b.payout_status === 'none'))
                    .map((b: any) => b?.id)
                    .filter(Boolean);
                  setSelectedBookings(pendingIds);
                }
              }
            }
          }
        } catch (err) {
          console.error('Failed to initialize from query params', err);
        } finally {
          setLoading(false);
        }
      }
    };

    void initFromUrl();
  }, []);

  // Update triggers for filters when in detail view
  useEffect(() => {
    if (step === 'detail' && selectedOrg) {
      fetchBookings(selectedItem, selectedOrg, selectedCategory);
    }
  }, [dateFilter, startDate, endDate, step]);

  // Submit process payout (approve / reject)
  const handleProcessPayout = async (action: 'approve' | 'reject', reason = '', utr = '') => {
    if (!selectedOrg) return;
    setProcessing(true);
    try {
      await newAdminApi.payoutProcess({
        organizer_id: getID(selectedOrg.id),
        item_id: selectedItem?.id || undefined,
        category: selectedCategory,
        selected_booking_ids: selectedBookings,
        action,
        reason: reason || undefined,
        utr_number: utr || undefined,
      });

      alert(`Payout transaction successfully ${action}ed!`);
      // Return to organizers step
      setStep('organizers');
      setSelectedOrg(null);
      setSelectedItem(null);
      updateUrlParams({
        step: 'organizers',
        organizer_id: null,
        item_id: null
      });
    } catch (err: any) {
      alert(err.message || 'Error processing payout action');
    } finally {
      setProcessing(false);
    }
  };

  const handleSelectCategory = (cat: Vertical) => {
    setSelectedCategory(cat);
    setStep('organizers');
    setOrganizers([]);
    setSearchQuery('');
    updateUrlParams({
      step: 'organizers',
      vertical: cat,
      organizer_id: null,
      item_id: null
    });
    fetchOrganizers(cat);
  };

  const handleSelectOrganizer = (org: Organizer) => {
    fetchItems(org, selectedCategory);
  };

  const handleSelectItem = (item: Item | null) => {
    fetchBookings(item, selectedOrg, selectedCategory);
  };

  const handleBackToCategories = () => {
    setStep('categories');
    setSelectedOrg(null);
    setSelectedItem(null);
    updateUrlParams({
      step: 'categories',
      vertical: null,
      organizer_id: null,
      item_id: null
    });
  };

  const handleBackToOrganizers = () => {
    setStep('organizers');
    setSelectedOrg(null);
    setSelectedItem(null);
    updateUrlParams({
      step: 'organizers',
      organizer_id: null,
      item_id: null
    });
  };

  const handleBackToItems = () => {
    setStep('items');
    setSelectedItem(null);
    updateUrlParams({
      step: 'items',
      item_id: null
    });
  };

  const safeOrganizers = Array.isArray(organizers) ? organizers : [];
  const filteredOrganizers = safeOrganizers.filter(o => 
    (o?.name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
    (o?.email || '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  const safeOrgBookings = Array.isArray(orgBookings) ? orgBookings : [];
  
  // Universal metrics across ALL bookings for the current listing
  const universalTicketSales = safeOrgBookings.reduce((sum, b) => {
    const grandTotal = b?.grand_total || b?.grandTotal || 0;
    const totalFee = b?.booking_fee || b?.bookingFee || Math.max(0, grandTotal - (b?.net_payout || 0));
    return sum + Math.max(0, grandTotal - totalFee);
  }, 0);

  const universalApprovedPayouts = safeOrgBookings
    .filter(b => b?.payout_status === 'approved')
    .reduce((sum, b) => sum + (b?.net_payout || 0), 0);

  const universalRemainingPayouts = safeOrgBookings
    .filter(b => b?.payout_status !== 'approved' && b?.payout_status !== 'rejected')
    .reduce((sum, b) => sum + (b?.net_payout || 0), 0);

  const universalTicpinFee = safeOrgBookings.reduce((sum, b) => {
    const grandTotal = b?.grand_total || b?.grandTotal || 0;
    return sum + Math.max(0, grandTotal - (b?.net_payout || 0));
  }, 0);

  const selectedGrandTotal = safeOrgBookings
    .filter(b => b?.id && selectedBookings.includes(b.id))
    .reduce((sum, b) => sum + (b?.grand_total || b?.grandTotal || 0), 0);

  const selectedNetTotal = safeOrgBookings
    .filter(b => b?.id && selectedBookings.includes(b.id))
    .reduce((sum, b) => sum + (b?.net_payout || 0), 0);

  const selectedTicpinFee = Math.max(0, selectedGrandTotal - selectedNetTotal);

  const toggleBookingSelection = (id: string) => {
    setSelectedBookings(prev => 
      prev.includes(id) ? prev.filter(bId => bId !== id) : [...prev, id]
    );
  };

  // Client-side table searches and status filters
  const filteredBookings = useMemo(() => {
    let list = safeOrgBookings;

    if (bookingSearch.trim()) {
      const q = bookingSearch.toLowerCase();
      list = list.filter(b => 
        String(b?.booking_id || b?.id || '').toLowerCase().includes(q) ||
        String(b?.user_name || '').toLowerCase().includes(q) ||
        String(b?.user_email || '').toLowerCase().includes(q) ||
        String(b?.user_phone || '').toLowerCase().includes(q)
      );
    }

    if (statusFilter !== 'all') {
      list = list.filter(b => {
        const s = (b?.payout_status || 'pending_approval').toLowerCase();
        if (statusFilter === 'pending') return s === 'pending_approval';
        return s === statusFilter;
      });
    }

    return list;
  }, [safeOrgBookings, bookingSearch, statusFilter]);

  return (
    <div className="flex h-full gap-5 bg-[#eef3f6] p-6 font-sans text-[#2a3e4b] w-full min-h-[760px] animate-fade-in flex-col">
      {/* Premium Header Panel */}
      <div className="rounded-t-sm border-b border-[#b8c7d0] bg-[#264755] px-6 py-4 text-white shadow-sm flex items-center justify-between shrink-0">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight flex items-center gap-2">
            <IndianRupee className="h-5.5 w-5.5 text-sky-200" />
            Payout Settlements
          </h1>
          <p className="text-slate-350 text-xs mt-1">Verify gross bookings, calculate platform fees, and disburse merchant payouts securely.</p>
        </div>

        {/* Step Breadcrumbs */}
        <div className="hidden sm:flex items-center gap-2 text-xs font-semibold text-slate-300 bg-[#1b313b] border border-[#375a6a] px-4 py-2 rounded-sm shadow-sm">
          <span 
            className={`cursor-pointer hover:text-white transition-all ${step === 'categories' ? 'text-white font-semibold' : ''}`}
            onClick={handleBackToCategories}
          >
            Vertical
          </span>
          <ChevronRight className="w-3 h-3 text-slate-400" />
          <span 
            className={`cursor-pointer hover:text-white transition-all ${step === 'organizers' ? 'text-white font-semibold' : ''}`}
            onClick={() => { if (step !== 'categories') handleBackToOrganizers(); }}
          >
            Organizer
          </span>
          <ChevronRight className="w-3 h-3 text-slate-400" />
          <span 
            className={`cursor-pointer hover:text-white transition-all ${step === 'items' ? 'text-white font-semibold' : ''}`}
            onClick={() => { if (step === 'detail') handleBackToItems(); }}
          >
            Venue/Activity
          </span>
          <ChevronRight className="w-3 h-3 text-slate-400" />
          <span className={`${step === 'detail' ? 'text-white font-semibold' : ''}`}>Breakdown</span>
        </div>
      </div>

      <div className="border-x border-b border-[#d5dee5] bg-[#eef3f6] p-6 space-y-6 flex-1 flex flex-col shrink-0">
        {/* Step 1: Category Selection */}
        {step === 'categories' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              { id: 'play', title: 'Play Verticals', desc: 'Turfs, sports complexes & court hire payouts', icon: Gamepad2, color: 'bg-emerald-50 text-[#0bb35f] border-emerald-100' },
              { id: 'event', title: 'Event Verticals', desc: 'Concerts, festivals, live standup show payouts', icon: Music, color: 'bg-indigo-50 text-indigo-750 border-indigo-100' },
              { id: 'dining', title: 'Dining Verticals', desc: 'Buffet tickets, club passes, dining tables payouts', icon: Utensils, color: 'bg-amber-50 text-amber-600 border-amber-100' }
            ].map(cat => {
              const Icon = cat.icon;
              return (
                <div 
                  key={cat.id}
                  onClick={() => handleSelectCategory(cat.id as Vertical)}
                  className="bg-white border border-[#d5dee5] p-6 rounded-sm shadow-sm hover:shadow-md hover:border-zinc-400 cursor-pointer transition-all flex flex-col justify-between h-48 group"
                >
                  <div className={`w-12 h-12 rounded-sm flex items-center justify-center border ${cat.color}`}>
                    <Icon className="w-6 h-6" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-[#264755] text-base group-hover:text-zinc-950 transition-colors flex items-center gap-1.5 mt-4">
                      {cat.title} <ArrowRight className="w-4 h-4 text-zinc-450 group-hover:text-zinc-950 transition-transform group-hover:translate-x-1" />
                    </h3>
                    <p className="text-[#6e8591] text-xs mt-1.5 leading-relaxed">{cat.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Step 2: Organizers Directory */}
        {step === 'organizers' && (
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <button 
                onClick={handleBackToCategories}
                className="p-1.5 border border-[#d5dee5] bg-white rounded-sm text-[#4e616c] hover:bg-slate-50 transition-colors outline-none"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-sm font-semibold text-[#455d69]">Active Vertical: {selectedCategory.toUpperCase()}</span>
            </div>

            <div className="bg-white border border-[#d5dee5] p-4 rounded-sm shadow-sm flex flex-col sm:flex-row gap-4 items-center justify-between">
              <div className="relative flex-1 w-full max-w-md">
                <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input 
                  type="text"
                  placeholder="Search merchant name or email..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="h-12 w-full rounded-sm border border-[#d4dbe0] bg-white pl-10 pr-4 text-sm text-[#1f3644] placeholder:text-slate-400 outline-none transition focus:border-[#2b5263]"
                />
              </div>
              <div className="text-sm text-[#455d69]">
                {filteredOrganizers.length} organizer accounts matching
              </div>
            </div>

            <div className="grid gap-4">
              {loading ? (
                <div className="p-24 text-center bg-white border border-[#d5dee5] rounded-sm text-slate-450 flex flex-col items-center justify-center gap-3">
                  <RefreshCw className="animate-spin w-6 h-6 text-[#264755]" />
                  <span className="text-sm text-[#657c88]">Loading merchant ledger files...</span>
                </div>
              ) : filteredOrganizers.length === 0 ? (
                <div className="py-24 text-center bg-white border border-[#d5dee5] rounded-sm flex flex-col items-center justify-center p-6 space-y-2">
                  <Inbox className="w-8 h-8 text-slate-300" />
                  <h4 className="font-semibold text-[#264755] text-sm">No Organizers Found</h4>
                  <p className="text-sm text-[#6e8591]">There are no onboarding profiles with unsettled activities in this vertical.</p>
                </div>
              ) : (
                filteredOrganizers.map(org => (
                  <div 
                    key={org.id}
                    onClick={() => handleSelectOrganizer(org)}
                    className="bg-white border border-[#d5dee5] rounded-sm p-5 hover:shadow-sm hover:border-[#264755] cursor-pointer flex justify-between items-center transition-all group"
                  >
                    <div className="flex items-center gap-4">
                      <div className="w-10 h-10 rounded-sm bg-[#eef3f6] flex items-center justify-center border border-[#d5dee5] text-[#264755]">
                        <Building2 className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="font-semibold text-[#23404d] group-hover:text-zinc-950 transition-colors text-sm">{org.name || org.email}</h4>
                        <p className="text-[#6e8591] text-xs mt-1">{org.email}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#6e8591] group-hover:text-[#264755] transition-colors">
                      Analyze ledgers <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Step 3: Venue/Event Select */}
        {step === 'items' && selectedOrg && (
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <button 
                onClick={handleBackToOrganizers}
                className="p-1.5 border border-[#d5dee5] bg-white rounded-sm text-[#4e616c] hover:bg-slate-50 transition-colors outline-none"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-sm font-semibold text-[#455d69]">Merchant: {selectedOrg.name || selectedOrg.email}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
              {/* Box for All Activities */}
              <div 
                onClick={() => handleSelectItem(null)}
                className="bg-[#264755] text-white border border-[#1b313b] p-6 rounded-sm shadow-sm hover:bg-[#1f3844] cursor-pointer transition-all flex flex-col justify-between h-40"
              >
                <div className="w-9 h-9 rounded-sm bg-white/10 flex items-center justify-center text-sky-200">
                  <IndianRupee className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-semibold text-sm text-sky-200">All Activities</h3>
                  <p className="text-slate-350 text-xs mt-1 leading-relaxed">Aggregate payout ledger balances for all venues</p>
                </div>
              </div>

              {/* Boxes for specific items */}
              {items.map(item => (
                <div 
                  key={item.id}
                  onClick={() => handleSelectItem(item)}
                  className="bg-white border border-[#d5dee5] p-6 rounded-sm shadow-sm hover:shadow-md hover:border-[#264755] cursor-pointer transition-all flex flex-col justify-between h-40 group"
                >
                  <div className="w-9 h-9 rounded-sm bg-[#eef3f6] border border-[#d5dee5] flex items-center justify-center text-[#264755]">
                    <MapPin className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-[#23404d] text-sm group-hover:text-zinc-950 transition-colors truncate">{item.name}</h3>
                    <p className="text-[#6e8591] text-xs mt-1">Vertical sub-entity ledger</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Step 4: Breakdown Ledger (Data Table) */}
        {step === 'detail' && selectedOrg && payoutSummary && (
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <button 
                onClick={handleBackToItems}
                className="p-1.5 border border-[#d5dee5] bg-white rounded-sm text-[#4e616c] hover:bg-slate-50 transition-colors outline-none"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="text-sm font-semibold text-[#455d69]">
                Review: {selectedItem?.name || 'All Venues'} / {selectedOrg?.name || selectedOrg?.email || ''}
              </span>
            </div>

            {/* Ledger summary statistics banner */}
            <div className="bg-white border border-[#d5dee5] p-6 rounded-sm shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-center">
              <div className="space-y-1">
                <span className="text-xs font-semibold text-[#7b8f9c]">Total Organizer Revenue</span>
                <p className="text-xl font-bold text-[#264755]">₹{universalTicketSales.toLocaleString('en-IN')}</p>
                <p className="text-[10px] text-[#7b8f9c]">Ticket price sum</p>
              </div>
              <div className="space-y-1">
                <span className="text-xs font-semibold text-[#7b8f9c]">Total Approved Payouts</span>
                <p className="text-xl font-bold text-emerald-600">₹{universalApprovedPayouts.toLocaleString('en-IN')}</p>
                <p className="text-[10px] text-[#7b8f9c]">Disbursed amount</p>
              </div>
              <div className="space-y-1">
                <span className="text-xs font-semibold text-[#7b8f9c]">Remaining Payouts</span>
                <p className="text-xl font-bold text-amber-600">₹{universalRemainingPayouts.toLocaleString('en-IN')}</p>
                <p className="text-[10px] text-[#7b8f9c]">Pending disbursement</p>
              </div>
              <div className="space-y-1">
                <span className="text-xs font-semibold text-[#7b8f9c]">Ticpin Fee & GST</span>
                <p className="text-xl font-bold text-sky-600">₹{universalTicpinFee.toLocaleString('en-IN')}</p>
                <p className="text-[10px] text-[#7b8f9c]">Platform commission</p>
              </div>
              <div className="space-y-1">
                <span className="text-xs font-semibold text-[#7b8f9c]">Selected Bookings</span>
                <p className="text-xl font-bold text-[#264755]">{selectedBookings.length} / {safeOrgBookings.length}</p>
                <p className="text-[10px] text-[#7b8f9c]">Checked items</p>
              </div>
            </div>

            {/* Action Bar for Payout Processing */}
            <div className="bg-white border border-[#d5dee5] p-4 rounded-sm shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-[#213844]">
                  {selectedBookings.length} booking(s) selected
                </span>
                <span className="text-xs text-[#6e8591]">
                  (Net Payout Selected: <span className="font-bold text-emerald-600">₹{selectedNetTotal.toLocaleString('en-IN')}</span>)
                </span>
              </div>
              <div className="flex items-center gap-3 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => handleProcessPayout('reject')}
                  disabled={processing || selectedBookings.length === 0}
                  className="flex-1 sm:flex-initial px-4 py-2 bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white rounded-sm text-xs font-bold transition-all cursor-pointer shadow-sm"
                >
                  Reject Selected Payouts
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const utr = prompt('Enter Bank UTR / Transaction Reference Number (leave blank for auto-generated UTR):');
                    if (utr === null) return;
                    handleProcessPayout('approve', '', utr.trim());
                  }}
                  disabled={processing || selectedBookings.length === 0}
                  className="flex-1 sm:flex-initial px-5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white rounded-sm text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <CheckCircle className="w-4 h-4" />
                  Approve Selected Payouts ({selectedBookings.length})
                </button>
              </div>
            </div>

            {/* Extended search & filters block */}
            <div className="bg-white border border-[#d5dee5] p-5 rounded-sm shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-5">
              <div className="flex flex-wrap items-center gap-4 flex-1">
                <div className="relative w-full max-w-xs">
                  <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input 
                    type="text"
                    placeholder="Search Booking ID, name, phone..."
                    value={bookingSearch}
                    onChange={e => setBookingSearch(e.target.value)}
                    className="h-12 w-full rounded-sm border border-[#d4dbe0] bg-white pl-10 pr-4 text-sm text-[#1f3644] placeholder:text-slate-400 outline-none transition focus:border-[#2b5263]"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-[#455d69]">Status</span>
                  <select 
                    value={statusFilter}
                    onChange={e => setStatusFilter(e.target.value)}
                    className="h-12 rounded-sm border border-[#d4dbe0] bg-white px-4 text-sm text-[#1f3644] outline-none transition focus:border-[#2b5263]"
                  >
                    <option value="all">All Payout Statuses</option>
                    <option value="pending">Pending</option>
                    <option value="approved">Approved</option>
                    <option value="rejected">Rejected</option>
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-[#455d69]">Date Span</span>
                  <select 
                    value={dateFilter}
                    onChange={e => setDateFilter(e.target.value)}
                    className="h-12 rounded-sm border border-[#d4dbe0] bg-white px-4 text-sm text-[#1f3644] outline-none transition focus:border-[#2b5263]"
                  >
                    <option value="all">All Dates</option>
                    <option value="today">Today</option>
                    <option value="week">Past Week</option>
                    <option value="month">Past Month</option>
                    <option value="custom">Custom Range</option>
                  </select>
                </div>
              </div>

              {dateFilter === 'custom' && (
                <div className="flex items-center gap-2 animate-fade-in shrink-0">
                  <input 
                    type="date" 
                    value={startDate}
                    onChange={e => setStartDate(e.target.value)}
                    className="h-12 rounded-sm border border-[#d4dbe0] px-4 text-sm text-[#1f3644] outline-none transition focus:border-[#2b5263]"
                  />
                  <span className="text-[#657c88] text-sm">to</span>
                  <input 
                    type="date" 
                    value={endDate}
                    onChange={e => setEndDate(e.target.value)}
                    className="h-12 rounded-sm border border-[#d4dbe0] px-4 text-sm text-[#1f3644] outline-none transition focus:border-[#2b5263]"
                  />
                </div>
              )}
            </div>

            {/* High-density "God Mode" ledger table view */}
            <div className="bg-white border border-[#d5dee5] rounded-sm overflow-hidden shadow-sm flex flex-col overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse min-w-[1200px]">
                <thead>
                  <tr className="bg-[#fbfcfd] text-[#213844] border-b border-[#e2e8ec]">
                    <th className="px-3 py-4 w-12 text-center">
                      <input 
                        type="checkbox"
                        checked={
                          (() => {
                            const pending = (filteredBookings || []).filter(b => b && (b.payout_status === 'pending_approval' || !b.payout_status || b.payout_status === 'none'));
                            return pending.length > 0 && pending.every(b => b && b.id && selectedBookings.includes(b.id));
                          })()
                        }
                        onChange={() => {
                          const pending = (filteredBookings || []).filter(b => b && (b.payout_status === 'pending_approval' || !b.payout_status || b.payout_status === 'none'));
                          const allSelected = pending.length > 0 && pending.every(b => b && b.id && selectedBookings.includes(b.id));
                          if (allSelected) {
                            const pendingIds = pending.map(b => b?.id).filter(Boolean);
                            setSelectedBookings(prev => prev.filter(id => !pendingIds.includes(id)));
                          } else {
                            const pendingIds = pending.map(b => b?.id).filter(Boolean);
                            setSelectedBookings(prev => {
                              const next = [...prev];
                              pendingIds.forEach(id => {
                                if (!next.includes(id)) next.push(id);
                              });
                              return next;
                            });
                          }
                        }}
                        className="w-4 h-4 rounded border-slate-350 text-[#264755] focus:ring-[#264755] cursor-pointer"
                      />
                    </th>
                    <th className="px-3 py-4 font-semibold w-24">Booking ID</th>
                    <th className="px-3 py-4 font-semibold">Name</th>
                    <th className="px-3 py-4 font-semibold">Email</th>
                    <th className="px-3 py-4 font-semibold">Phone</th>
                    <th className="px-3 py-4 font-semibold w-36">Booking Date</th>
                    <th className="px-3 py-4 font-semibold text-right w-28">Ticket Amount</th>
                    <th className="px-3 py-4 font-semibold text-right w-28">Ticpin Fee (6%)</th>
                    <th className="px-3 py-4 font-semibold text-right w-24">GST (18%)</th>
                    <th className="px-3 py-4 font-semibold text-right w-28">Total User Paid</th>
                    <th className="px-3 py-4 font-semibold text-right w-28">Net Payout</th>
                    <th className="px-3 py-4 font-semibold w-24">Payout Status</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={12} className="px-4 py-14 text-center text-sm text-[#657c88]">
                        <RefreshCw className="animate-spin w-4 h-4 text-[#264755] inline mr-1.5" />
                        Loading ledger entries...
                      </td>
                    </tr>
                  ) : filteredBookings.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="px-4 py-14 text-center text-sm text-[#657c88]">
                        No matching settlement records in this span range.
                      </td>
                    </tr>
                  ) : (
                    (filteredBookings || []).map((b, index) => {
                      const grandTotal = b?.grand_total || b?.grandTotal || 0;
                      const totalFee = b?.booking_fee || b?.bookingFee || Math.max(0, grandTotal - (b?.net_payout || 0));
                      const baseFee = Math.round((totalFee / 1.18) * 100) / 100;
                      const feeGst = Math.round((totalFee - baseFee) * 100) / 100;
                      const ticketAmount = grandTotal - totalFee;

                      return (
                        <tr 
                          key={b?.id || index}
                          className={`border-b border-[#edf1f4] align-top hover:bg-[#fafcfd] transition-colors ${
                            b?.id && selectedBookings.includes(b.id) ? 'bg-[#eef3f6]/20' : ''
                          }`}
                        >
                          <td className="px-3 py-4 text-center">
                            <input 
                              type="checkbox"
                              checked={b?.id ? selectedBookings.includes(b.id) : false}
                              disabled={!b?.id || b?.payout_status === 'approved' || b?.payout_status === 'rejected'}
                              onChange={() => b?.id && toggleBookingSelection(b.id)}
                              className="w-4 h-4 rounded border-slate-350 text-[#264755] focus:ring-[#264755] cursor-pointer disabled:opacity-50"
                            />
                          </td>
                          <td className="px-3 py-4 text-xs font-mono font-bold text-[#1f68b3]">
                            {String(b?.booking_id || b?.id || '').slice(-8).toUpperCase()}
                          </td>
                          <td className="px-3 py-4 font-semibold text-[#23404d]">
                            {b?.user_name || 'Guest User'}
                          </td>
                          <td className="px-3 py-4 text-xs text-[#405864] font-medium">
                            {b?.user_email || '-'}
                          </td>
                          <td className="px-3 py-4 text-xs text-[#405864] font-mono">
                            {b?.user_phone || '-'}
                          </td>
                          <td className="px-3 py-4 text-xs text-[#405864] font-mono">
                            {(() => {
                              if (!b?.booked_at) return 'N/A';
                              const d = new Date(b.booked_at);
                              return Number.isNaN(d.getTime()) ? b.booked_at : d.toLocaleString();
                            })()}
                          </td>
                          <td className="px-3 py-4 text-right font-semibold text-[#405864]">
                            ₹{ticketAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="px-3 py-4 text-right text-[#405864] font-semibold">
                            +₹{baseFee.toFixed(2)}
                          </td>
                          <td className="px-3 py-4 text-right text-[#657c88] font-semibold">
                            +₹{feeGst.toFixed(2)}
                          </td>
                          <td className="px-3 py-4 text-right font-bold text-[#23404d]">
                            ₹{grandTotal.toLocaleString('en-IN')}
                          </td>
                          <td className="px-3 py-4 text-right font-bold text-emerald-700">
                            ₹{(b?.net_payout || ticketAmount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="px-3 py-4">
                            <span className={`inline-flex rounded-sm px-2 py-1 text-[11px] font-semibold uppercase tracking-wide ${
                              b?.payout_status === 'approved' 
                                ? 'bg-[#eef9f0] text-[#1d8a43]'
                                : b?.payout_status === 'rejected'
                                ? 'bg-[#fff5f5] text-[#af4242]'
                                : 'bg-[#fffbf0] text-[#b38f36]'
                            }`}>
                              {b?.payout_status === 'pending_approval' ? 'Pending' : (b?.payout_status || 'Pending')}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
