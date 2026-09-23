'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { 
  Search, ShieldAlert, Filter, UserCheck, UserX, Trash2, Edit3, Save, X, 
  Building2, Gamepad2, Utensils, Music, Check, Copy, Clock, RefreshCw, 
  ChevronRight, ChevronLeft, AlertCircle, Info, ShieldCheck, Eye, Download,
  ExternalLink, Calendar, Loader2
} from 'lucide-react';
import { adminApi, newAdminApi, OrganizerListItem, OrganizerDetail, AdminListing } from '@/lib/api/admin';
import { formatDateTimeTo12Hour } from '@/lib/utils';

type Vertical = 'events' | 'play' | 'dining';

const getPageNumbers = (current: number, total: number): (number | string)[] => {
  if (total <= 10) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  if (current <= 6) {
    return [1, 2, 3, 4, 5, 6, 7, 8, '...', total - 1, total];
  }
  if (current >= total - 5) {
    return [1, 2, '...', total - 7, total - 6, total - 5, total - 4, total - 3, total - 2, total - 1, total];
  }
  return [1, 2, '...', current - 2, current - 1, current, current + 1, current + 2, '...', total - 1, total];
};

export default function OrganizerDirectoryPanel() {
  // Filter Inputs (Matching the layout style of the second image)
  const [filterSearch, setFilterSearch] = useState('');
  const [filterCity, setFilterCity] = useState('');
  const [filterPhone, setFilterPhone] = useState('');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');
  const [filterVertical, setFilterVertical] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  
  // Active states applied on clicking "Search" button
  const [appliedFilters, setAppliedFilters] = useState({
    search: '',
    city: '',
    phone: '',
    dateFrom: '',
    dateTo: '',
    vertical: 'all',
    status: 'all'
  });

  // Data States
  const [organizers, setOrganizers] = useState<OrganizerListItem[]>([]);
  const [allListings, setAllListings] = useState<AdminListing[]>([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);
  
  // Modal / Detail States
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [kycOrgId, setKycOrgId] = useState<string | null>(null);
  const [editOrgId, setEditOrgId] = useState<string | null>(null);
  const [createMode, setCreateMode] = useState<boolean>(false);

  // Fetch all listings to count them client-side
  const fetchAllListings = useCallback(async () => {
    try {
      const [eventsList, playList, diningList] = await Promise.all([
        adminApi.listEvents().catch(() => []),
        adminApi.listPlay().catch(() => []),
        adminApi.listDining().catch(() => [])
      ]);
      
      const combined = [
        ...eventsList.map(e => ({ ...e, vertical: 'events' })),
        ...playList.map(p => ({ ...p, vertical: 'play' })),
        ...diningList.map(d => ({ ...d, vertical: 'dining' }))
      ];
      setAllListings(combined as any[]);
    } catch (err) {
      console.error('Failed to load listings for count mapping', err);
    }
  }, []);

  useEffect(() => {
    fetchAllListings();
  }, [fetchAllListings]);

  // Fetch Organizers list based on applied filters
  const fetchOrganizers = useCallback(async (pageNum = 1) => {
    setLoading(true);
    try {
      const response = await newAdminApi.listOrganizers(pageNum, pageSize, appliedFilters);
      setOrganizers(response?.data || []);
      setTotalRecords(response?.total || 0);
      setTotalPages(response?.totalPages || Math.ceil((response?.total || 0) / pageSize) || 1);
      setPage(pageNum);
    } catch (err) {
      console.error('Failed to load organizers', err);
    } finally {
      setLoading(false);
    }
  }, [appliedFilters, pageSize]);

  // Initial and update triggers
  useEffect(() => {
    fetchOrganizers(1);
  }, [appliedFilters, fetchOrganizers]);

  const handleSearch = () => {
    setAppliedFilters({
      search: filterSearch,
      city: filterCity,
      phone: filterPhone,
      dateFrom: filterDateFrom,
      dateTo: filterDateTo,
      vertical: filterVertical,
      status: filterStatus
    });
  };

  const handleClearFilters = () => {
    setFilterSearch('');
    setFilterCity('');
    setFilterPhone('');
    setFilterDateFrom('');
    setFilterDateTo('');
    setFilterVertical('all');
    setFilterStatus('all');
    setAppliedFilters({
      search: '',
      city: '',
      phone: '',
      dateFrom: '',
      dateTo: '',
      vertical: 'all',
      status: 'all'
    });
  };

  const handleDelete = async (id: string) => {
    if (!confirm('CRITICAL ACTION: Permanently delete this merchant account and purge all their events/venues, setups, profiles, and payouts? This is irreversible.')) return;
    try {
      await newAdminApi.deleteOrganizer(id);
      alert('Organizer and all child documents successfully deleted');
      if (selectedId === id) setSelectedId(null);
      if (kycOrgId === id) setKycOrgId(null);
      if (editOrgId === id) setEditOrgId(null);
      fetchOrganizers(page);
    } catch (err: any) {
      alert(err.message || 'Purge action failed');
    }
  };

  // Get count stats helper
  const getOrganizerCounts = (orgId: string, vertical: string) => {
    const safeListings = Array.isArray(allListings) ? allListings : [];
    const orgListings = safeListings.filter(l => 
      l && (l.organizer_id === orgId) && 
      (vertical === 'all' ? true : (l as any)?.vertical === vertical)
    );
    const total = orgListings.length;
    const active = orgListings.filter(l => l?.status === 'approved').length;
    return { total, active };
  };

  if (kycOrgId) {
    return (
      <KYCSecurePanel 
        organizerId={kycOrgId} 
        category={(appliedFilters.vertical !== 'all' ? appliedFilters.vertical : 'events') as Vertical}
        onClose={() => setKycOrgId(null)} 
      />
    );
  }

  if (editOrgId) {
    return (
      <EditOrganizerPanel 
        organizerId={editOrgId}
        onClose={() => setEditOrgId(null)}
        onRefresh={() => { fetchOrganizers(page); fetchAllListings(); }}
      />
    );
  }

  if (createMode) {
    return (
      <CreateOrganizerPanel 
        onClose={() => setCreateMode(false)}
        onRefresh={() => { fetchOrganizers(page); fetchAllListings(); }}
      />
    );
  }

  const showingStart = totalRecords === 0 ? 0 : (page - 1) * pageSize + 1;
  const showingEnd = totalRecords === 0 ? 0 : Math.min(page * pageSize, totalRecords);

  return (
    <div className="flex h-full gap-5 bg-[#eef3f6] p-6 font-sans text-[#2a3e4b] w-full">
      <div className="min-w-0 flex-1">
        {/* Header matching User Directory */}
        <div className="rounded-t-sm border-b border-[#b8c7d0] bg-[#264755] px-6 py-4 text-white shadow-sm">
          <div className="flex items-center justify-between gap-4">
            <h1 className="text-[22px] font-semibold tracking-tight">Organizer Directory</h1>
            <button
              onClick={() => setCreateMode(true)}
              className="inline-flex h-10 items-center justify-center rounded-sm bg-[#0bb35f] hover:bg-[#0a9d54] px-4 text-sm font-semibold text-white transition"
            >
              + Create Organizer
            </button>
          </div>
        </div>

        {/* Sub-layout wrapper */}
        <div className="space-y-5 border-x border-b border-[#d5dee5] bg-[#eef3f6] p-5">
          {/* Filter Card Configuration */}
          <div className="rounded-md border border-[#d9e1e6] bg-white p-4 shadow-sm">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-7 items-end">
              <div className="flex flex-col space-y-1">
                <label className="text-[11px] text-[#6e8591] font-bold uppercase tracking-wide">Organizer Name / Email</label>
                <input 
                  type="text" 
                  placeholder="Search organizer..." 
                  value={filterSearch}
                  onChange={e => setFilterSearch(e.target.value)}
                  className="h-12 w-full rounded-sm border border-[#d4dbe0] px-3 text-sm outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644]"
                />
              </div>
              <div className="flex flex-col space-y-1">
                <label className="text-[11px] text-[#6e8591] font-bold uppercase tracking-wide">District / City</label>
                <input 
                  type="text" 
                  placeholder="e.g. Chennai" 
                  value={filterCity}
                  onChange={e => setFilterCity(e.target.value)}
                  className="h-12 w-full rounded-sm border border-[#d4dbe0] px-3 text-sm outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644]"
                />
              </div>
              <div className="flex flex-col space-y-1">
                <label className="text-[11px] text-[#6e8591] font-bold uppercase tracking-wide">Phone Number</label>
                <input 
                  type="text" 
                  placeholder="e.g. 9876543210" 
                  value={filterPhone}
                  onChange={e => setFilterPhone(e.target.value)}
                  className="h-12 w-full rounded-sm border border-[#d4dbe0] px-3 text-sm outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644]"
                />
              </div>
              <div className="flex flex-col space-y-1">
                <label className="text-[11px] text-[#6e8591] font-bold uppercase tracking-wide">Registered From</label>
                <input 
                  type="date" 
                  value={filterDateFrom}
                  onChange={e => setFilterDateFrom(e.target.value)}
                  className="h-12 w-full rounded-sm border border-[#d4dbe0] px-3 text-sm outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644]"
                />
              </div>
              <div className="flex flex-col space-y-1">
                <label className="text-[11px] text-[#6e8591] font-bold uppercase tracking-wide">Registered To</label>
                <input 
                  type="date" 
                  value={filterDateTo}
                  onChange={e => setFilterDateTo(e.target.value)}
                  className="h-12 w-full rounded-sm border border-[#d4dbe0] px-3 text-sm outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644]"
                />
              </div>
              <div className="flex flex-col space-y-1">
                <label className="text-[11px] text-[#6e8591] font-bold uppercase tracking-wide">Category Vertical</label>
                <select
                  value={filterVertical}
                  onChange={e => setFilterVertical(e.target.value)}
                  className="h-12 w-full rounded-sm border border-[#d4dbe0] px-3 text-sm outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644]"
                >
                  <option value="all">All Verticals</option>
                  <option value="events">Events / Concerts</option>
                  <option value="play">Play (Turfs)</option>
                  <option value="dining">Dining (Tables)</option>
                </select>
              </div>
              <div className="flex flex-col space-y-1">
                <label className="text-[11px] text-[#6e8591] font-bold uppercase tracking-wide">Verification Status</label>
                <select
                  value={filterStatus}
                  onChange={e => setFilterStatus(e.target.value)}
                  className="h-12 w-full rounded-sm border border-[#d4dbe0] px-3 text-sm outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644]"
                >
                  <option value="all">All Compliance</option>
                  <option value="approved">Approved</option>
                  <option value="pending">Pending</option>
                  <option value="rejected">Rejected</option>
                  <option value="not_configured">Not Configured</option>
                </select>
              </div>
            </div>

            {/* Filter Buttons Row */}
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={handleSearch}
                className="inline-flex h-10 items-center justify-center rounded-sm bg-[#264755] px-6 text-sm font-semibold text-white transition hover:bg-[#203e4b]"
              >
                Search
              </button>
              <button
                onClick={handleClearFilters}
                className="inline-flex h-10 items-center justify-center rounded-sm border border-[#d4dbe0] px-6 text-sm font-semibold text-[#506774] transition hover:bg-[#f6f9fb]"
              >
                Reset
              </button>
            </div>
          </div>

          {/* Compliance Highlight Banner */}
          <div className="rounded-sm border border-[#ecd3a1] bg-[#fff9eb] p-3 text-[11px] font-semibold text-[#84671b] flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <AlertCircle className="h-4 w-4 text-[#b38f36]" />
              <span>
                Verification Inspection Mode: <strong className="text-emerald-700 font-extrabold">Administrator Verified</strong>
              </span>
            </div>
            <div className="text-[10px] font-mono text-[#84671b] uppercase">
              Scope: {appliedFilters.vertical} | {appliedFilters.status}
            </div>
          </div>

          <div className="text-sm text-[#455d69] font-medium">
            Showing {showingStart} - {showingEnd} of {totalRecords} records
          </div>

          {/* Main Roster Table Layout */}
          <div className="overflow-hidden rounded-sm border border-[#d3dde4] bg-white shadow-sm">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-[#fbfcfd] text-[#213844]">
                <tr className="border-b border-[#e2e8ec]">
                  <th className="px-3 py-4 font-semibold text-center w-14">S.No.</th>
                  <th className="px-3 py-4 font-semibold">Organizer (Business Name)</th>
                  <th className="px-3 py-4 font-semibold">Registered Email / Phone</th>
                  <th className="px-3 py-4 font-semibold text-center">Total Listings</th>
                  <th className="px-3 py-4 font-semibold text-center">Active Listings</th>
                  <th className="px-3 py-4 font-semibold">Registered On</th>
                  <th className="px-3 py-4 font-semibold">Compliance Statuses</th>
                  <th className="px-3 py-4 font-semibold text-center w-48">Action</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-14 text-center text-sm text-[#657c88]">
                      <span className="inline-flex items-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Fetching merchant roster...
                      </span>
                    </td>
                  </tr>
                ) : organizers.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-14 text-center text-sm text-[#657c88]">
                      No Record Found
                    </td>
                  </tr>
                ) : (
                  organizers.map((org, index) => {
                    const sNo = (page - 1) * pageSize + index + 1;
                    const counts = getOrganizerCounts(org?.id || '', appliedFilters.vertical);
                    
                    return (
                      <tr key={`${org?.id || 'org'}-${index}`} className="border-b border-[#edf1f4] align-top hover:bg-[#fafcfd] text-sm">
                        <td className="px-3 py-4 text-[#24404d] text-center">{sNo}</td>
                        <td className="px-3 py-4">
                          <div className="flex items-center gap-1.5 font-semibold text-[#1f3644]">
                            {org?.name || 'Not Configured'}
                            {org?.isVerified && <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />}
                          </div>
                        </td>
                        <td className="px-3 py-4 text-[#455d69]">
                          <div className="font-semibold">{org?.email || ''}</div>
                          <div className="text-[11px] text-[#718794] mt-0.5">{org?.phone || 'No phone'}</div>
                        </td>
                        <td className="px-3 py-4 text-center text-[#24404d] font-semibold">{counts.total}</td>
                        <td className="px-3 py-4 text-center text-emerald-600 font-bold">{counts.active}</td>
                        <td className="px-3 py-4 text-[#455d69]">
                          {org?.createdAt ? formatDateTimeTo12Hour(org.createdAt) : '—'}
                        </td>
                        <td className="px-3 py-4">
                          <div className="flex flex-wrap gap-1.5">
                            {['events', 'play', 'dining'].map(v => {
                              const status = org?.categoryStatus?.[v];
                              if (!status) return null;
                              return (
                                <span 
                                  key={v}
                                  className={`px-2 py-0.5 rounded-sm text-[9px] font-bold uppercase tracking-wider ${
                                    status === 'approved' 
                                      ? 'bg-[#eefcf3] text-[#1b7a43] border border-[#c1ebd0]' 
                                      : status === 'rejected'
                                      ? 'bg-[#fff5f5] text-[#b23b3b] border border-[#f5cccc]'
                                      : 'bg-[#fff9eb] text-[#8f6d1c] border border-[#edd6a1]'
                                  }`}
                                >
                                  {v.slice(0, 3)}: {status}
                                </span>
                              );
                            })}
                          </div>
                        </td>
                        <td className="px-3 py-4 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              onClick={() => org?.id && setKycOrgId(org.id)}
                              className="inline-flex h-8 items-center justify-center rounded-sm bg-[#264755] px-3 text-xs font-bold text-white transition hover:bg-[#203e4b]"
                            >
                              KYC Details
                            </button>
                            <button 
                              onClick={() => org?.id && setEditOrgId(org.id)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-[#d4dbe0] text-[#506774] hover:bg-[#f6f9fb] transition"
                              title="Edit / Alter Setup"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button 
                              onClick={() => org?.id && handleDelete(org.id)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-[#f5cccc] text-[#b23b3b] hover:bg-[#fff5f5] transition"
                              title="Delete Merchant"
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

          {/* Pagination Footer */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mt-4 pt-3 border-t border-[#d3dde4]">
            {/* Left side: showing X to Y of Z records */}
            <div className="text-xs font-semibold text-[#6e8591]">
              Showing <span className="text-[#1f3644] font-bold">{showingStart}</span> to{' '}
              <span className="text-[#1f3644] font-bold">{showingEnd}</span> of{' '}
              <span className="text-[#1f3644] font-bold">{totalRecords}</span> records
            </div>

            {/* Right side: button-group style pagination */}
            <div className="flex items-center gap-4">
              {totalPages > 1 && (
                <div className="inline-flex rounded-sm border border-[#d4dbe0] bg-white overflow-hidden">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => {
                      const prevPage = page - 1;
                      fetchOrganizers(prevPage);
                    }}
                    className="inline-flex h-9 w-9 items-center justify-center text-sm font-semibold text-[#506774] hover:bg-[#f6f9fb] disabled:opacity-40 border-r border-[#d4dbe0]"
                  >
                    «
                  </button>

                  {getPageNumbers(page, totalPages).map((p, idx) => {
                    if (p === '...') {
                      return (
                        <span
                          key={`ellipsis-${idx}`}
                          className="inline-flex h-9 w-9 items-center justify-center text-xs font-semibold text-[#718794] bg-white border-r border-[#d4dbe0]"
                        >
                          ...
                        </span>
                      );
                    }

                    const isSelected = p === page;
                    return (
                      <button
                        key={`page-${p}`}
                        type="button"
                        onClick={() => {
                          fetchOrganizers(Number(p));
                        }}
                        className={`inline-flex h-9 w-9 items-center justify-center text-xs font-bold transition border-r border-[#d4dbe0] ${
                          isSelected
                            ? 'bg-[#1d65c1] text-white font-bold'
                            : 'bg-white text-[#506774] hover:bg-[#f6f9fb]'
                        }`}
                      >
                        {p}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => {
                      const nextPage = page + 1;
                      fetchOrganizers(nextPage);
                    }}
                    className="inline-flex h-9 w-9 items-center justify-center text-sm font-semibold text-[#506774] hover:bg-[#f6f9fb] disabled:opacity-40"
                  >
                    »
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────────── */
/* 🔒 SECURE KYC DETAILS PANEL (COUNTDOWN: 120S)                                */
/* ────────────────────────────────────────────────────────────────────────── */

function KYCSecurePanel({
  organizerId,
  category,
  onClose
}: {
  organizerId: string;
  category: Vertical;
  onClose: () => void;
}) {
  const [detail, setDetail] = useState<OrganizerDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [timeLeft, setTimeLeft] = useState(120); // 2 minutes

  const loadDetail = useCallback(async () => {
    setLoading(true);
    try {
      const res = await newAdminApi.getOrganizerDetail(organizerId);
      setDetail(res);
    } catch (err) {
      console.error(err);
      alert('Failed to load secure document details');
      onClose();
    } finally {
      setLoading(false);
    }
  }, [organizerId, onClose]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  // Countdown timer logic
  useEffect(() => {
    if (timeLeft <= 0) {
      alert('Secure session expired. Verification window closed.');
      onClose();
      return;
    }
    const timer = setTimeout(() => setTimeLeft(prev => prev - 1), 1000);
    return () => clearTimeout(timer);
  }, [timeLeft, onClose]);

  const copyToClipboard = (text: string, fieldName: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    alert(`Copied ${fieldName} to clipboard!`);
  };

  const minutes = Math.floor(timeLeft / 60);
  const seconds = timeLeft % 60;
  const timeStr = `${minutes}:${seconds.toString().padStart(2, '0')}`;

  if (loading) {
    return (
      <div className="flex justify-center items-center py-24 w-full">
        <div className="bg-white p-8 rounded-2xl border border-zinc-200 w-80 text-center space-y-3 shadow-sm">
          <RefreshCw className="animate-spin w-8 h-8 text-zinc-500 mx-auto" />
          <p className="text-zinc-650 text-sm font-semibold">Opening secure ledger channel...</p>
        </div>
      </div>
    );
  }

  if (!detail) return null;

  // Find category setup with fallback to profile / organizer data
  const rawSetup = detail.setups?.find(s => s?.category && s.category.toLowerCase() === category.toLowerCase()) || detail.setups?.[0];

  const org = detail.organizer;
  const prof = detail.profile;

  const effectiveSetup = {
    category: rawSetup?.category || category || 'EVENTS',
    accountHolder: rawSetup?.accountHolder || prof?.accountHolder || org?.name || '',
    bankName: rawSetup?.bankName || prof?.bankName || '',
    bankAccountNo: rawSetup?.bankAccountNo || prof?.bankAccountNo || '',
    bankIfsc: rawSetup?.bankIfsc || prof?.bankIfsc || '',
    pan: rawSetup?.pan || prof?.pan || (org?.panCardUrl || org?.panCardPublicID ? 'Uploaded' : ''),
    panName: rawSetup?.panName || prof?.panName || org?.name || '',
    gstNumber: rawSetup?.gstNumber || prof?.gstNumber || 'N/A',
    backupPhone: rawSetup?.backupPhone || prof?.backupPhone || (org?.backupType === 'phone' ? org?.backupIdentifier : '') || org?.phone || '',
    backupEmail: rawSetup?.backupEmail || prof?.backupEmail || (org?.backupType === 'email' ? org?.backupIdentifier : (org?.backupIdentifier?.includes('@') ? org?.backupIdentifier : '')) || org?.email || '',
    panCardUrl: (rawSetup?.panCardUrl || prof?.panCardUrl || org?.panCardUrl || org?.panCardPublicID) ? newAdminApi.getOrganizerPANDocPreviewUrl(organizerId) : '',
    signature: rawSetup?.signature || prof?.signature || '',
    agreementPdfUrl: rawSetup?.agreementPdfUrl || prof?.agreementPdfUrl || '',
  };

  const hasKYCData = Boolean(
    effectiveSetup.accountHolder ||
    effectiveSetup.bankName ||
    effectiveSetup.bankAccountNo ||
    effectiveSetup.pan ||
    effectiveSetup.panCardUrl ||
    effectiveSetup.backupEmail
  );

  return (
    <div className="flex h-full gap-5 bg-[#eef3f6] p-6 font-sans text-[#2a3e4b] w-full">
      <div className="min-w-0 flex-1">
        {/* Back navigation & Header */}
        <div className="rounded-t-sm border-b border-[#b8c7d0] bg-[#264755] px-6 py-4 text-white shadow-sm flex items-center justify-between">
          <div>
            <button 
              onClick={onClose}
              className="text-xs text-sky-200 hover:text-white font-bold mb-1 flex items-center gap-1 uppercase tracking-wider outline-none"
            >
              ← Back to Organizer Directory
            </button>
            <h1 className="text-[22px] font-semibold tracking-tight">Secure KYC Ledger</h1>
          </div>
          <div className="text-xs text-slate-300 font-normal">
            <span>Home</span> &gt; <span>Organizer Directory</span> &gt; <span className="text-white font-semibold">KYC Details</span>
          </div>
        </div>

        <div className="border-x border-b border-[#d5dee5] bg-[#eef3f6] p-6 space-y-6">
          <div className="bg-white border border-[#d5dee5] rounded-sm shadow-sm overflow-hidden flex flex-col w-full max-w-4xl mx-auto">
            {/* Banner security Alert & Timer */}
            <div className="bg-[#fff9eb] border-b border-[#edd6a1] px-5 py-3 flex justify-between items-center text-[#8f6d1c] shrink-0 text-xs">
              <span className="font-bold flex items-center gap-1.5 uppercase tracking-wider">
                <AlertCircle className="w-4 h-4 text-[#b38f36]" /> SECURE CONSOLE STATUS
              </span>
              <span className="font-black bg-[#edd6a1]/40 px-3 py-1 rounded-sm flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" /> Session Ends: {timeStr}
              </span>
            </div>

            {/* Header */}
            <div className="p-6 border-b border-[#edf1f4] flex justify-between items-center shrink-0">
              <div>
                <h3 className="font-bold text-[#213844] text-base">KYC Document & Bank Ledger</h3>
                <p className="text-[#657c88] text-xs mt-0.5 font-semibold">Verification details for category: {effectiveSetup.category.toUpperCase()}</p>
              </div>
            </div>

            {/* Details */}
            <div className="p-6 space-y-6">
              {!hasKYCData ? (
                <div className="p-8 text-center bg-[#f8fafc] border border-[#dce4e9] rounded-sm space-y-2">
                  <Building2 className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="text-[#657c88] text-xs font-semibold">No KYC configurations have been submitted for {category.toUpperCase()}.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
                  {[
                    { label: 'Bank Account Holder', value: effectiveSetup.accountHolder, field: 'Holder Name' },
                    { label: 'Bank Institution Name', value: effectiveSetup.bankName, field: 'Bank Name' },
                    { label: 'Account Number', value: effectiveSetup.bankAccountNo, field: 'Account Number' },
                    { label: 'IFSC Code', value: effectiveSetup.bankIfsc, field: 'IFSC Code' },
                    { label: 'PAN Identity Code', value: effectiveSetup.pan, field: 'PAN Code' },
                    { label: 'PAN Card Name', value: effectiveSetup.panName, field: 'PAN Name' },
                    { label: 'GSTIN Number', value: effectiveSetup.gstNumber || 'N/A', field: 'GSTIN' },
                    { label: 'Backup Contact Phone', value: effectiveSetup.backupPhone, field: 'Backup Phone' },
                    { label: 'Backup Contact Email', value: effectiveSetup.backupEmail, field: 'Backup Email' },
                    { label: 'PAN Card Document', value: effectiveSetup.panCardUrl, field: 'PAN Card Doc', isUrl: true },
                    {
                      label: 'Merchant Agreement',
                      value: newAdminApi.getOrganizerAgreementPreviewUrl(organizerId, category),
                      field: 'Agreement Doc',
                      isUrl: true,
                    }
                  ].map((row, i) => {
                    if (row.isUrl && !row.value) return null;
                    return (
                      <div key={i} className="flex justify-between items-center pb-3 border-b border-[#edf1f4] text-xs gap-4">
                        <div className="space-y-0.5">
                          <span className="text-[#718794] font-bold uppercase tracking-wider text-[10px] block">{row.label}</span>
                          {row.isUrl ? (
                            <a 
                              href={row.value} 
                              target="_blank" 
                              rel="noopener noreferrer" 
                              className="text-[#1f68b3] hover:underline font-bold"
                            >
                              View Uploaded Document (Secure Link) ↗
                            </a>
                          ) : (
                            <span className="text-[#1f3644] font-semibold select-all">{row.value || '—'}</span>
                          )}
                        </div>
                        {row.value && row.value !== 'N/A' && !row.isUrl && (
                          <button 
                            onClick={() => copyToClipboard(row.value!, row.field)}
                            className="inline-flex items-center gap-1 rounded-sm border border-[#d4dbe0] bg-white px-2.5 py-1 text-[10px] font-bold text-[#506774] hover:bg-[#f6f9fb] transition"
                          >
                            <Copy className="w-3.5 h-3.5" /> Copy
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer actions */}
            <div className="p-4 bg-[#fbfcfd] border-t border-[#edf1f4] flex justify-end shrink-0">
              <button 
                onClick={onClose}
                className="inline-flex h-10 items-center justify-center rounded-sm bg-[#264755] px-6 text-sm font-semibold text-white transition hover:bg-[#203e4b]"
              >
                Finished Review
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────────── */
/* ✏️ EDIT ORGANIZER DETAILS PANEL                                             */
/* ────────────────────────────────────────────────────────────────────────── */

function EditOrganizerPanel({
  organizerId,
  onClose,
  onRefresh
}: {
  organizerId: string;
  onClose: () => void;
  onRefresh: () => void;
}) {
  const [detail, setDetail] = useState<OrganizerDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    try {
      const res = await newAdminApi.getOrganizerDetail(organizerId);
      setDetail(res);
    } catch (err) {
      console.error(err);
      alert('Failed to load organizer configurations');
      onClose();
    } finally {
      setLoading(false);
    }
  }, [organizerId, onClose]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleOrgChange = (field: string, val: string) => {
    setDetail(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        organizer: {
          ...prev.organizer,
          [field]: val
        }
      };
    });
  };

  const handleProfileChange = (field: string, val: string) => {
    setDetail(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        profile: {
          ...prev.profile,
          [field]: val
        }
      };
    });
  };

  const handleSetupChange = (index: number, field: string, val: string) => {
    setDetail(prev => {
      if (!prev) return prev;
      const setups = [...(prev.setups || [])];
      setups[index] = {
        ...setups[index],
        [field]: val
      };
      return {
        ...prev,
        setups
      };
    });
  };

  const handleSave = async () => {
    if (!detail) return;
    setSaving(true);
    try {
      await newAdminApi.updateOrganizer(organizerId, detail);
      alert('Organizer updates successfully applied');
      onRefresh();
      onClose();
    } catch (err: any) {
      alert(err.message || 'Failed to update record');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center py-24 w-full">
        <div className="bg-white p-8 rounded-2xl border border-zinc-200 w-80 text-center space-y-3 shadow-sm">
          <RefreshCw className="animate-spin w-8 h-8 text-zinc-500 mx-auto" />
          <p className="text-zinc-650 text-sm font-semibold">Opening configurations editor...</p>
        </div>
      </div>
    );
  }

  if (!detail) return null;

  return (
    <div className="flex h-full gap-5 bg-[#eef3f6] p-6 font-sans text-[#2a3e4b] w-full">
      <div className="min-w-0 flex-1">
        {/* Back navigation & Header */}
        <div className="rounded-t-sm border-b border-[#b8c7d0] bg-[#264755] px-6 py-4 text-white shadow-sm flex items-center justify-between">
          <div>
            <button 
              onClick={onClose}
              className="text-xs text-sky-200 hover:text-white font-bold mb-1 flex items-center gap-1 uppercase tracking-wider outline-none"
            >
              ← Back to Organizer Directory
            </button>
            <h1 className="text-[22px] font-semibold tracking-tight">Alters & Configurations</h1>
          </div>
          <div className="text-xs text-slate-300 font-normal">
            <span>Home</span> &gt; <span>Organizer Directory</span> &gt; <span className="text-white font-semibold">Configurations</span>
          </div>
        </div>

        <div className="border-x border-b border-[#d5dee5] bg-[#eef3f6] p-6 space-y-6">
          <div className="bg-white border border-[#d5dee5] rounded-sm shadow-sm overflow-hidden flex flex-col w-full max-w-4xl mx-auto">
            {/* Header */}
            <div className="p-6 border-b border-[#edf1f4] flex justify-between items-center shrink-0">
              <div>
                <h3 className="font-bold text-[#213844] text-base uppercase tracking-wide">Alters & Configurations</h3>
                <p className="text-[#657c88] text-xs mt-0.5 font-semibold">Modify merchant login information, address regions, and bank setups.</p>
              </div>
            </div>

            {/* Form Container */}
            <div className="p-6 space-y-6">
              {/* Section 1: Main Login Profile */}
              <div className="space-y-4">
                <h4 className="text-[10px] font-black uppercase tracking-widest text-[#728994] border-b border-[#edf1f4] pb-1.5">A. Core Credentials</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="flex flex-col space-y-1">
                    <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Display Full Name</label>
                    <input 
                      type="text" 
                      value={detail?.organizer?.name || ''} 
                      onChange={e => handleOrgChange('name', e.target.value)}
                      className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                    />
                  </div>
                  <div className="flex flex-col space-y-1">
                    <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Registered Email</label>
                    <input 
                      type="email" 
                      value={detail?.organizer?.email || ''} 
                      onChange={e => handleOrgChange('email', e.target.value)}
                      className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                    />
                  </div>
                  <div className="flex flex-col space-y-1">
                    <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Phone Number</label>
                    <input 
                      type="text" 
                      value={detail?.organizer?.phone || ''} 
                      onChange={e => handleOrgChange('phone', e.target.value)}
                      className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Address profile fields */}
              <div className="space-y-4">
                <h4 className="text-[10px] font-black uppercase tracking-widest text-[#728994] border-b border-[#edf1f4] pb-1.5">B. Contact & Business Addresses</h4>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="flex flex-col space-y-1">
                    <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">District</label>
                    <input 
                      type="text" 
                      value={detail?.profile?.district || ''} 
                      onChange={e => handleProfileChange('district', e.target.value)}
                      className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                    />
                  </div>
                  <div className="flex flex-col space-y-1">
                    <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">State</label>
                    <input 
                      type="text" 
                      value={detail?.profile?.state || ''} 
                      onChange={e => handleProfileChange('state', e.target.value)}
                      className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                    />
                  </div>
                  <div className="flex flex-col space-y-1">
                    <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Country</label>
                    <input 
                      type="text" 
                      value={detail?.profile?.country || ''} 
                      onChange={e => handleProfileChange('country', e.target.value)}
                      className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                    />
                  </div>
                </div>
                <div className="flex flex-col space-y-1">
                  <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Street / Address Line</label>
                  <input 
                    type="text" 
                    value={detail?.profile?.address || ''} 
                    onChange={e => handleProfileChange('address', e.target.value)}
                    className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                  />
                </div>
              </div>

              {/* Section 3: Setups Category Modifiers */}
              {Array.isArray(detail?.setups) && detail.setups.length > 0 && (
                <div className="space-y-4">
                  <h4 className="text-[10px] font-black uppercase tracking-widest text-[#728994] border-b border-[#edf1f4] pb-1.5">C. Financial Onboarding Setups</h4>
                  <div className="grid grid-cols-1 gap-6">
                    {(detail.setups || []).map((setup, idx) => (
                      <div key={setup?.id || idx} className="p-5 border border-[#dce4e9] rounded-sm bg-[#f8fbfd] space-y-4">
                        <div className="flex justify-between items-center">
                          <span className="px-3 py-1 bg-white border border-[#d4dbe0] text-[#506774] rounded-sm text-[9px] font-black uppercase tracking-wider">
                            {setup?.category ? `${setup.category} Setup` : 'Onboarding / Initial Setup'}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                          <div className="flex flex-col space-y-1">
                            <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Holder Name</label>
                            <input 
                              type="text" 
                              value={setup?.accountHolder || ''} 
                              onChange={e => handleSetupChange(idx, 'accountHolder', e.target.value)}
                              className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                            />
                          </div>
                          <div className="flex flex-col space-y-1">
                            <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Bank Name</label>
                            <input 
                              type="text" 
                              value={setup?.bankName || ''} 
                              onChange={e => handleSetupChange(idx, 'bankName', e.target.value)}
                              className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                            />
                          </div>
                          <div className="flex flex-col space-y-1">
                            <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Account Number</label>
                            <input 
                              type="text" 
                              value={setup?.bankAccountNo || ''} 
                              onChange={e => handleSetupChange(idx, 'bankAccountNo', e.target.value)}
                              className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                            />
                          </div>
                          <div className="flex flex-col space-y-1">
                            <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">IFSC Code</label>
                            <input 
                              type="text" 
                              value={setup?.bankIfsc || ''} 
                              onChange={e => handleSetupChange(idx, 'bankIfsc', e.target.value)}
                              className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                            />
                          </div>
                          <div className="flex flex-col space-y-1">
                            <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">PAN ID</label>
                            <input 
                              type="text" 
                              value={setup?.pan || ''} 
                              onChange={e => handleSetupChange(idx, 'pan', e.target.value)}
                              className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                            />
                          </div>
                          <div className="flex flex-col space-y-1">
                            <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">GSTIN</label>
                            <input 
                              type="text" 
                              value={setup?.gstNumber || ''} 
                              onChange={e => handleSetupChange(idx, 'gstNumber', e.target.value)}
                              className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                            />
                          </div>
                          <div className="flex flex-col space-y-1">
                            <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Backup Email</label>
                            <input 
                              type="email" 
                              value={setup?.backupEmail || ''} 
                              onChange={e => handleSetupChange(idx, 'backupEmail', e.target.value)}
                              className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                            />
                          </div>
                          <div className="flex flex-col space-y-1">
                            <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Backup Phone</label>
                            <input 
                              type="text" 
                              value={setup?.backupPhone || ''} 
                              onChange={e => handleSetupChange(idx, 'backupPhone', e.target.value)}
                              className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="p-4 bg-[#fbfcfd] border-t border-[#edf1f4] flex justify-end gap-3 shrink-0">
              <button 
                type="button"
                onClick={onClose}
                className="inline-flex h-10 items-center justify-center rounded-sm border border-[#d4dbe0] px-6 text-sm font-semibold text-[#506774] transition hover:bg-[#f6f9fb]"
              >
                Cancel
              </button>
              <button 
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="inline-flex h-10 items-center justify-center rounded-sm bg-[#0bb35f] hover:bg-[#0a9d54] px-6 text-sm font-semibold text-white transition disabled:opacity-60"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin text-white mr-2" /> : null}
                Apply Alters
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function CreateOrganizerPanel({
  onClose,
  onRefresh
}: {
  onClose: () => void;
  onRefresh: () => void;
}) {
  const [organizer, setOrganizer] = useState({
    name: '',
    email: '',
    phone: '',
  });

  const [profile, setProfile] = useState({
    address: '',
    street: '',
    city: '',
    district: '',
    state: '',
    country: 'India',
  });

  const [selectedVerticals, setSelectedVerticals] = useState({
    events: false,
    play: false,
    dining: false,
  });

  const [setups, setSetups] = useState<Record<string, any>>({
    events: {
      category: 'events',
      orgType: 'individual',
      phone: '',
      bankAccountNo: '',
      bankIfsc: '',
      bankName: '',
      accountHolder: '',
      gstNumber: '',
      pan: '',
      panName: '',
      panCardUrl: '',
      backupEmail: '',
      backupPhone: '',
      panVerified: false,
      verifiedName: '',
      backupVerified: false,
      signature: '',
      signatoryEmail: '',
      signedAt: '',
      signedIP: '',
      agreementPdfUrl: '',
    },
    play: {
      category: 'play',
      orgType: 'individual',
      phone: '',
      bankAccountNo: '',
      bankIfsc: '',
      bankName: '',
      accountHolder: '',
      gstNumber: '',
      pan: '',
      panName: '',
      panCardUrl: '',
      backupEmail: '',
      backupPhone: '',
      panVerified: false,
      verifiedName: '',
      backupVerified: false,
      signature: '',
      signatoryEmail: '',
      signedAt: '',
      signedIP: '',
      agreementPdfUrl: '',
    },
    dining: {
      category: 'dining',
      orgType: 'individual',
      phone: '',
      bankAccountNo: '',
      bankIfsc: '',
      bankName: '',
      accountHolder: '',
      gstNumber: '',
      pan: '',
      panName: '',
      panCardUrl: '',
      backupEmail: '',
      backupPhone: '',
      panVerified: false,
      verifiedName: '',
      backupVerified: false,
      signature: '',
      signatoryEmail: '',
      signedAt: '',
      signedIP: '',
      agreementPdfUrl: '',
    },
  });

  const [activeSetupTab, setActiveSetupTab] = useState<'events' | 'play' | 'dining'>('events');
  const [saving, setSaving] = useState(false);

  const handleOrgChange = (field: string, val: string) => {
    setOrganizer(prev => ({ ...prev, [field]: val }));
  };

  const handleProfileChange = (field: string, val: string) => {
    setProfile(prev => ({ ...prev, [field]: val }));
  };

  const handleSetupChange = (vertical: 'events' | 'play' | 'dining', field: string, val: any) => {
    setSetups(prev => ({
      ...prev,
      [vertical]: {
        ...prev[vertical],
        [field]: val
      }
    }));
  };

  const handleSave = async () => {
    if (!organizer.email && !organizer.phone) {
      alert('Either Email or Phone number is required');
      return;
    }
    setSaving(true);
    try {
      const selectedCategories: string[] = [];
      const payloadSetups: any[] = [];
      if (selectedVerticals.events) {
        selectedCategories.push('events');
        payloadSetups.push(setups.events);
      }
      if (selectedVerticals.play) {
        selectedCategories.push('play');
        payloadSetups.push(setups.play);
      }
      if (selectedVerticals.dining) {
        selectedCategories.push('dining');
        payloadSetups.push(setups.dining);
      }

      const payload = {
        organizer: {
          ...organizer,
          organizerCategory: selectedCategories,
        },
        profile,
        setups: payloadSetups,
      };

      await newAdminApi.createOrganizer(payload);
      alert('Organizer account successfully created');
      onRefresh();
      onClose();
    } catch (err: any) {
      alert(err.message || 'Failed to create record');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-full gap-5 bg-[#eef3f6] p-6 font-sans text-[#2a3e4b] w-full">
      <div className="min-w-0 flex-1">
        {/* Back navigation & Header */}
        <div className="rounded-t-sm border-b border-[#b8c7d0] bg-[#264755] px-6 py-4 text-white shadow-sm flex items-center justify-between">
          <div>
            <button 
              onClick={onClose}
              className="text-xs text-sky-200 hover:text-white font-bold mb-1 flex items-center gap-1 uppercase tracking-wider outline-none"
            >
              ← Back to Organizer Directory
            </button>
            <h1 className="text-[22px] font-semibold tracking-tight">Create Organizer Account</h1>
          </div>
          <div className="text-xs text-slate-300 font-normal">
            <span>Home</span> &gt; <span>Organizer Directory</span> &gt; <span className="text-white font-semibold">New Organizer</span>
          </div>
        </div>

        <div className="border-x border-b border-[#d5dee5] bg-[#eef3f6] p-6 space-y-6">
          <div className="bg-white border border-[#d5dee5] rounded-sm shadow-sm overflow-hidden flex flex-col w-full max-w-4xl mx-auto">
            {/* Header */}
            <div className="p-6 border-b border-[#edf1f4] flex justify-between items-center shrink-0">
              <div>
                <h3 className="font-bold text-[#213844] text-base uppercase tracking-wide">Register New Merchant</h3>
                <p className="text-[#657c88] text-xs mt-0.5 font-semibold">Input primary details, vertical category permissions, and financial information.</p>
              </div>
            </div>

            {/* Form Container */}
            <div className="p-6 space-y-6">
              {/* Section 1: Main Login Profile */}
              <div className="space-y-4">
                <h4 className="text-[10px] font-black uppercase tracking-widest text-[#728994] border-b border-[#edf1f4] pb-1.5">A. Core Credentials</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="flex flex-col space-y-1">
                    <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Display Full Name (Auto-synced with PAN Name)</label>
                    <input 
                      type="text" 
                      placeholder="e.g. John Doe"
                      value={organizer.name} 
                      onChange={e => handleOrgChange('name', e.target.value)}
                      className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                    />
                  </div>
                  <div className="flex flex-col space-y-1">
                    <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Primary Email Address</label>
                    <input 
                      type="email" 
                      placeholder="e.g. john@example.com"
                      value={organizer.email} 
                      onChange={e => handleOrgChange('email', e.target.value)}
                      className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                    />
                  </div>
                  <div className="flex flex-col space-y-1">
                    <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Phone Number</label>
                    <input 
                      type="text" 
                      placeholder="e.g. 9876543210"
                      value={organizer.phone} 
                      onChange={e => handleOrgChange('phone', e.target.value)}
                      className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                    />
                  </div>
                  <div className="flex flex-col space-y-1 justify-end pb-1">
                    <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591] mb-2">Category Verticals Enablement</label>
                    <div className="flex items-center gap-4 text-xs font-semibold">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input 
                          type="checkbox" 
                          checked={selectedVerticals.events} 
                          onChange={e => setSelectedVerticals(prev => ({ ...prev, events: e.target.checked }))}
                        />
                        Events
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input 
                          type="checkbox" 
                          checked={selectedVerticals.play} 
                          onChange={e => setSelectedVerticals(prev => ({ ...prev, play: e.target.checked }))}
                        />
                        Play
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input 
                          type="checkbox" 
                          checked={selectedVerticals.dining} 
                          onChange={e => setSelectedVerticals(prev => ({ ...prev, dining: e.target.checked }))}
                        />
                        Dining
                      </label>
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 2: Address profile fields */}
              <div className="space-y-4">
                <h4 className="text-[10px] font-black uppercase tracking-widest text-[#728994] border-b border-[#edf1f4] pb-1.5">B. Contact & Business Addresses</h4>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="flex flex-col space-y-1">
                    <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">District</label>
                    <input 
                      type="text" 
                      placeholder="e.g. Chennai"
                      value={profile.district} 
                      onChange={e => handleProfileChange('district', e.target.value)}
                      className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                    />
                  </div>
                  <div className="flex flex-col space-y-1">
                    <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">State</label>
                    <input 
                      type="text" 
                      placeholder="e.g. Tamil Nadu"
                      value={profile.state} 
                      onChange={e => handleProfileChange('state', e.target.value)}
                      className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                    />
                  </div>
                  <div className="flex flex-col space-y-1">
                    <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Country</label>
                    <input 
                      type="text" 
                      value={profile.country} 
                      onChange={e => handleProfileChange('country', e.target.value)}
                      className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                    />
                  </div>
                </div>
                <div className="flex flex-col space-y-1">
                  <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Street / Address Line</label>
                  <input 
                    type="text" 
                    placeholder="e.g. 123 Main Street"
                    value={profile.address} 
                    onChange={e => handleProfileChange('address', e.target.value)}
                    className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                  />
                </div>
              </div>

              {/* Section 3: Setups Category Modifiers */}
              {(selectedVerticals.events || selectedVerticals.play || selectedVerticals.dining) && (
                <div className="space-y-4">
                  <h4 className="text-[10px] font-black uppercase tracking-widest text-[#728994] border-b border-[#edf1f4] pb-1.5">C. Financial Onboarding Setups</h4>
                  
                  {/* Category Tabs switcher */}
                  <div className="flex border-b border-[#edf1f4]">
                    {selectedVerticals.events && (
                      <button 
                        type="button" 
                        onClick={() => setActiveSetupTab('events')}
                        className={`px-4 py-2 text-xs font-bold uppercase border-b-2 transition ${activeSetupTab === 'events' ? 'border-[#264755] text-[#264755]' : 'border-transparent text-[#718794]'}`}
                      >
                        Events Setup
                      </button>
                    )}
                    {selectedVerticals.play && (
                      <button 
                        type="button" 
                        onClick={() => setActiveSetupTab('play')}
                        className={`px-4 py-2 text-xs font-bold uppercase border-b-2 transition ${activeSetupTab === 'play' ? 'border-[#264755] text-[#264755]' : 'border-transparent text-[#718794]'}`}
                      >
                        Play Setup
                      </button>
                    )}
                    {selectedVerticals.dining && (
                      <button 
                        type="button" 
                        onClick={() => setActiveSetupTab('dining')}
                        className={`px-4 py-2 text-xs font-bold uppercase border-b-2 transition ${activeSetupTab === 'dining' ? 'border-[#264755] text-[#264755]' : 'border-transparent text-[#718794]'}`}
                      >
                        Dining Setup
                      </button>
                    )}
                  </div>

                  {/* Render active setup tab */}
                  {['events', 'play', 'dining'].map(v => {
                    if (v !== activeSetupTab) return null;
                    const setup = setups[v];
                    return (
                      <div key={v} className="p-5 border border-[#dce4e9] rounded-sm bg-[#f8fbfd] space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                          <div className="flex flex-col space-y-1">
                            <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Holder Name</label>
                            <input 
                              type="text" 
                              value={setup.accountHolder} 
                              onChange={e => handleSetupChange(activeSetupTab, 'accountHolder', e.target.value)}
                              className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                            />
                          </div>
                          <div className="flex flex-col space-y-1">
                            <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Bank Name</label>
                            <input 
                              type="text" 
                              value={setup.bankName} 
                              onChange={e => handleSetupChange(activeSetupTab, 'bankName', e.target.value)}
                              className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                            />
                          </div>
                          <div className="flex flex-col space-y-1">
                            <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Account Number</label>
                            <input 
                              type="text" 
                              value={setup.bankAccountNo} 
                              onChange={e => handleSetupChange(activeSetupTab, 'bankAccountNo', e.target.value)}
                              className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                            />
                          </div>
                          <div className="flex flex-col space-y-1">
                            <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">IFSC Code</label>
                            <input 
                              type="text" 
                              value={setup.bankIfsc} 
                              onChange={e => handleSetupChange(activeSetupTab, 'bankIfsc', e.target.value)}
                              className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                            />
                          </div>
                          <div className="flex flex-col space-y-1">
                            <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">PAN Card Number</label>
                            <input 
                              type="text" 
                              value={setup.pan} 
                              onChange={e => handleSetupChange(activeSetupTab, 'pan', e.target.value)}
                              className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                            />
                          </div>
                          <div className="flex flex-col space-y-1">
                            <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">PAN Card Name</label>
                            <input 
                              type="text" 
                              value={setup.panName} 
                              onChange={e => handleSetupChange(activeSetupTab, 'panName', e.target.value)}
                              className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                            />
                          </div>
                          <div className="flex flex-col space-y-1">
                            <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">GSTIN Number</label>
                            <input 
                              type="text" 
                              value={setup.gstNumber} 
                              onChange={e => handleSetupChange(activeSetupTab, 'gstNumber', e.target.value)}
                              className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                            />
                          </div>
                          <div className="flex flex-col space-y-1">
                            <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">PAN Card Image URL</label>
                            <input 
                              type="text" 
                              placeholder="https://cloudinary.com/..."
                              value={setup.panCardUrl} 
                              onChange={e => handleSetupChange(activeSetupTab, 'panCardUrl', e.target.value)}
                              className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                            />
                          </div>
                          <div className="flex flex-col space-y-1">
                            <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Backup Email</label>
                            <input 
                              type="email" 
                              value={setup.backupEmail} 
                              onChange={e => handleSetupChange(activeSetupTab, 'backupEmail', e.target.value)}
                              className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                            />
                          </div>
                          <div className="flex flex-col space-y-1">
                            <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Backup Phone</label>
                            <input 
                              type="text" 
                              value={setup.backupPhone} 
                              onChange={e => handleSetupChange(activeSetupTab, 'backupPhone', e.target.value)}
                              className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                            />
                          </div>

                          <div className="flex items-center gap-4 text-xs font-semibold md:col-span-2 pt-2 border-t border-[#edf1f4]">
                            <label className="flex items-center gap-1.5 cursor-pointer">
                              <input 
                                type="checkbox" 
                                checked={setup.panVerified} 
                                onChange={e => handleSetupChange(activeSetupTab, 'panVerified', e.target.checked)}
                              />
                              PAN Identity Checked / Verified
                            </label>
                            <label className="flex items-center gap-1.5 cursor-pointer">
                              <input 
                                type="checkbox" 
                                checked={setup.backupVerified} 
                                onChange={e => handleSetupChange(activeSetupTab, 'backupVerified', e.target.checked)}
                              />
                              Backup Contacts Verified
                            </label>
                          </div>

                          <div className="flex flex-col space-y-1 md:col-span-2 pt-2 border-t border-[#edf1f4]">
                            <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">PAN Verified Full Name (Auto-updates organizer name if set)</label>
                            <input 
                              type="text" 
                              placeholder="e.g. John Doe & Co"
                              value={setup.verifiedName} 
                              onChange={e => {
                                handleSetupChange(activeSetupTab, 'verifiedName', e.target.value);
                                if (e.target.value) {
                                  handleOrgChange('name', e.target.value);
                                }
                              }}
                              className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                            />
                          </div>

                          {/* Agreement info */}
                          <div className="flex flex-col space-y-4 md:col-span-2 pt-2 border-t border-[#edf1f4]">
                            <h5 className="text-[10px] font-bold uppercase tracking-wide text-[#718794]">Merchant Agreement Details</h5>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                              <div className="flex flex-col space-y-1">
                                <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Signature Metadata</label>
                                <input 
                                  type="text" 
                                  value={setup.signature} 
                                  onChange={e => handleSetupChange(activeSetupTab, 'signature', e.target.value)}
                                  className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                                />
                              </div>
                              <div className="flex flex-col space-y-1">
                                <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Signatory Email</label>
                                <input 
                                  type="email" 
                                  value={setup.signatoryEmail} 
                                  onChange={e => handleSetupChange(activeSetupTab, 'signatoryEmail', e.target.value)}
                                  className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                                />
                              </div>
                              <div className="flex flex-col space-y-1">
                                <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Signed At</label>
                                <input 
                                  type="text" 
                                  placeholder="e.g. 2026-07-16 10:30:00"
                                  value={setup.signedAt} 
                                  onChange={e => handleSetupChange(activeSetupTab, 'signedAt', e.target.value)}
                                  className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                                />
                              </div>
                              <div className="flex flex-col space-y-1">
                                <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Signed IP</label>
                                <input 
                                  type="text" 
                                  placeholder="e.g. 192.168.1.1"
                                  value={setup.signedIP} 
                                  onChange={e => handleSetupChange(activeSetupTab, 'signedIP', e.target.value)}
                                  className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                                />
                              </div>
                            </div>
                            <div className="flex flex-col space-y-1">
                              <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Agreement PDF URL</label>
                              <input 
                                type="text" 
                                value={setup.agreementPdfUrl} 
                                onChange={e => handleSetupChange(activeSetupTab, 'agreementPdfUrl', e.target.value)}
                                className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644] font-semibold"
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="p-4 bg-[#fbfcfd] border-t border-[#edf1f4] flex justify-end gap-3 shrink-0">
              <button 
                type="button"
                onClick={onClose}
                className="inline-flex h-10 items-center justify-center rounded-sm border border-[#d4dbe0] px-6 text-sm font-semibold text-[#506774] transition hover:bg-[#f6f9fb]"
              >
                Cancel
              </button>
              <button 
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="inline-flex h-10 items-center justify-center rounded-sm bg-[#0bb35f] hover:bg-[#0a9d54] px-6 text-sm font-semibold text-white transition disabled:opacity-60"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin text-white mr-2" /> : null}
                Create Account
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
