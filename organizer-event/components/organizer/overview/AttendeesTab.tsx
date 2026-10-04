'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
    Search,
    User,
    Link2,
    Check,
    X,
    ChevronDown,
    Contact,
    CreditCard,
    FileSpreadsheet,
    QrCode,
    Edit,
    Trash2,
    Eye,
    Copy,
    Clock,
    AlertCircle
} from 'lucide-react';
import { BookingData } from './types';

interface AttendeesTabProps {
    bookings: BookingData[];
    loadingBookings: boolean;
    searchQuery: string;
    setSearchQuery: (val: string) => void;
    handleExportCSV: () => void;
    listingName?: string;
}

interface VerificationLog {
    id: string;
    booking_id: string;
    user_name: string;
    user_email: string;
    booking_category: string;
    gate_entered: string;
    verified_by: string;
    status: string;
    booked_at: string;
    check_in_time_str?: string;
    check_out_time_str?: string;
}

interface CategoryTotal {
    category: string;
    total: number;
}

interface UnverifiedBooking {
    booking_id: string;
    user_name: string;
    user_email: string;
    booking_category: string;
    status: string;
}

export default function AttendeesTab({
    bookings: propBookings,
    loadingBookings: propLoadingBookings,
    searchQuery: propSearchQuery,
    setSearchQuery: propSetSearchQuery,
    handleExportCSV: propHandleExportCSV,
    listingName
}: AttendeesTabProps) {
    // URL Context
    const [eventId, setEventId] = useState<string>('');

    // Fetch States
    const [checkedInLogs, setCheckedInLogs] = useState<VerificationLog[]>([]);
    const [unverifiedList, setUnverifiedList] = useState<UnverifiedBooking[]>([]);
    const [categoryTotals, setCategoryTotals] = useState<CategoryTotal[]>([]);
    const [totalTicketCount, setTotalTicketCount] = useState(0);
    const [gateOpeningTime, setGateOpeningTime] = useState('');
    const [totalRecords, setTotalRecords] = useState(0);
    const [totalPages, setTotalPages] = useState(1);
    const [loading, setLoading] = useState(true);

    // Search & Filter States
    const [searchVal, setSearchVal] = useState('');
    const [itemsPerPage, setItemsPerPage] = useState(100);
    const [currentPage, setCurrentPage] = useState(1);
    const [selectedBookingDetails, setSelectedBookingDetails] = useState<VerificationLog | null>(null);
    const [copiedId, setCopiedId] = useState<string | null>(null);

    const handleCopyText = (text: string) => {
        if (!text) return;
        try {
            navigator.clipboard.writeText(text);
            setCopiedId(text);
            setTimeout(() => setCopiedId(null), 2000);
        } catch (err) {
            console.error('Failed to copy', err);
        }
    };

    const [isVerifyModalOpen, setIsVerifyModalOpen] = useState(false);
    const [inputBookingId, setInputBookingId] = useState('');
    const [verificationFeedback, setVerificationFeedback] = useState<{
        type: 'success' | 'warning' | 'error';
        message: string;
    } | null>(null);
    const [canCheckIn, setCanCheckIn] = useState<boolean>(true);
    const [checkInBlockedReason, setCheckInBlockedReason] = useState<string>('');
    const [lifecycleStatus, setLifecycleStatus] = useState<string>('live');

    // Dropdown open states
    const [activeDropdown, setActiveDropdown] = useState<string | null>(null);

    // Filter Selection States
    const [selectedCategory, setSelectedCategory] = useState('All Categories');
    const [selectedGate, setSelectedGate] = useState('All Gates');
    const [selectedVerifier, setSelectedVerifier] = useState('All Verifiers');
    const [selectedStatus, setSelectedStatus] = useState('All Statuses');
    const [selectedTime, setSelectedTime] = useState('All Time');
    const [selectedAmPm, setSelectedAmPm] = useState('Full Day');

    // Custom filter bounds
    const [customStartDate, setCustomStartDate] = useState('');
    const [customEndDate, setCustomEndDate] = useState('');

    // 12-Hour AM/PM Custom Hour filter states
    const [customStartHour, setCustomStartHour] = useState('06');
    const [customStartMin, setCustomStartMin] = useState('00');
    const [customStartAmPm, setCustomStartAmPm] = useState('AM');

    const [customEndHour, setCustomEndHour] = useState('11');
    const [customEndMin, setCustomEndMin] = useState('00');
    const [customEndAmPm, setCustomEndAmPm] = useState('PM');

    // Helper to compute minutes from midnight for 12-hour AM/PM inputs
    const getMinutesFromMidnight = (hourStr: string, minStr: string, ampm: string): number => {
        let hour = parseInt(hourStr, 10);
        const minutes = parseInt(minStr, 10);

        if (ampm === 'PM' && hour !== 12) {
            hour += 12;
        } else if (ampm === 'AM' && hour === 12) {
            hour = 0;
        }

        return hour * 60 + minutes;
    };

    // Load active event ID from window location search
    useEffect(() => {
        if (typeof window !== 'undefined') {
            const params = new URLSearchParams(window.location.search);
            setEventId(params.get('id') || '');
        }
    }, []);

    // Main Fetch Function
    const fetchAttendees = useCallback(async () => {
        if (!eventId) return;
        setLoading(true);
        try {
            const startMinutes = getMinutesFromMidnight(customStartHour, customStartMin, customStartAmPm);
            const endMinutes = getMinutesFromMidnight(customEndHour, customEndMin, customEndAmPm);

            const isAllCategories = !selectedCategory || selectedCategory.toLowerCase().trim() === 'all' || selectedCategory.toLowerCase().trim() === 'all categories';
            const isAllGates = !selectedGate || selectedGate.toLowerCase().trim() === 'all' || selectedGate.toLowerCase().trim() === 'all gates';
            const isAllVerifiers = !selectedVerifier || selectedVerifier.toLowerCase().trim() === 'all' || selectedVerifier.toLowerCase().trim() === 'all verifiers';

            const queryParams = new URLSearchParams({
                eventId: eventId,
                query: searchVal,
                category: isAllCategories ? '' : selectedCategory,
                gate: isAllGates ? '' : selectedGate,
                verifier: isAllVerifiers ? '' : selectedVerifier,
                status: selectedStatus === 'All Statuses' ? '' : selectedStatus,
                datePeriod: selectedTime,
                fromDate: customStartDate,
                toDate: customEndDate,
                timePeriod: selectedAmPm,
                startMinutes: String(startMinutes),
                endMinutes: String(endMinutes),
                page: String(currentPage),
                limit: String(itemsPerPage)
            });

            const res = await fetch(`/backend/api/organizer/overview/attendees?${queryParams.toString()}`, {
                credentials: 'include'
            });
            if (res.ok) {
                const result = await res.json();
                if (result.success && result.data) {
                    const d = result.data;
                    setCheckedInLogs(d.checkedIn || []);
                    setUnverifiedList(d.unverified || []);
                    const nextCategoryTotals = d.categoryTotals || [];
                    setCategoryTotals(nextCategoryTotals);
                    setTotalTicketCount(nextCategoryTotals.reduce(
                        (sum: number, item: CategoryTotal) => sum + Number(item.total || 0),
                        0
                    ));
                    setGateOpeningTime(d.gateOpeningTime || '');
                    setTotalRecords(d.totalRecords || 0);
                    setTotalPages(d.totalPages || 1);
                    setCanCheckIn(d.canCheckIn ?? true);
                    setCheckInBlockedReason(d.checkInBlockedReason || '');
                    setLifecycleStatus(d.lifecycleStatus || 'live');
                }
            }
        } catch (err) {
            console.error('Error fetching attendees list:', err);
        } finally {
            setLoading(false);
        }
    }, [
        eventId, searchVal, selectedCategory, selectedGate, selectedVerifier, selectedStatus,
        selectedTime, customStartDate, customEndDate, selectedAmPm,
        customStartHour, customStartMin, customStartAmPm,
        customEndHour, customEndMin, customEndAmPm,
        itemsPerPage, currentPage
    ]);

    // Triggers when page filters or search criteria change
    useEffect(() => {
        fetchAttendees();
    }, [fetchAttendees]);

    // Reset pagination to page 1 on search or filter change
    const resetPaginationAndFilters = () => {
        setCurrentPage(1);
    };

    // Action: Verify attendee online using the new API
    const handleVerifyAttendee = async () => {
        setVerificationFeedback(null);
        if (!canCheckIn) {
            setVerificationFeedback({
                type: 'error',
                message: checkInBlockedReason || 'Verification is only permitted on the event day.'
            });
            return;
        }

        if (!inputBookingId.trim()) {
            setVerificationFeedback({ type: 'error', message: 'Please enter a valid Booking ID.' });
            return;
        }

        const cleanId = inputBookingId.trim().toUpperCase();

        try {
            const res = await fetch('/backend/api/organizer/overview/attendees/verify', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                credentials: 'include',
                body: JSON.stringify({
                    bookingId: cleanId,
                    gate: 'Main Gate'
                })
            });

            const data = await res.json();
            if (res.ok && data.success) {
                setVerificationFeedback({
                    type: 'success',
                    message: `Successfully verified and checked in! Booking ID: ${cleanId}.`
                });
                setInputBookingId('');
                fetchAttendees();
            } else {
                setVerificationFeedback({
                    type: 'error',
                    message: data.error || 'Failed to verify booking ID.'
                });
            }
        } catch (err) {
            setVerificationFeedback({
                type: 'error',
                message: 'Error communicating with backend check-in services.'
            });
        }
    };

    // Export Filtered Checked-In Attendees to CSV
    const localExportCSV = () => {
        if (checkedInLogs.length === 0) return;
        const headers = ['Booking ID', 'Attendee Name', 'Email Address', 'Category', 'Gate Entered', 'Verified By', 'Status', 'Check-In Date/Time'];
        const rows = checkedInLogs.map(b => [
            b.booking_id,
            b.user_name,
            b.user_email,
            b.booking_category,
            b.gate_entered,
            b.verified_by,
            b.status,
            new Date(b.booked_at).toLocaleString()
        ]);
        const csvContent = "data:text/csv;charset=utf-8," 
            + [headers.join(','), ...rows.map(e => e.map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))].join('\n');
        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", `event_check_in_logs.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    const toggleDropdown = (dropdown: string) => {
        setActiveDropdown(prev => (prev === dropdown ? null : dropdown));
    };

    const safeCurrentPage = Math.max(1, Math.min(currentPage, totalPages || 1));
    const visibleLogs = checkedInLogs;
    const categoryTicketTotal = categoryTotals.reduce((sum, item) => sum + item.total, 0);
    const categoriesMatchTotal = categoryTicketTotal === totalTicketCount;
    const formatStatus = (status: string) => ({
        checked_in: 'Checked In',
        checked_out: 'Checked Out',
        no_checkin: 'No Check-In',
        no_checkout: 'No Check-Out',
    } as Record<string, string>)[status] || status;
    const statusOptions = [
        { label: 'All Statuses', value: '' },
        { label: 'Checked In', value: 'checked_in' },
        { label: 'Checked Out', value: 'checked_out' },
        { label: 'No Check-In', value: 'no_checkin' },
        { label: 'No Check-Out', value: 'no_checkout' },
    ];

    return (
        <div className="space-y-6 text-[#1c1525] font-sans pb-6">

            {/* Section 1: Filters & Search Panel */}
            <div className="bg-white rounded-xl p-5 border border-slate-200 shadow-sm relative z-30 space-y-4">

                {/* Row 1: Title and Main Actions */}
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                    <div>
                        <h2 className="text-xl font-black text-slate-900 tracking-tight">Check-In Management</h2>
                        <p className="text-xs text-slate-500 font-bold mt-0.5">Attendee Check-In History Directory</p>
                    </div>

                    <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
                        {/* Search Input */}
                        <div className="relative w-full sm:w-80">
                            <input
                                type="text"
                                placeholder="Search name, email, booking ID..."
                                value={searchVal}
                                onChange={(e) => {
                                    setSearchVal(e.target.value);
                                    resetPaginationAndFilters();
                                }}
                                className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0070e0] text-slate-900 placeholder-slate-400 font-semibold shadow-xs"
                            />
                            <Search size={16} className="absolute left-3 top-3 text-slate-400" />
                        </div>

                        {/* Export CSV Button */}
                        <button
                            onClick={localExportCSV}
                            className="h-10 px-4 bg-[#0070e0] hover:bg-[#0060c0] text-white text-xs font-black rounded-lg flex items-center justify-center gap-2 transition-all shadow-xs shrink-0 cursor-pointer"
                        >
                            <FileSpreadsheet size={16} />
                            <span>Export Attendees</span>
                        </button>

                        {/* Verify Attendee Button */}
                        <button
                            onClick={() => {
                                setIsVerifyModalOpen(true);
                                setVerificationFeedback(null);
                                setInputBookingId('');
                            }}
                            className="h-10 px-4 bg-[#00b96b] hover:bg-[#00a35c] text-white text-xs font-black rounded-lg flex items-center justify-center gap-2 transition-all shadow-xs shrink-0 cursor-pointer"
                        >
                            <QrCode size={16} />
                            <span>Verify Attendee</span>
                        </button>
                    </div>
                </div>

                {/* Row 2: Advanced Custom Multi-Filters */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5 pt-4 border-t border-slate-100">

                    {/* 1. Ticket Category Filter */}
                    <div className="relative">
                        <span className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">Ticket Category</span>
                        <button
                            onClick={() => toggleDropdown('category')}
                            className="w-full h-10 px-3 border border-slate-300 bg-white rounded-lg flex items-center justify-between text-sm font-semibold text-slate-800 focus:outline-none hover:border-[#0070e0] shadow-xs"
                        >
                            <span>{selectedCategory}</span>
                            <ChevronDown size={15} className="text-slate-400" />
                        </button>
                        {activeDropdown === 'category' && (
                            <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg overflow-hidden z-40 text-sm text-slate-800 shadow-xl">
                                {(() => {
                                    const cats = new Set<string>();
                                    checkedInLogs.forEach(log => {
                                        if (log.booking_category) cats.add(log.booking_category);
                                    });
                                    unverifiedList.forEach(item => {
                                        if (item.booking_category) cats.add(item.booking_category);
                                    });
                                    return ['All Categories', ...Array.from(cats)];
                                })().map(cat => (
                                    <div
                                        key={cat}
                                        onClick={() => {
                                            setSelectedCategory(cat);
                                            setActiveDropdown(null);
                                            resetPaginationAndFilters();
                                        }}
                                        className="px-3.5 py-2.5 hover:bg-sky-50 hover:text-[#0070e0] cursor-pointer font-bold"
                                    >
                                        {cat}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* 2. Gate Filter */}
                    <div className="relative">
                        <span className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">Gate Entry Point</span>
                        <button
                            onClick={() => toggleDropdown('gate')}
                            className="w-full h-10 px-3 border border-slate-300 bg-white rounded-lg flex items-center justify-between text-sm font-semibold text-slate-800 focus:outline-none hover:border-[#0070e0] shadow-xs"
                        >
                            <span>{selectedGate}</span>
                            <ChevronDown size={15} className="text-slate-400" />
                        </button>
                        {activeDropdown === 'gate' && (
                            <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg overflow-hidden z-40 text-sm text-slate-800 shadow-xl">
                                {['All Gates', 'Main Gate', 'Gate 1', 'Gate 2', 'VIP Gate'].map(gate => (
                                    <div
                                        key={gate}
                                        onClick={() => {
                                            setSelectedGate(gate);
                                            setActiveDropdown(null);
                                            resetPaginationAndFilters();
                                        }}
                                        className="px-3.5 py-2.5 hover:bg-sky-50 hover:text-[#0070e0] cursor-pointer font-bold"
                                    >
                                        {gate}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* 3. Verifier Filter */}
                    <div className="relative">
                        <span className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">Gate Verifier</span>
                        <button
                            onClick={() => toggleDropdown('verifier')}
                            className="w-full h-10 px-3 border border-slate-300 bg-white rounded-lg flex items-center justify-between text-sm font-semibold text-slate-800 focus:outline-none hover:border-[#0070e0] shadow-xs"
                        >
                            <span>{selectedVerifier}</span>
                            <ChevronDown size={15} className="text-slate-400" />
                        </button>
                        {activeDropdown === 'verifier' && (
                            <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg overflow-hidden z-40 text-sm text-slate-800 shadow-xl">
                                {['All Verifiers', 'Verifier 1 (Bouncer)', 'Verifier 2 (Staff)', 'Verifier 3', 'Admin Staff'].map(v => (
                                    <div
                                        key={v}
                                        onClick={() => {
                                            setSelectedVerifier(v);
                                            setActiveDropdown(null);
                                            resetPaginationAndFilters();
                                        }}
                                        className="px-3.5 py-2.5 hover:bg-sky-50 hover:text-[#0070e0] cursor-pointer font-bold"
                                    >
                                        {v}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* 4. Check-in Status Filter */}
                    <div className="relative">
                        <span className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">Status</span>
                        <button
                            onClick={() => toggleDropdown('status')}
                            className="w-full h-10 px-3 border border-slate-300 bg-white rounded-lg flex items-center justify-between text-sm font-semibold text-slate-800 focus:outline-none hover:border-[#0070e0] shadow-xs"
                        >
                            <span>{statusOptions.find(option => option.value === selectedStatus)?.label || 'All Statuses'}</span>
                            <ChevronDown size={15} className="text-slate-400" />
                        </button>
                        {activeDropdown === 'status' && (
                            <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg overflow-hidden z-40 text-sm text-slate-800 shadow-xl">
                                {statusOptions.map(option => (
                                    <div key={option.label} onClick={() => { setSelectedStatus(option.value || 'All Statuses'); setActiveDropdown(null); resetPaginationAndFilters(); }} className="px-3.5 py-2.5 hover:bg-sky-50 hover:text-[#0070e0] cursor-pointer font-bold">
                                        {option.label}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* 5. Time Range Preset */}
                    <div className="relative">
                        <span className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">Date Range</span>
                        <button
                            onClick={() => toggleDropdown('time')}
                            className="w-full h-10 px-3 border border-slate-300 bg-white rounded-lg flex items-center justify-between text-sm font-semibold text-slate-800 focus:outline-none hover:border-[#0070e0] shadow-xs"
                        >
                            <span>{selectedTime}</span>
                            <ChevronDown size={15} className="text-slate-400" />
                        </button>
                        {activeDropdown === 'time' && (
                            <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg overflow-hidden z-40 text-sm text-slate-800 shadow-xl">
                                {['All Time', 'Today', 'Yesterday', 'Last Week', 'Custom Range'].map(t => (
                                    <div
                                        key={t}
                                        onClick={() => {
                                            setSelectedTime(t);
                                            setActiveDropdown(null);
                                            resetPaginationAndFilters();
                                        }}
                                        className="px-3.5 py-2.5 hover:bg-sky-50 hover:text-[#0070e0] cursor-pointer font-bold"
                                    >
                                        {t}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* 6. AM/PM Session Filter */}
                    <div className="relative">
                        <span className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">Time of Day (AM/PM)</span>
                        <button
                            onClick={() => toggleDropdown('ampm')}
                            className="w-full h-10 px-3 border border-slate-300 bg-white rounded-lg flex items-center justify-between text-sm font-semibold text-slate-800 focus:outline-none hover:border-[#0070e0] shadow-xs"
                        >
                            <span>{selectedAmPm}</span>
                            <ChevronDown size={15} className="text-slate-400" />
                        </button>
                        {activeDropdown === 'ampm' && (
                            <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg overflow-hidden z-40 text-sm text-slate-800 shadow-xl">
                                {['Full Day', 'AM (Before 12 PM)', 'PM (After 12 PM)', 'Custom Time Range'].map(ampmOpt => (
                                    <div
                                        key={ampmOpt}
                                        onClick={() => {
                                            setSelectedAmPm(ampmOpt);
                                            setActiveDropdown(null);
                                            resetPaginationAndFilters();
                                        }}
                                        className="px-3.5 py-2.5 hover:bg-sky-50 hover:text-[#0070e0] cursor-pointer font-bold"
                                    >
                                        {ampmOpt}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                </div>

                {/* Row 3: Sub-Row for Custom Range Selection (Dates or Hours) */}
                {(selectedTime === 'Custom Range' || selectedAmPm === 'Custom Time Range') && (
                    <div className="flex flex-wrap items-center gap-6 pt-3.5 border-t border-slate-100 animate-fadeIn">
                        {gateOpeningTime && <p className="w-full text-xs font-bold text-amber-700">Custom time filters cannot start before the event gate opening time ({gateOpeningTime}).</p>}
                        {selectedTime === 'Custom Range' && (
                            <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">Custom Dates:</span>
                                <input
                                    type="date"
                                    value={customStartDate}
                                    onChange={(e) => {
                                        setCustomStartDate(e.target.value);
                                        resetPaginationAndFilters();
                                    }}
                                    className="h-10 px-3 text-sm border border-slate-300 bg-white rounded-lg focus:outline-none text-slate-900 font-bold shadow-xs"
                                />
                                <span className="text-xs font-bold text-slate-500 uppercase">to</span>
                                <input
                                    type="date"
                                    value={customEndDate}
                                    onChange={(e) => {
                                        setCustomEndDate(e.target.value);
                                        resetPaginationAndFilters();
                                    }}
                                    className="h-10 px-3 text-sm border border-slate-300 bg-white rounded-lg focus:outline-none text-slate-900 font-bold shadow-xs"
                                />
                            </div>
                        )}

                        {selectedAmPm === 'Custom Time Range' && (
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">Custom Hours Range:</span>

                                {/* Start Time Selects (12 Hour format) */}
                                <div className="flex items-center gap-1 border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white shadow-xs">
                                    <select
                                        value={customStartHour}
                                        onChange={(e) => { setCustomStartHour(e.target.value); resetPaginationAndFilters(); }}
                                        className="text-sm bg-transparent font-bold focus:outline-none text-slate-900 cursor-pointer"
                                    >
                                        {['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'].map(h => (
                                            <option key={h} value={h}>{h}</option>
                                        ))}
                                    </select>
                                    <span className="text-sm text-slate-500 font-bold">:</span>
                                    <select
                                        value={customStartMin}
                                        onChange={(e) => { setCustomStartMin(e.target.value); resetPaginationAndFilters(); }}
                                        className="text-sm bg-transparent font-bold focus:outline-none text-slate-900 cursor-pointer"
                                    >
                                        {['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'].map(m => (
                                            <option key={m} value={m}>{m}</option>
                                        ))}
                                    </select>
                                    <select
                                        value={customStartAmPm}
                                        onChange={(e) => { setCustomStartAmPm(e.target.value); resetPaginationAndFilters(); }}
                                        className="text-sm bg-transparent font-black focus:outline-none text-[#5331EA] cursor-pointer ml-1"
                                    >
                                        <option value="AM">AM</option>
                                        <option value="PM">PM</option>
                                    </select>
                                </div>

                                <span className="text-xs font-bold text-slate-500 uppercase">to</span>

                                {/* End Time Selects (12 Hour format) */}
                                <div className="flex items-center gap-1 border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white shadow-xs">
                                    <select
                                        value={customEndHour}
                                        onChange={(e) => { setCustomEndHour(e.target.value); resetPaginationAndFilters(); }}
                                        className="text-sm bg-transparent font-bold focus:outline-none text-slate-900 cursor-pointer"
                                    >
                                        {['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'].map(h => (
                                            <option key={h} value={h}>{h}</option>
                                        ))}
                                    </select>
                                    <span className="text-sm text-slate-500 font-bold">:</span>
                                    <select
                                        value={customEndMin}
                                        onChange={(e) => { setCustomEndMin(e.target.value); resetPaginationAndFilters(); }}
                                        className="text-sm bg-transparent font-bold focus:outline-none text-slate-900 cursor-pointer"
                                    >
                                        {['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'].map(m => (
                                            <option key={m} value={m}>{m}</option>
                                        ))}
                                    </select>
                                    <select
                                        value={customEndAmPm}
                                        onChange={(e) => { setCustomEndAmPm(e.target.value); resetPaginationAndFilters(); }}
                                        className="text-sm bg-transparent font-black focus:outline-none text-[#5331EA] cursor-pointer ml-1"
                                    >
                                        <option value="AM">AM</option>
                                        <option value="PM">PM</option>
                                    </select>
                                </div>
                            </div>
                        )}
                    </div>
                )}

            </div>

            {/* Section 2: Stats Summary Cards */}
            <div className="flex flex-wrap items-center gap-3">
                <div className="bg-[#0f2238] text-white rounded-[15px] p-3.5 border border-[#0f2238] flex items-center gap-3 shadow-xs flex-1 min-w-[140px] max-w-[210px]">
                    <div className="w-9 h-9 rounded-xl bg-white/10 text-sky-200 flex items-center justify-center shrink-0 border border-white/20 shadow-xs">
                        <CreditCard size={18} />
                    </div>
                    <div>
                        <span className="block text-[10px] font-bold text-sky-200 uppercase tracking-wider">Total</span>
                        <span className="text-xl font-black text-white leading-tight block">{totalTicketCount}</span>
                        <span className="text-[10px] font-bold text-slate-300">Tickets</span>
                    </div>
                </div>
                {categoryTotals.length > 0 ? categoryTotals.map((item) => (
                    <div key={item.category} className="bg-white rounded-[15px] p-3.5 border border-slate-300 flex items-center gap-3 shadow-xs flex-1 min-w-[140px] max-w-[210px]">
                        <div className="w-9 h-9 rounded-xl bg-sky-50 text-[#0070e0] flex items-center justify-center shrink-0 border border-sky-200 shadow-xs">
                            <CreditCard size={18} />
                        </div>
                        <div>
                            <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider truncate max-w-[110px]">{item.category}</span>
                            <span className="text-xl font-black text-slate-900 leading-tight block">{item.total}</span>
                            <span className="text-[10px] font-bold text-slate-500">Tickets</span>
                        </div>
                    </div>
                )) : <div className="text-sm font-bold text-slate-500">No ticket categories available.</div>}
            </div>
            <div className={`text-xs font-bold ${categoriesMatchTotal ? 'text-emerald-700' : 'text-rose-700'}`}>
                Category total: {categoryTicketTotal} {categoriesMatchTotal ? '= Total tickets. Counts match.' : `!= Total tickets (${totalTicketCount}). Please check the booking data.`}
            </div>

            {/* Section 3: Main Attendees List (Data Table) */}
            <div className="bg-white rounded-[15px] p-6 border border-slate-300 shadow-sm space-y-4">
                <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4 mb-2 pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-3">
                        <h2 className="text-lg font-black text-slate-900">Checked-In Attendees Directory</h2>
                        {(selectedCategory !== 'All Categories' || selectedGate !== 'All Gates' || selectedVerifier !== 'All Verifiers' || selectedStatus !== 'All Statuses' || selectedTime !== 'All Time' || selectedAmPm !== 'Full Day') && (
                            <button
                                onClick={() => {
                                    setSelectedCategory('All Categories');
                                    setSelectedGate('All Gates');
                                    setSelectedVerifier('All Verifiers');
                                    setSelectedStatus('All Statuses');
                                    setSelectedTime('All Time');
                                    setSelectedAmPm('Full Day');
                                    setCustomStartDate('');
                                    setCustomEndDate('');
                                    setCustomStartHour('06');
                                    setCustomStartMin('00');
                                    setCustomStartAmPm('AM');
                                    setCustomEndHour('11');
                                    setCustomEndMin('00');
                                    setCustomEndAmPm('PM');
                                    resetPaginationAndFilters();
                                }}
                                className="text-xs text-[#5331EA] font-extrabold hover:underline"
                            >
                                Clear Filters
                            </button>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 w-full xl:w-auto justify-end">
                        {/* In-Table Search Input */}
                        <div className="relative w-56 sm:w-72">
                            <input
                                type="text"
                                placeholder="Search attendees..."
                                value={searchVal}
                                onChange={(e) => {
                                    setSearchVal(e.target.value);
                                    resetPaginationAndFilters();
                                }}
                                className="w-full h-11 pl-10 pr-3 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:border-[#5331EA] text-slate-900 placeholder-slate-400 font-bold shadow-xs"
                            />
                            <Search size={18} className="absolute left-3 top-3 text-slate-400" />
                        </div>


                        {/* Load Limit Selectors */}
                        <div className="flex items-center gap-1.5">
                            <span className="text-xs text-slate-600 font-black uppercase mr-1">Load Limit:</span>
                            <button
                                onClick={() => {
                                    setItemsPerPage(100);
                                    resetPaginationAndFilters();
                                }}
                                className={`px-3.5 py-1.5 text-xs font-black rounded-lg border transition-colors ${
                                    itemsPerPage === 100
                                        ? 'bg-[#5331EA] text-white border-[#5331EA]'
                                        : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-300'
                                }`}
                            >
                                100
                            </button>
                            {totalRecords > 500 && (
                                <button
                                    onClick={() => {
                                        setItemsPerPage(500);
                                        resetPaginationAndFilters();
                                    }}
                                    className={`px-3.5 py-1.5 text-xs font-black rounded-lg border transition-colors ${
                                        itemsPerPage === 500
                                            ? 'bg-[#5331EA] text-white border-[#5331EA]'
                                            : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-300'
                                    }`}
                                >
                                    500
                                </button>
                            )}
                        </div>

                        {/* Page-by-page Pagination Controls */}
                        <div className="flex items-center gap-2 text-sm font-bold text-slate-700">
                            <button
                                onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                                disabled={safeCurrentPage === 1 || loading}
                                className="h-10 px-3.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 text-xs font-black rounded-xl transition-all disabled:opacity-40 disabled:hover:bg-white shadow-xs"
                            >
                                Previous
                            </button>
                            <span className="px-1 text-slate-700 font-extrabold text-xs">
                                Page <strong className="text-slate-900 font-black">{safeCurrentPage}</strong> of <strong className="text-slate-900 font-black">{Math.max(totalPages, 1)}</strong> (<strong className="text-slate-900 font-black">{visibleLogs.length}</strong> shown, <strong className="text-slate-900 font-black">{totalRecords}</strong> total matches)
                            </span>
                            <button
                                onClick={() => setCurrentPage(prev => Math.min(prev + 1, Math.max(totalPages, 1)))}
                                disabled={safeCurrentPage >= Math.max(totalPages, 1) || loading}
                                className="h-10 px-3.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 text-xs font-black rounded-xl transition-all disabled:opacity-40 disabled:hover:bg-white shadow-xs"
                            >
                                Next
                            </button>
                        </div>

                        <button
                            onClick={localExportCSV}
                            className="h-10 px-4 border border-emerald-300 hover:bg-emerald-50 text-emerald-800 text-xs sm:text-sm font-black rounded-xl flex items-center gap-1.5 transition-all shadow-xs cursor-pointer"
                        >
                            <FileSpreadsheet size={16} />
                            <span>Export CSV</span>
                        </button>
                    </div>
                </div>

                <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse">
                        <thead>
                            <tr className="bg-slate-100 border-b-2 border-slate-300 text-slate-900 font-black text-[11px] uppercase tracking-wider">
                                <th className="py-2.5 px-3 rounded-l-md whitespace-nowrap">Name</th>
                                <th className="py-2.5 px-3 whitespace-nowrap">Booking ID</th>
                                <th className="py-2.5 px-3 whitespace-nowrap">Email</th>
                                <th className="py-2.5 px-3 whitespace-nowrap">Ticket Category</th>
                                <th className="py-2.5 px-3 whitespace-nowrap">Gate Entered</th>
                                <th className="py-2.5 px-3 whitespace-nowrap">Verified By</th>
                                <th className="py-2.5 px-3 whitespace-nowrap">Check-In Time</th>
                                <th className="py-2.5 px-3 whitespace-nowrap">Check-Out Time</th>
                                <th className="py-2.5 px-3 text-center whitespace-nowrap">Check-In Status</th>
                                <th className="py-2.5 px-3 text-center rounded-r-md w-[90px] whitespace-nowrap">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 text-slate-900 font-bold text-xs">
                            {loading ? (
                                <tr>
                                    <td colSpan={10} className="py-8 text-center text-slate-500 italic font-semibold text-xs">
                                        Loading check-in list...
                                    </td>
                                </tr>
                            ) : visibleLogs.length === 0 ? (
                                <tr>
                                    <td colSpan={10} className="py-8 text-center text-slate-500 italic font-semibold text-xs">
                                        No verified check-ins match the search criteria.
                                    </td>
                                </tr>
                            ) : (
                                visibleLogs.map((row, idx) => (
                                    <tr key={idx} className="hover:bg-slate-50/80 transition-colors">
                                        <td className="py-2.5 px-3 font-black">
                                            <div className="flex items-center gap-2">
                                                <div className="w-7 h-7 rounded-full bg-[#D3CBF5] text-[#5331EA] flex items-center justify-center font-black text-xs shrink-0 border border-white/20 shadow-xs">
                                                    {row.user_name.charAt(0)}
                                                </div>
                                                <div>
                                                    <div className="text-xs font-black text-slate-900 whitespace-nowrap">{row.user_name}</div>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="py-2.5 px-3 font-mono font-bold text-xs">
                                            <button onClick={() => handleCopyText(row.booking_id)} className="text-xs text-slate-700 font-bold hover:text-[#5331EA] cursor-pointer flex items-center gap-1 group" title="Click to copy Booking ID">
                                                <span>{row.booking_id}</span>
                                                {copiedId === row.booking_id ? <Check size={11} className="text-emerald-600" /> : <Copy size={11} className="text-[#5331EA] opacity-0 group-hover:opacity-100 transition-opacity" />}
                                            </button>
                                        </td>
                                        <td className="py-2.5 px-3 font-semibold text-slate-700 text-xs truncate max-w-[170px]" title={row.user_email}>{row.user_email}</td>
                                        <td className="py-2.5 px-3 font-black text-slate-900 text-xs whitespace-nowrap">{row.booking_category}</td>
                                        <td className="py-2.5 px-3 font-bold text-slate-800 whitespace-nowrap">
                                            <span className="inline-flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-full bg-[#5331EA]"></span>
                                                {row.gate_entered}
                                            </span>
                                        </td>
                                        <td className="py-2.5 px-3 text-slate-700 font-bold text-xs whitespace-nowrap">{row.verified_by}</td>
                                        <td className="py-2.5 px-3 font-semibold text-slate-800 text-xs whitespace-nowrap">
                                            {row.check_in_time_str || '—'}
                                        </td>
                                        <td className="py-2.5 px-3 font-semibold text-slate-800 text-xs whitespace-nowrap">
                                            {row.check_out_time_str || '—'}
                                        </td>
                                        <td className="py-2.5 px-3 text-center whitespace-nowrap">
                                            <span className="inline-block px-2.5 py-0.5 rounded-md text-[10px] font-black bg-[#0AC655]/15 text-[#0AC655] border border-[#0AC655]/40">
                                                {formatStatus(row.status)}
                                            </span>
                                        </td>
                                        <td className="py-2.5 px-3">
                                            <div className="flex items-center justify-center">
                                                <button
                                                    onClick={() => setSelectedBookingDetails(row)}
                                                    className="h-7 px-2.5 border border-slate-300 bg-white hover:bg-[#5331EA] hover:text-white hover:border-[#5331EA] text-[#5331EA] text-[10px] font-black rounded-lg flex items-center gap-1 transition-all shadow-xs"
                                                    title="View Booking Details"
                                                >
                                                    <Eye size={15} />
                                                    <span>View Booking</span>
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>

            </div>

            {/* Verify Attendee Modal Overlay */}
            {isVerifyModalOpen && (
                <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center animate-fadeIn p-4">
                    <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden border border-[#AEAEAE] shadow-2xl">
                        {/* Header */}
                        <div className="px-6 py-4 bg-slate-950 text-white flex justify-between items-center shrink-0">
                            <h3 className="text-sm font-black flex items-center gap-2">
                                <QrCode size={16} className="text-[#5331EA]" />
                                <span>Verify Attendee Check-In</span>
                            </h3>
                            <button
                                onClick={() => setIsVerifyModalOpen(false)}
                                className="text-white/60 hover:text-white transition-colors"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        {/* Content */}
                        <div className="p-6 space-y-4">
                            {!canCheckIn ? (
                                <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl space-y-1">
                                    <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800 uppercase tracking-wide">
                                        <Clock size={14} className="text-amber-600 shrink-0" />
                                        <span>
                                            {lifecycleStatus === 'upcoming'
                                                ? 'Check-In Locked (Event Not Today)'
                                                : lifecycleStatus === 'completed'
                                                    ? 'Event Completed'
                                                    : 'Check-In Unavailable'}
                                        </span>
                                    </div>
                                    <p className="text-[11.5px] text-amber-700 font-semibold leading-relaxed">
                                        {checkInBlockedReason || 'Attendee verification and check-in are only active on the day of the event.'}
                                    </p>
                                </div>
                            ) : (
                                <p className="text-xs text-slate-500 font-semibold">
                                    Enter the ticket Booking ID below to check check-in status and verify access permissions.
                                </p>
                            )}

                            <div className="space-y-1.5">
                                <label className="text-[10px] font-bold text-[#AEAEAE] uppercase tracking-wider">Booking ID</label>
                                <div className="flex gap-2">
                                    <input
                                        type="text"
                                        value={inputBookingId}
                                        onChange={(e) => setInputBookingId(e.target.value)}
                                        disabled={!canCheckIn}
                                        placeholder="e.g. TIC-9901-GA"
                                        className={`flex-1 h-10 px-3 bg-white border border-[#AEAEAE] rounded-lg outline-none text-xs font-bold placeholder-slate-400 text-slate-800 ${
                                            !canCheckIn ? 'bg-slate-100 cursor-not-allowed opacity-60' : 'focus:border-[#5331EA]'
                                        }`}
                                    />
                                    <button
                                        onClick={handleVerifyAttendee}
                                        disabled={!canCheckIn}
                                        className={`h-10 px-4 text-white text-xs font-bold rounded-lg transition-colors shrink-0 ${
                                            !canCheckIn
                                                ? 'bg-slate-400 cursor-not-allowed'
                                                : 'bg-[#5331EA] hover:bg-[#4223ca]'
                                        }`}
                                    >
                                        {!canCheckIn
                                            ? (lifecycleStatus === 'completed' ? 'Event Ended' : 'Event Day Only')
                                            : 'Verify'}
                                    </button>
                                </div>
                            </div>

                            {/* Feedback messages */}
                            {verificationFeedback && (
                                <div className="mt-4">
                                    {verificationFeedback.type === 'success' && (
                                        <div className="p-3 bg-emerald-50 border border-[#0AC655]/30 rounded-lg text-[11.5px] font-bold text-[#0AC655] flex items-start gap-2">
                                            <Check size={16} className="shrink-0 mt-0.5" />
                                            <span>{verificationFeedback.message}</span>
                                        </div>
                                    )}
                                    {verificationFeedback.type === 'warning' && (
                                        <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-[11.5px] font-bold text-[#D97706] flex items-start gap-2">
                                            <X size={16} className="shrink-0 mt-0.5" />
                                            <span>{verificationFeedback.message}</span>
                                        </div>
                                    )}
                                    {verificationFeedback.type === 'error' && (
                                        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-[11.5px] font-bold text-[#ED4D1B] flex items-start gap-2">
                                            <X size={16} className="shrink-0 mt-0.5" />
                                            <span>{verificationFeedback.message}</span>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Helpful guide to help tester test IDs */}
                            <div className="bg-slate-50 border border-[#AEAEAE] rounded-xl p-3 text-[10px] text-slate-600 font-semibold space-y-1">
                                <span className="font-bold text-slate-800 uppercase block tracking-wider">Testable Booking IDs for verification:</span>
                                <ul className="list-disc pl-4 space-y-0.5">
                                    {unverifiedList.length > 0 ? (
                                        unverifiedList.slice(0, 5).map(b => (
                                            <li key={b.booking_id} className="font-mono">
                                                {b.booking_id} ({b.user_name} - {b.booking_category})
                                            </li>
                                        ))
                                    ) : (
                                        <li className="text-slate-400 italic">No remaining unverified bookings.</li>
                                    )}
                                </ul>
                            </div>
                        </div>

                        {/* Footer */}
                        <div className="px-6 py-3.5 bg-slate-50 border-t border-[#AEAEAE] flex justify-end">
                            <button
                                onClick={() => setIsVerifyModalOpen(false)}
                                className="h-9 px-4 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold rounded-lg transition-colors"
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* View Booking Details Modal Overlay */}
            {selectedBookingDetails && (
                <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center animate-fadeIn p-4">
                    <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden border border-[#AEAEAE] shadow-2xl">
                        {/* Header */}
                        <div className="px-6 py-4 bg-slate-950 text-white flex justify-between items-center shrink-0">
                            <h3 className="text-sm font-black flex items-center gap-2">
                                <Contact size={16} className="text-[#5331EA]" />
                                <span>Booking & Check-In Details</span>
                            </h3>
                            <button
                                onClick={() => setSelectedBookingDetails(null)}
                                className="text-white/60 hover:text-white transition-colors"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        {/* Content */}
                        <div className="p-6 space-y-4">
                            <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
                                <div className="w-12 h-12 rounded-full bg-[#D3CBF5] text-[#5331EA] flex items-center justify-center font-bold text-lg">
                                    {selectedBookingDetails.user_name.charAt(0)}
                                </div>
                                <div>
                                    <h4 className="text-sm font-black text-slate-900">{selectedBookingDetails.user_name}</h4>
                                    <p className="text-xs text-slate-500 font-semibold">{selectedBookingDetails.user_email}</p>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-4 text-xs font-semibold">
                                <div>
                                    <span className="block text-[10px] text-slate-400 uppercase tracking-wider">Booking ID</span>
                                    <span className="text-slate-900 font-bold">{selectedBookingDetails.booking_id}</span>
                                </div>
                                <div>
                                    <span className="block text-[10px] text-slate-400 uppercase tracking-wider">Event Name</span>
                                    <span className="text-slate-900 font-bold">{listingName || 'Event'}</span>
                                </div>
                                <div>
                                    <span className="block text-[10px] text-slate-400 uppercase tracking-wider">Ticket Category</span>
                                    <span className="text-[#5331EA] font-extrabold">{selectedBookingDetails.booking_category}</span>
                                </div>
                                <div>
                                    <span className="block text-[10px] text-slate-400 uppercase tracking-wider">Check-in Status</span>
                                    <span className="inline-block px-2 py-0.5 rounded text-[9.5px] bg-emerald-50 text-emerald-600 border border-emerald-200">
                                        {formatStatus(selectedBookingDetails.status)}
                                    </span>
                                </div>
                                <div>
                                    <span className="block text-[10px] text-slate-400 uppercase tracking-wider">Gate Entered</span>
                                    <span className="text-slate-700 font-bold">{selectedBookingDetails.gate_entered}</span>
                                </div>
                                <div>
                                    <span className="block text-[10px] text-slate-400 uppercase tracking-wider">Verified By</span>
                                    <span className="text-slate-700 font-bold">{selectedBookingDetails.verified_by}</span>
                                </div>
                                <div>
                                    <span className="block text-[10px] text-slate-400 uppercase tracking-wider">Check-in Time</span>
                                    <span className="text-slate-700 font-bold">{selectedBookingDetails.check_in_time_str || '—'}</span>
                                </div>
                                <div>
                                    <span className="block text-[10px] text-slate-400 uppercase tracking-wider">Check-out Time</span>
                                    <span className="text-slate-700 font-bold">{selectedBookingDetails.check_out_time_str || '—'}</span>
                                </div>
                            </div>

                            {/* Ticket QR Code Display */}
                            <div className="pt-3 border-t border-slate-100 flex flex-col items-center justify-center text-center space-y-2">
                                <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider">Ticket Access QR Code</span>
                                <div className="p-2 bg-white rounded-xl border border-slate-200 shadow-sm flex items-center justify-center">
                                    <img
                                        src={`https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=${encodeURIComponent(selectedBookingDetails.booking_id)}&margin=2`}
                                        alt="Ticket QR Code"
                                        className="w-36 h-36 object-contain"
                                    />
                                </div>
                                <p className="text-[10px] text-slate-400 font-bold font-mono">ID: {selectedBookingDetails.booking_id}</p>
                            </div>
                        </div>

                        {/* Footer */}
                        <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end shrink-0">
                            <button
                                onClick={() => setSelectedBookingDetails(null)}
                                className="h-9 px-4 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-lg transition-all"
                            >
                                Close Details
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
