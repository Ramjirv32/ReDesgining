'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Loader2,
  Mail,
  Phone,
  Plus,
  Save,
  Search,
  Trash2,
  User,
  X,
} from 'lucide-react';

import { newAdminApi } from '@/lib/api/admin';

type UserRow = {
  id: string;
  name?: string;
  phone?: string;
  createdAt?: string;
  updatedAt?: string;
};

type UserDetailResponse = {
  user: UserRow;
  profile?: {
    email?: string;
  } | null;
};

type SearchField = 'all' | 'name' | 'phone' | 'email';
type StatusFilter = 'all' | 'with_email' | 'without_email';

type FilterDraft = {
  search: string;
  searchField: SearchField;
  status: StatusFilter;
  startDate: string;
  endDate: string;
};

type DirectoryUser = UserRow & {
  email?: string;
};

const PAGE_SIZE = 10;

function formatDate(value?: string) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function matchesSearch(user?: DirectoryUser, field?: SearchField, term?: string) {
  if (!user) return false;
  const query = (term || '').trim().toLowerCase();
  if (!query) return true;

  const activeField = field || 'all';
  const haystacks =
    activeField === 'all'
      ? [user.name || '', user.phone || '', user.email || '']
      : [user[activeField] || ''];

  return haystacks.some(value => (value || '').toLowerCase().includes(query));
}

