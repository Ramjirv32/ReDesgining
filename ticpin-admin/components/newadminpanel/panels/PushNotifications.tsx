'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Send,
  Bell,
  User,
  Users,
  Loader2,
  RefreshCw,
  Clock,
  CheckCircle2,
  Upload,
  Search,
  Ticket,
  Store,
  Landmark,
  Eye,
  CheckSquare,
  Square
} from 'lucide-react';
import {
  newAdminApi,
  NotificationRecord,
  NotificationAudiencePreview,
  NotificationAudienceRequest,
  uploadAdminMedia,
  AdminListing,
  UserRecord,
  OrganizerListItem,
} from '@/lib/api/admin';

const TARGET_OPTIONS: Array<{
  value: NotificationAudienceRequest['target_type'];
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { value: 'all_users', label: 'All Users', icon: Users },
  { value: 'all_organizers', label: 'All Organizers', icon: User },
  { value: 'both', label: 'Both Groups', icon: Bell },
  { value: 'selected_users', label: 'Selected Users', icon: Search },
  { value: 'selected_organizers', label: 'Selected Organizers', icon: Landmark },
  { value: 'entity_booked_users', label: 'Booked Audience', icon: Ticket },
  { value: 'entity_non_booked_users', label: 'Non-Booked Audience', icon: Store },
];

const BOOKING_STATUS_OPTIONS = ['booked', 'confirmed', 'completed', 'checked_in', 'checked_out'];

