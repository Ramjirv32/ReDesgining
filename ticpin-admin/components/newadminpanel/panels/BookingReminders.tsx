'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  Bell,
  Building,
  Calendar,
  CheckCircle,
  ChevronRight,
  Clock3,
  Coffee,
  Loader2,
  MapPin,
  Search,
  Send,
  Ticket,
  Users,
} from 'lucide-react';
import { newAdminApi } from '@/lib/api/admin';

type VerticalKey = 'events' | 'play' | 'dining';
const PAGE_SIZE = 30;

const verticalMeta: Record<VerticalKey, { label: string; icon: any; accent: string; soft: string }> = {
  events: { label: 'Event', icon: Calendar, accent: '#264755', soft: '#eaf0f4' },
  play: { label: 'Play', icon: Ticket, accent: '#0f766e', soft: '#e6fffb' },
  dining: { label: 'Dining', icon: Coffee, accent: '#b45309', soft: '#fff7ed' },
};

export default function BookingRemindersPanel() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const vertical = (searchParams.get('vertical') as VerticalKey) || '';
  const organizerId = searchParams.get('organizerId') || '';
  const itemId = searchParams.get('itemId') || '';

  const [organizers, setOrganizers] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);
  const [loadingOrganizers, setLoadingOrganizers] = useState(false);
  const [loadingItems, setLoadingItems] = useState(false);
  const [loadingBookings, setLoadingBookings] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [bulkSending, setBulkSending] = useState(false);
  const [selectedBookingIds, setSelectedBookingIds] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalBookings, setTotalBookings] = useState(0);

  useEffect(() => {
    setSelectedBookingIds([]);
    setPage(1);
  }, [vertical, organizerId, itemId, search, statusFilter]);

  useEffect(() => {
    if (!vertical) {
      setOrganizers([]);
      return;
    }

    const fetchOrganizers = async () => {
      setLoadingOrganizers(true);
      try {
        const data = await newAdminApi.getOrganizersByVertical(vertical);
        setOrganizers(Array.isArray(data) ? data : []);
      } catch (error) {
        console.error('Failed to fetch organizers for reminders:', error);
        setOrganizers([]);
      } finally {
        setLoadingOrganizers(false);
      }
    };

    fetchOrganizers();
  }, [vertical]);

  useEffect(() => {
    if (!vertical || !organizerId) {
      setItems([]);
      return;
    }

    const fetchItems = async () => {
      setLoadingItems(true);
      try {
        const data = await newAdminApi.getListingsByOrganizer(organizerId, vertical);
        setItems(Array.isArray(data) ? data : []);
      } catch (error) {
        console.error('Failed to fetch listing items:', error);
        setItems([]);
      } finally {
        setLoadingItems(false);
      }
    };

    fetchItems();
  }, [organizerId, vertical]);

  useEffect(() => {
    if (!vertical || !itemId) {
      setBookings([]);
      setTotalPages(1);
      setTotalBookings(0);
      return;
    }

    const fetchBookings = async () => {
      setLoadingBookings(true);
      try {
        const response = await newAdminApi.getBookingsByItem(
          itemId,
          vertical,
          page,
          PAGE_SIZE,
          search,
          statusFilter === 'all' ? '' : statusFilter,
        );
        const items = Array.isArray(response.data) ? response.data : [];
        setBookings(items);
        setTotalBookings(Number(response.total || 0));
        setTotalPages(Math.max(1, Math.ceil((Number(response.total || 0)) / PAGE_SIZE)));
      } catch (error) {
        console.error('Failed to fetch bookings for reminder flow:', error);
        setBookings([]);
        setTotalBookings(0);
        setTotalPages(1);
      } finally {
        setLoadingBookings(false);
      }
    };

    fetchBookings();
  }, [itemId, vertical, search, statusFilter, page]);

  const activeOrganizer = useMemo(
    () => organizers.find((org) => org.id === organizerId) || null,
    [organizers, organizerId],
  );

  const activeItem = useMemo(
    () => items.find((item) => item.id === itemId) || null,
    [items, itemId],
  );

  const filteredOrganizers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return organizers.filter((org) => {
      if (!query) return true;
      return (org.name || '').toLowerCase().includes(query) || (org.email || '').toLowerCase().includes(query);
    });
  }, [organizers, search]);

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    return items.filter((item) => {
      if (!query) return true;
      return (item.name || '').toLowerCase().includes(query) || (item.venue || '').toLowerCase().includes(query);
    });
  }, [items, search]);

  const selectVertical = (nextVertical: VerticalKey) => {
    router.push(`${pathname}?vertical=${nextVertical}`);
  };

  const selectOrganizer = (orgId: string) => {
    router.push(`${pathname}?vertical=${vertical}&organizerId=${orgId}`);
  };

  const selectItem = (nextItemId: string) => {
    router.push(`${pathname}?vertical=${vertical}&organizerId=${organizerId}&itemId=${nextItemId}`);
  };

  const goBack = (step: 'root' | 'organizer' | 'item') => {
    if (step === 'root') {
      router.push(`${pathname}`);
      return;
    }

    if (step === 'organizer') {
      router.push(`${pathname}?vertical=${vertical}`);
      return;
    }

    router.push(`${pathname}?vertical=${vertical}&organizerId=${organizerId}`);
  };

  const getReminderCategory = () => (vertical === 'events' ? 'event' : vertical);

  const refreshBookings = async () => {
    if (!vertical || !itemId) return;
    setLoadingBookings(true);
    try {
      const response = await newAdminApi.getBookingsByItem(
        itemId,
        vertical,
        page,
        PAGE_SIZE,
        search,
        statusFilter === 'all' ? '' : statusFilter,
      );
      const items = Array.isArray(response.data) ? response.data : [];
      setBookings(items);
      setTotalBookings(Number(response.total || 0));
      setTotalPages(Math.max(1, Math.ceil((Number(response.total || 0)) / PAGE_SIZE)));
    } finally {
      setLoadingBookings(false);
    }
  };

  const handleSendReminder = async (booking: any) => {
    const bookingId = booking.id || booking.bookingId;
    if (!bookingId) return;

    try {
      setSendingId(bookingId);
      await newAdminApi.sendBookingReminder(bookingId, getReminderCategory(), true);
      await refreshBookings();
    } catch (error) {
      console.error('Failed to send reminder:', error);
    } finally {
      setSendingId(null);
    }
  };

  const handleBulkSend = async () => {
    if (selectedBookingIds.length === 0) return;

    try {
      setBulkSending(true);
      await newAdminApi.bulkSendBookingReminders(selectedBookingIds, getReminderCategory());
      setSelectedBookingIds([]);
      await refreshBookings();
    } catch (error) {
      console.error('Failed to send bulk reminders:', error);
    } finally {
      setBulkSending(false);
    }
  };

  const toggleBookingSelection = (bookingId: string) => {
    setSelectedBookingIds((current) => {
      if (current.includes(bookingId)) {
        return current.filter((id) => id !== bookingId);
      }
      return [...current, bookingId];
    });
  };

  const statusBadgeClass = (status: string) => {
    switch (status) {
      case 'Successful':
        return 'bg-[#e8f5e9] text-[#388e3c]';
      case 'Cancelled':
        return 'bg-[#fff3e0] text-[#f57c00]';
      case 'Failed':
        return 'bg-[#ffebee] text-[#c62828]';
      default:
        return 'bg-[#eef3f6] text-[#607986]';
    }
  };

  return (
    <div className="flex h-full flex-col bg-[#eef3f6]">
      <div className="flex items-center justify-between border-b border-[#d5dee5] bg-white px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-sm bg-[#264755] text-white">
            <Bell className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-[#213844]">Booking Reminders</h1>
            <p className="text-sm text-[#607986]">Event, Play, and Dining reminder flow</p>
          </div>
        </div>
      </div>

      {!vertical ? (
        <div className="flex-1 overflow-auto bg-[#eef3f6] p-6">
          <div className="mb-6">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#607986]">Select category</p>
            <h2 className="mt-2 text-2xl font-bold text-[#213844]">Choose where to send reminders</h2>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {(Object.keys(verticalMeta) as VerticalKey[]).map((key) => {
              const meta = verticalMeta[key];
              const Icon = meta.icon;
              const count = key === 'events' ? 0 : key === 'play' ? 0 : 0;

              return (
                <button
                  key={key}
                  onClick={() => selectVertical(key)}
                  className="rounded-sm border border-[#d5dee5] bg-white p-5 text-left shadow-sm transition hover:border-[#b8c7d0] hover:shadow-md"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex h-12 w-12 items-center justify-center rounded-sm" style={{ background: meta.soft, color: meta.accent }}>
                      <Icon className="h-6 w-6" />
                    </div>
                    <ChevronRight className="h-5 w-5 text-[#607986]" />
                  </div>
                  <div className="mt-5">
                    <p className="text-xs font-bold uppercase tracking-wide text-[#607986]">{meta.label}</p>
                    <h3 className="mt-2 text-xl font-bold text-[#213844]">{meta.label} reminders</h3>
                    <p className="mt-2 text-sm text-[#607986]">{count} listings ready for reminder push</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : vertical && !organizerId ? (
        <div className="flex-1 overflow-auto bg-[#eef3f6] p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <button onClick={() => goBack('root')} className="flex items-center gap-2 rounded-sm border border-[#d5dee5] bg-white px-3 py-2 text-sm font-semibold text-[#46606d] hover:bg-[#f6f9fb]">
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
            <div className="flex items-center gap-2 rounded-sm bg-white px-3 py-2 text-xs font-bold uppercase tracking-wide text-[#264755] shadow-sm border border-[#d5dee5]">
              <Calendar className="h-3.5 w-3.5" />
              {verticalMeta[vertical as VerticalKey].label}
            </div>
          </div>

          <div className="mb-5 rounded-sm border border-[#d5dee5] bg-white p-4 shadow-sm">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7f96a2]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Search ${verticalMeta[vertical as VerticalKey].label.toLowerCase()} organizers...`}
                className="h-11 w-full rounded-sm border border-[#d5dee5] bg-white pl-10 pr-4 text-sm font-semibold text-[#46606d] placeholder:text-[#9aaab5] focus:border-[#264755] focus:outline-none"
              />
            </div>
          </div>

          {loadingOrganizers ? (
            <div className="flex min-h-[220px] items-center justify-center rounded-sm border border-dashed border-[#d5dee5] bg-white text-[#607986]">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : filteredOrganizers.length === 0 ? (
            <div className="flex min-h-[220px] items-center justify-center rounded-sm border border-dashed border-[#d5dee5] bg-white text-center text-[#607986]">
              <div>
                <Building className="mx-auto h-8 w-8 text-[#9aaab5]" />
                <p className="mt-3 text-sm font-semibold">No approved organizers found</p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredOrganizers.map((org) => (
                <button
                  key={org.id}
                  onClick={() => selectOrganizer(org.id)}
                  className="group rounded-sm border border-[#d5dee5] bg-white p-4 text-left shadow-sm transition hover:border-[#b8c7d0] hover:shadow-md"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex h-11 w-11 items-center justify-center rounded-sm bg-[#edf4f7] text-[#264755]">
                      <Users className="h-5 w-5" />
                    </div>
                    <ChevronRight className="h-4 w-4 text-[#607986] transition group-hover:translate-x-0.5" />
                  </div>
                  <div className="mt-4">
                    <p className="text-xl font-bold text-[#213844]">{org.name || 'Unnamed organizer'}</p>
                    <p className="mt-2 text-xs text-[#607986]">{org.email || 'No email'}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : vertical && organizerId && !itemId ? (
        <div className="flex-1 overflow-auto bg-[#eef3f6] p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <button onClick={() => goBack('organizer')} className="flex items-center gap-2 rounded-sm border border-[#d5dee5] bg-white px-3 py-2 text-sm font-semibold text-[#46606d] hover:bg-[#f6f9fb]">
              <ArrowLeft className="h-4 w-4" />
              Back to organizers
            </button>
            <div className="text-sm font-semibold text-[#46606d]">
              {activeOrganizer?.name || 'Organizer'}
            </div>
          </div>

          <div className="mb-5 rounded-sm border border-[#d5dee5] bg-white p-4 shadow-sm">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7f96a2]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Search ${verticalMeta[vertical as VerticalKey].label.toLowerCase()} listings...`}
                className="h-11 w-full rounded-sm border border-[#d5dee5] bg-white pl-10 pr-4 text-sm font-semibold text-[#46606d] placeholder:text-[#9aaab5] focus:border-[#264755] focus:outline-none"
              />
            </div>
          </div>

          {loadingItems ? (
            <div className="flex min-h-[220px] items-center justify-center rounded-sm border border-dashed border-[#d5dee5] bg-white text-[#607986]">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="flex min-h-[220px] items-center justify-center rounded-sm border border-dashed border-[#d5dee5] bg-white text-center text-[#607986]">
              <div>
                <Calendar className="mx-auto h-8 w-8 text-[#9aaab5]" />
                <p className="mt-3 text-sm font-semibold">No listings found for this organizer</p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => selectItem(item.id)}
                  className="group rounded-sm border border-[#d5dee5] bg-white p-4 text-left shadow-sm transition hover:border-[#b8c7d0] hover:shadow-md"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex h-11 w-11 items-center justify-center rounded-sm bg-[#edf4f7] text-[#264755]">
                      <Calendar className="h-5 w-5" />
                    </div>
                    <ChevronRight className="h-4 w-4 text-[#607986] transition group-hover:translate-x-0.5" />
                  </div>
                  <div className="mt-4">
                    <p className="text-lg font-bold text-[#213844]">{item.name || 'Untitled listing'}</p>
                    <p className="mt-2 flex items-center gap-2 text-xs text-[#607986]">
                      <MapPin className="h-3.5 w-3.5" />
                      {item.venue || 'Venue not available'}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="flex h-full flex-col bg-[#eef3f6]">
          <div className="border-b border-[#d5dee5] bg-white px-6 py-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button onClick={() => goBack('item')} className="flex items-center gap-2 rounded-sm border border-[#d5dee5] bg-white px-3 py-2 text-sm font-semibold text-[#46606d] hover:bg-[#f6f9fb]">
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </button>
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#607986]">{verticalMeta[vertical as VerticalKey].label}</p>
                  <h2 className="text-lg font-bold text-[#213844]">{activeItem?.name || 'Listing'}</h2>
                </div>
              </div>
              {selectedBookingIds.length > 0 && (
                <button onClick={handleBulkSend} disabled={bulkSending} className="flex items-center gap-2 rounded-sm bg-[#264755] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1a3a4a] disabled:opacity-50">
                  {bulkSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  Send ({selectedBookingIds.length})
                </button>
              )}
            </div>
          </div>

          <div className="border-b border-[#d5dee5] bg-white px-6 py-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="relative md:max-w-md md:flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7f96a2]" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search bookings, customer, phone, email..."
                  className="h-11 w-full rounded-sm border border-[#d5dee5] pl-10 pr-4 text-sm font-semibold text-[#46606d] placeholder:text-[#9aaab5] focus:border-[#264755] focus:outline-none"
                />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="h-11 rounded-sm border border-[#d5dee5] px-4 text-sm font-semibold text-[#46606d] focus:border-[#264755] focus:outline-none"
              >
                <option value="all">All statuses</option>
                <option value="Successful">Successful</option>
                <option value="Cancelled">Cancelled</option>
                <option value="Failed">Failed</option>
              </select>
            </div>
          </div>

          <div className="border-b border-[#d5dee5] bg-white px-6 py-3 text-sm text-[#46606d]">
            <div className="flex items-center justify-between gap-4">
              <span>
                Showing {bookings.length} of {totalBookings} bookings • Page {page} of {totalPages}
              </span>
              {totalPages > 1 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page === 1}
                    className="rounded-sm border border-[#d5dee5] px-3 py-1.5 font-semibold disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Prev
                  </button>
                  {Array.from({ length: totalPages }, (_, index) => index + 1).map((pageNo) => (
                    <button
                      key={pageNo}
                      type="button"
                      onClick={() => setPage(pageNo)}
                      className={`h-8 min-w-[2rem] rounded-sm border px-2 text-sm font-semibold ${page === pageNo ? 'border-[#264755] bg-[#264755] text-white' : 'border-[#d5dee5] bg-white text-[#46606d]'}`}
                    >
                      {pageNo}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={page === totalPages}
                    className="rounded-sm border border-[#d5dee5] px-3 py-1.5 font-semibold disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex-1 bg-white">
            {loadingBookings ? (
              <div className="flex h-full min-h-[220px] items-center justify-center text-[#607986]">
                <Loader2 className="h-7 w-7 animate-spin" />
              </div>
            ) : bookings.length === 0 ? (
              <div className="flex h-full min-h-[220px] items-center justify-center text-center text-[#607986]">
                <div>
                  <Bell className="mx-auto h-10 w-10 text-[#9aaab5]" />
                  <p className="mt-3 text-sm font-semibold">No bookings found for this listing</p>
                </div>
              </div>
            ) : (
              <table className="w-full border-collapse">
                <thead className="border-b border-[#d5dee5] bg-[#f6f9fb]">
                  <tr>
                    <th className="px-5 py-3 text-left text-[11px] font-bold uppercase tracking-wide text-[#728994]">
                      <input
                        type="checkbox"
                        checked={selectedBookingIds.length > 0 && selectedBookingIds.length === bookings.length}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedBookingIds(bookings.map((booking) => booking.id || booking.bookingId));
                          } else {
                            setSelectedBookingIds([]);
                          }
                        }}
                        className="h-4 w-4 rounded-sm border-[#d5dee5] text-[#264755] focus:ring-[#264755]"
                      />
                    </th>
                    <th className="px-5 py-3 text-left text-[11px] font-bold uppercase tracking-wide text-[#728994]">Booking ID</th>
                    <th className="px-5 py-3 text-left text-[11px] font-bold uppercase tracking-wide text-[#728994]">Customer</th>
                    <th className="px-5 py-3 text-left text-[11px] font-bold uppercase tracking-wide text-[#728994]">Phone</th>
                    <th className="px-5 py-3 text-left text-[11px] font-bold uppercase tracking-wide text-[#728994]">Email</th>
                    <th className="px-5 py-3 text-left text-[11px] font-bold uppercase tracking-wide text-[#728994]">Date & Time</th>
                    <th className="px-5 py-3 text-left text-[11px] font-bold uppercase tracking-wide text-[#728994]">Status</th>
                    <th className="px-5 py-3 text-left text-[11px] font-bold uppercase tracking-wide text-[#728994]">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {bookings.map((booking) => {
                    const bookingId = booking.id || booking.bookingId;
                    const userName = booking.userName || booking.user_name || 'Unknown customer';
                    const phone = booking.userPhone || booking.user_phone || 'N/A';
                    const email = booking.userEmail || booking.user_email || 'N/A';
                    const dateValue = booking.date || booking.bookedAt || '—';
                    const status = booking.status || 'Failed';

                    return (
                      <tr key={bookingId} className="border-b border-[#d5dee5] hover:bg-[#f6f9fb]">
                        <td className="px-5 py-4">
                          <input
                            type="checkbox"
                            checked={selectedBookingIds.includes(bookingId)}
                            onChange={() => toggleBookingSelection(bookingId)}
                            className="h-4 w-4 rounded-sm border-[#d5dee5] text-[#264755] focus:ring-[#264755]"
                          />
                        </td>
                        <td className="px-5 py-4 text-sm font-semibold text-[#46606d]">{booking.bookingId || bookingId}</td>
                        <td className="px-5 py-4 text-sm font-semibold text-[#213844]">{userName}</td>
                        <td className="px-5 py-4 text-sm text-[#46606d]">{phone}</td>
                        <td className="px-5 py-4 text-sm text-[#46606d] break-all">{email}</td>
                        <td className="px-5 py-4 text-sm text-[#46606d]">{dateValue}</td>
                        <td className="px-5 py-4">
                          <span className={`inline-flex items-center rounded-sm px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide ${statusBadgeClass(status)}`}>
                            {status}
                          </span>
                        </td>
                        <td className="px-5 py-4">
                          <button
                            onClick={() => handleSendReminder(booking)}
                            disabled={sendingId === bookingId}
                            className="flex items-center gap-2 rounded-sm border border-[#d5dee5] bg-white px-3 py-1.5 text-xs font-semibold text-[#46606d] hover:border-[#b8c7d0] hover:bg-[#f6f9fb] disabled:opacity-50"
                          >
                            {sendingId === bookingId ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
                            Send reminder
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
