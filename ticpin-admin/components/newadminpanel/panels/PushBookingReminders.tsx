'use client';

import React, { useState, useEffect } from 'react';
import {
  Bell,
  Search,
  CheckCircle,
  Upload,
  Users,
  Send,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Filter,
  Building,
  Ticket,
  X,
  AlertCircle,
  RefreshCw,
  Sparkles,
} from 'lucide-react';

function getAdminAuthHeader(): Record<string, string> {
  if (typeof window !== 'undefined') {
    const token = localStorage.getItem('admin_token');
    if (token) return { Authorization: `Bearer ${token}` };
  }
  return {};
}

interface Organizer {
  id: string;
  name: string;
  email: string;
  phone: string;
  is_verified: boolean;
}

interface Item {
  id: string;
  name: string;
  date?: string;
  city?: string;
  image_url?: string;
  status?: string;
  total_bookings: number;
}

interface Booking {
  booking_id: string;
  id: string;
  user_id: string;
  user_name: string;
  user_email: string;
  user_phone: string;
  grand_total: number;
  booked_at: string;
  date: string;
  time_slot?: string;
  status: string;
}

export default function PushBookingRemindersPanel() {
  // Category selection: events | dining | play
  const [selectedCategory, setSelectedCategory] = useState<'events' | 'dining' | 'play'>('events');

  // Step 1: Organizers
  const [organizers, setOrganizers] = useState<Organizer[]>([]);
  const [selectedOrganizer, setSelectedOrganizer] = useState<Organizer | null>(null);
  const [orgSearch, setOrgSearch] = useState('');
  const [loadingOrgs, setLoadingOrgs] = useState(false);

  // Step 2: Items (Events / Dining / Play)
  const [items, setItems] = useState<Item[]>([]);
  const [selectedItem, setSelectedItem] = useState<Item | null>(null);
  const [itemSearch, setItemSearch] = useState('');
  const [loadingItems, setLoadingItems] = useState(false);

  // Step 3: Bookings & Pagination
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [totalBookings, setTotalBookings] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loadingBookings, setLoadingBookings] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');

  // Selected Users for Push
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [selectAllUsers, setSelectAllUsers] = useState(true);

  // Modal State
  const [isPushModalOpen, setIsPushModalOpen] = useState(false);
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeBody, setNoticeBody] = useState('');
  const [noticeImageUrl, setNoticeImageUrl] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [sendingPush, setSendingPush] = useState(false);
  const [pushStatusMsg, setPushStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Fetch Organizers on Category Change
  useEffect(() => {
    fetchOrganizers();
    setSelectedOrganizer(null);
    setSelectedItem(null);
    setBookings([]);
  }, [selectedCategory]);

  const fetchOrganizers = async () => {
    setLoadingOrgs(true);
    try {
      const res = await fetch(
        `/backend/api/admin/newadmin/booking-reminders/organizers?category=${selectedCategory}`,
        { headers: getAdminAuthHeader() }
      );
      if (res.ok) {
        const data = await res.json();
        setOrganizers(data.organizers || []);
      }
    } catch (err) {
      console.error('Failed to fetch organizers:', err);
    } finally {
      setLoadingOrgs(false);
    }
  };

  // Fetch Items on Organizer Select
  useEffect(() => {
    if (selectedOrganizer) {
      fetchItems(selectedOrganizer.id);
      setSelectedItem(null);
      setBookings([]);
    }
  }, [selectedOrganizer]);

  const fetchItems = async (orgId: string) => {
    setLoadingItems(true);
    try {
      const res = await fetch(
        `/backend/api/admin/newadmin/booking-reminders/items?category=${selectedCategory}&organizer_id=${orgId}`,
        { headers: getAdminAuthHeader() }
      );
      if (res.ok) {
        const data = await res.json();
        setItems(data.items || []);
      }
    } catch (err) {
      console.error('Failed to fetch items:', err);
    } finally {
      setLoadingItems(false);
    }
  };

  // Fetch Bookings on Item Select or Page Change
  useEffect(() => {
    if (selectedItem) {
      fetchBookings(selectedItem.id, currentPage);
    }
  }, [selectedItem, currentPage]);

  const fetchBookings = async (itemId: string, page: number) => {
    setLoadingBookings(true);
    try {
      const res = await fetch(
        `/backend/api/admin/newadmin/booking-reminders/bookings?category=${selectedCategory}&item_id=${itemId}&page=${page}&limit=50`,
        { headers: getAdminAuthHeader() }
      );
      if (res.ok) {
        const data = await res.json();
        setBookings(data.bookings || []);
        setTotalBookings(data.total_count || 0);
        setTotalPages(data.total_pages || 1);
        if (selectAllUsers) {
          setSelectedUserIds((data.bookings || []).map((b: Booking) => b.user_id || b.user_email));
        }
      }
    } catch (err) {
      console.error('Failed to fetch bookings:', err);
    } finally {
      setLoadingBookings(false);
    }
  };

  // Handle Image File Upload to Cloudinary / Backend
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    const formData = new FormData();
    formData.append('file', file);
    try {
      const res = await fetch('/backend/api/admin/newadmin/upload-media', {
        method: 'POST',
        headers: getAdminAuthHeader(),
        body: formData,
      });
      if (res.ok) {
        const data = await res.json();
        setNoticeImageUrl(data.url || data.secure_url || '');
      } else {
        alert('Failed to upload image banner. Please enter image URL manually.');
      }
    } catch (err) {
      console.error('Image upload failed:', err);
    } finally {
      setUploadingImage(false);
    }
  };

  // Toggle user selection
  const toggleUserSelect = (id: string) => {
    setSelectAllUsers(false);
    if (selectedUserIds.includes(id)) {
      setSelectedUserIds(selectedUserIds.filter((uid) => uid !== id));
    } else {
      setSelectedUserIds([...selectedUserIds, id]);
    }
  };

  const handleSelectAll = (checked: boolean) => {
    setSelectAllUsers(checked);
    if (checked) {
      setSelectedUserIds(bookings.map((b) => b.user_id || b.user_email));
    } else {
      setSelectedUserIds([]);
    }
  };

  // Send Notification Submit
  const handleSendReminderPush = async () => {
    if (!selectedItem) {
      alert('Please select an event/venue first.');
      return;
    }
    if (!noticeTitle.trim()) {
      alert('Please fill in notification title.');
      return;
    }

    setSendingPush(true);
    setPushStatusMsg(null);

    const payload = {
      category: selectedCategory,
      item_id: selectedItem.id,
      item_name: selectedItem.name,
      title: noticeTitle.trim(),
      body: noticeBody.trim(),
      image_url: noticeImageUrl.trim(),
      user_ids: selectAllUsers ? ['all'] : selectedUserIds,
    };

    try {
      const res = await fetch('/backend/api/admin/newadmin/booking-reminders/send', {
        method: 'POST',
        headers: {
          ...getAdminAuthHeader(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const data = await res.json();
        setPushStatusMsg({
          type: 'success',
          text: data.message || `Successfully sent reminder push to ${data.sent_count} booked users!`,
        });
        setTimeout(() => {
          setIsPushModalOpen(false);
          setNoticeTitle('');
          setNoticeBody('');
          setNoticeImageUrl('');
          setPushStatusMsg(null);
        }, 2000);
      } else {
        const err = await res.json();
        setPushStatusMsg({
          type: 'error',
          text: err.error || 'Failed to send notification. Please try again.',
        });
      }
    } catch (err: any) {
      setPushStatusMsg({
        type: 'error',
        text: err.message || 'Network error occurred.',
      });
    } finally {
      setSendingPush(false);
    }
  };

  // Filtered lists
  const filteredOrganizers = organizers.filter(
    (o) =>
      o.name.toLowerCase().includes(orgSearch.toLowerCase()) ||
      o.email.toLowerCase().includes(orgSearch.toLowerCase())
  );

  const filteredItems = items.filter((i) =>
    i.name.toLowerCase().includes(itemSearch.toLowerCase())
  );

  const filteredBookings = bookings.filter(
    (b) =>
      b.user_name.toLowerCase().includes(customerSearch.toLowerCase()) ||
      b.user_email.toLowerCase().includes(customerSearch.toLowerCase()) ||
      b.user_phone.includes(customerSearch) ||
      b.booking_id.toLowerCase().includes(customerSearch.toLowerCase())
  );

  return (
    <div className="space-y-6 pb-20 font-[family-name:var(--font-anek-latin)]">
      {/* Top Header Banner */}
      <div className="bg-[#1A3644] text-white p-6 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-lg">
        <div>
          <div className="flex items-center gap-2">
            <Send className="w-6 h-6 text-[#22C55E]" />
            <h1 className="text-2xl font-bold tracking-tight">Push Booking Reminders</h1>
          </div>
          <p className="text-slate-300 text-sm mt-1">
            Targeted reminder nudges, showtime alerts, and campaign updates for booked audiences.
          </p>
        </div>
        <button
          onClick={fetchOrganizers}
          className="inline-flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-sm font-medium transition-all self-start md:self-auto border border-slate-700"
        >
          <RefreshCw className={`w-4 h-4 ${loadingOrgs ? 'animate-spin' : ''}`} />
          Sync Data
        </button>
      </div>

      {/* Category Tabs */}
      <div className="flex items-center gap-3 bg-white p-2 rounded-xl border border-slate-200 shadow-sm w-fit">
        {(['events', 'dining', 'play'] as const).map((cat) => (
          <button
            key={cat}
            onClick={() => setSelectedCategory(cat)}
            className={`px-5 py-2.5 rounded-lg text-sm font-bold capitalize transition-all ${selectedCategory === cat
                ? 'bg-[#1A3644] text-white shadow-md'
                : 'text-slate-600 hover:bg-slate-100'
              }`}
          >
            {cat === 'events' ? '🎟️ Events' : cat === 'dining' ? '🍽️ Dining' : '🏸 Play'}
          </button>
        ))}
      </div>

      {/* Step 1 & 2 Grid Selection */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Step 1: Select Verified Organizer */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Building className="w-5 h-5 text-[#1A3644]" />
              1. Select Verified Organizer
            </h2>
            <span className="text-xs font-semibold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full">
              {filteredOrganizers.length} Verified
            </span>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              placeholder="Search organizer by name or email..."
              value={orgSearch}
              onChange={(e) => setOrgSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1A3644]"
            />
          </div>

          <div className="max-h-[260px] overflow-y-auto space-y-2 pr-1">
            {loadingOrgs ? (
              <div className="py-10 text-center text-slate-400 text-sm">Loading verified organizers...</div>
            ) : filteredOrganizers.length === 0 ? (
              <div className="py-10 text-center text-slate-400 text-sm">No verified organizers found</div>
            ) : (
              filteredOrganizers.map((org) => (
                <button
                  key={org.id}
                  onClick={() => setSelectedOrganizer(org)}
                  className={`w-full text-left p-3.5 rounded-xl border transition-all flex items-center justify-between ${selectedOrganizer?.id === org.id
                      ? 'border-[#22C55E] bg-emerald-50/50 ring-1 ring-[#22C55E]'
                      : 'border-slate-100 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                >
                  <div>
                    <div className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                      {org.name}
                      <CheckCircle className="w-4 h-4 text-[#22C55E] fill-emerald-100" />
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">{org.email}</div>
                  </div>
                  {selectedOrganizer?.id === org.id && (
                    <span className="text-xs font-bold text-[#22C55E] bg-white px-2 py-0.5 rounded-md border border-emerald-200">
                      Selected
                    </span>
                  )}
                </button>
              ))
            )}
          </div>
        </div>

        {/* Step 2: Select Event / Venue */}
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Ticket className="w-5 h-5 text-[#1A3644]" />
              2. Select {selectedCategory === 'dining' ? 'Venue' : selectedCategory === 'play' ? 'Court/Arena' : 'Event'}
            </h2>
            {selectedItem && (
              <span className="text-xs font-bold text-emerald-700 bg-emerald-100 px-2.5 py-1 rounded-full">
                {selectedItem.total_bookings} Bookings
              </span>
            )}
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              placeholder={`Search ${selectedCategory} name...`}
              value={itemSearch}
              onChange={(e) => setItemSearch(e.target.value)}
              disabled={!selectedOrganizer}
              className="w-full pl-9 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1A3644] disabled:opacity-50"
            />
          </div>

          <div className="max-h-[260px] overflow-y-auto space-y-2 pr-1">
            {!selectedOrganizer ? (
              <div className="py-12 text-center text-slate-400 text-sm">
                👈 Select an organizer on the left to view events/venues
              </div>
            ) : loadingItems ? (
              <div className="py-10 text-center text-slate-400 text-sm">Loading items...</div>
            ) : filteredItems.length === 0 ? (
              <div className="py-10 text-center text-slate-400 text-sm">No items found for this organizer</div>
            ) : (
              filteredItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => setSelectedItem(item)}
                  className={`w-full text-left p-3.5 rounded-xl border transition-all flex items-center justify-between ${selectedItem?.id === item.id
                      ? 'border-[#22C55E] bg-emerald-50/50 ring-1 ring-[#22C55E]'
                      : 'border-slate-100 hover:border-slate-300 hover:bg-slate-50'
                    }`}
                >
                  <div className="flex items-center gap-3">
                    {item.image_url ? (
                      <img
                        src={item.image_url}
                        alt={item.name}
                        className="w-10 h-10 rounded-lg object-cover bg-slate-100"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400">
                        <Ticket className="w-5 h-5" />
                      </div>
                    )}
                    <div>
                      <div className="font-bold text-slate-900 text-sm">{item.name}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {item.date || item.city || 'Active'} • {item.total_bookings} Bookings
                      </div>
                    </div>
                  </div>
                  {selectedItem?.id === item.id && (
                    <span className="text-xs font-bold text-[#22C55E] bg-white px-2 py-0.5 rounded-md border border-emerald-200">
                      Selected
                    </span>
                  )}
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Step 3: Booked Audience & 50-Item Paginated Table */}
      {selectedItem && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm space-y-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Users className="w-5 h-5 text-[#1A3644]" />
                Booked Audience for "{selectedItem.name}"
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Total Bookings: <strong className="text-slate-900">{totalBookings}</strong> • Showing 50 items per page
              </p>
            </div>

            {/* Action Bar */}
            <div className="flex items-center gap-3">
              <div className="relative w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="text"
                  placeholder="Filter customer name, email..."
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[#1A3644]"
                />
              </div>

              <button
                onClick={() => setIsPushModalOpen(true)}
                className="px-5 py-2.5 bg-[#22C55E] hover:bg-emerald-600 text-white rounded-xl font-bold text-sm shadow-md hover:shadow-lg transition-all flex items-center gap-2 active:scale-95"
              >
                <Send className="w-4 h-4" />
                Push Call
              </button>
            </div>
          </div>

          {/* Customer Booking Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-500 uppercase tracking-wider border-y border-slate-200">
                  <th className="p-3 w-10 text-center">
                    <input
                      type="checkbox"
                      checked={selectAllUsers}
                      onChange={(e) => handleSelectAll(e.target.checked)}
                      className="rounded border-slate-300 text-[#22C55E] focus:ring-[#22C55E]"
                    />
                  </th>
                  <th className="p-3">Booking ID</th>
                  <th className="p-3">Customer Name</th>
                  <th className="p-3">Email / Contact</th>
                  <th className="p-3">Booked Date</th>
                  <th className="p-3">Paid Amount</th>
                  <th className="p-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loadingBookings ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400 text-sm">
                      Loading booked customers...
                    </td>
                  </tr>
                ) : filteredBookings.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-slate-400 text-sm">
                      No booked customers found matching criteria
                    </td>
                  </tr>
                ) : (
                  filteredBookings.map((b) => {
                    const isSelected = selectAllUsers || selectedUserIds.includes(b.user_id || b.user_email);
                    return (
                      <tr
                        key={b.id || b.booking_id}
                        className={`hover:bg-slate-50 transition-colors ${isSelected ? 'bg-emerald-50/20' : ''
                          }`}
                      >
                        <td className="p-3 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleUserSelect(b.user_id || b.user_email)}
                            className="rounded border-slate-300 text-[#22C55E] focus:ring-[#22C55E]"
                          />
                        </td>
                        <td className="p-3 font-mono font-bold text-slate-900">{b.booking_id}</td>
                        <td className="p-3 font-bold text-slate-800">{b.user_name || 'Customer'}</td>
                        <td className="p-3 text-slate-600">
                          <div>{b.user_email}</div>
                          <div className="text-[10px] text-slate-400">{b.user_phone}</div>
                        </td>
                        <td className="p-3 text-slate-600">
                          {b.booked_at ? new Date(b.booked_at).toLocaleDateString('en-IN') : b.date}
                        </td>
                        <td className="p-3 font-bold text-slate-900">₹{b.grand_total}</td>
                        <td className="p-3 text-right">
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 uppercase">
                            {b.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls (50 per page) */}
          <div className="flex items-center justify-between pt-4 border-t border-slate-100">
            <div className="text-xs text-slate-500">
              Page <strong className="text-slate-900">{currentPage}</strong> of{' '}
              <strong className="text-slate-900">{totalPages}</strong>
            </div>

            <div className="flex items-center gap-2">
              <button
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 rounded-lg text-xs font-bold transition-all flex items-center gap-1"
              >
                <ChevronLeft className="w-4 h-4" /> Previous
              </button>
              <button
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 text-slate-700 rounded-lg text-xs font-bold transition-all flex items-center gap-1"
              >
                Next <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Push Call Modal */}
      {isPushModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-slate-100 space-y-5 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Send className="w-5 h-5 text-[#22C55E]" />
                <h3 className="text-lg font-bold text-slate-900">Compose Push Reminder Call</h3>
              </div>
              <button
                onClick={() => setIsPushModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {pushStatusMsg && (
              <div
                className={`p-3.5 rounded-xl text-xs font-bold flex items-center gap-2 ${pushStatusMsg.type === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-red-50 text-red-800 border border-red-200'
                  }`}
              >
                {pushStatusMsg.type === 'success' ? (
                  <CheckCircle className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                {pushStatusMsg.text}
              </div>
            )}

            <div className="space-y-4">
              {/* Notice Title */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Notice Title / Subject *
                </label>
                <input
                  type="text"
                  placeholder="e.g. Reminder: Gates open 45 minutes before showtime!"
                  value={noticeTitle}
                  onChange={(e) => setNoticeTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1A3644]"
                />
              </div>

              {/* Notice Body */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Notice Body / Description *
                </label>
                <textarea
                  rows={3}
                  placeholder="Write the reminder message, parking details, or showtime alert for booked customers..."
                  value={noticeBody}
                  onChange={(e) => setNoticeBody(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1A3644]"
                />
              </div>

              {/* Image Banner Upload / URL */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Notice Image Banner (Optional)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    placeholder="https://example.com/banner.jpg"
                    value={noticeImageUrl}
                    onChange={(e) => setNoticeImageUrl(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[#1A3644]"
                  />
                  <label className="border-2 border-dashed border-slate-200 hover:border-slate-300 bg-slate-50 rounded-xl flex items-center justify-center p-2.5 cursor-pointer text-xs text-slate-600 font-bold gap-2 transition-all">
                    <Upload className="w-4 h-4 text-slate-500" />
                    {uploadingImage ? 'Uploading...' : 'Choose local image'}
                    <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                  </label>
                </div>
                {noticeImageUrl && (
                  <div className="mt-2 text-[11px] text-emerald-700 flex items-center gap-1 font-medium">
                    <CheckCircle className="w-3.5 h-3.5" /> Banner image attached
                  </div>
                )}
              </div>

              {/* Target Audience Summary */}
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between text-xs">
                <span className="text-slate-600 font-medium">Target Audience Segment:</span>
                <span className="font-bold text-[#1A3644] bg-white px-2.5 py-1 rounded-md border border-slate-200 shadow-sm">
                  {selectAllUsers
                    ? `All Booked Users (${totalBookings})`
                    : `Selected Particular Users (${selectedUserIds.length})`}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsPushModalOpen(false)}
                className="px-4 py-2 text-slate-600 font-bold text-xs hover:bg-slate-100 rounded-xl transition-all"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sendingPush}
                onClick={handleSendReminderPush}
                className="px-6 py-2.5 bg-[#22C55E] hover:bg-emerald-600 disabled:opacity-50 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center gap-2 active:scale-95"
              >
                {sendingPush ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" /> Sending...
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" /> Send Notification Now
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
