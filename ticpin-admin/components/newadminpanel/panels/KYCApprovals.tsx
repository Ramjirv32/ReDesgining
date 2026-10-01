'use client';

import Image from 'next/image';
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Download,
  Loader2,
  Save,
  Search,
  ShieldCheck,
  Upload,
  X,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

import { newAdminApi, OrganizerDetail, OrganizerListItem, uploadAdminMedia } from '@/lib/api/admin';
import { formatDateTimeTo12Hour } from '@/lib/utils';

type CategoryFilter = 'all' | 'events' | 'play' | 'dining';

type SetupRecord = OrganizerDetail['setups'][number];

type FilterDraft = {
  search: string;
  category: CategoryFilter;
  dateFrom: string;
  dateTo: string;
};

function getPendingCategories(item: OrganizerListItem) {
  if (!item) return [];
  return Object.entries(item?.categoryStatus || {})
    .filter(([, status]) => status === 'pending')
    .map(([category]) => category);
}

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

export default function KYCApprovalsPanel() {
  const [requests, setRequests] = useState<OrganizerListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedOrganizer, setSelectedOrganizer] = useState<OrganizerDetail | null>(null);
  const [selectedSetupIndex, setSelectedSetupIndex] = useState(0);
  const [editedSetup, setEditedSetup] = useState<SetupRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [panPreviewUrl, setPanPreviewUrl] = useState('');
  const [panLoading, setPanLoading] = useState(false);
  const [agreementPreviewUrl, setAgreementPreviewUrl] = useState('');
  const [filters, setFilters] = useState<FilterDraft>({
    search: '',
    category: 'all',
    dateFrom: '',
    dateTo: '',
  });
  const [appliedFilters, setAppliedFilters] = useState<FilterDraft>({
    search: '',
    category: 'all',
    dateFrom: '',
    dateTo: '',
  });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [totalRecords, setTotalRecords] = useState(0);

  const loadRequests = async (pageNum = page) => {
    setLoading(true);
    setError(null);
    try {
      const filterObj = {
        search: appliedFilters.search,
        vertical: appliedFilters.category === 'all' ? undefined : appliedFilters.category,
        dateFrom: appliedFilters.dateFrom || undefined,
        dateTo: appliedFilters.dateTo || undefined,
        status: 'pending',
      };
      const response = await newAdminApi.listOrganizers(pageNum, pageSize, filterObj);
      setRequests(response?.data || []);
      setTotalRecords(response?.total || 0);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Failed to load KYC approvals');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRequests(page);
  }, [appliedFilters, page, pageSize]);

  const totalPages = Math.max(1, Math.ceil(totalRecords / pageSize));
  const pageItems = requests;

  const handleApplyFilters = () => {
    setAppliedFilters(filters);
    setPage(1);
  };

  const handleResetFilters = () => {
    const emptyFilters: FilterDraft = { search: '', category: 'all', dateFrom: '', dateTo: '' };
    setFilters(emptyFilters);
    setAppliedFilters(emptyFilters);
    setPage(1);
  };

  const handleSelectOrganizer = async (organizerId: string) => {
    setError(null);
    setMessage(null);
    setAgreementPreviewUrl('');
    setPanPreviewUrl('');
    try {
      const detail = await newAdminApi.getOrganizerDetail(organizerId);
      if (!detail || !Array.isArray(detail.setups)) {
        throw new Error('Organizer details or setups are missing/invalid');
      }
      const firstPendingIndex = detail.setups.findIndex(setup => {
        if (!setup?.category) return false;
        const status = detail.organizer?.categoryStatus?.[setup.category];
        return status === 'pending';
      });
      const nextIndex = firstPendingIndex >= 0 ? firstPendingIndex : detail.setups.findIndex(s => s?.category !== '');
      const finalIndex = nextIndex >= 0 ? nextIndex : 0;
      setSelectedOrganizer(detail);
      setSelectedSetupIndex(finalIndex);
      setEditedSetup(detail.setups[finalIndex] ? { ...detail.setups[finalIndex] } : null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Failed to load organizer details');
    }
  };

  const handleSaveChanges = async () => {
    if (!selectedOrganizer || !editedSetup || !Array.isArray(selectedOrganizer.setups)) return;

    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const updatedSetups = selectedOrganizer.setups.map((setup, index) =>
        index === selectedSetupIndex ? { ...setup, ...editedSetup } : setup
      );

      await newAdminApi.updateOrganizer(selectedOrganizer.organizer?.id, {
        organizer: selectedOrganizer.organizer,
        profile: selectedOrganizer.profile,
        setups: updatedSetups,
      });

      const refreshed = await newAdminApi.getOrganizerDetail(selectedOrganizer.organizer?.id);
      if (!refreshed || !Array.isArray(refreshed.setups)) {
        throw new Error('Organizer details or setups are missing/invalid after refresh');
      }
      const nextIndex = Math.min(selectedSetupIndex, Math.max(0, refreshed.setups.length - 1));
      setSelectedOrganizer(refreshed);
      setSelectedSetupIndex(nextIndex);
      setEditedSetup(refreshed.setups[nextIndex] ? { ...refreshed.setups[nextIndex] } : null);
      setMessage('Organizer onboarding details updated successfully');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Failed to save changes');
    } finally {
      setSaving(false);
    }
  };

  const handleApprovalAction = async (status: 'approved' | 'rejected') => {
    if (!selectedOrganizer || !editedSetup || !Array.isArray(selectedOrganizer.setups)) return;

    let reason: string | undefined = undefined;
    if (status === 'rejected') {
      const inputReason = window.prompt('Please enter a reason for rejecting this KYC application (optional):');
      if (inputReason === null) {
        return; // Cancelled
      }
      reason = inputReason.trim() || undefined;
    }

    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const updatedSetups = selectedOrganizer.setups.map((setup, index) =>
        index === selectedSetupIndex ? { ...setup, ...editedSetup } : setup
      );

      await newAdminApi.updateOrganizer(selectedOrganizer.organizer?.id, {
        organizer: selectedOrganizer.organizer,
        profile: selectedOrganizer.profile,
        setups: updatedSetups,
      });

      await newAdminApi.updateCategoryStatus(selectedOrganizer.organizer?.id, editedSetup.category, status, reason);

      setMessage(`Category ${editedSetup.category} marked as ${status}`);
      setSelectedOrganizer(null);
      setEditedSetup(null);
      await loadRequests();
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Failed to update approval status');
    } finally {
      setSaving(false);
    }
  };

  const handlePanPreview = async () => {
    if (!selectedOrganizer || !selectedOrganizer.organizer?.id) return;
    setPanLoading(true);
    setError(null);
    try {
      const response = await newAdminApi.getOrganizerPanCard(selectedOrganizer.organizer.id);
      setPanPreviewUrl(response.url);
      window.open(response.url, '_blank');
    } catch (previewError) {
      setError(previewError instanceof Error ? previewError.message : 'Failed to fetch PAN preview');
    } finally {
      setPanLoading(false);
    }
  };

  const handlePanReupload = async (file: File | null) => {
    if (!selectedOrganizer || !selectedOrganizer.organizer?.id || !file) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await newAdminApi.uploadOrganizerPanCard(selectedOrganizer.organizer.id, file);
      const refreshed = await newAdminApi.getOrganizerDetail(selectedOrganizer.organizer.id);
      if (!refreshed || !Array.isArray(refreshed.setups)) {
        throw new Error('Organizer details or setups are missing/invalid after refresh');
      }
      const nextIndex = Math.min(selectedSetupIndex, Math.max(0, refreshed.setups.length - 1));
      setSelectedOrganizer(refreshed);
      setSelectedSetupIndex(nextIndex);
      setEditedSetup(refreshed.setups[nextIndex] ? { ...refreshed.setups[nextIndex] } : null);
      setPanPreviewUrl('');
      setMessage('PAN card reuploaded successfully');
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Failed to upload PAN card');
    } finally {
      setSaving(false);
    }
  };

  const handleAgreementReplace = async (file: File | null) => {
    if (!selectedOrganizer || !selectedOrganizer.organizer?.id || !editedSetup || !file || !Array.isArray(selectedOrganizer.setups)) return;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const uploadedUrl = await uploadAdminMedia(file);
      const updatedSetup = { ...editedSetup, agreementPdfUrl: uploadedUrl };
      const updatedSetups = selectedOrganizer.setups.map((setup, index) =>
        index === selectedSetupIndex ? updatedSetup : setup
      );

      await newAdminApi.updateOrganizer(selectedOrganizer.organizer.id, {
        organizer: selectedOrganizer.organizer,
        profile: selectedOrganizer.profile,
        setups: updatedSetups,
      });

      setEditedSetup(updatedSetup);
      setSelectedOrganizer({
        ...selectedOrganizer,
        setups: updatedSetups,
      });
      setAgreementPreviewUrl(uploadedUrl);
      setMessage('Agreement PDF replaced successfully');
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Failed to replace agreement PDF');
    } finally {
      setSaving(false);
    }
  };

  const currentAgreementUrl =
    agreementPreviewUrl ||
    (selectedOrganizer && selectedOrganizer.organizer?.id && editedSetup
      ? newAdminApi.getOrganizerAgreementPreviewUrl(selectedOrganizer.organizer.id, editedSetup.category)
      : '');

  const showingStart = totalRecords === 0 ? 0 : (page - 1) * pageSize + 1;
  const showingEnd = totalRecords === 0 ? 0 : Math.min(page * pageSize, totalRecords);

  const selectedInitial = useMemo(() => {
    if (!selectedOrganizer?.organizer?.name && !selectedOrganizer?.organizer?.email) return 'U';
    return (selectedOrganizer?.organizer?.name || selectedOrganizer?.organizer?.email || 'U').charAt(0).toUpperCase();
  }, [selectedOrganizer]);

  return (
    <div className="flex h-full gap-5 bg-[#eef3f6] p-6 font-sans text-[#2a3e4b]">
      {/* Left side list panel */}
      <div className="min-w-0 flex-1">
        <div className="rounded-t-sm border-b border-[#b8c7d0] bg-[#264755] px-6 py-4 text-white shadow-sm">
          <div className="flex items-center justify-between gap-4">
            <h1 className="text-[22px] font-semibold tracking-tight">KYC Approvals Queue</h1>
          </div>
        </div>

        <div className="space-y-5 border-x border-b border-[#d5dee5] bg-[#eef3f6] p-5">
          {/* Filters Card */}
          <div className="rounded-md border border-[#d9e1e6] bg-white p-4 shadow-sm">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7f96a2]" />
                <input
                  type="text"
                  placeholder="Search Merchant"
                  value={filters.search}
                  onChange={e => setFilters(prev => ({ ...prev, search: e.target.value }))}
                  className="h-12 w-full rounded-sm border border-[#d4dbe0] pl-10 pr-4 text-sm outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644]"
                />
              </div>

              <select
                value={filters.category}
                onChange={e => setFilters(prev => ({ ...prev, category: e.target.value as CategoryFilter }))}
                className="h-12 rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644]"
              >
                <option value="all">All Categories</option>
                <option value="events">Events</option>
                <option value="play">Play</option>
                <option value="dining">Dining</option>
              </select>

              <div className="relative">
                <input
                  type="date"
                  value={filters.dateFrom}
                  onChange={e => setFilters(prev => ({ ...prev, dateFrom: e.target.value }))}
                  className="h-12 w-full rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644]"
                />
              </div>

              <div className="relative">
                <input
                  type="date"
                  value={filters.dateTo}
                  onChange={e => setFilters(prev => ({ ...prev, dateTo: e.target.value }))}
                  className="h-12 w-full rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263] bg-white text-[#1f3644]"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleApplyFilters}
                  className="inline-flex h-12 flex-1 items-center justify-center rounded-sm bg-[#264755] px-4 text-sm font-semibold text-white transition hover:bg-[#203e4b]"
                >
                  Search
                </button>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="inline-flex h-12 items-center justify-center rounded-sm border border-[#d4dbe0] px-4 text-sm font-semibold text-[#506774] transition hover:bg-[#f6f9fb]"
                >
                  Reset
                </button>
              </div>
            </div>
          </div>

          {message ? (
            <div className="rounded-sm border border-[#b9dfcc] bg-[#f1faf4] px-4 py-3 text-sm text-[#256245] flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#0bb35f]" />
              <span>{message}</span>
            </div>
          ) : null}

          {error ? (
            <div className="rounded-sm border border-[#efc6c6] bg-[#fff5f5] px-4 py-3 text-sm text-[#af4242] flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-[#bf4d4d]" />
              <span>{error}</span>
            </div>
          ) : null}

          <div className="text-sm text-[#455d69]">
            Showing {showingStart} - {showingEnd} of {totalRecords} records
          </div>

          <div className="overflow-hidden rounded-sm border border-[#d3dde4] bg-white shadow-sm">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-[#fbfcfd] text-[#213844]">
                <tr className="border-b border-[#e2e8ec]">
                  <th className="px-3 py-4 font-semibold">S.No.</th>
                  <th className="px-3 py-4 font-semibold">Organizer Details</th>
                  <th className="px-3 py-4 font-semibold">Contact</th>
                  <th className="px-3 py-4 font-semibold">Pending Verticals</th>
                  <th className="px-3 py-4 font-semibold">Submitted Date</th>
                  <th className="px-3 py-4 font-semibold">Status</th>
                  <th className="px-3 py-4 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-14 text-center text-sm text-[#657c88]">
                      <span className="inline-flex items-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin text-[#0f61ad]" />
                        Loading queue...
                      </span>
                    </td>
                  </tr>
                ) : pageItems.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-14 text-center text-sm text-[#657c88]">
                      No pending KYC requests found.
                    </td>
                  </tr>
                ) : (
                  pageItems.map((request, index) => {
                    const pendingCategories = getPendingCategories(request);
                    return (
                      <tr key={`${request?.id || 'req'}-${index}`} className="border-b border-[#edf1f4] align-top hover:bg-[#fafcfd]">
                        <td className="px-3 py-4 text-[#24404d]">{(page - 1) * pageSize + index + 1}</td>
                        <td className="px-3 py-4">
                          <div className="font-semibold text-[#23404d]">{request?.name || 'Unnamed Organizer'}</div>
                          <div className="mt-1 text-xs text-[#7b8f9c]">{request?.email || ''}</div>
                          <div className="mt-1 text-[10px] text-[#93a6b2] font-semibold uppercase tracking-wider">ID: {request?.id || ''}</div>
                        </td>
                        <td className="px-3 py-4 text-[#405864]">{request?.phone || '-'}</td>
                        <td className="px-3 py-4">
                          <div className="flex flex-wrap gap-1.5 mt-1">
                            {pendingCategories.map(cat => (
                              <span
                                key={cat}
                                className="px-2 py-0.5 bg-white border border-[#d6e0e8] text-slate-600 rounded text-[9px] font-black uppercase tracking-wider"
                              >
                                {cat}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-3 py-4 text-[#405864]">{request?.createdAt ? formatDateTimeTo12Hour(request.createdAt) : '—'}</td>
                        <td className="px-3 py-4">
                          <span className="rounded-sm bg-[#fff5d8] border border-[#ffe09e] text-[#8b6c12] px-2 py-1 text-[11px] font-semibold uppercase tracking-wide">
                            Pending
                          </span>
                        </td>
                        <td className="px-3 py-4">
                          <button
                            type="button"
                            onClick={() => request?.id && handleSelectOrganizer(request.id)}
                            className="text-sm font-medium text-[#1f68b3] transition hover:text-[#0f4d89]"
                          >
                            Review
                          </button>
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
                      setPage(prevPage);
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
                          setPage(Number(p));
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
                      setPage(nextPage);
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

      {/* Right side slide-over/detail drawer */}
      {selectedOrganizer && editedSetup && (
        <aside className="w-[320px] shrink-0 overflow-hidden rounded-sm border border-[#d5dee5] bg-white shadow-sm flex flex-col animate-fade-in">
          <div className="border-b border-[#d9e1e6] bg-[#fbfcfd] px-5 py-4 shrink-0">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.24em] text-[#728994]">KYC Workspace</div>
                <h2 className="mt-1 text-lg font-semibold text-[#213844]">
                  Merchant Review
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedOrganizer(null);
                  setEditedSetup(null);
                }}
                className="rounded-sm border border-[#d5dee5] p-2 text-[#65808d] transition hover:bg-[#f4f7f9]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            <div className="rounded-sm border border-[#dce4e9] bg-[#f8fbfd] p-4 shrink-0">
              <div className="flex items-center gap-3">
                {selectedOrganizer?.profile?.profilePhoto ? (
                  <div className="h-12 w-12 rounded-full overflow-hidden border border-slate-200 shrink-0">
                    <Image
                      src={selectedOrganizer.profile.profilePhoto}
                      alt={selectedOrganizer?.organizer?.name || selectedOrganizer?.organizer?.email}
                      width={48}
                      height={48}
                      className="h-full w-full object-cover"
                    />
                  </div>
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#0f61ad]/10 text-base font-black text-[#0f61ad] shrink-0">
                    {(selectedOrganizer?.organizer?.name || selectedOrganizer?.organizer?.email || 'A').charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold text-[#213844] truncate uppercase">
                    {selectedOrganizer?.organizer?.name || 'Unnamed Organizer'}
                  </h3>
                  <p className="text-xs text-[#58707d] truncate select-all">
                    {selectedOrganizer?.organizer?.email || ''}
                  </p>
                </div>
              </div>
            </div>
 
            {(selectedOrganizer?.setups?.filter(s => s?.category !== '') || []).length > 1 && (
              <div className="flex gap-1.5 pb-2 overflow-x-auto shrink-0 border-b border-slate-100">
                {selectedOrganizer.setups.map((setup, index) => {
                  if (!setup?.category) return null;
                  return (
                    <button
                      key={setup?.id || index}
                      type="button"
                      onClick={() => {
                        setSelectedSetupIndex(index);
                        setEditedSetup({ ...setup });
                        setPanPreviewUrl('');
                        setAgreementPreviewUrl('');
                      }}
                      className={`rounded-sm border px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider transition shrink-0 ${
                        index === selectedSetupIndex
                          ? 'border-[#264755] bg-[#264755] text-white'
                          : 'border-[#d5dee5] bg-white text-[#4d6572] hover:bg-[#f5f8fa]'
                      }`}
                    >
                      {setup.category}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="space-y-4">
              <div className="text-[10px] font-black uppercase tracking-widest text-[#728994] border-b border-slate-150 pb-1.5">
                Attributes ({editedSetup?.category?.toUpperCase() || 'GENERAL'})
              </div>
              <div className="space-y-4">
                {([
                  ['Category', editedSetup?.category, true],
                  ['Organisation Type', editedSetup?.orgType],
                  ['Phone', editedSetup?.phone],
                  ['Backup Email', editedSetup?.backupEmail],
                  ['Backup Phone', editedSetup?.backupPhone],
                  ['PAN Name', editedSetup?.panName],
                  ['PAN Number', editedSetup?.pan],
                  ['GST Number', editedSetup?.gstNumber],
                  ['Account Holder', editedSetup?.accountHolder],
                  ['Account Number', editedSetup?.bankAccountNo],
                  ['IFSC', editedSetup?.bankIfsc],
                  ['Bank Name', editedSetup?.bankName],
                  ['Signed At', editedSetup?.signedAt, true],
                  ['Signatory Email', editedSetup?.signatoryEmail, true],
                  ['Signed IP', editedSetup?.signedIP, true],
                ] as [string, string | undefined, boolean?][]).map(([label, value, readonly]) => (
                  <div key={label} className="space-y-1">
                    <label className="block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">{label}</label>
                    <input
                      type="text"
                      value={label === 'Signed At' && value ? formatDateTimeTo12Hour(value) : String(value || '')}
                      disabled={!!readonly}
                      onChange={e => setEditedSetup(prev => (prev ? { ...prev, [fieldKeyFromLabel(label)]: e.target.value } : prev))}
                      className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] disabled:bg-[#f7fafc] font-semibold text-[#1f3644]"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-4 pt-2">
              <div className="text-[10px] font-black uppercase tracking-widest text-[#728994] border-b border-slate-150 pb-1.5">
                Onboarding Documents
              </div>

              {/* PAN File */}
              <div className="rounded-sm border border-[#dce4e9] bg-[#f8fbfd] p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#46606d]">PAN Card Attachment</span>
                  <button
                    type="button"
                    onClick={handlePanPreview}
                    disabled={panLoading}
                    className="text-[#1f68b3] font-bold hover:underline disabled:opacity-50"
                  >
                    {panLoading ? 'Fetching...' : 'Open Attachment'}
                  </button>
                </div>
                <div className="flex pt-1">
                  <label className="w-full inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-sm bg-[#264755] hover:bg-[#203e4b] py-2 text-xs font-bold text-white transition shadow-sm">
                    <Upload className="h-3.5 w-3.5" />
                    Replace PAN Document
                    <input type="file" accept=".jpg,.jpeg,.png,.pdf" className="hidden" onChange={e => handlePanReupload(e.target.files?.[0] ?? null)} />
                  </label>
                </div>
              </div>

              {/* Agreement File */}
              <div className="rounded-sm border border-[#dce4e9] bg-[#f8fbfd] p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#46606d]">Merchant Agreement</span>
                  {currentAgreementUrl ? (
                    <a
                      href={currentAgreementUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[#1f68b3] font-bold hover:underline"
                    >
                      Open PDF File
                    </a>
                  ) : (
                    <span className="text-slate-400 font-semibold italic">Not uploaded</span>
                  )}
                </div>
                <div className="flex pt-1">
                  <label className="w-full inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-sm bg-[#264755] hover:bg-[#203e4b] py-2 text-xs font-bold text-white transition shadow-sm">
                    <Upload className="h-3.5 w-3.5" />
                    Replace Agreement File
                    <input type="file" accept=".pdf,.jpg,.jpeg,.png" className="hidden" onChange={e => handleAgreementReplace(e.target.files?.[0] ?? null)} />
                  </label>
                </div>
              </div>
            </div>

            <div className="rounded-sm border border-[#ecd3a1] bg-[#fff9eb] p-3 text-[11px] font-semibold text-[#84671b] flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#b38f36]" />
              <p>Ensure you save alterations using &quot;Save Details Changes&quot; before approving/rejecting.</p>
            </div>

            <div className="space-y-2.5 pt-4 border-t border-[#edf1f4] shrink-0">
              <button
                type="button"
                onClick={handleSaveChanges}
                disabled={saving}
                className="w-full inline-flex items-center justify-center gap-2 rounded-sm border border-[#d4dce1] px-4 py-2.5 text-xs font-bold text-[#46606d] transition hover:bg-[#f4f8fa] disabled:opacity-50"
              >
                {saving ? <Loader2 className="h-4.5 w-4.5 animate-spin" /> : <Save className="h-4 w-4" />}
                Save Details Changes
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => handleApprovalAction('approved')}
                  disabled={saving}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-sm bg-[#0bb35f] hover:bg-[#0a9d54] px-4 py-2.5 text-xs font-bold text-white transition shadow-sm disabled:opacity-50"
                >
                  {saving ? <Loader2 className="h-4.5 w-4.5 animate-spin" /> : null}
                  Approve KYC
                </button>
                <button
                  type="button"
                  onClick={() => handleApprovalAction('rejected')}
                  disabled={saving}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-sm bg-[#c84d4d] hover:bg-[#b54141] px-4 py-2.5 text-xs font-bold text-white transition shadow-sm disabled:opacity-50"
                >
                  {saving ? <Loader2 className="h-4.5 w-4.5 animate-spin" /> : null}
                  Reject KYC
                </button>
              </div>
            </div>
          </div>
        </aside>
      )}
    </div>
  );
}

function fieldKeyFromLabel(label: string): keyof SetupRecord {
  const map: Record<string, keyof SetupRecord> = {
    Category: 'category',
    'Organisation Type': 'orgType',
    Phone: 'phone',
    'Backup Email': 'backupEmail',
    'Backup Phone': 'backupPhone',
    'PAN Name': 'panName',
    'PAN Number': 'pan',
    'GST Number': 'gstNumber',
    'Account Holder': 'accountHolder',
    'Account Number': 'bankAccountNo',
    IFSC: 'bankIfsc',
    'Bank Name': 'bankName',
    'Signed At': 'signedAt',
    'Signatory Email': 'signatoryEmail',
    'Signed IP': 'signedIP',
  };

  return map[label] ?? 'category';
}