export default function PushNotificationsPanel() {
  const [broadcasts, setBroadcasts] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sending, setSending] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [targetType, setTargetType] = useState<NotificationAudienceRequest['target_type']>('all_users');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);

  const [userSearch, setUserSearch] = useState('');
  const [organizerSearch, setOrganizerSearch] = useState('');
  const [userOptions, setUserOptions] = useState<UserRecord[]>([]);
  const [organizerOptions, setOrganizerOptions] = useState<OrganizerListItem[]>([]);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [selectedOrganizerIds, setSelectedOrganizerIds] = useState<string[]>([]);

  const [category, setCategory] = useState<'event' | 'play' | 'dining'>('event');
  const [listingOptions, setListingOptions] = useState<AdminListing[]>([]);
  const [selectedEntityId, setSelectedEntityId] = useState('');
  const [selectedEntityName, setSelectedEntityName] = useState('');
  const [bookingStatuses, setBookingStatuses] = useState<string[]>(['booked', 'confirmed', 'completed', 'checked_in', 'checked_out']);
  const [dateFilter, setDateFilter] = useState<'all' | 'today'>('all');
  const [preview, setPreview] = useState<NotificationAudiencePreview | null>(null);

  const fetchNotifications = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const data = await newAdminApi.listNotifications();
      const sorted = (data || []).sort((a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
      setBroadcasts(sorted);
    } catch (err) {
      console.error('Failed to load notifications:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const fetchListings = useCallback(async () => {
    try {
      if (category === 'event') {
        setListingOptions((await newAdminApi.listEvents(1, 100, '')).data || []);
      } else if (category === 'play') {
        setListingOptions((await newAdminApi.listPlays(1, 100, '')).data || []);
      } else {
        setListingOptions((await newAdminApi.listDinings(1, 100, '')).data || []);
      }
    } catch (err) {
      console.error('Failed to load listing options', err);
      setListingOptions([]);
    }
  }, [category]);

  const fetchUsers = useCallback(async () => {
    if (targetType !== 'selected_users') return;
    try {
      const response = await newAdminApi.listUsers(1, 100, userSearch);
      setUserOptions(response.data || []);
    } catch (err) {
      console.error('Failed to load users', err);
      setUserOptions([]);
    }
  }, [targetType, userSearch]);

  const fetchOrganizers = useCallback(async () => {
    if (targetType !== 'selected_organizers') return;
    try {
      const response = await newAdminApi.listOrganizers(1, 100, organizerSearch);
      setOrganizerOptions(response.data || []);
    } catch (err) {
      console.error('Failed to load organizers', err);
      setOrganizerOptions([]);
    }
  }, [targetType, organizerSearch]);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  useEffect(() => {
    if (targetType === 'entity_booked_users' || targetType === 'entity_non_booked_users') {
      fetchListings();
    }
  }, [targetType, fetchListings]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  useEffect(() => {
    fetchOrganizers();
  }, [fetchOrganizers]);

  useEffect(() => {
    setPreview(null);
  }, [targetType, category, selectedEntityId, selectedUserIds, selectedOrganizerIds, bookingStatuses, dateFilter]);

  const buildPayload = (): NotificationAudienceRequest => ({
    target_type: targetType,
    title: title.trim(),
    description: description.trim(),
    image_url: imageUrl.trim(),
    recipient_ids:
      targetType === 'selected_users'
        ? selectedUserIds
        : targetType === 'selected_organizers'
          ? selectedOrganizerIds
          : [],
    category: targetType === 'entity_booked_users' || targetType === 'entity_non_booked_users' ? category : undefined,
    entity_id: targetType === 'entity_booked_users' || targetType === 'entity_non_booked_users' ? selectedEntityId : undefined,
    entity_name:
      targetType === 'entity_booked_users' || targetType === 'entity_non_booked_users' ? selectedEntityName : undefined,
    audience_mode:
      targetType === 'entity_non_booked_users' ? 'non_booked_users' : targetType === 'entity_booked_users' ? 'booked_users' : undefined,
    booking_statuses: targetType === 'entity_booked_users' ? bookingStatuses : undefined,
    date_filter: targetType === 'entity_booked_users' ? dateFilter : undefined,
  });

  const handlePreview = async () => {
    setPreviewLoading(true);
    try {
      const data = await newAdminApi.previewNotificationAudience(buildPayload());
      setPreview(data);
    } catch (err: any) {
      console.error(err);
      alert(err.message || 'Failed to preview audience');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleMediaUpload = async (file: File) => {
    setUploadingMedia(true);
    try {
      const url = await uploadAdminMedia(file);
      setImageUrl(url);
    } catch (err) {
      console.error(err);
      alert('Failed to upload media file');
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageFile(file);
    handleMediaUpload(file);
  };

  const toggleSelection = (id: string, selectedIds: string[], setSelected: React.Dispatch<React.SetStateAction<string[]>>) => {
    setSelected(selectedIds.includes(id) ? selectedIds.filter((item) => item !== id) : [...selectedIds, id]);
  };

  const toggleStatus = (status: string) => {
    setBookingStatuses((current) =>
      current.includes(status) ? current.filter((item) => item !== status) : [...current, status]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      alert('Please enter a notice title');
      return;
    }
    setSending(true);
    try {
      const payload = buildPayload();
      await newAdminApi.sendNotification(payload);
      alert('Broadcast dispatch initialized successfully');
      setTitle('');
      setDescription('');
      setImageUrl('');
      setImageFile(null);
      setTargetType('all_users');
      setSelectedUserIds([]);
      setSelectedOrganizerIds([]);
      setSelectedEntityId('');
      setSelectedEntityName('');
      setPreview(null);
      fetchNotifications();
    } catch (err: any) {
      console.error(err);
      alert(err.message || 'Failed to dispatch broadcast');
    } finally {
      setSending(false);
    }
  };

  const isSelectionTarget = targetType === 'selected_users' || targetType === 'selected_organizers';

  if (loading) {
    return (
      <div className="flex justify-center items-center py-24 w-full">
        <div className="bg-white p-8 rounded-sm border border-[#d5dee5] w-80 text-center space-y-3 shadow-sm">
          <Loader2 className="animate-spin w-8 h-8 text-[#264755] mx-auto" />
          <p className="text-[#657c88] text-sm font-semibold">Loading broadcasts ledger...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-[#eef3f6] p-6 font-sans text-[#2a3e4b] w-full overflow-y-auto">
      {/* Header Block */}
      <div className="rounded-t-sm border-b border-[#b8c7d0] bg-[#264755] px-6 py-4 text-white shadow-sm flex items-center justify-between shrink-0">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight">Push Notifications</h1>
          <p className="text-slate-300 text-xs mt-1">Broadcast reminders, campaign nudges, and targeted admin announcements with audience filters.</p>
        </div>
        <button
          onClick={() => fetchNotifications(true)}
          className="inline-flex h-9 items-center justify-center rounded-sm bg-[#3a5d6e] px-4 text-xs font-semibold text-white hover:bg-[#43697c] transition gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          Sync
        </button>
      </div>

      {/* Main Two-Pane Split Layout */}
      <div className="border-x border-b border-[#d5dee5] bg-[#eef3f6] p-5 flex-1 min-h-0">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          
          {/* LEFT SIDE: Composer Form (takes 5/12 width if selection is active, or 7/12 if not) */}
          <div className={`${isSelectionTarget ? 'lg:col-span-5' : 'lg:col-span-7'} bg-white border border-[#d5dee5] rounded-sm p-6 shadow-sm`}>
            <h3 className="font-bold text-[#213844] text-xs uppercase tracking-wider border-b border-[#edf1f4] pb-3 mb-4">
              Compose Announcement
            </h3>

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Notice Title */}
              <div className="flex flex-col space-y-1">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-[#6e8591]">Notice Title</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  placeholder="e.g. Reminder: gates open 45 minutes before showtime"
                  className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs font-semibold text-[#1f3644] outline-none focus:border-[#2b5263] placeholder-slate-400"
                />
              </div>

              {/* Notice Body Description */}
              <div className="flex flex-col space-y-1">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-[#6e8591]">Notice Body Description</label>
                <textarea
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  required
                  placeholder="Write the reminder, booking nudge, or operations alert here..."
                  className="w-full rounded-sm border border-[#d4dbe0] p-3 text-xs font-semibold text-[#1f3644] outline-none focus:border-[#2b5263] resize-none placeholder-slate-400"
                />
              </div>

              {/* Image Banner Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col space-y-1">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-[#6e8591]">Notice Image URL (Optional)</label>
                  <input
                    type="text"
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    placeholder="https://example.com/banner.jpg"
                    className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs font-semibold text-[#1f3644] outline-none focus:border-[#2b5263] placeholder-slate-400"
                  />
                </div>

                <div className="flex flex-col space-y-1">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-[#6e8591]">Upload Image Banner (Optional)</label>
                  <label className="h-10 border border-dashed border-[#c7d3db] rounded-sm flex items-center justify-center gap-2 text-xs font-semibold text-[#537081] cursor-pointer hover:bg-[#f8fbfd]">
                    {uploadingMedia ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                    <span className="truncate max-w-[150px]">{imageFile?.name || 'Choose local banner file'}</span>
                    <input type="file" className="hidden" accept="image/*" onChange={handleFileChange} />
                  </label>
                </div>
              </div>

              {/* Target Segment */}
              <div className="space-y-2 pt-2">
                <label className="block text-[10px] font-bold uppercase tracking-wider text-[#6e8591]">Target Segment</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {TARGET_OPTIONS.map((option) => {
                    const Icon = option.icon;
                    const active = targetType === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => setTargetType(option.value)}
                        className={`h-9 px-2 rounded-sm border flex items-center justify-center gap-1.5 text-[11px] font-bold transition ${
                          active
                            ? 'border-[#264755] bg-[#264755]/5 text-[#264755]'
                            : 'border-[#d4dbe0] bg-white text-[#506774] hover:bg-slate-55'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap gap-2 border-t border-[#edf1f4] pt-4">
                <button
                  type="button"
                  onClick={handlePreview}
                  className="inline-flex h-9 items-center justify-center rounded-sm bg-[#264755] px-4 text-xs font-bold text-white hover:bg-[#1f3d49] gap-1.5"
                >
                  {previewLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />}
                  Preview Count
                </button>
                <button
                  type="submit"
                  disabled={sending}
                  className="inline-flex h-9 flex-1 items-center justify-center rounded-sm bg-[#16c15f] px-4 text-xs font-bold text-white hover:bg-[#12ae56] gap-1.5 disabled:opacity-75"
                >
                  {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  Send Notification
                </button>
              </div>
            </form>
          </div>

          {/* RIGHT SIDE: Target Selectors or Previews (takes 7/12 width if selection is active, or 5/12 if not) */}
          <div className={`${isSelectionTarget ? 'lg:col-span-7' : 'lg:col-span-5'} bg-white border border-[#d5dee5] rounded-sm p-6 shadow-sm min-h-[400px] flex flex-col`}>
            
            {/* Conditional Selector workspace */}
            {isSelectionTarget ? (
              <div className="flex flex-col h-full flex-1">
                <div className="flex items-center justify-between border-b border-[#edf1f4] pb-3 mb-4">
                  <h3 className="font-bold text-[#213844] text-xs uppercase tracking-wider">
                    Select Target Recipients
                  </h3>
                  <span className="text-[11px] font-bold text-[#264755] bg-[#264755]/10 px-2 py-0.5 rounded-sm">
                    {targetType === 'selected_users' ? selectedUserIds.length : selectedOrganizerIds.length} Selected
                  </span>
                </div>

                {/* Filter and Search Bar inside Selection pane */}
                <div className="relative mb-3">
                  <Search className="w-4 h-4 absolute left-3 top-3 text-[#76909f]" />
                  <input
                    type="text"
                    value={targetType === 'selected_users' ? userSearch : organizerSearch}
                    onChange={(e) => targetType === 'selected_users' ? setUserSearch(e.target.value) : setOrganizerSearch(e.target.value)}
                    placeholder={targetType === 'selected_users' ? 'Search users by name or phone...' : 'Search organizers by name, phone, or email...'}
                    className="h-10 w-full rounded-sm border border-[#d4dbe0] pl-9 pr-3 text-xs font-semibold text-[#1f3644] outline-none focus:border-[#2b5263]"
                  />
                </div>

                {/* Grid of checkbox cards (second image style) */}
                <div className="flex-1 overflow-y-auto max-h-[350px] border border-[#dbe5eb] bg-slate-50 p-3 rounded-sm">
                  {((targetType === 'selected_users' ? userOptions : organizerOptions) || []).length === 0 ? (
                    <div className="text-center py-10 text-xs text-slate-400 font-semibold">
                      No matching accounts found. Type a query to search.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {(targetType === 'selected_users' ? userOptions : organizerOptions).map((item) => {
                        const id = item.id;
                        const labelName = item.name || 'No Name';
                        const labelContact = 'email' in item ? (item.email || item.phone || '') : item.phone;
                        const isSelected = targetType === 'selected_users' ? selectedUserIds.includes(id) : selectedOrganizerIds.includes(id);

                        return (
                          <div
                            key={id}
                            onClick={() =>
                              targetType === 'selected_users'
                                ? toggleSelection(id, selectedUserIds, setSelectedUserIds)
                                : toggleSelection(id, selectedOrganizerIds, setSelectedOrganizerIds)
                            }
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
                              <p className="text-xs font-bold truncate">{labelName}</p>
                              <p className="text-[10px] opacity-80 truncate">{labelContact}</p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ) : (targetType === 'entity_booked_users' || targetType === 'entity_non_booked_users') ? (
              <div className="flex flex-col h-full flex-1">
                <div className="flex items-center justify-between border-b border-[#edf1f4] pb-3 mb-4">
                  <h3 className="font-bold text-[#213844] text-xs uppercase tracking-wider">
                    Listing Segment Criteria
                  </h3>
                </div>

                <div className="space-y-4">
                  <div className="flex flex-col space-y-1">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-[#6e8591]">Category vertical</label>
                    <select
                      value={category}
                      onChange={(e) => {
                        setCategory(e.target.value as 'event' | 'play' | 'dining');
                        setSelectedEntityId('');
                        setSelectedEntityName('');
                      }}
                      className="h-10 rounded-sm border border-[#d4dbe0] bg-white px-3 text-xs font-semibold text-[#1f3644] outline-none focus:border-[#2b5263]"
                    >
                      <option value="event">Events</option>
                      <option value="play">Play (Turfs)</option>
                      <option value="dining">Dining / Food</option>
                    </select>
                  </div>

                  <div className="flex flex-col space-y-1">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-[#6e8591]">Target Listing</label>
                    <select
                      value={selectedEntityId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setSelectedEntityId(nextId);
                        const found = listingOptions.find((item) => (item.id || item._id) === nextId);
                        setSelectedEntityName(found?.name || found?.title || '');
                      }}
                      className="h-10 rounded-sm border border-[#d4dbe0] bg-white px-3 text-xs font-semibold text-[#1f3644] outline-none focus:border-[#2b5263]"
                    >
                      <option value="">Select Target Listing...</option>
                      {listingOptions.map((listing) => {
                        const id = listing.id || listing._id || '';
                        return (
                          <option key={id} value={id}>
                            {listing.name || listing.title || id}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  {targetType === 'entity_booked_users' && (
                    <>
                      <div className="space-y-2 pt-2">
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-[#6e8591]">Booking Status filter</label>
                        <div className="flex flex-wrap gap-2">
                          {BOOKING_STATUS_OPTIONS.map((status) => {
                            const active = bookingStatuses.includes(status);
                            return (
                              <button
                                key={status}
                                type="button"
                                onClick={() => toggleStatus(status)}
                                className={`px-3 h-8 rounded-sm border text-[11px] font-bold transition ${
                                  active
                                    ? 'border-[#264755] bg-[#264755]/5 text-[#264755]'
                                    : 'border-[#d4dbe0] bg-white text-[#506774]'
                                }`}
                              >
                                {status.replace('_', ' ')}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="space-y-2 pt-2">
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-[#6e8591]">Booking Date Filter</label>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setDateFilter('all')}
                            className={`flex-1 h-8.5 rounded-sm border text-[11px] font-bold transition ${
                              dateFilter === 'all'
                                ? 'border-[#5331EA] bg-[#5331EA]/10 text-[#5331EA]'
                                : 'border-[#d4dbe0] bg-white text-[#506774]'
                            }`}
                          >
                            All Time Bookings
                          </button>
                          <button
                            type="button"
                            onClick={() => setDateFilter('today')}
                            className={`flex-1 h-8.5 rounded-sm border text-[11px] font-bold transition ${
                              dateFilter === 'today'
                                ? 'border-[#5331EA] bg-[#5331EA] text-white shadow-sm'
                                : 'border-[#d4dbe0] bg-white text-[#506774]'
                            }`}
                          >
                            📅 Today's Bookings Only (From 12 AM Today)
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            ) : (
              // Preview & Transmission logs for global/all broadcasts
              <div className="space-y-6">
                <div>
                  <h3 className="font-bold text-[#213844] text-xs uppercase tracking-wider border-b border-[#edf1f4] pb-3 mb-3">
                    Audience Preview
                  </h3>
                  {preview ? (
                    <div className="space-y-3 text-xs font-semibold text-[#486170]">
                      <div className="rounded-sm border border-emerald-200 bg-emerald-50/50 px-3 py-2 text-emerald-800 font-bold">
                        Matching recipients count: {preview.count}
                      </div>
                      <div className="max-h-48 overflow-y-auto divide-y divide-[#edf1f4] border border-[#dbe5eb] rounded-sm bg-slate-50 p-2">
                        {preview.recipients.map((recipient) => (
                          <div key={`${recipient.type}-${recipient.id}-${recipient.email ?? ''}`} className="px-2 py-1.5">
                            <p className="text-[#1f3644] font-bold text-xs">{recipient.name || recipient.email || recipient.phone || recipient.id}</p>
                            <p className="text-[#76909f] text-[10px]">{recipient.email || recipient.phone || recipient.type}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs font-semibold text-[#76909f]">Preview the matching recipient list size before sending.</p>
                  )}
                </div>

                <div>
                  <h3 className="font-bold text-[#213844] text-xs uppercase tracking-wider border-b border-[#edf1f4] pb-3 mb-3">
                    Transmission Logs
                  </h3>
                  <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
                    {broadcasts.length === 0 ? (
                      <p className="text-xs font-semibold text-[#76909f] text-center py-6">No historical logs found.</p>
                    ) : (
                      broadcasts.map((broadcast) => (
                        <div key={broadcast.id} className="border border-[#dbe5eb] rounded-sm p-3 bg-slate-50">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <p className="text-xs font-bold text-[#1f3644]">{broadcast.title}</p>
                              <p className="text-[11px] text-[#5c7684] mt-0.5 line-clamp-2">{broadcast.description}</p>
                            </div>
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#16c15f] shrink-0 mt-0.5" />
                          </div>
                          <div className="flex items-center gap-1.5 text-[10px] font-semibold text-[#7a92a0] mt-2">
                            <Clock className="w-3 h-3" />
                            {new Date(broadcast.created_at).toLocaleString('en-IN')}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}

          </div>

        </div>
      </div>
    </div>
  );
}
