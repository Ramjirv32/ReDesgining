'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Edit3,
  Loader2,
  Plus,
  RefreshCcw,
  Save,
  Search,
  ShieldCheck,
  Ticket,
  Trash2,
  User,
  X,
} from 'lucide-react';

import { adminApi, PassRecord } from '@/lib/api/admin';

type PassStatusFilter = 'all' | 'active' | 'expired';
type WorkspaceMode = 'assign' | 'view' | 'edit' | 'delete' | null;
type EligibleUser = { id: string; name: string; phone: string };

const PAGE_SIZE = 10;

function formatDate(value?: string) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function toDateInputValue(value?: string) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
}

function isPassActive(pass?: PassRecord) {
  if (!pass) return false;
  return pass.status === 'active' && pass.end_date ? new Date(pass.end_date) > new Date() : false;
}

function getBenefitTotals(passes?: PassRecord[]) {
  return (passes || []).reduce(
    (totals, pass) => ({
      turfTotal: totals.turfTotal + (pass?.benefits?.turf_bookings?.total || 0),
      turfUsed: totals.turfUsed + (pass?.benefits?.turf_bookings?.used || 0),
      diningTotal: totals.diningTotal + (pass?.benefits?.dining_vouchers?.total || 0),
      diningUsed: totals.diningUsed + (pass?.benefits?.dining_vouchers?.used || 0),
    }),
    { turfTotal: 0, turfUsed: 0, diningTotal: 0, diningUsed: 0 }
  );
}

