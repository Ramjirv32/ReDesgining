'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Plus,
  Trash2,
  Loader2,
  Search,
  RefreshCw,
  CheckCircle,
  XCircle,
  Upload,
  Percent,
  CircleDollarSign,
  Ticket,
  Layers,
  Pause,
  Play
} from 'lucide-react';
import { newAdminApi, OfferRecord, CreateOfferPayload, AdminListing } from '@/lib/api/admin';

export default function DynamicOffersPanel() {
  const [offers, setOffers] = useState<OfferRecord[]>([]);
  const [listings, setListings] = useState<AdminListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadingListings, setLoadingListings] = useState(false);

  // Form Fields
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [appliesTo, setAppliesTo] = useState<'event' | 'play' | 'dining'>('event');
  const [discountType, setDiscountType] = useState<'percent' | 'flat'>('percent');
  const [discountValue, setDiscountValue] = useState(15);
  const [validUntil, setValidUntil] = useState('');
  const [applyMode, setApplyMode] = useState<'all_category' | 'selected_listings'>('all_category');
  const [selectedEntityIds, setSelectedEntityIds] = useState<string[]>([]);
  const [imageFile, setImageFile] = useState<File | null>(null);

  // Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'event' | 'play' | 'dining'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'expired'>('all');

  const fetchOffers = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await newAdminApi.listOffers();
      setOffers(res || []);
    } catch (err) {
      console.error('Failed to fetch offers:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const fetchTargetListings = useCallback(async () => {
    if (!showAdd) return;
    setLoadingListings(true);
    try {
      let data: AdminListing[] = [];
      if (appliesTo === 'event') {
        data = (await newAdminApi.listEvents(1, 100, '')).data;
      } else if (appliesTo === 'play') {
        data = (await newAdminApi.listPlays(1, 100, '')).data;
      } else if (appliesTo === 'dining') {
        data = (await newAdminApi.listDinings(1, 100, '')).data;
      }
      setListings(data || []);
    } catch (err) {
      console.error('Failed to load target entities:', err);
    } finally {
      setLoadingListings(false);
    }
  }, [showAdd, appliesTo]);

  useEffect(() => {
    fetchOffers();
  }, [fetchOffers]);

  useEffect(() => {
    fetchTargetListings();
  }, [fetchTargetListings]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title) return;
    setSaving(true);

    try {
      const payload: CreateOfferPayload = {
        title: title.trim(),
        description: description.trim(),
        discount_type: discountType,
        discount_value: Number(discountValue),
        applies_to: appliesTo,
        valid_until: validUntil || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        entity_ids: applyMode === 'selected_listings' ? selectedEntityIds : []
      };

      if (imageFile) {
        payload.image = imageFile;
      }

      await newAdminApi.createOffer(payload);
      alert('Offer successfully published');
      setShowAdd(false);

      // Reset
      setTitle('');
      setDescription('');
      setAppliesTo('event');
      setDiscountType('percent');
      setDiscountValue(15);
      setValidUntil('');
      setApplyMode('all_category');
      setSelectedEntityIds([]);
      setImageFile(null);

      fetchOffers();
    } catch (err: any) {
      console.error(err);
      alert(err.message || 'Failed to create offer');
    } finally {
      setSaving(false);
    }
  };

  const toggleOfferStatus = async (offer: any) => {
    if (!offer?.id) return;
    try {
      await newAdminApi.updateOffer(offer.id, { is_active: !offer.is_active });
      fetchOffers();
    } catch (err: any) {
      console.error(err);
      alert(err.message || 'Failed to update offer status');
    }
  };

  const deleteOffer = async (id: string) => {
    if (!confirm('Are you sure you want to delete this offer?')) return;
    try {
      await newAdminApi.deleteOffer(id);
      fetchOffers();
    } catch (err: any) {
      console.error(err);
      alert(err.message || 'Failed to delete offer');
    }
  };

  const filteredOffers = useMemo(() => {
    return offers.filter(o => {
      const title = o?.title || '';
      const desc = o?.description || '';
      const matchesSearch = title.toLowerCase().includes(searchQuery.toLowerCase()) || 
        desc.toLowerCase().includes(searchQuery.toLowerCase());
      
      const matchesCategory = categoryFilter === 'all' || o?.applies_to === categoryFilter;

      const now = new Date();
      const expiry = o?.valid_until ? new Date(o.valid_until) : now;
      const isExpired = expiry < now;

      const matchesStatus = 
        statusFilter === 'all' ||
        (statusFilter === 'active' && o?.is_active && !isExpired) ||
        (statusFilter === 'expired' && (!o?.is_active || isExpired));

      return matchesSearch && matchesCategory && matchesStatus;
    });
  }, [offers, searchQuery, categoryFilter, statusFilter]);

  const toggleListingSelection = (id: string) => {
    setSelectedEntityIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    );
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center py-24 w-full">
        <div className="bg-white p-8 rounded-sm border border-[#d5dee5] w-80 text-center space-y-3 shadow-sm">
          <Loader2 className="animate-spin w-8 h-8 text-[#264755] mx-auto" />
          <p className="text-[#657c88] text-sm font-semibold">Loading dynamic offers...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-[#eef3f6] p-6 font-sans text-[#2a3e4b] w-full overflow-y-auto">
      {/* Header Block */}
      <div className="rounded-t-sm border-b border-[#b8c7d0] bg-[#264755] px-6 py-4 text-white shadow-sm flex items-center justify-between shrink-0">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">Dynamic Offers</h1>
          <p className="text-slate-300 text-xs mt-1">Configure real-time banner promos, pricing overrides, and flash discounts across category verticals.</p>
        </div>
        <div className="flex items-center gap-3">
          <button 
            onClick={() => fetchOffers(true)}
            className="inline-flex h-9 items-center justify-center rounded-sm bg-[#3a5d6e] px-4 text-xs font-semibold text-white hover:bg-[#43697c] transition gap-1.5"
            title="Refresh List"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Sync
          </button>
          <button 
            onClick={() => {
              setShowAdd(!showAdd);
              setSelectedEntityIds([]);
            }}
            className="inline-flex h-9 items-center justify-center rounded-sm bg-[#0bb35f] px-4 text-xs font-semibold text-white hover:bg-[#0a9d54] transition gap-1.5 shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            {showAdd ? 'View Roster' : 'Publish Offer'}
          </button>
        </div>
      </div>

      {/* Main Container */}
      <div className="border-x border-b border-[#d5dee5] bg-[#eef3f6] p-5 flex-1 min-h-0">
        
        {showAdd ? (
          /* Creation form with dual pane layout */
          <div className="bg-white border border-[#d5dee5] rounded-sm shadow-sm overflow-hidden flex flex-col w-full">
            <div className="p-5 border-b border-[#edf1f4] bg-[#fafcfd]">
              <h3 className="font-bold text-[#213844] text-base uppercase tracking-wide">Publish Dynamic Offer</h3>
              <p className="text-[#657c88] text-xs mt-0.5 font-semibold">Deploy front-page flash announcements paired with coupon overrides.</p>
            </div>

            <form onSubmit={handleCreate} className="p-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                
                {/* LEFT PANE: Offer Rules */}
                <div className="lg:col-span-5 space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="flex flex-col space-y-1">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-[#6e8591]">Offer Title</label>
                      <input 
                        type="text" 
                        placeholder="e.g. Monsoon Turf Flash Sale"
                        value={title}
                        onChange={e => setTitle(e.target.value)}
                        required
                        className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold placeholder-slate-400"
                      />
                    </div>

                    <div className="flex flex-col space-y-1">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-[#6e8591]">Applies To</label>
                      <select 
                        value={appliesTo}
                        onChange={e => {
                          setAppliesTo(e.target.value as any);
                          setSelectedEntityIds([]);
                        }}
                        className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                      >
                        <option value="event">Events</option>
                        <option value="play">Play (Turfs)</option>
                        <option value="dining">Dining / Food</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-col space-y-1">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-[#6e8591]">Description</label>
                    <input 
                      type="text" 
                      placeholder="e.g. 15% discount auto-applied at checkout"
                      value={description}
                      onChange={e => setDescription(e.target.value)}
                      required
                      className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold placeholder-slate-400"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <div className="flex flex-col space-y-1">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-[#6e8591]">Discount Type</label>
                      <select 
                        value={discountType}
                        onChange={e => setDiscountType(e.target.value as any)}
                        className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                      >
                        <option value="percent">Percentage (%)</option>
                        <option value="flat">Flat Cash (₹)</option>
                      </select>
                    </div>

                    <div className="flex flex-col space-y-1">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-[#6e8591]">Discount Value</label>
                      <input 
                        type="number" 
                        value={discountValue}
                        onChange={e => setDiscountValue(Number(e.target.value))}
                        min="1"
                        required
                        className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                      />
                    </div>

                    <div className="flex flex-col space-y-1">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-[#6e8591]">Valid Until Date</label>
                      <input 
                        type="date" 
                        value={validUntil}
                        onChange={e => setValidUntil(e.target.value)}
                        className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                      />
                    </div>
                  </div>

                  {/* Banner uploading & Coverage toggle */}
                  <div className="grid grid-cols-2 gap-4">
                    <div className="flex flex-col space-y-1">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-[#6e8591]">Promo Banner Image</label>
                      <label className="h-10 border border-dashed border-[#c7d3db] rounded-sm flex items-center justify-center gap-2 text-xs font-semibold text-[#537081] cursor-pointer hover:bg-[#f8fbfd]">
                        <Upload className="w-4 h-4" />
                        <span className="truncate max-w-[140px]">{imageFile ? imageFile.name : 'Choose image...'}</span>
                        <input 
                          type="file" 
                          className="hidden" 
                          accept="image/*" 
                          onChange={e => setImageFile(e.target.files?.[0] || null)} 
                        />
                      </label>
                    </div>

                    <div className="flex flex-col space-y-1">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-[#6e8591]">Offer Coverage</label>
                      <div className="flex flex-col gap-1.5">
                        <button
                          type="button"
                          onClick={() => setApplyMode('all_category')}
                          className={`h-8 rounded-sm border text-[11px] font-bold transition ${
                            applyMode === 'all_category'
                              ? 'border-[#264755] bg-[#264755]/5 text-[#264755]'
                              : 'border-[#d4dbe0] bg-white text-[#506774]'
                          }`}
                        >
                          All of {appliesTo}s
                        </button>
                        <button
                          type="button"
                          onClick={() => setApplyMode('selected_listings')}
                          className={`h-8 rounded-sm border text-[11px] font-bold transition ${
                            applyMode === 'selected_listings'
                              ? 'border-[#264755] bg-[#264755]/5 text-[#264755]'
                              : 'border-[#d4dbe0] bg-white text-[#506774]'
                          }`}
                        >
                          Specific Listings
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="p-4 bg-[#fbfcfd] border-t border-[#edf1f4] flex justify-end gap-3 pt-4">
                    <button 
                      type="button"
                      onClick={() => setShowAdd(false)}
                      className="inline-flex h-9 items-center justify-center rounded-sm border border-[#d4dbe0] px-5 text-xs font-bold text-[#506774] transition hover:bg-[#f6f9fb]"
                    >
                      Cancel
                    </button>
                    <button 
                      type="submit"
                      disabled={saving}
                      className="inline-flex h-9 items-center justify-center rounded-sm bg-[#0bb35f] hover:bg-[#0a9d54] px-5 text-xs font-bold text-white transition disabled:opacity-60"
                    >
                      {saving && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />}
                      Publish Offer
                    </button>
                  </div>
                </div>

                {/* RIGHT PANE: Listing checklist selector grid (second image style) */}
                <div className="lg:col-span-7 bg-slate-50 border border-[#d5dee5] rounded-sm p-5 min-h-[400px] flex flex-col">
                  
                  {applyMode === 'selected_listings' ? (
                    <div className="flex flex-col h-full flex-1">
                      <div className="flex items-center justify-between border-b border-[#edf1f4] pb-3 mb-4">
                        <h4 className="font-bold text-[#213844] text-xs uppercase tracking-wider flex items-center gap-1.5">
                          <Ticket className="w-4 h-4 text-[#264755]" />
                          Select Promo Listings
                        </h4>
                        <span className="text-[11px] font-bold text-[#264755] bg-[#264755]/10 px-2 py-0.5 rounded-sm">
                          {selectedEntityIds.length} Selected
                        </span>
                      </div>

                      {/* Listings grid */}
                      <div className="flex-1 overflow-y-auto max-h-[350px] space-y-2">
                        {loadingListings ? (
                          <div className="flex justify-center items-center py-10">
                            <Loader2 className="w-5 h-5 animate-spin text-[#264755]" />
                          </div>
                        ) : listings.length === 0 ? (
                          <div className="text-center py-10 text-xs text-slate-400 font-semibold">
                            No listings configured in this category.
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {listings.map((listing, index) => {
                              const id = listing?.id || listing?._id || '';
                              const isSelected = selectedEntityIds.includes(id);

                              return (
                                <div
                                  key={id || index}
                                  onClick={() => id && toggleListingSelection(id)}
                                  className={`flex items-center gap-3 p-3 rounded-sm border cursor-pointer transition select-none ${
                                    isSelected
                                      ? 'bg-emerald-50/70 border-emerald-400 text-emerald-800'
                                      : 'bg-white border-[#dce4e9] text-[#445f6f] hover:bg-[#fafcfd]'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    readOnly
                                    className="w-4 h-4 rounded-sm text-emerald-600 border-slate-300 focus:ring-emerald-500 cursor-pointer pointer-events-none"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <p className="text-xs font-bold truncate">{listing?.name || listing?.title || 'Unnamed'}</p>
                                    <p className="text-[10px] opacity-80 truncate">{listing?.city || 'No Location'}</p>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center flex-1 h-full text-center p-6 space-y-3">
                      <Layers className="w-12 h-12 text-[#264755]/30" />
                      <div>
                        <h4 className="text-sm font-bold text-[#213844]">Category-Wide Dynamic Offer</h4>
                        <p className="text-xs text-[#657c88] mt-1 max-w-sm">
                          This offer banner and checkout discount will apply automatically to all active listings under the <span className="font-extrabold uppercase text-[#264755]">{appliesTo}</span> category vertical.
                        </p>
                      </div>
                    </div>
                  )}

                </div>

              </div>
            </form>
          </div>
        ) : (
          /* Roster Table View */
          <>
            {/* Filter Panel Grid */}
            <div className="rounded-sm border border-[#d9e1e6] bg-white p-4 shadow-sm mb-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-4 flex-1">
                  {/* Search Field */}
                  <div className="relative min-w-[240px]">
                    <span className="absolute inset-y-0 left-0 flex items-center pl-3">
                      <Search className="h-4 w-4 text-[#8a9ca5]" />
                    </span>
                    <input 
                      type="text" 
                      placeholder="Search offer titles or descriptions..."
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      className="h-10 w-full rounded-sm border border-[#d4dbe0] pl-9 pr-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold placeholder:text-[#a0b1ba]"
                    />
                  </div>

                  {/* Applies To Category Filter */}
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#728994]">Category:</span>
                    <select 
                      value={categoryFilter}
                      onChange={e => setCategoryFilter(e.target.value as any)}
                      className="h-10 rounded-sm border border-[#d4dbe0] bg-white px-3 text-xs font-semibold text-[#1f3644] outline-none transition focus:border-[#2b5263]"
                    >
                      <option value="all">All Categories</option>
                      <option value="event">Events Only</option>
                      <option value="play">Play (Turfs)</option>
                      <option value="dining">Dining / Food</option>
                    </select>
                  </div>

                  {/* Expiration Status Filter */}
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#728994]">Status:</span>
                    <select 
                      value={statusFilter}
                      onChange={e => setStatusFilter(e.target.value as any)}
                      className="h-10 rounded-sm border border-[#d4dbe0] bg-white px-3 text-xs font-semibold text-[#1f3644] outline-none transition focus:border-[#2b5263]"
                    >
                      <option value="all">All States</option>
                      <option value="active">Active Offers</option>
                      <option value="expired">Expired / Inactive</option>
                    </select>
                  </div>
                </div>

                <div className="text-xs text-[#506774] font-semibold bg-[#eef3f6] px-3 py-2 rounded-sm border border-[#d4dbe0]">
                  Total Matched: <span className="text-[#213844] font-bold">{filteredOffers.length}</span>
                </div>
              </div>
            </div>

            {/* Roster Table Layout */}
            <div className="overflow-hidden rounded-sm border border-[#d3dde4] bg-white shadow-sm">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-[#264755] text-xs font-semibold uppercase tracking-wider text-white">
                  <tr>
                    <th className="px-5 py-3.5">Promo Banner / Info</th>
                    <th className="px-5 py-3.5">Vertical</th>
                    <th className="px-5 py-3.5">Discount Offer</th>
                    <th className="px-5 py-3.5">Expires</th>
                    <th className="px-5 py-3.5">State</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf1f4] bg-white text-[#2f4350]">
                  {filteredOffers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-12 text-center text-xs font-semibold text-[#657c88]">
                        No active dynamic offer announcements found.
                      </td>
                    </tr>
                  ) : (
                    filteredOffers.map((o, index) => {
                      const now = new Date();
                      const isExpired = o?.valid_until ? new Date(o.valid_until) < now : true;
                      const isActive = o?.is_active && !isExpired;

                      return (
                        <tr key={`${o?.id || 'offer'}-${index}`} className="hover:bg-[#f8fafb] transition">
                          <td className="px-5 py-4">
                            <div className="flex items-center gap-3">
                              {o?.image && (
                                <img 
                                  src={o.image} 
                                  alt={o?.title || 'Offer'} 
                                  className="w-12 h-8 object-cover rounded-sm border border-slate-200" 
                                />
                              )}
                              <div>
                                <div className="font-bold text-xs text-[#213844]">{o?.title || 'Unnamed Offer'}</div>
                                {o?.description && (
                                  <div className="text-[10px] text-[#657c88] font-semibold mt-0.5 max-w-[220px] truncate" title={o.description}>
                                    {o.description}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-5 py-4">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-[10px] font-black uppercase bg-[#e1edf4] text-[#1b6b93]">
                              {o?.applies_to || 'general'}
                            </span>
                          </td>
                          <td className="px-5 py-4 font-semibold text-xs text-[#213844]">
                            {o?.discount_type === 'percent' ? (
                              <div className="flex items-center gap-1 text-teal-700">
                                <Percent className="w-3.5 h-3.5" />
                                <span>{o?.discount_value || 0}% Off</span>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1 text-blue-700">
                                <CircleDollarSign className="w-3.5 h-3.5" />
                                <span>₹{o?.discount_value || 0} Flat</span>
                              </div>
                            )}
                          </td>
                          <td className="px-5 py-4 text-xs font-semibold text-[#506774]">
                            <div className="flex flex-col gap-0.5">
                              <span>{o?.valid_until ? new Date(o.valid_until).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}</span>
                            </div>
                          </td>
                          <td className="px-5 py-4">
                            {isActive ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-sm text-[10px] font-black uppercase bg-[#e6fbf3] text-[#009b5c]">
                                <CheckCircle className="w-3 h-3" />
                                Active
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-sm text-[10px] font-black uppercase bg-[#fff1f1] text-[#b33a3a]">
                                <XCircle className="w-3 h-3" />
                                {isExpired ? 'Expired' : 'Disabled'}
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => toggleOfferStatus(o)}
                                className={`inline-flex h-8 w-8 items-center justify-center rounded-sm border transition ${
                                  isActive
                                    ? 'border-amber-200 text-amber-700 hover:bg-amber-50'
                                    : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                                }`}
                                title={isActive ? 'Pause Offer' : 'Resume Offer'}
                              >
                                {isActive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                              </button>
                              <button 
                                onClick={() => o?.id && deleteOffer(o.id)}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-[#f5cccc] text-[#b23b3b] hover:bg-[#fff5f5] transition"
                                title="Delete Offer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

      </div>
    </div>
  );
}
