'use client';

import React, { useState } from 'react';
import {
  Search,
  Plus,
  User,
  ChevronDown,
  Trash2,
  DoorOpen,
  Edit,
  Users,
  Gauge,
  ClipboardList,
  ShieldAlert,
  UserPlus,
  RefreshCw,
  AlertTriangle,
  Check,
  X,
  CheckCircle,
  Copy
} from 'lucide-react';
import { BookingData, Verifier, Gate } from './types';

interface GateControlTabProps {
  bookings: BookingData[];
  liveStats: { totalBooked: number; totalCheckedIn: number; cancelledTickets: number };
  newVerifierName: string;
  setNewVerifierName: (val: string) => void;
  newVerifierPhone: string;
  setNewVerifierPhone: (val: string) => void;
  newVerifierGate: string;
  setNewVerifierGate: (val: string) => void;
  newVerifierKey: string;
  setNewVerifierKey: (val: string) => void;
  verifierError: string;
  verifierSuccess: string;
  handleAddVerifier: (e: React.FormEvent) => Promise<void>;
  loadingVerifiers: boolean;
  verifiers: Verifier[];
  handleDeleteVerifier: (phone: string) => Promise<void>;
  handleUpdateVerifier: (originalPhone: string, newPhone: string, name: string, gate: string, password?: string) => Promise<void>;
  gates: Gate[];
  newGateName: string;
  setNewGateName: (val: string) => void;
  handleCreateGate: (e: React.FormEvent) => Promise<void>;
  handleDeleteGate: (id: string) => Promise<void>;
  loadingGates: boolean;
}

interface GateLog {
  id: string;
  time: string;
  subtext: string;
  user: string;
  userId: string;
  event: string;
  staff: string;
  gate: string;
  status: string;
  detail: string;
  imageBg: string;
  check_in_time_str?: string;
  check_out_time_str?: string;
}