export default function TicpassManagementPanel() {
  const [passes, setPasses] = useState<PassRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<PassStatusFilter>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>(null);
  const [selectedPass, setSelectedPass] = useState<PassRecord | null>(null);
  const [eligibleUsers, setEligibleUsers] = useState<EligibleUser[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [durationMonths, setDurationMonths] = useState(3);
  const [price, setPrice] = useState(799);
  const [editEndDate, setEditEndDate] = useState('');
  const [editStatus, setEditStatus] = useState('active');

  const fetchPasses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await adminApi.listPasses(statusFilter === 'all' ? undefined : statusFilter);
      setPasses(data);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Failed to load Ticpin passes');
      setPasses([]);
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchPasses();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [fetchPasses]);

  useEffect(() => {
    if (workspaceMode !== 'assign') return;

    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const users = userSearch.trim()
            ? await adminApi.searchPassUsers(encodeURIComponent(userSearch.trim()))
            : await adminApi.listEligiblePassUsers();
          setEligibleUsers(users);
        } catch (loadError) {
          setError(loadError instanceof Error ? loadError.message : 'Failed to load eligible users');
          setEligibleUsers([]);
        }
      })();
    }, 250);

    return () => window.clearTimeout(timer);
  }, [userSearch, workspaceMode]);

  const filteredPasses = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return passes || [];

    return (passes || []).filter(pass =>
      [
        pass?.user_name || '',
        pass?.user_phone || '',
        pass?.payment_id || '',
        pass?.id || '',
      ].some(value => value.toLowerCase().includes(query))
    );
  }, [passes, search]);

  const stats = useMemo(() => {
    const active = (passes || []).filter(isPassActive).length;
    const expired = (passes || []).length - active;
    const benefits = getBenefitTotals(passes || []);
    return { active, expired, ...benefits };
  }, [passes]);

  const totalPages = Math.max(1, Math.ceil(filteredPasses.length / PAGE_SIZE));
  const pagedPasses = filteredPasses.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const showingStart = filteredPasses.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const showingEnd = filteredPasses.length === 0 ? 0 : Math.min(page * PAGE_SIZE, filteredPasses.length);

  const openAssignWorkspace = () => {
    setWorkspaceMode('assign');
    setSelectedPass(null);
    setSelectedUserId('');
    setUserSearch('');
    setDurationMonths(3);
    setPrice(799);
    setMessage(null);
    setError(null);
  };

  const openPassWorkspace = (pass: PassRecord, mode: WorkspaceMode = 'view') => {
    setSelectedPass(pass);
    setWorkspaceMode(mode);
    setEditEndDate(toDateInputValue(pass.end_date));
    setEditStatus(pass.status || 'active');
    setMessage(null);
    setError(null);
  };

  const closeWorkspace = () => {
    setWorkspaceMode(null);
    setSelectedPass(null);
    setSelectedUserId('');
    setUserSearch('');
  };

  const handleAssignPass = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedUserId) {
      setError('Select a user before assigning a pass');
      return;
    }

    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await adminApi.createAdminPass({
        user_id: selectedUserId,
        duration_months: durationMonths,
        price,
      });
      setMessage('Ticpin Pass assigned successfully');
      closeWorkspace();
      await fetchPasses();
    } catch (assignError) {
      setError(assignError instanceof Error ? assignError.message : 'Failed to assign pass');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdatePass = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedPass) return;

    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await adminApi.updateAdminPass(selectedPass.id, {
        end_date: editEndDate ? new Date(editEndDate).toISOString() : undefined,
        status: editStatus,
      });
      setMessage('Pass updated successfully');
      setWorkspaceMode('view');
      await fetchPasses();
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'Failed to update pass');
    } finally {
      setSaving(false);
    }
  };

  const handleRenewPass = async (pass: PassRecord, months: number) => {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await adminApi.renewAdminPass(pass.id, months);
      setMessage(`Pass renewed for ${months} months`);
      await fetchPasses();
    } catch (renewError) {
      setError(renewError instanceof Error ? renewError.message : 'Failed to renew pass');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePass = async () => {
    if (!selectedPass) return;

    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await adminApi.deleteAdminPass(selectedPass.id);
      setMessage('Pass revoked successfully');
      closeWorkspace();
      await fetchPasses();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Failed to revoke pass');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-full gap-5 bg-[#eef3f6] p-6 font-sans text-[#2a3e4b]">
      <div className="min-w-0 flex-1">
        <div className="rounded-t-sm border-b border-[#b8c7d0] bg-[#264755] px-6 py-4 text-white shadow-sm">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h1 className="text-[22px] font-semibold tracking-tight">Ticpin Pass Management</h1>
              <p className="mt-1 text-sm font-medium text-[#d5e2e8]">Assign passes, monitor benefits, edit expiry, renew, or revoke membership access.</p>
            </div>
            <button
              type="button"
              onClick={openAssignWorkspace}
              className="inline-flex items-center gap-2 rounded-sm bg-[#0bb35f] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#0a9d54]"
            >
              <Plus className="h-4 w-4" />
              Assign Pass
            </button>
          </div>
        </div>

        <div className="space-y-5 border-x border-b border-[#d5dee5] bg-[#eef3f6] p-5">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <div className="rounded-sm border border-[#d5dee5] bg-white p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase tracking-wide text-[#728994]">Total Passes</div>
              <div className="mt-2 text-2xl font-semibold text-[#213844]">{passes.length}</div>
            </div>
            <div className="rounded-sm border border-[#d5dee5] bg-white p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase tracking-wide text-[#728994]">Active</div>
              <div className="mt-2 text-2xl font-semibold text-[#1d8a43]">{stats.active}</div>
            </div>
            <div className="rounded-sm border border-[#d5dee5] bg-white p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase tracking-wide text-[#728994]">Expired / Inactive</div>
              <div className="mt-2 text-2xl font-semibold text-[#b54141]">{stats.expired}</div>
            </div>
            <div className="rounded-sm border border-[#d5dee5] bg-white p-4 shadow-sm">
              <div className="text-[11px] font-bold uppercase tracking-wide text-[#728994]">Benefits Used</div>
              <div className="mt-2 text-sm font-semibold text-[#213844]">
                Turf {stats.turfUsed}/{stats.turfTotal} · Dining {stats.diningUsed}/{stats.diningTotal}
              </div>
            </div>
          </div>

          <div className="rounded-md border border-[#d9e1e6] bg-white p-4 shadow-sm">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_180px_120px]">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7f96a2]" />
                <input
                  type="text"
                  placeholder="Search by user, phone, payment id"
                  value={search}
                  onChange={event => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                  className="h-12 w-full rounded-sm border border-[#d4dbe0] pl-10 pr-4 text-sm outline-none transition focus:border-[#2b5263]"
                />
              </div>

              <select
                value={statusFilter}
                onChange={event => {
                  setStatusFilter(event.target.value as PassStatusFilter);
                  setPage(1);
                }}
                className="h-12 rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263]"
              >
                <option value="all">All Passes</option>
                <option value="active">Active</option>
                <option value="expired">Expired</option>
              </select>

              <button
                type="button"
                onClick={() => void fetchPasses()}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-sm border border-[#d4dbe0] px-4 text-sm font-semibold text-[#506774] transition hover:bg-[#f6f9fb]"
              >
                <RefreshCcw className="h-4 w-4" />
                Refresh
              </button>
            </div>
          </div>

          {message ? (
            <div className="rounded-sm border border-[#b9dfcc] bg-[#f1faf4] px-4 py-3 text-sm text-[#256245]">
              {message}
            </div>
          ) : null}

          {error ? (
            <div className="rounded-sm border border-[#efc6c6] bg-[#fff5f5] px-4 py-3 text-sm text-[#af4242]">
              {error}
            </div>
          ) : null}

          <div className="text-sm text-[#455d69]">
            Showing {showingStart} - {showingEnd} of {filteredPasses.length}
          </div>

          <div className="overflow-hidden rounded-sm border border-[#d3dde4] bg-white shadow-sm">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-[#fbfcfd] text-[#213844]">
                <tr className="border-b border-[#e2e8ec]">
                  <th className="px-3 py-4 font-semibold">S.No.</th>
                  <th className="px-3 py-4 font-semibold">User</th>
                  <th className="px-3 py-4 font-semibold">Payment</th>
                  <th className="px-3 py-4 font-semibold">Validity</th>
                  <th className="px-3 py-4 font-semibold">Benefits</th>
                  <th className="px-3 py-4 font-semibold">Status</th>
                  <th className="px-3 py-4 font-semibold">Action</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-14 text-center text-sm text-[#657c88]">
                      <span className="inline-flex items-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Loading passes...
                      </span>
                    </td>
                  </tr>
                ) : pagedPasses.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-14 text-center text-sm text-[#657c88]">
                      No Ticpin Pass records found.
                    </td>
                  </tr>
                ) : (
                  (pagedPasses || []).map((pass, index) => {
                    const active = isPassActive(pass);
                    return (
                      <tr key={`${pass?.id || 'pass'}-${index}`} className="border-b border-[#edf1f4] align-top hover:bg-[#fafcfd]">
                        <td className="px-3 py-4 text-[#24404d]">{(page - 1) * PAGE_SIZE + index + 1}</td>
                        <td className="px-3 py-4">
                          <div className="flex items-center gap-3">
                            <div className="flex h-9 w-9 items-center justify-center rounded-sm bg-[#dfe8ed] text-[#49616d]">
                              <User className="h-4 w-4" />
                            </div>
                            <div>
                              <div className="font-semibold text-[#23404d]">{pass?.user_name || 'Unnamed User'}</div>
                              <div className="mt-1 text-xs text-[#7b8f9c]">{pass?.user_phone || pass?.user_id || ''}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-4">
                          <div className="font-semibold text-[#405864]">₹{pass?.price || 0}</div>
                          <div className="mt-1 text-xs text-[#7b8f9c]">{pass?.payment_id || '-'}</div>
                        </td>
                        <td className="px-3 py-4 text-[#405864]">
                          <div>{formatDate(pass?.start_date)}</div>
                          <div className="mt-1 text-xs text-[#7b8f9c]">to {formatDate(pass?.end_date)}</div>
                        </td>
                        <td className="px-3 py-4">
                          <div className="space-y-1 text-xs font-semibold">
                            <div className="text-[#1f68b3]">
                              Turf: {pass?.benefits?.turf_bookings?.used || 0}/{pass?.benefits?.turf_bookings?.total || 0}
                            </div>
                            <div className="text-[#b06a24]">
                              Dining: {pass?.benefits?.dining_vouchers?.used || 0}/{pass?.benefits?.dining_vouchers?.total || 0}
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-4">
                          <span className={`inline-flex items-center gap-1 rounded-sm px-2 py-1 text-[11px] font-semibold uppercase tracking-wide ${active
                            ? 'bg-[#eef9f0] text-[#1d8a43]'
                            : 'bg-[#fff5f5] text-[#b54141]'
                            }`}>
                            {active ? <CheckCircle2 className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                            {active ? 'Active' : 'Expired'}
                          </span>
                        </td>
                        <td className="px-3 py-4">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openPassWorkspace(pass)}
                              className="text-sm font-medium text-[#1f68b3] transition hover:text-[#0f4d89]"
                            >
                              View
                            </button>
                            <button
                              type="button"
                              onClick={() => openPassWorkspace(pass, 'edit')}
                              className="text-sm font-medium text-[#506774] transition hover:text-[#213844]"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => openPassWorkspace(pass, 'delete')}
                              className="text-sm font-medium text-[#bf4d4d] transition hover:text-[#a23d3d]"
                            >
                              Revoke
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

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage(current => Math.max(1, current - 1))}
              className="inline-flex h-9 w-9 items-center justify-center rounded-sm border border-[#d5dee5] bg-white text-[#4d6572] transition hover:bg-[#f5f8fa] disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="rounded-sm border border-[#d5dee5] bg-white px-4 py-2 text-sm font-semibold text-[#37505d]">
              {page}
            </div>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage(current => Math.min(totalPages, current + 1))}
              className="inline-flex h-9 w-9 items-center justify-center rounded-sm border border-[#d5dee5] bg-white text-[#4d6572] transition hover:bg-[#f5f8fa] disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      <aside className="w-[340px] shrink-0 overflow-hidden rounded-sm border border-[#d5dee5] bg-white shadow-sm">
        <div className="border-b border-[#d9e1e6] bg-[#fbfcfd] px-5 py-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.24em] text-[#728994]">Pass Workspace</div>
              <h2 className="mt-1 text-lg font-semibold text-[#213844]">
                {workspaceMode === 'assign' ? 'Assign Pass' : workspaceMode === 'edit' ? 'Edit Pass' : workspaceMode === 'delete' ? 'Revoke Pass' : 'Pass Details'}
              </h2>
            </div>
            {workspaceMode ? (
              <button
                type="button"
                onClick={closeWorkspace}
                className="rounded-sm border border-[#d5dee5] p-2 text-[#65808d] transition hover:bg-[#f4f7f9]"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        </div>

        {!workspaceMode ? (
          <div className="flex h-[calc(100vh-260px)] items-center justify-center px-8 text-center text-sm text-[#718794]">
            Choose a pass from the table, or assign a new Ticpin Pass to an eligible user.
          </div>
        ) : workspaceMode === 'assign' ? (
          <form onSubmit={handleAssignPass} className="h-[calc(100vh-260px)] overflow-y-auto p-5">
            <div className="space-y-4">
              <div>
                <label className="mb-2 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Find Eligible User</label>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7f96a2]" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={event => setUserSearch(event.target.value)}
                    placeholder="Search name or phone"
                    className="h-11 w-full rounded-sm border border-[#d4dbe0] pl-10 pr-4 text-sm outline-none transition focus:border-[#2b5263]"
                  />
                </div>
              </div>

              <div className="max-h-56 overflow-y-auto rounded-sm border border-[#dce4e9] bg-[#f8fbfd] p-2">
                {eligibleUsers.length === 0 ? (
                  <div className="px-3 py-8 text-center text-sm text-[#718794]">No eligible users found.</div>
                ) : (
                  <div className="space-y-1">
                    {(eligibleUsers || []).map((user, index) => (
                      <button
                        key={user?.id || index}
                        type="button"
                        onClick={() => user?.id && setSelectedUserId(user.id)}
                        className={`flex w-full items-center gap-3 rounded-sm border px-3 py-3 text-left transition ${selectedUserId === user?.id
                          ? 'border-[#264755] bg-[#264755] text-white'
                          : 'border-[#d5dee5] bg-white text-[#405864] hover:bg-[#f6f9fb]'
                          }`}
                      >
                        <User className="h-4 w-4 shrink-0" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">{user?.name || 'Unnamed User'}</span>
                          <span className={`block truncate text-xs ${selectedUserId === user?.id ? 'text-[#d5e2e8]' : 'text-[#7b8f9c]'}`}>{user?.phone || ''}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                {[3, 6].map(months => (
                  <button
                    key={months}
                    type="button"
                    onClick={() => setDurationMonths(months)}
                    className={`h-10 rounded-sm border text-sm font-semibold transition ${durationMonths === months
                      ? 'border-[#264755] bg-[#264755] text-white'
                      : 'border-[#d4dce1] bg-white text-[#46606d] hover:bg-[#f4f8fa]'
                      }`}
                  >
                    {months} Months
                  </button>
                ))}
              </div>

              <div>
                <label className="mb-2 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Manual Price</label>
                <div className="relative">
                  <CreditCard className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7f96a2]" />
                  <input
                    type="number"
                    min="0"
                    value={price}
                    onChange={event => setPrice(Number(event.target.value))}
                    className="h-11 w-full rounded-sm border border-[#d4dbe0] pl-10 pr-4 text-sm outline-none transition focus:border-[#2b5263]"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={saving || !selectedUserId}
                className="inline-flex w-full items-center justify-center gap-2 rounded-sm bg-[#264755] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#203e4b] disabled:opacity-50"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Ticket className="h-4 w-4" />}
                Assign Ticpin Pass
              </button>
            </div>
          </form>
        ) : selectedPass ? (
          <div className="h-[calc(100vh-260px)] overflow-y-auto p-5">
            <div className="rounded-sm border border-[#dce4e9] bg-[#f8fbfd] p-4">
              <div className="flex items-center gap-3">
                <div className="flex h-[56px] w-[56px] items-center justify-center rounded-sm bg-[#dfe8ed] text-[#49616d]">
                  <ShieldCheck className="h-6 w-6" />
                </div>
                <div className="min-w-0">
                  <h3 className="truncate text-lg font-semibold text-[#213844]">{selectedPass?.user_name || 'Unnamed User'}</h3>
                  <p className="truncate text-sm text-[#58707d]">{selectedPass?.user_phone || selectedPass?.user_id || ''}</p>
                </div>
              </div>
            </div>

            {workspaceMode === 'delete' ? (
              <div className="mt-5 space-y-4">
                <div className="rounded-sm border border-[#efc6c6] bg-[#fff5f5] p-4 text-sm text-[#9f3b3b]">
                  <div className="mb-2 flex items-center gap-2 font-semibold text-[#8f3030]">
                    <AlertTriangle className="h-4 w-4" />
                    Revoke this pass?
                  </div>
                  This removes the membership record and should only be used when the pass was assigned incorrectly or must be cancelled.
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleDeletePass()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-sm bg-[#c84d4d] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#b54141] disabled:opacity-50"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                  Revoke Pass
                </button>
                <button
                  type="button"
                  onClick={() => setWorkspaceMode('view')}
                  className="w-full rounded-sm border border-[#d4dce1] px-4 py-2.5 text-sm font-semibold text-[#46606d] transition hover:bg-[#f4f8fa]"
                >
                  Cancel
                </button>
              </div>
            ) : workspaceMode === 'edit' ? (
              <form onSubmit={handleUpdatePass} className="mt-5 space-y-4">
                <div>
                  <label className="mb-2 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Expiry Date</label>
                  <div className="relative">
                     <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7f96a2]" />
                    <input
                      type="date"
                      value={editEndDate}
                      onChange={event => setEditEndDate(event.target.value)}
                      className="h-11 w-full rounded-sm border border-[#d4dbe0] pl-10 pr-4 text-sm outline-none transition focus:border-[#2b5263]"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-2 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Status</label>
                  <select
                    value={editStatus}
                    onChange={event => setEditStatus(event.target.value)}
                    className="h-11 w-full rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263]"
                  >
                    <option value="active">Active</option>
                    <option value="expired">Expired</option>
                    <option value="revoked">Revoked</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-sm bg-[#264755] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#203e4b] disabled:opacity-50"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Save Changes
                </button>
              </form>
            ) : (
              <div className="mt-5 space-y-4">
                <div className="space-y-3 rounded-sm border border-[#dce4e9] bg-[#fbfcfd] p-4 text-sm text-[#46606d]">
                  <div className="flex items-center justify-between border-b border-[#e5ecef] pb-3">
                    <span className="font-semibold text-[#213844]">Membership Record</span>
                    <span className={`rounded-sm px-2 py-1 text-[11px] font-semibold uppercase ${isPassActive(selectedPass)
                      ? 'bg-[#eef9f0] text-[#1d8a43]'
                      : 'bg-[#fff5f5] text-[#b54141]'
                      }`}>
                      {isPassActive(selectedPass) ? 'Active' : 'Expired'}
                    </span>
                  </div>
                  <div>ID: {selectedPass?.id || ''}</div>
                  <div>Payment: {selectedPass?.payment_id || '-'}</div>
                  <div>Price: ₹{selectedPass?.price || 0}</div>
                  <div>Start: {formatDate(selectedPass?.start_date)}</div>
                  <div>Expiry: {formatDate(selectedPass?.end_date)}</div>
                </div>

                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-sm border border-[#dce4e9] bg-white p-3">
                    <div className="text-[11px] font-bold uppercase text-[#728994]">Turf</div>
                    <div className="mt-1 font-semibold text-[#213844]">
                      {selectedPass?.benefits?.turf_bookings?.used || 0}/{selectedPass?.benefits?.turf_bookings?.total || 0}
                    </div>
                  </div>
                  <div className="rounded-sm border border-[#dce4e9] bg-white p-3">
                    <div className="text-[11px] font-bold uppercase text-[#728994]">Dining</div>
                    <div className="mt-1 font-semibold text-[#213844]">
                      {selectedPass?.benefits?.dining_vouchers?.used || 0}/{selectedPass?.benefits?.dining_vouchers?.total || 0}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleRenewPass(selectedPass, 3)}
                    className="inline-flex items-center justify-center gap-2 rounded-sm border border-[#d4dce1] px-3 py-2.5 text-sm font-semibold text-[#46606d] transition hover:bg-[#f4f8fa] disabled:opacity-50"
                  >
                    <RefreshCcw className="h-4 w-4" />
                    Renew 3M
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleRenewPass(selectedPass, 6)}
                    className="inline-flex items-center justify-center gap-2 rounded-sm border border-[#d4dce1] px-3 py-2.5 text-sm font-semibold text-[#46606d] transition hover:bg-[#f4f8fa] disabled:opacity-50"
                  >
                    <RefreshCcw className="h-4 w-4" />
                    Renew 6M
                  </button>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setWorkspaceMode('edit')}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-sm bg-[#264755] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#203e4b]"
                  >
                    <Edit3 className="h-4 w-4" />
                    Edit Pass
                  </button>
                  <button
                    type="button"
                    onClick={() => setWorkspaceMode('delete')}
                    className="inline-flex items-center justify-center gap-2 rounded-sm bg-[#c84d4d] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#b54141]"
                  >
                    <Trash2 className="h-4 w-4" />
                    Revoke
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </aside>
    </div>
  );
}