export default function UserDirectoryPanel() {
  const [users, setUsers] = useState<DirectoryUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [filters, setFilters] = useState<FilterDraft>({
    search: '',
    searchField: 'all',
    status: 'all',
    startDate: '',
    endDate: '',
  });
  const [appliedFilters, setAppliedFilters] = useState<FilterDraft>({
    search: '',
    searchField: 'all',
    status: 'all',
    startDate: '',
    endDate: '',
  });
  const [selectedUser, setSelectedUser] = useState<DirectoryUser | null>(null);
  const [drawerMode, setDrawerMode] = useState<'view' | 'edit' | 'create'>('view');
  const [form, setForm] = useState({ name: '', phone: '', email: '' });

  const loadUsers = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await newAdminApi.listUsers(page, PAGE_SIZE, appliedFilters.search);
      const rows = Array.isArray(response?.data) ? (response.data as DirectoryUser[]) : [];

      const detailedRows = await Promise.all(
        rows.map(async row => {
          if (!row?.id) return { id: '', email: '' };
          try {
            const detail = (await newAdminApi.getUser(row.id)) as UserDetailResponse;
            return {
              ...row,
              email: detail?.profile?.email || '',
            };
          } catch {
            return { ...row, email: '' };
          }
        })
      );

      const filteredRows = detailedRows.filter(user => {
        if (!user) return false;
        if (!matchesSearch(user, appliedFilters.searchField, appliedFilters.search)) return false;

        if (appliedFilters.status === 'with_email' && !user.email) return false;
        if (appliedFilters.status === 'without_email' && user.email) return false;

        const createdAt = user.createdAt ? new Date(user.createdAt) : new Date(NaN);
        if (appliedFilters.startDate) {
          const from = new Date(appliedFilters.startDate);
          if (!Number.isNaN(createdAt.getTime()) && createdAt < from) return false;
        }
        if (appliedFilters.endDate) {
          const to = new Date(appliedFilters.endDate);
          to.setHours(23, 59, 59, 999);
          if (!Number.isNaN(createdAt.getTime()) && createdAt > to) return false;
        }

        return true;
      });

      setUsers(filteredRows);
      setTotal(response?.total || 0);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Failed to fetch users');
      setUsers([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void (async () => {
        setLoading(true);
        setError(null);
        try {
          const response = await newAdminApi.listUsers(page, PAGE_SIZE, appliedFilters.search);
          const rows = Array.isArray(response?.data) ? (response.data as DirectoryUser[]) : [];

          const detailedRows = await Promise.all(
            rows.map(async row => {
              if (!row?.id) return { id: '', email: '' };
              try {
                const detail = (await newAdminApi.getUser(row.id)) as UserDetailResponse;
                return {
                  ...row,
                  email: detail?.profile?.email || '',
                };
              } catch {
                return { ...row, email: '' };
              }
            })
          );

          const filteredRows = detailedRows.filter(user => {
            if (!user) return false;
            if (!matchesSearch(user, appliedFilters.searchField, appliedFilters.search)) return false;

            if (appliedFilters.status === 'with_email' && !user.email) return false;
            if (appliedFilters.status === 'without_email' && user.email) return false;

            const createdAt = user.createdAt ? new Date(user.createdAt) : new Date(NaN);
            if (appliedFilters.startDate) {
              const from = new Date(appliedFilters.startDate);
              if (!Number.isNaN(createdAt.getTime()) && createdAt < from) return false;
            }
            if (appliedFilters.endDate) {
              const to = new Date(appliedFilters.endDate);
              to.setHours(23, 59, 59, 999);
              if (!Number.isNaN(createdAt.getTime()) && createdAt > to) return false;
            }

            return true;
          });

          setUsers(filteredRows);
          setTotal(response?.total || 0);
        } catch (loadError) {
          setError(loadError instanceof Error ? loadError.message : 'Failed to fetch users');
          setUsers([]);
        } finally {
          setLoading(false);
        }
      })();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [page, appliedFilters]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const showingStart = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const showingEnd = total === 0 ? 0 : Math.min(page * PAGE_SIZE, total);

  const selectedInitial = useMemo(() => {
    if (!selectedUser?.name && !selectedUser?.email) return 'U';
    return (selectedUser?.name || selectedUser?.email || 'U').charAt(0).toUpperCase();
  }, [selectedUser]);

  const openCreateDrawer = () => {
    setDrawerMode('create');
    setSelectedUser(null);
    setForm({ name: '', phone: '', email: '' });
    setMessage(null);
    setError(null);
  };

  const handleSelectUser = async (userId: string) => {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const response = (await newAdminApi.getUser(userId)) as UserDetailResponse;
      const mergedUser: DirectoryUser = {
        ...response.user,
        email: response.profile?.email || '',
      };
      setSelectedUser(mergedUser);
      setDrawerMode('view');
      setForm({
        name: mergedUser.name || '',
        phone: mergedUser.phone || '',
        email: mergedUser.email || '',
      });
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Failed to fetch user details');
    } finally {
      setSaving(false);
    }
  };

  const handleApplyFilters = () => {
    setAppliedFilters(filters);
    setPage(1);
  };

  const handleResetFilters = () => {
    const emptyFilters: FilterDraft = {
      search: '',
      searchField: 'all',
      status: 'all',
      startDate: '',
      endDate: '',
    };
    setFilters(emptyFilters);
    setAppliedFilters(emptyFilters);
    setPage(1);
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);

    try {
      if (drawerMode === 'create') {
        await newAdminApi.createUser(form);
        setMessage('User created successfully');
        setDrawerMode('view');
        setSelectedUser(null);
      } else if (selectedUser) {
        await newAdminApi.updateUser(selectedUser.id, form);
        setMessage('User details updated successfully');
        setSelectedUser({ ...selectedUser, ...form });
        setDrawerMode('view');
      }

      await loadUsers();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Failed to save user');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteUser = async (userId: string) => {
    if (!confirm('Delete this user permanently?')) return;

    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await newAdminApi.deleteUser(userId);
      if (selectedUser?.id === userId) {
        setSelectedUser(null);
      }
      setMessage('User deleted successfully');
      await loadUsers();
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Failed to delete user');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex h-full gap-5 bg-[#eef3f6] p-6 font-sans text-[#2a3e4b]">
      <div className="min-w-0 flex-1">
        <div className="rounded-t-sm border-b border-[#b8c7d0] bg-[#264755] px-6 py-4 text-white shadow-sm">
          <div className="flex items-center justify-between gap-4">
            <h1 className="text-[22px] font-semibold tracking-tight">User Directory</h1>
            <button
              type="button"
              onClick={openCreateDrawer}
              className="inline-flex items-center gap-2 rounded-sm bg-[#0bb35f] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#0a9d54]"
            >
              <Plus className="h-4 w-4" />
              Add User
            </button>
          </div>
        </div>

        <div className="space-y-5 border-x border-b border-[#d5dee5] bg-[#eef3f6] p-5">
          <div className="rounded-md border border-[#d9e1e6] bg-white p-4 shadow-sm">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-6">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7f96a2]" />
                <input
                  type="text"
                  placeholder="Search User"
                  value={filters.search}
                  onChange={e => setFilters(prev => ({ ...prev, search: e.target.value }))}
                  className="h-12 w-full rounded-sm border border-[#d4dbe0] pl-10 pr-4 text-sm outline-none transition focus:border-[#2b5263]"
                />
              </div>

              <select
                value={filters.searchField}
                onChange={e => setFilters(prev => ({ ...prev, searchField: e.target.value as SearchField }))}
                className="h-12 rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263]"
              >
                <option value="all">Please Select</option>
                <option value="name">Name</option>
                <option value="phone">Phone</option>
                <option value="email">Email</option>
              </select>

              <select
                value={filters.status}
                onChange={e => setFilters(prev => ({ ...prev, status: e.target.value as StatusFilter }))}
                className="h-12 rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263]"
              >
                <option value="all">All Users</option>
                <option value="with_email">With Email</option>
                <option value="without_email">Without Email</option>
              </select>

              <div className="relative">
                <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7f96a2]" />
                <input
                  type="date"
                  value={filters.startDate}
                  onChange={e => setFilters(prev => ({ ...prev, startDate: e.target.value }))}
                  className="h-12 w-full rounded-sm border border-[#d4dbe0] pl-10 pr-4 text-sm outline-none transition focus:border-[#2b5263]"
                />
              </div>

              <input
                type="date"
                value={filters.endDate}
                onChange={e => setFilters(prev => ({ ...prev, endDate: e.target.value }))}
                className="h-12 rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263]"
              />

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
            Showing {showingStart} - {showingEnd} of {total}
          </div>

          <div className="overflow-hidden rounded-sm border border-[#d3dde4] bg-white shadow-sm">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-[#fbfcfd] text-[#213844]">
                <tr className="border-b border-[#e2e8ec]">
                  <th className="px-3 py-4 font-semibold">S.No.</th>
                  <th className="px-3 py-4 font-semibold">User Name</th>
                  <th className="px-3 py-4 font-semibold">Phone</th>
                  <th className="px-3 py-4 font-semibold">Email</th>
                  <th className="px-3 py-4 font-semibold">Joined Date</th>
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
                        Loading users...
                      </span>
                    </td>
                  </tr>
                ) : users.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-14 text-center text-sm text-[#657c88]">
                      No users found for this filter.
                    </td>
                  </tr>
                ) : (
                  (users || []).map((user, index) => (
                    <tr key={`${user?.id || 'user'}-${index}`} className="border-b border-[#edf1f4] align-top hover:bg-[#fafcfd]">
                      <td className="px-3 py-4 text-[#24404d]">{(page - 1) * PAGE_SIZE + index + 1}</td>
                      <td className="px-3 py-4">
                        <div className="font-semibold text-[#23404d]">{user?.name || 'Unnamed User'}</div>
                        <div className="mt-1 text-xs text-[#7b8f9c]">{user?.id || ''}</div>
                      </td>
                      <td className="px-3 py-4 text-[#405864]">{user?.phone || '-'}</td>
                      <td className="px-3 py-4 text-[#405864]">{user?.email || '-'}</td>
                      <td className="px-3 py-4 text-[#405864]">{formatDate(user?.createdAt)}</td>
                      <td className="px-3 py-4">
                        <span className="rounded-sm bg-[#eef9f0] px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-[#1d8a43]">
                          Active
                        </span>
                      </td>
                      <td className="px-3 py-4">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => user?.id && handleSelectUser(user.id)}
                            className="text-sm font-medium text-[#1f68b3] transition hover:text-[#0f4d89]"
                          >
                            View
                          </button>
                          <button
                            type="button"
                            onClick={() => user?.id && handleDeleteUser(user.id)}
                            className="text-sm font-medium text-[#bf4d4d] transition hover:text-[#a23d3d]"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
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

      <aside className="w-[320px] shrink-0 overflow-hidden rounded-sm border border-[#d5dee5] bg-white shadow-sm">
        <div className="border-b border-[#d9e1e6] bg-[#fbfcfd] px-5 py-4">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.24em] text-[#728994]">User Workspace</div>
              <h2 className="mt-1 text-lg font-semibold text-[#213844]">
                {drawerMode === 'create' ? 'Create User' : 'User Details'}
              </h2>
            </div>
            {(selectedUser || drawerMode === 'create') ? (
              <button
                type="button"
                onClick={() => {
                  setSelectedUser(null);
                  setDrawerMode('view');
                  setForm({ name: '', phone: '', email: '' });
                }}
                className="rounded-sm border border-[#d5dee5] p-2 text-[#65808d] transition hover:bg-[#f4f7f9]"
              >
                <X className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        </div>

        {!selectedUser && drawerMode !== 'create' ? (
          <div className="flex h-[calc(100vh-260px)] items-center justify-center px-8 text-center text-sm text-[#718794]">
            Choose a user from the table to view details, edit contact fields, or create a new user.
          </div>
        ) : (
          <div className="h-[calc(100vh-260px)] overflow-y-auto p-5">
            <div className="rounded-sm border border-[#dce4e9] bg-[#f8fbfd] p-4">
              <div className="flex items-center gap-3">
                <div className="flex h-[56px] w-[56px] items-center justify-center rounded-full bg-[#dfe8ed] text-lg font-bold text-[#49616d]">
                  {selectedInitial}
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-[#213844]">
                    {drawerMode === 'create' ? 'New User' : selectedUser?.name || 'Unnamed User'}
                  </h3>
                  <p className="text-sm text-[#58707d]">
                    {drawerMode === 'create' ? 'Create a user profile record' : selectedUser?.email || 'No email added'}
                  </p>
                </div>
              </div>
            </div>

            <form onSubmit={handleSave} className="mt-5 space-y-4">
              <div>
                <label className="mb-2 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Full Name</label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7f96a2]" />
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={e => setForm(prev => ({ ...prev, name: e.target.value }))}
                    disabled={drawerMode === 'view'}
                    className="h-11 w-full rounded-sm border border-[#d4dbe0] pl-10 pr-4 text-sm outline-none transition focus:border-[#2b5263] disabled:bg-[#f7fafc]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-2 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Phone</label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7f96a2]" />
                  <input
                    type="text"
                    required
                    value={form.phone}
                    onChange={e => setForm(prev => ({ ...prev, phone: e.target.value }))}
                    disabled={drawerMode === 'view'}
                    className="h-11 w-full rounded-sm border border-[#d4dbe0] pl-10 pr-4 text-sm outline-none transition focus:border-[#2b5263] disabled:bg-[#f7fafc]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-2 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Email</label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7f96a2]" />
                  <input
                    type="email"
                    value={form.email}
                    onChange={e => setForm(prev => ({ ...prev, email: e.target.value }))}
                    disabled={drawerMode === 'view'}
                    className="h-11 w-full rounded-sm border border-[#d4dbe0] pl-10 pr-4 text-sm outline-none transition focus:border-[#2b5263] disabled:bg-[#f7fafc]"
                  />
                </div>
              </div>

               {drawerMode === 'view' && selectedUser ? (
                <div className="space-y-3 rounded-sm border border-[#dce4e9] bg-[#fbfcfd] p-4 text-sm text-[#46606d]">
                  <div className="flex items-center justify-between border-b border-[#e5ecef] pb-3">
                    <span className="font-semibold text-[#213844]">User Record</span>
                    <button
                      type="button"
                      onClick={() => setDrawerMode('edit')}
                      className="inline-flex items-center gap-2 rounded-sm bg-[#264755] px-3 py-2 text-xs font-semibold text-white transition hover:bg-[#203e4b]"
                    >
                      <Edit3 className="h-4 w-4" />
                      Edit Details
                    </button>
                  </div>
                  <div>ID: {selectedUser?.id || ''}</div>
                  <div>Joined: {formatDate(selectedUser?.createdAt)}</div>
                  <div>Updated: {formatDate(selectedUser?.updatedAt)}</div>
                </div>
              ) : null}

              {drawerMode !== 'view' ? (
                <div className="flex gap-2 pt-2">
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-sm bg-[#264755] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#203e4b] disabled:opacity-50"
                  >
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                    {drawerMode === 'create' ? 'Create User' : 'Save Changes'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (drawerMode === 'edit' && selectedUser) {
                        setDrawerMode('view');
                        setForm({
                          name: selectedUser.name || '',
                          phone: selectedUser.phone || '',
                          email: selectedUser.email || '',
                        });
                      } else {
                        setDrawerMode('view');
                        setSelectedUser(null);
                      }
                    }}
                    className="rounded-sm border border-[#d4dce1] px-4 py-2.5 text-sm font-semibold text-[#46606d] transition hover:bg-[#f4f8fa]"
                  >
                    Cancel
                  </button>
                </div>
              ) : selectedUser ? (
                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setDrawerMode('edit')}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-sm bg-[#264755] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#203e4b]"
                  >
                    <Edit3 className="h-4 w-4" />
                    Edit User
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteUser(selectedUser.id)}
                    className="inline-flex items-center justify-center gap-2 rounded-sm bg-[#c84d4d] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#b54141]"
                  >
                    <Trash2 className="h-4 w-4" />
                    Delete
                  </button>
                </div>
              ) : null}
            </form>
          </div>
        )}
      </aside>
    </div>
  );
}
