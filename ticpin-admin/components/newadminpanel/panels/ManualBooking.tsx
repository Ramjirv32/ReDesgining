'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Search, Plus, Trash2, Mail, User, Calendar, MapPin, Loader2, Ticket, CheckCircle2, XCircle, Clock } from 'lucide-react';
import { manualBookingApi, ManualBookingAdmin, ManualBookingEvent, ManualBookingWithStatus } from '@/lib/api/manualBooking';

export default function ManualBookingPanel() {
  const [search, setSearch] = useState('');
  const [events, setEvents] = useState<ManualBookingEvent[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<ManualBookingEvent | null>(null);
  const [admins, setAdmins] = useState<ManualBookingAdmin[]>([]);
  const [loadingAdmins, setLoadingAdmins] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ email: '', name: '' });
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<'admins' | 'bookings'>('admins');
  const [bookings, setBookings] = useState<ManualBookingWithStatus[]>([]);
  const [loadingBookings, setLoadingBookings] = useState(false);

  useEffect(() => {
    setLoadingEvents(true);
    manualBookingApi
      .listEvents(search)
      .then((res) => setEvents(res.data ?? []))
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoadingEvents(false));
  }, [search]);

  useEffect(() => {
    if (!selectedEvent) {
      setAdmins([]);
      return;
    }
    setLoadingAdmins(true);
    manualBookingApi
      .listAdmins(selectedEvent.id)
      .then((res) => setAdmins(res.data ?? []))
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoadingAdmins(false));
  }, [selectedEvent]);

  useEffect(() => {
    if (!selectedEvent || subTab !== 'bookings') return;
    setLoadingBookings(true);
    manualBookingApi
      .listBookings(selectedEvent.id)
      .then((res) => setBookings(res.data ?? []))
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoadingBookings(false));
  }, [selectedEvent, subTab]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvent || !form.email) return;
    setCreating(true);
    setError(null);
    try {
      const res = await manualBookingApi.createAdmin(selectedEvent.id, form);
      setAdmins((prev) => [res.admin, ...prev]);
      setForm({ email: '', name: '' });
      setShowCreate(false);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await manualBookingApi.deleteAdmin(id);
      setAdmins((prev) => prev.filter((a) => a.id !== id));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setDeletingId(null);
    }
  };

  const filteredEvents = useMemo(
    () => events.filter((ev) => ev.name.toLowerCase().includes(search.toLowerCase()) || ev.city.toLowerCase().includes(search.toLowerCase())),
    [events, search]
  );

  return (
    <div className="h-full space-y-5 overflow-y-auto p-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold text-[#213844]">Manual Booking</h2>
        <p className="text-sm text-[#607986]">Manage manual booking admins and view bookings with check-in/checkout status per event.</p>
      </div>

      {error && (
        <div className="rounded-sm border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Event list */}
        <div className="rounded-sm border border-[#d5dee5] bg-white shadow-sm lg:col-span-1">
          <div className="border-b border-[#d5dee5] p-4">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7f96a2]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search approved events..."
                className="h-10 w-full rounded-sm border border-[#d4dbe0] bg-white pl-10 pr-3 text-sm outline-none focus:border-[#2b5263]"
              />
            </div>
          </div>
          <div className="max-h-[480px] overflow-y-auto">
            {loadingEvents ? (
              <div className="flex items-center justify-center p-8 text-[#607986]">
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading...
              </div>
            ) : filteredEvents.length === 0 ? (
              <div className="p-6 text-sm text-[#607986]">No events found.</div>
            ) : (
              filteredEvents.map((ev) => (
                <button
                  key={ev.id}
                  onClick={() => { setSelectedEvent(ev); setShowCreate(false); setError(null); }}
                  className={`w-full border-b border-[#eef3f6] p-4 text-left last:border-b-0 hover:bg-[#fbfcfd] ${selectedEvent?.id === ev.id ? 'bg-[#eef3f6]' : ''}`}
                >
                  <div className="font-medium text-[#213844]">{ev.name}</div>
                  <div className="mt-1 flex items-center gap-3 text-xs text-[#607986]">
                    <span className="flex items-center gap-1"><Calendar className="h-3 w-3" /> {ev.date}</span>
                    <span className="flex items-center gap-1"><MapPin className="h-3 w-3" /> {ev.city || ev.venue_name}</span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Right panel: sub-tabs for Admins and Bookings */}
        <div className="rounded-sm border border-[#d5dee5] bg-white shadow-sm lg:col-span-2">
          {/* Sub-tab header */}
          <div className="flex items-center justify-between border-b border-[#d5dee5] p-4">
            <div className="flex items-center gap-4">
              <div>
                <h3 className="font-semibold text-[#213844]">{selectedEvent ? selectedEvent.name : 'Select an event'}</h3>
                <p className="text-xs text-[#607986]">{selectedEvent ? 'Manage admins and view bookings' : 'Choose an event from the left.'}</p>
              </div>
              {selectedEvent && (
                <div className="flex gap-1 rounded-sm bg-[#eef3f6] p-1">
                  <button
                    onClick={() => setSubTab('admins')}
                    className={`rounded-sm px-3 py-1.5 text-xs font-medium transition-colors ${subTab === 'admins' ? 'bg-white text-[#213844] shadow-sm' : 'text-[#607986] hover:text-[#213844]'}`}
                  >
                    <User className="mr-1 inline h-3 w-3" /> Admins
                  </button>
                  <button
                    onClick={() => setSubTab('bookings')}
                    className={`rounded-sm px-3 py-1.5 text-xs font-medium transition-colors ${subTab === 'bookings' ? 'bg-white text-[#213844] shadow-sm' : 'text-[#607986] hover:text-[#213844]'}`}
                  >
                    <Ticket className="mr-1 inline h-3 w-3" /> Bookings
                  </button>
                </div>
              )}
            </div>
            {selectedEvent && subTab === 'admins' && (
              <button
                onClick={() => setShowCreate(!showCreate)}
                className="flex items-center gap-2 rounded-sm bg-[#264755] px-3 py-2 text-sm text-white hover:bg-[#1d3843]"
              >
                <Plus className="h-4 w-4" /> Add Admin
              </button>
            )}
          </div>

          {/* Admins sub-tab */}
          {subTab === 'admins' && (
            <>
              {showCreate && selectedEvent && (
                <form onSubmit={handleCreate} className="border-b border-[#d5dee5] bg-[#fbfcfd] p-4">
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    <input
                      required
                      type="email"
                      placeholder="Admin email"
                      value={form.email}
                      onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                      className="h-10 rounded-sm border border-[#d4dbe0] px-3 text-sm outline-none focus:border-[#2b5263]"
                    />
                    <input
                      placeholder="Display name (optional)"
                      value={form.name}
                      onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                      className="h-10 rounded-sm border border-[#d4dbe0] px-3 text-sm outline-none focus:border-[#2b5263]"
                    />
                    <button
                      type="submit"
                      disabled={creating}
                      className="flex h-10 items-center justify-center rounded-sm bg-[#2b5263] text-sm text-white hover:bg-[#213844] disabled:opacity-60"
                    >
                      {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Create Admin'}
                    </button>
                  </div>
                </form>
              )}

              <div className="max-h-[480px] overflow-y-auto">
                {loadingAdmins ? (
                  <div className="flex items-center justify-center p-8 text-[#607986]">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading...
                  </div>
                ) : !selectedEvent ? (
                  <div className="p-8 text-center text-sm text-[#607986]">Select an event to view its manual booking admins.</div>
                ) : admins.length === 0 ? (
                  <div className="p-8 text-center text-sm text-[#607986]">No manual booking admins for this event yet.</div>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="bg-[#eef3f6] text-left text-[#607986]">
                      <tr>
                        <th className="px-4 py-3 font-medium">Admin</th>
                        <th className="px-4 py-3 font-medium">Email</th>
                        <th className="px-4 py-3 font-medium">Created</th>
                        <th className="px-4 py-3 font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {admins.map((admin) => (
                        <tr key={admin.id} className="border-b border-[#eef3f6] last:border-b-0">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2 text-[#213844]">
                              <User className="h-4 w-4 text-[#7f96a2]" />
                              {admin.name || '-'}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-[#213844]">
                            <div className="flex items-center gap-2">
                              <Mail className="h-4 w-4 text-[#7f96a2]" />
                              {admin.email}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-[#607986]">
                            {new Date(admin.created_at).toLocaleDateString()}
                          </td>
                          <td className="px-4 py-3">
                            <button
                              onClick={() => handleDelete(admin.id)}
                              disabled={deletingId === admin.id}
                              className="flex items-center gap-1 rounded-sm border border-red-200 px-2 py-1 text-xs text-red-700 hover:bg-red-50 disabled:opacity-60"
                            >
                              {deletingId === admin.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                              Delete
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </>
          )}

          {/* Bookings sub-tab */}
          {subTab === 'bookings' && (
            <div className="max-h-[480px] overflow-y-auto">
              {loadingBookings ? (
                <div className="flex items-center justify-center p-8 text-[#607986]">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading bookings...
                </div>
              ) : !selectedEvent ? (
                <div className="p-8 text-center text-sm text-[#607986]">Select an event to view its manual bookings.</div>
              ) : bookings.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#607986]">No manual bookings for this event yet.</div>
              ) : (
                <table className="w-full text-sm">
                  <thead className="bg-[#eef3f6] text-left text-[#607986]">
                    <tr>
                      <th className="px-4 py-3 font-medium">Booking ID</th>
                      <th className="px-4 py-3 font-medium">Customer</th>
                      <th className="px-4 py-3 font-medium">Amount</th>
                      <th className="px-4 py-3 font-medium">Payment</th>
                      <th className="px-4 py-3 font-medium">Check-in</th>
                      <th className="px-4 py-3 font-medium">Gate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bookings.map((b) => (
                      <tr key={b.id} className="border-b border-[#eef3f6] last:border-b-0">
                        <td className="px-4 py-3 font-mono text-xs text-[#213844]">{b.booking_id}</td>
                        <td className="px-4 py-3">
                          <div className="text-[#213844]">{b.customer_name}</div>
                          <div className="text-xs text-[#607986]">{b.customer_phone}</div>
                        </td>
                        <td className="px-4 py-3 text-[#213844]">₹{b.grand_total.toFixed(0)}</td>
                        <td className="px-4 py-3">
                          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${b.status === 'booked' ? 'bg-green-100 text-green-700' : b.status === 'pending' ? 'bg-yellow-100 text-yellow-700' : 'bg-gray-100 text-gray-600'}`}>
                            {b.status}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {b.verified_status === 'checked_in' ? (
                            <span className="flex items-center gap-1 text-xs text-green-700"><CheckCircle2 className="h-3 w-3" /> {b.check_in_time_str || 'Checked in'}</span>
                          ) : b.verified_status === 'checked_out' ? (
                            <span className="flex items-center gap-1 text-xs text-blue-700"><Clock className="h-3 w-3" /> Out: {b.check_out_time_str || '-'}</span>
                          ) : b.verified_status ? (
                            <span className="flex items-center gap-1 text-xs text-[#607986]"><XCircle className="h-3 w-3" /> {b.verified_status}</span>
                          ) : (
                            <span className="text-xs text-[#607986]">Not scanned</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-[#607986]">{b.verified_gate || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
