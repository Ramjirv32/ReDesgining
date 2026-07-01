'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { 
  DollarSign, ShieldAlert, CheckCircle2, ChevronRight, ChevronLeft, 
  Search, Calendar, ArrowRight, Building2, MapPin, Inbox, RefreshCw, 
  Gamepad2, Music, Utensils, Award, CreditCard, Clock, Filter 
} from 'lucide-react';
import { BACKEND_API_BASE } from '@/lib/backend';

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
      const res = await fetch(`${BACKEND_API_BASE}/admin/payouts/organizers?vertical=${category}`, {
        credentials: 'include'
      });
      if (!res.ok) throw new Error('Could not fetch organizers');
      const data = await res.json();
      setOrganizers(data.organizers || []);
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
      const res = await fetch(`${BACKEND_API_BASE}/admin/payouts/items?organizer_id=${getID(org.id)}&category=${category}`, {
        credentials: 'include'
      });
      if (!res.ok) throw new Error('Could not fetch items');
      const data = await res.json();
      setItems(data.items || []);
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
      const params = new URLSearchParams();
      params.append('organizer_id', getID(org.id));
      if (item) params.append('item_id', item.id);
      params.append('category', category);
      params.append('date_filter', dateFilter);
      if (dateFilter === 'custom' && startDate && endDate) {
        params.append('start_date', startDate);
        params.append('end_date', endDate);
      }

      const res = await fetch(`${BACKEND_API_BASE}/admin/payouts/breakdown?${params.toString()}`, {
        credentials: 'include'
      });
      if (!res.ok) throw new Error('Could not fetch booking breakdown details');
      const data = await res.json();
      const bookingsList = data.bookings || [];
      setOrgBookings(bookingsList);

      // Summarize amounts
      const grossTotal = bookingsList.reduce((sum: number, b: any) => sum + (b.grand_total || 0), 0);
      const netTotal = bookingsList.reduce((sum: number, b: any) => sum + (b.net_payout || 0), 0);
      
      setPayoutSummary({
        organizer_id: getID(org.id),
        organizer_name: org.name,
        organizer_email: org.email,
        status: bookingsList.length > 0 ? (bookingsList[0].payout_status || 'pending_approval') : 'none',
        totalAmount: grossTotal,
        netPayout: netTotal,
        booking_count: bookingsList.length,
        requested_at: ''
      });

      // Pre-select all bookings that are still pending payout
      const pendingIds = bookingsList
        .filter((b: any) => b.payout_status === 'pending_approval' || !b.payout_status)
        .map((b: any) => b.id);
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
          const res = await fetch(`${BACKEND_API_BASE}/admin/payouts/organizers?vertical=${qVertical || 'play'}`, {
            credentials: 'include'
          });
          if (res.ok) {
            const data = await res.json();
            const list = data.organizers || [];
            setOrganizers(list);

            if (qOrgId) {
              const matchedOrg = list.find((o: any) => getID(o.id) === qOrgId);
              if (matchedOrg) {
                setSelectedOrg(matchedOrg);

                const itemsRes = await fetch(`${BACKEND_API_BASE}/admin/payouts/items?organizer_id=${qOrgId}&category=${qVertical || 'play'}`, {
                  credentials: 'include'
                });
                if (itemsRes.ok) {
                  const itemsData = await itemsRes.json();
                  const itemsList = itemsData.items || [];
                  setItems(itemsList);

                  if (qItemId) {
                    const matchedItem = itemsList.find((i: any) => i.id === qItemId);
                    const selectedItemObj = matchedItem || null;
                    setSelectedItem(selectedItemObj);

                    if (qStep === 'detail') {
                      const bParams = new URLSearchParams();
                      bParams.append('organizer_id', qOrgId);
                      if (matchedItem) bParams.append('item_id', matchedItem.id);
                      bParams.append('category', qVertical || 'play');
                      bParams.append('date_filter', dateFilter);

                      const bRes = await fetch(`${BACKEND_API_BASE}/admin/payouts/breakdown?${bParams.toString()}`, {
                        credentials: 'include'
                      });
                      if (bRes.ok) {
                        const bData = await bRes.json();
                        const bookingsList = bData.bookings || [];
                        setOrgBookings(bookingsList);

                        const grossTotal = bookingsList.reduce((sum: number, b: any) => sum + (b.grand_total || 0), 0);
                        const netTotal = bookingsList.reduce((sum: number, b: any) => sum + (b.net_payout || 0), 0);
                        
                        setPayoutSummary({
                          organizer_id: qOrgId,
                          organizer_name: matchedOrg.name,
                          organizer_email: matchedOrg.email,
                          status: bookingsList.length > 0 ? (bookingsList[0].payout_status || 'pending_approval') : 'none',
                          totalAmount: grossTotal,
                          netPayout: netTotal,
                          booking_count: bookingsList.length,
                          requested_at: ''
                        });

                        const pendingIds = bookingsList
                          .filter((b: any) => b.payout_status === 'pending_approval' || !b.payout_status)
                          .map((b: any) => b.id);
                        setSelectedBookings(pendingIds);
                      }
                    }
                  }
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
      const res = await fetch(`${BACKEND_API_BASE}/admin/payouts/process`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          organizer_id: getID(selectedOrg.id),
          item_id: selectedItem?.id || '',
          category: selectedCategory,
          selected_booking_ids: selectedBookings,
          action,
          reason,
          utr_number: utr
        })
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || 'Failed to submit settlement action');
      }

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

  const filteredOrganizers = organizers.filter(o => 
    o.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    o.email?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const selectedNetTotal = orgBookings
    .filter(b => selectedBookings.includes(b.id))
    .reduce((sum, b) => sum + (b.net_payout || 0), 0);

  const toggleBookingSelection = (id: string) => {
    setSelectedBookings(prev => 
      prev.includes(id) ? prev.filter(bId => bId !== id) : [...prev, id]
    );
  };

  // Client-side table searches and status filters
  const filteredBookings = useMemo(() => {
    let list = orgBookings;

    if (bookingSearch.trim()) {
      const q = bookingSearch.toLowerCase();
      list = list.filter(b => 
        String(b.booking_id || b.id || '').toLowerCase().includes(q) ||
        String(b.user_name || '').toLowerCase().includes(q) ||
        String(b.user_email || '').toLowerCase().includes(q) ||
        String(b.user_phone || '').toLowerCase().includes(q)
      );
    }

    if (statusFilter !== 'all') {
      list = list.filter(b => {
        const s = (b.payout_status || 'pending_approval').toLowerCase();
        if (statusFilter === 'pending') return s === 'pending_approval';
        return s === statusFilter;
      });
    }

    return list;
  }, [orgBookings, bookingSearch, statusFilter]);

  return (
    <div className="flex h-full gap-5 bg-[#eef3f6] p-6 font-sans text-[#2a3e4b] w-full min-h-[760px] animate-fade-in flex-col">
      {/* Premium Header Panel */}
      <div className="rounded-t-sm border-b border-[#b8c7d0] bg-[#264755] px-6 py-4 text-white shadow-sm flex items-center justify-between shrink-0">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight uppercase flex items-center gap-2">
            <DollarSign className="h-5.5 w-5.5 text-sky-200" />
            Payout Settlements
          </h1>
          <p className="text-slate-350 text-xs mt-1">Verify gross bookings, calculate platform fees, and disburse merchant payouts securely.</p>
        </div>

        {/* Step Breadcrumbs */}
        <div className="hidden sm:flex items-center gap-2 text-xs font-semibold text-slate-300 bg-[#1b313b] border border-[#375a6a] px-4 py-2 rounded-sm shadow-sm">
          <span 
            className={`cursor-pointer hover:text-white transition-all uppercase tracking-wider ${step === 'categories' ? 'text-white font-black' : ''}`}
            onClick={handleBackToCategories}
          >
            Vertical
          </span>
          <ChevronRight className="w-3 h-3 text-slate-400" />
          <span 
            className={`cursor-pointer hover:text-white transition-all uppercase tracking-wider ${step === 'organizers' ? 'text-white font-black' : ''}`}
            onClick={() => { if (step !== 'categories') handleBackToOrganizers(); }}
          >
            Organizer
          </span>
          <ChevronRight className="w-3 h-3 text-slate-400" />
          <span 
            className={`cursor-pointer hover:text-white transition-all uppercase tracking-wider ${step === 'items' ? 'text-white font-black' : ''}`}
            onClick={() => { if (step === 'detail') handleBackToItems(); }}
          >
            Venue/Activity
          </span>
          <ChevronRight className="w-3 h-3 text-slate-400" />
          <span className={`uppercase tracking-wider ${step === 'detail' ? 'text-white font-black' : ''}`}>Breakdown</span>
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
                    <h3 className="font-bold text-[#264755] text-base uppercase tracking-wider group-hover:text-zinc-950 transition-colors flex items-center gap-1.5 mt-4">
                      {cat.title} <ArrowRight className="w-4 h-4 text-zinc-450 group-hover:text-zinc-950 transition-transform group-hover:translate-x-1" />
                    </h3>
                    <p className="text-[#6e8591] text-xs mt-1.5 leading-relaxed font-semibold">{cat.desc}</p>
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
              <span className="text-[11px] font-bold text-[#6e8591] uppercase tracking-wider">Active Vertical: {selectedCategory.toUpperCase()}</span>
            </div>

            <div className="bg-white border border-[#d5dee5] p-4 rounded-sm shadow-sm flex flex-col sm:flex-row gap-4 items-center justify-between">
              <div className="relative flex-1 w-full max-w-md">
                <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input 
                  type="text"
                  placeholder="Search merchant name or email..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="h-10 w-full rounded-sm border border-[#d5dee5] bg-white pl-9 pr-4 text-[11px] font-semibold text-[#1f3644] placeholder:text-slate-400 outline-none transition focus:border-[#264755]"
                />
              </div>
              <div className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                {filteredOrganizers.length} organizer accounts matching
              </div>
            </div>

            <div className="grid gap-4">
              {loading ? (
                <div className="p-24 text-center bg-white border border-[#d5dee5] rounded-sm text-slate-450 flex flex-col items-center justify-center gap-3">
                  <RefreshCw className="animate-spin w-6 h-6 text-[#264755]" />
                  <span className="text-[11px] font-black uppercase tracking-wider">Loading merchant ledger files...</span>
                </div>
              ) : filteredOrganizers.length === 0 ? (
                <div className="py-24 text-center bg-white border border-[#d5dee5] rounded-sm flex flex-col items-center justify-center p-6 space-y-2">
                  <Inbox className="w-8 h-8 text-slate-300" />
                  <h4 className="font-black text-[#264755] text-xs uppercase tracking-wide">No Organizers Found</h4>
                  <p className="text-[11px] text-[#6e8591] font-semibold">There are no onboarding profiles with unsettled activities in this vertical.</p>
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
                        <h4 className="font-bold text-[#264755] group-hover:text-zinc-950 transition-colors uppercase tracking-tight text-sm">{org.name || org.email}</h4>
                        <p className="text-[#6e8591] text-xs mt-0.5 font-semibold font-mono">{org.email}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-[#6e8591] group-hover:text-[#264755] transition-colors">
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
              <span className="text-[11px] font-bold text-[#6e8591] uppercase tracking-wider">Merchant: {selectedOrg.name || selectedOrg.email}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
              {/* Box for All Activities */}
              <div 
                onClick={() => handleSelectItem(null)}
                className="bg-[#264755] text-white border border-[#1b313b] p-6 rounded-sm shadow-sm hover:bg-[#1f3844] cursor-pointer transition-all flex flex-col justify-between h-40"
              >
                <div className="w-9 h-9 rounded-sm bg-white/10 flex items-center justify-center text-sky-200">
                  <DollarSign className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-xs uppercase tracking-widest text-sky-200">All Activities</h3>
                  <p className="text-slate-350 text-[10px] mt-0.5 font-semibold leading-relaxed">Aggregate payout ledger balances for all venues</p>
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
                    <h3 className="font-black text-[#264755] text-xs uppercase group-hover:text-zinc-950 transition-colors truncate">{item.name}</h3>
                    <p className="text-[#6e8591] text-[10px] mt-0.5 font-semibold">Vertical sub-entity ledger</p>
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
              <span className="text-[11px] font-bold text-[#6e8591] uppercase tracking-wider">
                Review: {selectedItem?.name || 'All Venues'} / {selectedOrg.name || selectedOrg.email}
              </span>
            </div>

            {/* Ledger summary statistics banner */}
            <div className="bg-white border border-[#d5dee5] p-6 rounded-sm shadow-sm grid grid-cols-1 md:grid-cols-4 gap-6 items-center">
              <div className="space-y-1">
                <span className="text-[10px] text-slate-500 uppercase font-black tracking-wider">Total Revenue Selected</span>
                <p className="text-xl font-bold text-[#264755]">₹{selectedNetTotal.toLocaleString('en-IN')}</p>
              </div>
              <div className="space-y-1">
                <span className="text-[10px] text-slate-500 uppercase font-black tracking-wider">Selected Bookings</span>
                <p className="text-xl font-bold text-[#264755]">{selectedBookings.length} / {orgBookings.length}</p>
              </div>
              <div className="space-y-1">
                <span className="text-[10px] text-slate-500 uppercase font-black tracking-wider">Commission Rate</span>
                <p className="text-xl font-black text-amber-600">5.00%</p>
              </div>
              <div className="flex justify-end gap-2 shrink-0">
                <button 
                  onClick={() => {
                    if (selectedBookings.length === 0) return alert('Select at least one booking to settle');
                    const utr = prompt(`Initiate payment verification for ₹${selectedNetTotal.toLocaleString('en-IN')} across ${selectedBookings.length} transactions. Please enter Bank UTR reference ID:`);
                    if (utr !== null) {
                      handleProcessPayout('approve', '', utr);
                    }
                  }}
                  disabled={processing || selectedBookings.length === 0}
                  className="px-4 py-2 bg-[#0bb35f] hover:bg-[#0aa255] text-white rounded-sm text-[11px] font-black uppercase tracking-wider transition-all disabled:opacity-50 shadow-sm"
                >
                  {processing ? 'Processing...' : 'Confirm Disbursal'}
                </button>
                <button 
                  onClick={() => {
                    if (selectedBookings.length === 0) return alert('Select at least one booking to reject');
                    const reason = prompt('Please specify the rejection or holding reason:');
                    if (reason) {
                      handleProcessPayout('reject', reason);
                    }
                  }}
                  disabled={processing || selectedBookings.length === 0}
                  className="px-4 py-2 bg-[#fff0f0] hover:bg-[#fff5f5] text-[#b23b3b] border border-[#f5cccc] rounded-sm text-[11px] font-black uppercase tracking-wider transition-all disabled:opacity-50"
                >
                  Reject / Hold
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
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white pl-9 pr-4 text-[11px] font-semibold text-[#1f3644] placeholder:text-slate-400 outline-none transition focus:border-[#264755]"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Status:</span>
                  <select 
                    value={statusFilter}
                    onChange={e => setStatusFilter(e.target.value)}
                    className="h-9 border border-[#d5dee5] rounded-sm px-3 text-[11px] font-black uppercase tracking-wider text-[#4e616c] bg-white shadow-sm outline-none cursor-pointer focus:border-[#264755]"
                  >
                    <option value="all">All Payout Statuses</option>
                    <option value="pending">Pending</option>
                    <option value="approved">Approved</option>
                    <option value="rejected">Rejected</option>
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Date Span:</span>
                  <select 
                    value={dateFilter}
                    onChange={e => setDateFilter(e.target.value)}
                    className="h-9 border border-[#d5dee5] rounded-sm px-3 text-[11px] font-black uppercase tracking-wider text-[#4e616c] bg-white shadow-sm outline-none cursor-pointer focus:border-[#264755]"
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
                    className="h-9 border border-[#d5dee5] rounded-sm px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755] outline-none"
                  />
                  <span className="text-slate-400 text-xs font-bold">to</span>
                  <input 
                    type="date" 
                    value={endDate}
                    onChange={e => setEndDate(e.target.value)}
                    className="h-9 border border-[#d5dee5] rounded-sm px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755] outline-none"
                  />
                </div>
              )}
            </div>

            {/* High-density "God Mode" ledger table view */}
            <div className="bg-white border border-[#d5dee5] rounded-sm overflow-hidden shadow-sm flex flex-col">
              <table className="w-full text-sm text-left border-collapse">
                <thead>
                  <tr className="bg-[#f8fafc] text-[#555] text-xs font-bold border-b border-[#d5dee5]">
                    <th className="px-6 py-4 w-14 text-center">
                      <input 
                        type="checkbox"
                        checked={
                          selectedBookings.length > 0 &&
                          selectedBookings.length === filteredBookings.filter(b => b.payout_status === 'pending_approval' || !b.payout_status).length
                        }
                        onChange={() => {
                          const pending = filteredBookings.filter(b => b.payout_status === 'pending_approval' || !b.payout_status);
                          if (selectedBookings.length === pending.length && pending.length > 0) {
                            setSelectedBookings([]);
                          } else {
                            setSelectedBookings(pending.map(b => b.id));
                          }
                        }}
                        className="w-4 h-4 rounded border-slate-350 text-[#264755] focus:ring-[#264755] cursor-pointer"
                      />
                    </th>
                    <th className="px-6 py-4 font-black text-[11px] uppercase tracking-wider text-slate-500">Booking ID</th>
                    <th className="px-6 py-4 font-black text-[11px] uppercase tracking-wider text-slate-500">User Details</th>
                    <th className="px-6 py-4 font-black text-[11px] uppercase tracking-wider text-slate-500 text-right">Grand Total</th>
                    <th className="px-6 py-4 font-black text-[11px] uppercase tracking-wider text-slate-500 text-right">Net Payout</th>
                    <th className="px-6 py-4 font-black text-[11px] uppercase tracking-wider text-slate-500">Payout Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf1f4]">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-12 text-center text-xs font-bold uppercase tracking-widest text-slate-400">
                        <RefreshCw className="animate-spin w-4 h-4 text-[#264755] inline mr-1.5" />
                        Loading ledger entries...
                      </td>
                    </tr>
                  ) : filteredBookings.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-12 text-center text-xs font-bold uppercase tracking-widest text-slate-400">
                        No matching settlement records in this span range.
                      </td>
                    </tr>
                  ) : (
                    filteredBookings.map(b => (
                      <tr 
                        key={b.id}
                        className={`hover:bg-slate-50 text-xs transition-colors ${
                          selectedBookings.includes(b.id) ? 'bg-[#eef3f6]/20' : ''
                        }`}
                      >
                        <td className="px-6 py-4 text-center">
                          <input 
                            type="checkbox"
                            checked={selectedBookings.includes(b.id)}
                            disabled={b.payout_status === 'approved' || b.payout_status === 'rejected'}
                            onChange={() => toggleBookingSelection(b.id)}
                            className="w-4 h-4 rounded border-slate-350 text-[#264755] focus:ring-[#264755] cursor-pointer disabled:opacity-50"
                          />
                        </td>
                        <td className="px-6 py-4 font-mono font-bold text-slate-700 uppercase tracking-tight">
                          {(b.booking_id || b.id).toString().slice(-8).toUpperCase()}
                        </td>
                        <td className="px-6 py-4">
                          <div className="space-y-0.5">
                            <p className="font-black text-[#264755] uppercase">{b.user_name || 'Guest User'}</p>
                            <p className="text-slate-450 font-mono text-[10px]">{b.user_email || '—'} / {b.user_phone || '—'}</p>
                            <p className="text-slate-455 text-[10px]">Booked: {b.booked_at ? new Date(b.booked_at).toLocaleString() : 'N/A'}</p>
                          </div>
                        </td>
                        <td className="px-6 py-4 text-right font-semibold text-slate-700">
                          ₹{b.grand_total ? b.grand_total.toLocaleString('en-IN') : '0'}
                        </td>
                        <td className="px-6 py-4 text-right font-bold text-zinc-950">
                          ₹{b.net_payout ? b.net_payout.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00'}
                        </td>
                        <td className="px-6 py-4">
                          <span className={`px-2.5 py-0.5 rounded-sm text-[10px] font-black uppercase border ${
                            b.payout_status === 'approved' 
                              ? 'bg-[#e2f7eb] text-[#0bb35f] border-[#a3e9c2]' 
                              : b.payout_status === 'rejected'
                              ? 'bg-[#fff0f0] text-[#b23b3b] border-[#f5cccc]'
                              : 'bg-[#fff6e6] text-[#b38f36] border-[#edd6a1]'
                          }`}>
                            {b.payout_status === 'pending_approval' ? 'Pending' : (b.payout_status || 'Pending')}
                          </span>
                        </td>
                      </tr>
                    ))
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