function formatDuration(checkInStr?: string, checkOutStr?: string): string {
  if (!checkOutStr || !checkOutStr.trim() || checkOutStr === '—' || checkOutStr.toLowerCase().includes('not checked out')) {
    return 'Not Checked Out';
  }
  if (!checkInStr || !checkInStr.trim() || checkInStr === '—') {
    return 'Not Checked Out';
  }

  let tIn = Date.parse(checkInStr);
  let tOut = Date.parse(checkOutStr);

  if (isNaN(tIn)) {
    const todayDate = new Date().toISOString().slice(0, 10);
    tIn = Date.parse(`${todayDate} ${checkInStr}`);
  }
  if (isNaN(tOut)) {
    const todayDate = new Date().toISOString().slice(0, 10);
    tOut = Date.parse(`${todayDate} ${checkOutStr}`);
  }

  if (isNaN(tIn) || isNaN(tOut) || tOut <= tIn) {
    return 'Not Checked Out';
  }

  let diffSec = Math.floor((tOut - tIn) / 1000);
  if (diffSec <= 0) return 'Not Checked Out';

  const days = Math.floor(diffSec / 86400);
  diffSec %= 86400;
  const hours = Math.floor(diffSec / 3600);
  diffSec %= 3600;
  const minutes = Math.floor(diffSec / 60);
  const seconds = diffSec % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days} day${days > 1 ? 's' : ''}`);
  if (hours > 0) parts.push(`${hours} hr${hours > 1 ? 's' : ''}`);
  if (minutes > 0) parts.push(`${minutes} min`);
  if (seconds > 0 && days === 0 && hours === 0) parts.push(`${seconds} sec`);

  return parts.length > 0 ? parts.join(' ') : '0 sec';
}

export default function GateControlTab({
  bookings,
  liveStats,
  newVerifierName,
  setNewVerifierName,
  newVerifierPhone,
  setNewVerifierPhone,
  newVerifierGate,
  setNewVerifierGate,
  newVerifierKey,
  setNewVerifierKey,
  verifierError,
  verifierSuccess,
  handleAddVerifier,
  loadingVerifiers,
  verifiers,
  handleDeleteVerifier,
  handleUpdateVerifier,
  gates,
  newGateName,
  setNewGateName,
  handleCreateGate,
  handleDeleteGate,
  loadingGates
}: GateControlTabProps) {
  const [isGateDropdownOpen, setIsGateDropdownOpen] = useState(false);
  const [selectedGate, setSelectedGate] = useState('All Gates');
  
  const [isStatusDropdownOpen, setIsStatusDropdownOpen] = useState(false);
  const [selectedStatus, setSelectedStatus] = useState('All Statuses');
  
  const [searchVal, setSearchVal] = useState('');
  
  const [isVerifyModalOpen, setIsVerifyModalOpen] = useState(false);
  const [verifyBookingId, setVerifyBookingId] = useState('');
  const [verifyingStatus, setVerifyingStatus] = useState<'idle'|'loading'|'success'|'error'>('idle');
  const [verifyMessage, setVerifyMessage] = useState('');

  // Edit Verifier State
  const [editingVerifierPhone, setEditingVerifierPhone] = useState<string | null>(null);
  const [editVerifierName, setEditVerifierName] = useState('');
  const [editVerifierPhoneInput, setEditVerifierPhoneInput] = useState('');
  const [editVerifierGate, setEditVerifierGate] = useState('');
  const [editVerifierKey, setEditVerifierKey] = useState('');
  const [savingVerifier, setSavingVerifier] = useState(false);

  // Items load limits & page states
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [baseLimit, setBaseLimit] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);

  const [copiedText, setCopiedText] = useState<string | null>(null);
  const handleCopyKey = (text: string) => {
    if (!text) return;
    try {
      navigator.clipboard.writeText(text);
      setCopiedText(text);
      setTimeout(() => setCopiedText(null), 2000);
    } catch (err) {
      console.error('Failed to copy', err);
    }
  };

  // Custom Modal & Toast States replacing browser alert/confirm/prompt
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmText?: string;
    onConfirm: () => void;
  }>({ isOpen: false, title: '', message: '', onConfirm: () => {} });

  const [editGateModal, setEditGateModal] = useState<{
    isOpen: boolean;
    logId: string;
    currentGate: string;
  }>({ isOpen: false, logId: '', currentGate: '' });
  const [editGateInputValue, setEditGateInputValue] = useState('');

  const [toast, setToast] = useState<{
    isOpen: boolean;
    message: string;
    type: 'success' | 'error';
  }>({ isOpen: false, message: '', type: 'success' });

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ isOpen: true, message, type });
    setTimeout(() => setToast({ isOpen: false, message: '', type: 'success' }), 3500);
  };

  const executeUpdateLogGate = async (logId: string, nextGate: string) => {
    if (!nextGate.trim()) return;
    try {
      const res = await fetch(`/backend/api/organizer/overview/gatecontrol/logs/${encodeURIComponent(logId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ eventId, gate: nextGate.trim() })
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Failed to update gate log.', 'error');
        return;
      }
      showToast('Gate updated successfully!');
      setEditGateModal({ isOpen: false, logId: '', currentGate: '' });
      fetchGateData();
    } catch (err) {
      showToast('Network error updating gate log.', 'error');
    }
  };

  const executeDeleteLog = async (logId: string) => {
    try {
      const res = await fetch(`/backend/api/organizer/overview/gatecontrol/logs/${encodeURIComponent(logId)}?eventId=${encodeURIComponent(eventId)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ eventId })
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Failed to delete gate log.', 'error');
        return;
      }
      showToast('Gate log deleted successfully!');
      fetchGateData();
    } catch (err) {
      showToast('Network error deleting gate log.', 'error');
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await handleAddVerifier(e);
  };

  // Reset page when search or filters change
  React.useEffect(() => {
    setCurrentPage(1);
  }, [searchVal, selectedGate, selectedStatus, itemsPerPage]);

  const [localLogs, setLocalLogs] = useState<GateLog[]>([]);
  const [totalRecords, setTotalRecords] = useState(0);
  const [loading, setLoading] = useState(false);
  const [eventId, setEventId] = useState<string>('');
  
  const [stats, setStats] = useState({
      totalGates: 0,
      activeStaff: 0,
      peakVelocity: '0/hr',
      totalEntries: 0,
      issuesCount: 0
  });

  React.useEffect(() => {
    if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        setEventId(params.get('id') || '');
    }
  }, []);

  const fetchGateData = React.useCallback(async () => {
      if (!eventId) return;
      setLoading(true);
      try {
          const isAllGates = !selectedGate || selectedGate.toLowerCase().trim() === 'all' || selectedGate.toLowerCase().trim() === 'all gates';
          const isAllStatuses = !selectedStatus || selectedStatus.toLowerCase().trim() === 'all' || selectedStatus.toLowerCase().trim() === 'all statuses';

          const queryParams = new URLSearchParams({
              eventId,
              query: searchVal,
              gate: isAllGates ? '' : selectedGate,
              status: isAllStatuses ? '' : selectedStatus,
              page: String(currentPage),
              limit: String(itemsPerPage)
          });
          const res = await fetch(`/backend/api/organizer/overview/gatecontrol?${queryParams.toString()}`, {
              credentials: 'include'
          });
          if (res.ok) {
              const result = await res.json();
              if (result.success && result.data) {
                  const d = result.data;
                  setLocalLogs(d.logs || []);
                  setTotalRecords(d.totalRecords || 0);
                  setStats({
                      totalGates: d.totalGates || 0,
                      activeStaff: d.activeStaff || 0,
                      peakVelocity: d.peakVelocity || '0/hr',
                      totalEntries: d.totalEntries || 0,
                      issuesCount: d.issuesCount || 0
                  });
              }
          }
      } catch (err) {
          console.error("Failed to fetch gate control data", err);
      } finally {
          setLoading(false);
      }
  }, [eventId, searchVal, selectedGate, selectedStatus, itemsPerPage, currentPage]);

  React.useEffect(() => {
      fetchGateData();
  }, [fetchGateData]);

  const safeCurrentPage = Math.max(1, currentPage);
  const visibleLogs = localLogs;

  return (
    <div className="space-y-6 text-[#1c1525] font-sans pb-6">
      
      {/* Section 1: Top Actions & Filters Panel */}
      <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-sm relative z-30">
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-end gap-4">
          <div className="w-full lg:flex-1 grid grid-cols-1 md:grid-cols-4 gap-4">
            
            {/* Title */}
            <div className="flex items-center">
              <h2 className="text-xl font-black text-slate-900 tracking-tight">Gate Performance Filtering</h2>
            </div>

            {/* Select Gate Custom Dropdown */}
            <div className="relative">
              <span className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">Select Gate</span>
              <button
                onClick={() => {
                  setIsGateDropdownOpen(!isGateDropdownOpen);
                  setIsStatusDropdownOpen(false);
                }}
                className="w-full h-10 px-3 border border-slate-300 bg-white rounded-lg flex items-center justify-between text-sm font-semibold text-slate-800 focus:outline-none focus:border-[#0070e0] shadow-xs"
              >
                <span>{selectedGate}</span>
                <ChevronDown size={15} className="text-slate-400" />
              </button>
              {isGateDropdownOpen && (
                <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-xl py-1 z-50 text-sm font-semibold text-slate-800">
                  {['All Gates', ...gates.map(g => g.name)].map((g) => (
                    <button
                      key={g}
                      onClick={() => {
                        setSelectedGate(g);
                        setIsGateDropdownOpen(false);
                      }}
                      className="w-full text-left px-3.5 py-2 hover:bg-sky-50 hover:text-[#0070e0] transition-colors"
                    >
                      {g}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Select Status Custom Dropdown */}
            <div className="relative">
              <span className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">Select Status</span>
              <button
                onClick={() => {
                  setIsStatusDropdownOpen(!isStatusDropdownOpen);
                  setIsGateDropdownOpen(false);
                }}
                className="w-full h-10 px-3 border border-slate-300 bg-white rounded-lg flex items-center justify-between text-sm font-semibold text-slate-800 focus:outline-none focus:border-[#0070e0] shadow-xs"
              >
                <span>{selectedStatus}</span>
                <ChevronDown size={15} className="text-slate-400" />
              </button>
              {isStatusDropdownOpen && (
                <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-xl py-1 z-50 text-sm font-semibold text-slate-800">
                  {['All Statuses', 'Checked In', 'Checked Out'].map((s) => (
                    <button
                      key={s}
                      onClick={() => {
                        setSelectedStatus(s);
                        setIsStatusDropdownOpen(false);
                      }}
                      className="w-full text-left px-3.5 py-2 hover:bg-sky-50 hover:text-[#0070e0] transition-colors"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Search Bar */}
            <div>
              <span className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">Search Logs</span>
              <div className="relative">
                <input
                  type="text"
                  placeholder="Search Staff, Gates, Booking IDs..."
                  value={searchVal}
                  onChange={(e) => setSearchVal(e.target.value)}
                  className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0070e0] text-slate-900 placeholder-slate-400 font-semibold shadow-xs"
                />
                <Search size={16} className="absolute left-3 top-3 text-slate-400" />
              </div>
            </div>
          </div>

          {/* Action Button: Manual Verify User */}
          <div className="w-full lg:w-auto flex shrink-0 justify-end">
            <button
              onClick={() => setIsVerifyModalOpen(true)}
              className="h-10 px-5 bg-[#00b96b] hover:bg-[#00a35c] text-white text-xs font-black rounded-lg flex items-center justify-center gap-2 transition-all shadow-xs w-full sm:w-auto cursor-pointer"
            >
              <Check size={16} />
              <span>Manual Check-in</span>
            </button>
          </div>
        </div>
      </div>

      {/* Section 2: Stats Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Card 1: Total Gates */}
        <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-sky-100 text-[#0070e0] flex items-center justify-center shrink-0 border border-sky-200 shadow-xs">
            <DoorOpen size={24} />
          </div>
          <div>
            <span className="block text-xs font-bold text-slate-500 uppercase tracking-wider">Total Gates</span>
            <span className="text-2xl font-black text-slate-900 mt-0.5 block">{stats.totalGates}</span>
          </div>
        </div>

        {/* Card 2: Active Staff */}
        <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0 border border-emerald-300 shadow-xs">
            <Users size={24} />
          </div>
          <div>
            <span className="block text-xs font-bold text-slate-500 uppercase tracking-wider">Active Staff</span>
            <span className="text-2xl font-black text-emerald-800 mt-0.5 block">{stats.activeStaff}</span>
          </div>
        </div>

        {/* Card 3: Total Entries */}
        <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-xs flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-[#5331EA]/15 text-[#5331EA] flex items-center justify-center shrink-0 border border-[#AC9BF7]/50 shadow-xs">
              <ClipboardList size={24} />
            </div>
            <div>
              <span className="block text-xs font-bold text-slate-500 uppercase tracking-wider">Total Entries</span>
              <span className="text-2xl font-black text-slate-900 mt-0.5 block">{stats.totalEntries.toLocaleString()}</span>
            </div>
        </div>
      </div>

      {/* Section 2.4: Gates Management CRUD */}
      <div className="bg-white rounded-[15px] p-8 mb-6">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-[22px] font-medium text-black" style={{ fontFamily: 'var(--font-anek-latin)' }}>
            Event Gates <span style={{ color: '#5331EA' }}>*</span>
          </h2>
        </div>
        <p className="text-[14px] font-medium text-[#686868] mb-5" style={{ fontFamily: 'var(--font-anek-latin)' }}>
          Create entry points first — verifiers will be assigned to these gates.
        </p>
        <div className="w-full h-[1px] bg-[#AEAEAE] mb-6" />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Create Gate Form */}
          <div className="lg:col-span-1 space-y-4">
            <label className="text-[14px] font-medium text-[#686868]" style={{ fontFamily: 'var(--font-anek-latin)' }}>
              Gate Name <span style={{ color: '#5331EA' }}>*</span>
            </label>
            <form onSubmit={handleCreateGate} className="space-y-4">
              <input
                type="text"
                value={newGateName}
                onChange={(e) => setNewGateName(e.target.value)}
                placeholder="e.g. Main Entry, VIP Gate 1"
                className="w-full h-[56px] px-5 bg-transparent border border-[#686868] rounded-[10px] outline-none focus:border-[#5331EA] text-[16px] font-medium text-black placeholder-[#AEAEAE]"
                style={{ fontFamily: 'var(--font-anek-latin)' }}
                required
              />
              <button
                type="submit"
                disabled={loadingGates || !newGateName.trim()}
                className="w-full h-[52px] bg-black hover:bg-zinc-800 disabled:bg-[#AEAEAE] text-white text-[15px] font-medium rounded-[10px] flex items-center justify-center gap-2 transition-all cursor-pointer"
                style={{ fontFamily: 'var(--font-anek-latin)' }}
              >
                {loadingGates ? <RefreshCw className="animate-spin" size={16} /> : <Plus size={18} />}
                Create Gate
              </button>
            </form>
          </div>

          {/* Registered Gates */}
          <div className="lg:col-span-2 space-y-3">
            <label className="text-[14px] font-medium text-[#686868]" style={{ fontFamily: 'var(--font-anek-latin)' }}>
              Registered Gates
            </label>
            <div className="flex flex-wrap gap-3 mt-1">
                {gates.map((g) => (
                  <div key={g.id} className="flex items-center gap-2 bg-white border border-[#686868] pl-4 pr-2 py-2 rounded-[10px] text-[14px] font-medium text-black" style={{ fontFamily: 'var(--font-anek-latin)' }}>
                    <DoorOpen size={14} className="text-[#5331EA]" />
                    <span>{g.name}</span>
                    <button
                      onClick={() => {
                        setConfirmModal({
                          isOpen: true,
                          title: 'Delete Gate',
                          message: `Are you sure you want to delete gate '${g.name}'?`,
                          confirmText: 'Delete Gate',
                          onConfirm: async () => {
                            setConfirmModal(prev => ({ ...prev, isOpen: false }));
                            await handleDeleteGate(g.id);
                            showToast(`Gate '${g.name}' deleted successfully!`);
                          }
                        });
                      }}
                      className="w-6 h-6 flex items-center justify-center text-[#AEAEAE] hover:text-red-500 hover:bg-red-50 rounded-full transition-colors ml-1 cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
          </div>
        </div>
      </div>

      {/* Section 2.5: Verifiers Management CRUD */}
      <div className="bg-white rounded-[15px] p-8">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-[22px] font-medium text-black" style={{ fontFamily: 'var(--font-anek-latin)' }}>
            Gate Verifiers <span style={{ color: '#5331EA' }}>*</span>
          </h2>
        </div>
        <p className="text-[14px] font-medium text-[#686868] mb-5" style={{ fontFamily: 'var(--font-anek-latin)' }}>
          Register staff who will scan and validate tickets at each gate entry point.
        </p>
        <div className="w-full h-[1px] bg-[#AEAEAE] mb-6" />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-1 space-y-4">
            <form onSubmit={handleFormSubmit} className="space-y-4">
              <div className="space-y-2">
                <label className="text-[14px] font-medium text-[#686868]" style={{ fontFamily: 'var(--font-anek-latin)' }}>
                  Verifier Name <span style={{ color: '#5331EA' }}>*</span>
                </label>
                <input
                  type="text"
                  value={newVerifierName}
                  onChange={(e) => setNewVerifierName(e.target.value)}
                  placeholder="e.g. Ramesh Kumar"
                  className="w-full h-[56px] px-5 bg-transparent border border-[#686868] rounded-[10px] outline-none focus:border-[#5331EA] text-[16px] font-medium text-black placeholder-[#AEAEAE]"
                  style={{ fontFamily: 'var(--font-anek-latin)' }}
                  required
                />
              </div>

              <div className="space-y-2">
                <label className="text-[14px] font-medium text-[#686868]" style={{ fontFamily: 'var(--font-anek-latin)' }}>
                  Mobile Number <span style={{ color: '#5331EA' }}>*</span>
                </label>
                <div className="flex items-stretch border border-[#686868] rounded-[10px] overflow-hidden focus-within:border-[#5331EA] transition-colors h-[56px]">
                  <div className="flex items-center gap-2 px-4 bg-[#F7F7F7] border-r border-[#686868] shrink-0">
                    <span className="text-[20px]">🇮🇳</span>
                    <span className="text-[14px] font-medium text-[#686868]" style={{ fontFamily: 'var(--font-anek-latin)' }}>+91</span>
                  </div>
                  <input
                    type="tel"
                    value={newVerifierPhone}
                    onChange={(e) => setNewVerifierPhone(e.target.value)}
                    placeholder="9876543210"
                    className="flex-1 px-4 bg-transparent outline-none text-[16px] font-medium text-black placeholder-[#AEAEAE]"
                    style={{ fontFamily: 'var(--font-anek-latin)' }}
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-[14px] font-medium text-[#686868]" style={{ fontFamily: 'var(--font-anek-latin)' }}>
                  Assign to Gate <span style={{ color: '#5331EA' }}>*</span>
                </label>
                <div className="relative">
                  <select
                    value={newVerifierGate}
                    onChange={(e) => setNewVerifierGate(e.target.value)}
                    className="w-full h-[56px] px-5 bg-transparent border border-[#686868] rounded-[10px] outline-none focus:border-[#5331EA] text-[16px] font-medium text-black appearance-none cursor-pointer"
                    style={{ fontFamily: 'var(--font-anek-latin)' }}
                    required
                  >
                    <option value="" disabled>Select a gate</option>
                    {gates.map((g) => (
                      <option key={g.id} value={g.name}>{g.name}</option>
                    ))}
                  </select>
                  <ChevronDown className="absolute right-4 top-1/2 -translate-y-1/2 text-[#686868] pointer-events-none" size={20} />
                </div>
              </div>

              {verifierError && (
                <div className="p-3.5 bg-red-50 border border-red-200 text-red-700 text-[13px] font-medium rounded-[10px]" style={{ fontFamily: 'var(--font-anek-latin)' }}>
                  {verifierError}
                </div>
              )}
              {verifierSuccess && (
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 text-[13px] font-medium rounded-[10px]" style={{ fontFamily: 'var(--font-anek-latin)' }}>
                  {verifierSuccess}
                </div>
              )}

              <button
                type="submit"
                disabled={loadingVerifiers}
                className="w-full h-[52px] bg-[#5331EA] hover:bg-[#4323ca] disabled:bg-[#AEAEAE] text-white text-[16px] font-medium rounded-[10px] flex items-center justify-center gap-2 transition-all cursor-pointer"
                style={{ fontFamily: 'var(--font-anek-latin)' }}
              >
                {loadingVerifiers ? (
                  <RefreshCw className="animate-spin" size={18} />
                ) : (
                  <>
                    <UserPlus size={18} />
                    <span>Register Verifier</span>
                  </>
                )}
              </button>
            </form>
          </div>

          <div className="lg:col-span-2 space-y-3">
            <label className="text-[14px] font-medium text-[#686868]" style={{ fontFamily: 'var(--font-anek-latin)' }}>
              Active Verifiers ({verifiers.length})
            </label>
            {verifiers.length === 0 ? (
              <div className="border border-[#AEAEAE] border-dashed rounded-[10px] p-8 flex flex-col items-center justify-center text-[#AEAEAE] bg-white mt-1">
                <User size={36} className="mb-3 opacity-40" />
                <p className="text-[14px] font-medium italic text-center" style={{ fontFamily: 'var(--font-anek-latin)' }}>
                  No verifiers registered yet. Use the form on the left to add staff.
                </p>
              </div>
            ) : (
              <div className="border border-[#AEAEAE] rounded-[10px] overflow-hidden bg-white mt-1">
                <table className="w-full text-[14px] text-left border-collapse" style={{ fontFamily: 'var(--font-anek-latin)' }}>
                  <thead className="bg-[#F7F7F7] border-b border-[#AEAEAE] text-[#686868] font-medium">
                    <tr>
                      <th className="py-3 px-4">Verifier Name</th>
                      <th className="py-3 px-4">Mobile</th>
                      <th className="py-3 px-4">Gate</th>
                      <th className="py-3 px-4 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#AEAEAE]">
                    {verifiers.map((v) => (
                      <tr key={v.phone} className="hover:bg-zinc-50 transition-colors">
                        <td className="py-3 px-4 font-semibold text-black">{v.name}</td>
                        <td className="py-3 px-4 text-[#686868]">+91 {v.phone}</td>
                        <td className="py-3 px-4">
                          <span className="inline-flex items-center gap-1 bg-[#F7F7F7] border border-[#AEAEAE] px-2.5 py-0.5 rounded-full text-[12px] font-medium text-black">
                            <DoorOpen size={12} className="text-[#5331EA]" />
                            {v.gate || 'Main Gate'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <button
                            onClick={() => {
                              setConfirmModal({
                                isOpen: true,
                                title: 'Delete Gate Verifier',
                                message: `Are you sure you want to delete verifier '${v.name}' (+91 ${v.phone})?`,
                                confirmText: 'Delete Verifier',
                                onConfirm: async () => {
                                  setConfirmModal(prev => ({ ...prev, isOpen: false }));
                                  await handleDeleteVerifier(v.phone);
                                  showToast(`Verifier '${v.name}' deleted successfully!`);
                                }
                              });
                            }}
                            className="text-[#AEAEAE] hover:text-red-500 p-1 rounded-full transition-colors cursor-pointer"
                            title="Delete Verifier"
                          >
                            <Trash2 size={16} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Manual Check-in Modal Overlay */}
      {isVerifyModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 font-sans animate-fadeIn">
          <div className="bg-white rounded-2xl max-w-md w-full overflow-hidden shadow-2xl border border-slate-200">
            <div className="px-6 py-4 bg-slate-900 text-white flex justify-between items-center shrink-0">
              <h3 className="text-sm font-black flex items-center gap-2">
                <ShieldAlert size={16} />
                <span>Admin Override: Manual Check-in</span>
              </h3>
              <button onClick={() => setIsVerifyModalOpen(false)} className="text-white/60 hover:text-white transition-colors cursor-pointer">
                <X size={18} />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <p className="text-xs text-slate-500 font-medium leading-relaxed">
                Manually verify a user who cannot scan their QR code. This action is logged permanently.
              </p>
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-500 uppercase">Booking ID</label>
                <input
                  type="text"
                  value={verifyBookingId}
                  onChange={(e) => setVerifyBookingId(e.target.value)}
                  placeholder="e.g. BK-7bed979a"
                  className="w-full h-10 px-3 bg-white border border-[#AEAEAE] rounded-lg outline-none focus:border-[#0AC655] text-xs font-bold uppercase"
                />
              </div>
              {verifyMessage && (
                <div className={`p-3 rounded-lg text-xs font-bold ${
                  verifyingStatus === 'success' ? 'bg-emerald-50 text-emerald-600 border border-emerald-200' : 'bg-red-50 text-red-600 border border-red-200'
                }`}>
                  {verifyMessage}
                </div>
              )}
              <div className="flex gap-2 pt-2">
                <button
                  onClick={() => setIsVerifyModalOpen(false)}
                  className="flex-1 h-10 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={async () => {
                    if(!verifyBookingId) return;
                    setVerifyingStatus('loading');
                    try {
                      const res = await fetch('/backend/api/organizer/overview/gatecontrol/manual-verify', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        credentials: 'include',
                        body: JSON.stringify({ eventId, bookingId: verifyBookingId })
                      });
                      const data = await res.json();
                      if(res.ok && data.success) {
                        setVerifyingStatus('success');
                        setVerifyMessage('Ticket verified successfully!');
                        fetchGateData();
                        setTimeout(() => { setIsVerifyModalOpen(false); setVerifyMessage(''); setVerifyBookingId(''); }, 1500);
                      } else {
                        setVerifyingStatus('error');
                        setVerifyMessage(data.error || 'Verification failed.');
                      }
                    } catch (err) {
                      setVerifyingStatus('error');
                      setVerifyMessage('Network error occurred.');
                    }
                  }}
                  disabled={!verifyBookingId || verifyingStatus === 'loading'}
                  className="flex-1 h-10 bg-[#0AC655] hover:bg-[#08a647] disabled:bg-slate-300 text-white text-xs font-bold rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {verifyingStatus === 'loading' ? <RefreshCw className="animate-spin" size={14} /> : <Check size={14} />}
                  <span>Force Verify</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Section 3: Main Data Table */}
      <div className="bg-white rounded-[15px] p-5 border border-[#AEAEAE]">
        <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4 mb-4 pb-2 border-b border-[#AEAEAE]/40">
          <h2 className="text-[15.5px] font-black text-slate-900">Live Gate Entry Logs — Total: {totalRecords}</h2>
          
          <div className="flex flex-wrap items-center gap-3 w-full xl:w-auto justify-end">
            {/* Load Limit Selectors */}
            <div className="flex items-center gap-1.5 font-sans">
              <span className="text-[10px] text-slate-400 font-bold uppercase mr-1">Load Limit:</span>
              {[10, 50, 100].map(size => (
                <button
                  key={size}
                  onClick={() => {
                    setBaseLimit(size);
                    setItemsPerPage(size);
                    setCurrentPage(1);
                  }}
                  className={`px-2.5 py-1 text-[10px] font-bold rounded border cursor-pointer ${
                    baseLimit === size
                      ? 'bg-[#5331EA] text-white border-[#5331EA]'
                      : 'bg-white hover:bg-slate-50 text-slate-600 border-[#AEAEAE]'
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>

            {/* Page-by-page Pagination Controls */}
            <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500 font-sans">
              <button
                onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                disabled={safeCurrentPage === 1}
                className="h-8 px-2.5 border border-[#AEAEAE] bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold rounded-lg transition-all disabled:opacity-40 disabled:hover:bg-white cursor-pointer"
              >
                Previous
              </button>
              <span className="px-1 text-slate-600 font-semibold">
                Page <strong className="text-slate-900">{safeCurrentPage}</strong> of <strong className="text-slate-900">{Math.max(1, Math.ceil(totalRecords / Math.max(itemsPerPage, 1)))}</strong>
              </span>
              <button
                onClick={() => setCurrentPage(prev => Math.min(prev + 1, Math.max(1, Math.ceil(totalRecords / Math.max(itemsPerPage, 1))))) }
                disabled={safeCurrentPage >= Math.max(1, Math.ceil(totalRecords / Math.max(itemsPerPage, 1)))}
                className="h-8 px-2.5 border border-[#AEAEAE] bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold rounded-lg transition-all disabled:opacity-40 disabled:hover:bg-white cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-[#f8f9fb] border-b border-[#AEAEAE] text-slate-500 font-semibold text-[10px] uppercase tracking-wider">
                <th className="py-3 px-3 rounded-l-md">Entry Time</th>
                <th className="py-3 px-3">Booking ID</th>
                <th className="py-3 px-3">Attendee Name</th>
                <th className="py-3 px-3">Entered Gate</th>
                <th className="py-3 px-3">Check-In Time</th>
                <th className="py-3 px-3">Check-Out Time</th>
                <th className="py-3 px-3">Time Spent (Duration)</th>
                <th className="py-3 px-3 rounded-r-md text-center">Entry Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#AEAEAE] text-slate-800">
              {visibleLogs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400 italic">No logs found.</td>
                </tr>
              ) : (
                visibleLogs.map((row, idx) => {
                  let statusBg = 'bg-slate-100 text-slate-700';
                  if (row.status === 'Verified' || row.status === 'Checked In') statusBg = 'bg-emerald-100 text-emerald-700';
                  else if (row.status === 'Checked Out') statusBg = 'bg-blue-100 text-blue-700';
                  return (
                    <tr key={idx} className="hover:bg-slate-50/40 transition-colors">
                      <td className="py-3 px-3 font-bold">{row.time}</td>
                      <td className="py-3 px-3 font-mono font-bold text-slate-900">{row.userId || row.id || '—'}</td>
                      <td className="py-3 px-3 font-semibold">{row.user || '—'}</td>
                      <td className="py-3 px-3 font-bold text-[#5331EA]">{row.gate}</td>
                      <td className="py-3 px-3">{row.check_in_time_str || row.time}</td>
                      <td className="py-3 px-3">{row.check_out_time_str || 'Not Checked Out'}</td>
                      <td className="py-3 px-3 font-semibold text-slate-700">
                        {formatDuration(row.check_in_time_str || row.time, row.check_out_time_str)}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span className={`inline-block text-[9px] font-bold px-2 py-0.5 rounded-full ${statusBg}`}>
                          {row.status}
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

      {/* MODALS & TOASTS */}
      {confirmModal.isOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 font-sans animate-fadeIn">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 space-y-4 text-center">
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
              <Trash2 size={24} />
            </div>
            <div>
              <h3 className="text-lg font-black text-slate-900">{confirmModal.title}</h3>
              <p className="text-xs text-slate-500 font-bold mt-1 leading-relaxed">{confirmModal.message}</p>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))}
                className="flex-1 h-10 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black rounded-xl transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={confirmModal.onConfirm}
                className="flex-1 h-10 bg-rose-600 hover:bg-rose-700 text-white text-xs font-black rounded-xl transition-all cursor-pointer shadow-xs"
              >
                {confirmModal.confirmText || 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}

      {editGateModal.isOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 font-sans animate-fadeIn">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-black text-slate-900">Edit Log Gate</h3>
              <button onClick={() => setEditGateModal({ isOpen: false, logId: '', currentGate: '' })} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X size={18} />
              </button>
            </div>
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-600 uppercase tracking-wider">Gate Name</label>
              <input
                type="text"
                value={editGateInputValue}
                onChange={(e) => setEditGateInputValue(e.target.value)}
                className="w-full h-10 px-3 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-900 outline-none focus:border-[#0070e0]"
              />
            </div>
            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setEditGateModal({ isOpen: false, logId: '', currentGate: '' })}
                className="flex-1 h-10 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-black rounded-xl transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => executeUpdateLogGate(editGateModal.logId, editGateInputValue)}
                className="flex-1 h-10 bg-[#0070e0] hover:bg-[#0060c0] text-white text-xs font-black rounded-xl transition-all cursor-pointer shadow-xs"
              >
                Save Gate
              </button>
            </div>
          </div>
        </div>
      )}

      {toast.isOpen && (
        <div className="fixed bottom-6 right-6 z-50 animate-fadeIn">
          <div className={`px-4 py-3 rounded-2xl shadow-2xl border text-xs font-black flex items-center gap-2.5 ${
            toast.type === 'success'
              ? 'bg-slate-900 text-white border-slate-800'
              : 'bg-rose-600 text-white border-rose-700'
          }`}>
            {toast.type === 'success' ? <CheckCircle className="text-emerald-400" size={16} /> : <AlertTriangle className="text-rose-200" size={16} />}
            <span>{toast.message}</span>
          </div>
        </div>
      )}

    </div>
  );
}
