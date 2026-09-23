'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { 
  Plus, 
  Tag, 
  RefreshCw, 
  Trash2, 
  Loader2, 
  Search, 
  CheckCircle, 
  XCircle, 
  Percent, 
  CircleDollarSign,
  Ticket,
  User,
  Users
} from 'lucide-react';
import { newAdminApi, CouponRecord, CreateCouponPayload, AdminListing, UserRecord } from '@/lib/api/admin';

export default function DiscountCouponsPanel() {
  const [coupons, setCoupons] = useState<CouponRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);

  // Form Fields
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<'event' | 'play' | 'dining'>('event');
  const [discountType, setDiscountType] = useState<'percent' | 'flat'>('percent');
  const [discountValue, setDiscountValue] = useState(10);
  const [validFrom, setValidFrom] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [maxUses, setMaxUses] = useState(500);
  const [applyMode, setApplyMode] = useState<'all_category' | 'selected_listings'>('all_category');
  const [restrictUsers, setRestrictUsers] = useState(false);
  const [listingOptions, setListingOptions] = useState<AdminListing[]>([]);
  const [selectedEntityIds, setSelectedEntityIds] = useState<string[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [userOptions, setUserOptions] = useState<UserRecord[]>([]);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [loadingTargets, setLoadingTargets] = useState(false);

  // Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'event' | 'play' | 'dining'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'expired'>('all');

  const fetchCoupons = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await newAdminApi.listCoupons();
      setCoupons(res.data || []);
    } catch (err) {
      console.error('Failed to fetch coupons:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchCoupons();
  }, [fetchCoupons]);

  const fetchTargets = useCallback(async () => {
    if (!showAdd) return;
    setLoadingTargets(true);
    try {
      let listings: AdminListing[] = [];
      if (category === 'event') {
        listings = (await newAdminApi.listEvents(1, 100, '')).data;
      } else if (category === 'play') {
        listings = (await newAdminApi.listPlays(1, 100, '')).data;
      } else {
        listings = (await newAdminApi.listDinings(1, 100, '')).data;
      }
      const users = (await newAdminApi.listUsers(1, 50, userSearch)).data;
      setListingOptions(listings || []);
      setUserOptions(users || []);
    } catch (err) {
      console.error('Failed to load coupon targets', err);
    } finally {
      setLoadingTargets(false);
    }
  }, [showAdd, category, userSearch]);

  useEffect(() => {
    fetchTargets();
  }, [fetchTargets]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code) return;
    setSaving(true);

    try {
      const payload: CreateCouponPayload = {
        code: code.trim().toUpperCase(),
        description: description.trim(),
        category,
        discount_type: discountType,
        discount_value: Number(discountValue),
        valid_from: validFrom || new Date().toISOString().split('T')[0],
        valid_until: validUntil || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        max_uses: Number(maxUses),
        entity_ids: applyMode === 'selected_listings' ? selectedEntityIds : [],
        user_ids: restrictUsers ? selectedUserIds : [],
        is_public: !restrictUsers,
      };

      await newAdminApi.createCoupon(payload);
      alert('Promo coupon created successfully');
      setShowAdd(false);
      
      // Reset form fields
      setCode('');
      setDescription('');
      setCategory('event');
      setDiscountType('percent');
      setDiscountValue(10);
      setValidFrom('');
      setValidUntil('');
      setMaxUses(500);
      setApplyMode('all_category');
      setRestrictUsers(false);
      setSelectedEntityIds([]);
      setSelectedUserIds([]);
      setUserSearch('');
      
      fetchCoupons();
    } catch (err: any) {
      console.error(err);
      alert(err.message || 'Failed to create promo coupon');
    } finally {
      setSaving(false);
    }
  };

  const deleteCoupon = async (id: string) => {
    if (!confirm('Are you sure you want to delete this coupon? This action cannot be undone.')) {
      return;
    }
    try {
      await newAdminApi.deleteCoupon(id);
      fetchCoupons();
    } catch (err: any) {
      console.error(err);
      alert(err.message || 'Failed to delete coupon');
    }
  };

  const filteredCoupons = useMemo(() => {
    return coupons.filter(c => {
      const code = c?.code || '';
      const desc = c?.description || '';
      const matchesSearch = code.toLowerCase().includes(searchQuery.toLowerCase()) || 
        desc.toLowerCase().includes(searchQuery.toLowerCase());
      
      const matchesCategory = categoryFilter === 'all' || c?.category === categoryFilter;
      
      const now = new Date();
      const expiry = c?.valid_until ? new Date(c.valid_until) : now;
      const isExpired = expiry < now;
      
      const matchesStatus = 
        statusFilter === 'all' || 
        (statusFilter === 'active' && c?.is_active && !isExpired) ||
        (statusFilter === 'expired' && (isExpired || !c?.is_active));

      return matchesSearch && matchesCategory && matchesStatus;
    });
  }, [coupons, searchQuery, categoryFilter, statusFilter]);

  const toggleListingSelection = (id: string) => {
    setSelectedEntityIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    );
  };

  const toggleUserSelection = (id: string) => {
    setSelectedUserIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    );
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center py-24 w-full">
        <div className="bg-white p-8 rounded-sm border border-[#d5dee5] w-80 text-center space-y-3 shadow-sm">
          <Loader2 className="animate-spin w-8 h-8 text-[#264755] mx-auto" />
          <p className="text-[#657c88] text-sm font-semibold">Loading discount coupons...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-[#eef3f6] p-6 font-sans text-[#2a3e4b] w-full overflow-y-auto">
      {/* Header Block */}
      <div className="rounded-t-sm border-b border-[#b8c7d0] bg-[#264755] px-6 py-4 text-white shadow-sm flex items-center justify-between shrink-0">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">Discount Coupons</h1>
          <p className="text-slate-300 text-xs mt-1">Configure platform-wide promotional codes, set use limits, and track usage rates.</p>
        </div>
        <div className="flex items-center gap-3">
          <button 
            onClick={() => fetchCoupons(true)}
            className="inline-flex h-9 items-center justify-center rounded-sm bg-[#3a5d6e] px-4 text-xs font-semibold text-white hover:bg-[#43697c] transition gap-1.5"
            title="Refresh List"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Sync
          </button>
          <button 
            onClick={() => setShowAdd(!showAdd)}
            className="inline-flex h-9 items-center justify-center rounded-sm bg-[#0bb35f] px-4 text-xs font-semibold text-white hover:bg-[#0a9d54] transition gap-1.5 shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            {showAdd ? 'View Roster' : 'Create Coupon'}
          </button>
        </div>
      </div>

      {/* Outer Layout Card */}
      <div className="border-x border-b border-[#d5dee5] bg-[#eef3f6] p-5 flex-1 min-h-0">
        
        {showAdd ? (
          /* Creation Form with Dual-Pane Selection Grid */
          <div className="bg-white border border-[#d5dee5] rounded-sm shadow-sm overflow-hidden flex flex-col w-full">
            <div className="p-5 border-b border-[#edf1f4] bg-[#fafcfd]">
              <h3 className="font-bold text-[#213844] text-base uppercase tracking-wide">Create Promo Coupon</h3>
              <p className="text-[#657c88] text-xs mt-0.5 font-semibold">Generate new coupons mapped to categories, limits, and date ranges.</p>
            </div>

            <form onSubmit={handleCreate} className="p-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                
                {/* LEFT PANE: Coupon Rules Fields */}
                <div className="lg:col-span-5 space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="flex flex-col space-y-1">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-[#6e8591]">Promo Code</label>
                      <input 
                        type="text" 
                        placeholder="e.g. TICKPIN20"
                        value={code}
                        onChange={e => setCode(e.target.value)}
                        required
                        className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-bold uppercase font-mono"
                      />
                    </div>

                    <div className="flex flex-col space-y-1">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-[#6e8591]">Category Target</label>
                      <select 
                        value={category}
                        onChange={e => {
                          setCategory(e.target.value as any);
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
                      placeholder="e.g. Monsoon season discount on selected events"
                      value={description}
                      onChange={e => setDescription(e.target.value)}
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
                        <option value="percent">Percent (%)</option>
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
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-[#6e8591]">Max Total Uses</label>
                      <input 
                        type="number" 
                        value={maxUses}
                        onChange={e => setMaxUses(Number(e.target.value))}
                        min="1"
                        required
                        className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="flex flex-col space-y-1">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-[#6e8591]">Valid From</label>
                      <input 
                        type="date" 
                        value={validFrom}
                        onChange={e => setValidFrom(e.target.value)}
                        className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                      />
                    </div>

                    <div className="flex flex-col space-y-1">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-[#6e8591]">Valid Until</label>
                      <input 
                        type="date" 
                        value={validUntil}
                        onChange={e => setValidUntil(e.target.value)}
                        className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                      />
                    </div>
                  </div>

                  {/* Settings toggles */}
                  <div className="grid grid-cols-2 gap-3 pt-2">
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-[#6e8591]">Coverage Mode</label>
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
                          Entire Category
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
                          Selected Listings
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-[#6e8591]">User Target</label>
                      <div className="flex flex-col gap-1.5">
                        <button
                          type="button"
                          onClick={() => setRestrictUsers(false)}
                          className={`h-8 rounded-sm border text-[11px] font-bold transition ${
                            !restrictUsers
                              ? 'border-[#264755] bg-[#264755]/5 text-[#264755]'
                              : 'border-[#d4dbe0] bg-white text-[#506774]'
                          }`}
                        >
                          Public / All Users
                        </button>
                        <button
                          type="button"
                          onClick={() => setRestrictUsers(true)}
                          className={`h-8 rounded-sm border text-[11px] font-bold transition ${
                            restrictUsers
                              ? 'border-[#264755] bg-[#264755]/5 text-[#264755]'
                              : 'border-[#d4dbe0] bg-white text-[#506774]'
                          }`}
                        >
                          Selected Users Only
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
                      Generate Code
                    </button>
                  </div>
                </div>

                {/* RIGHT PANE: Targets checklist grid (second image style) */}
                <div className="lg:col-span-7 bg-slate-50 border border-[#d5dee5] rounded-sm p-5 min-h-[400px] flex flex-col">
                  
                  {applyMode === 'selected_listings' ? (
                    <div className="flex flex-col h-full flex-1">
                      <div className="flex items-center justify-between border-b border-[#edf1f4] pb-3 mb-4">
                        <h4 className="font-bold text-[#213844] text-xs uppercase tracking-wider flex items-center gap-1.5">
                          <Ticket className="w-4 h-4 text-[#264755]" />
                          Select Target Listings
                        </h4>
                        <span className="text-[11px] font-bold text-[#264755] bg-[#264755]/10 px-2 py-0.5 rounded-sm">
                          {selectedEntityIds.length} Selected
                        </span>
                      </div>

                      {/* Checkbox grid for listings */}
                      <div className="flex-1 overflow-y-auto max-h-[350px] space-y-2">
                        {loadingTargets ? (
                          <div className="flex justify-center items-center py-10">
                            <Loader2 className="w-5 h-5 animate-spin text-[#264755]" />
                          </div>
                        ) : listingOptions.length === 0 ? (
                          <div className="text-center py-10 text-xs text-slate-400 font-semibold">
                            No listings configured in this category.
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {listingOptions.map((listing, index) => {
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
                  ) : restrictUsers ? (
                    <div className="flex flex-col h-full flex-1">
                      <div className="flex items-center justify-between border-b border-[#edf1f4] pb-3 mb-4">
                        <h4 className="font-bold text-[#213844] text-xs uppercase tracking-wider flex items-center gap-1.5">
                          <User className="w-4 h-4 text-[#264755]" />
                          Select Restricted Users
                        </h4>
                        <span className="text-[11px] font-bold text-[#264755] bg-[#264755]/10 px-2 py-0.5 rounded-sm">
                          {selectedUserIds.length} Selected
                        </span>
                      </div>

                      {/* Search Bar for user search */}
                      <div className="relative mb-3">
                        <Search className="w-4 h-4 absolute left-3 top-3 text-[#76909f]" />
                        <input
                          type="text"
                          value={userSearch}
                          onChange={(e) => setUserSearch(e.target.value)}
                          placeholder="Search users by name, phone or email..."
                          className="h-10 w-full rounded-sm border border-[#d4dbe0] bg-white pl-9 pr-3 text-xs font-semibold text-[#1f3644] outline-none focus:border-[#2b5263]"
                        />
                      </div>

                      {/* Checkbox grid for users */}
                      <div className="flex-1 overflow-y-auto max-h-[290px] space-y-2">
                        {loadingTargets ? (
                          <div className="flex justify-center items-center py-10">
                            <Loader2 className="w-5 h-5 animate-spin text-[#264755]" />
                          </div>
                        ) : userOptions.length === 0 ? (
                          <div className="text-center py-10 text-xs text-slate-400 font-semibold">
                            No users found. Type a query to search.
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {userOptions.map((user, index) => {
                              const isSelected = user?.id ? selectedUserIds.includes(user.id) : false;
                              return (
                                <div
                                  key={user?.id || index}
                                  onClick={() => user?.id && toggleUserSelection(user.id)}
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
                                    <p className="text-xs font-bold truncate">{user?.name || 'No Name'}</p>
                                    <p className="text-[10px] opacity-80 truncate">{user?.phone || 'No phone'}</p>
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
                      <Users className="w-12 h-12 text-[#264755]/30" />
                      <div>
                        <h4 className="text-sm font-bold text-[#213844]">Public Category Campaign</h4>
                        <p className="text-xs text-[#657c88] mt-1 max-w-sm">
                          This discount coupon will be valid for all listings under the <span className="font-extrabold uppercase text-[#264755]">{category}</span> vertical and open to all registered platform users.
                        </p>
                      </div>
                    </div>
                  )}

                </div>

              </div>
            </form>
          </div>
        ) : (
          /* Filters Panel & Table Roster View */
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
                      placeholder="Search promo code or description..."
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      className="h-10 w-full rounded-sm border border-[#d4dbe0] pl-9 pr-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold placeholder:text-[#a0b1ba]"
                    />
                  </div>

                  {/* Category Filter */}
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#728994]">Category:</span>
                    <select 
                      value={categoryFilter}
                      onChange={e => setCategoryFilter(e.target.value as any)}
                      className="h-10 rounded-sm border border-[#d4dbe0] bg-white px-3 text-xs font-semibold text-[#1f3644] outline-none transition focus:border-[#2b5263]"
                    >
                      <option value="all">All Verticals</option>
                      <option value="event">Events</option>
                      <option value="play">Play</option>
                      <option value="dining">Dining</option>
                    </select>
                  </div>

                  {/* Status Filter */}
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#728994]">Status:</span>
                    <select 
                      value={statusFilter}
                      onChange={e => setStatusFilter(e.target.value as any)}
                      className="h-10 rounded-sm border border-[#d4dbe0] bg-white px-3 text-xs font-semibold text-[#1f3644] outline-none transition focus:border-[#2b5263]"
                    >
                      <option value="all">All States</option>
                      <option value="active">Active & Valid</option>
                      <option value="expired">Inactive / Expired</option>
                    </select>
                  </div>
                </div>

                <div className="text-xs text-[#506774] font-semibold bg-[#eef3f6] px-3 py-2 rounded-sm border border-[#d4dbe0]">
                  Total Matched: <span className="text-[#213844] font-bold">{filteredCoupons.length}</span>
                </div>
              </div>
            </div>

            {/* Roster Table Layout */}
            <div className="overflow-hidden rounded-sm border border-[#d3dde4] bg-white shadow-sm">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-[#264755] text-xs font-semibold uppercase tracking-wider text-white">
                  <tr>
                    <th className="px-5 py-3.5">Promo Code / Info</th>
                    <th className="px-5 py-3.5">Category</th>
                    <th className="px-5 py-3.5">Discount Offer</th>
                    <th className="px-5 py-3.5">Usage Threshold</th>
                    <th className="px-5 py-3.5">Duration Window</th>
                    <th className="px-5 py-3.5">State</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf1f4] bg-white text-[#2f4350]">
                  {filteredCoupons.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-5 py-12 text-center text-xs font-semibold text-[#657c88]">
                        No coupons found matching target parameters.
                      </td>
                    </tr>
                  ) : (
                    filteredCoupons.map((c, index) => {
                      const now = new Date();
                      const isExpired = c?.valid_until ? new Date(c.valid_until) < now : true;
                      const isActive = c?.is_active && !isExpired;

                      return (
                        <tr key={`${c?.id || 'coupon'}-${index}`} className="hover:bg-[#f8fafb] transition">
                          <td className="px-5 py-4">
                            <div className="flex items-center gap-2">
                              <div className="p-1.5 bg-[#eef3f6] text-[#264755] rounded-sm">
                                <Tag className="w-4 h-4" />
                              </div>
                              <div>
                                <div className="font-mono font-bold text-xs text-[#213844] tracking-wide uppercase">{c?.code || 'UNNAMED'}</div>
                                {c?.description && (
                                  <div className="text-[10px] text-[#657c88] font-semibold mt-0.5 max-w-[200px] truncate" title={c.description}>
                                    {c.description}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-5 py-4">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-sm text-[10px] font-black uppercase bg-[#e1edf4] text-[#1b6b93]">
                              {c?.category || 'general'}
                            </span>
                          </td>
                          <td className="px-5 py-4 font-semibold text-xs text-[#213844]">
                            {c?.discount_type === 'percent' ? (
                              <div className="flex items-center gap-1 text-teal-700">
                                <Percent className="w-3.5 h-3.5" />
                                <span>{c?.discount_value || 0}% Off</span>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1 text-blue-700">
                                <CircleDollarSign className="w-3.5 h-3.5" />
                                <span>₹{c?.discount_value || 0} Flat</span>
                              </div>
                            )}
                          </td>
                          <td className="px-5 py-4">
                            <div className="w-full bg-[#edf1f4] rounded-sm h-2 max-w-[120px]">
                              <div 
                                className="bg-[#264755] h-2 rounded-sm" 
                                style={{ width: `${Math.min(100, ((c?.used_count || 0) / (c?.max_uses || 1)) * 100)}%` }}
                              ></div>
                            </div>
                            <span className="text-[10px] text-[#657c88] font-bold mt-1 block">
                              {c?.used_count || 0} / {c?.max_uses || 0} ({Math.round(Math.min(100, ((c?.used_count || 0) / (c?.max_uses || 1)) * 100))}% Used)
                            </span>
                          </td>
                          <td className="px-5 py-4 text-xs font-semibold text-[#506774]">
                            <div className="flex flex-col gap-0.5">
                              <span className="text-[10px] text-slate-400 font-bold uppercase">Valid Until</span>
                              <span>{c?.valid_until ? new Date(c.valid_until).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}</span>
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
                            <button 
                              onClick={() => c?.id && deleteCoupon(c.id)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-[#f5cccc] text-[#b23b3b] hover:bg-[#fff5f5] transition"
                              title="Delete Coupon"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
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
