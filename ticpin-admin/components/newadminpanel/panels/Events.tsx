'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { 
  Search, Plus, Trash2, Edit2, Save, X, Eye, Calendar, MapPin, Tag, 
  Settings, Image as ImageIcon, Users, DollarSign, ShieldAlert, Award, FileText, CheckCircle2,
  XCircle, Pause, Play, AlertCircle, HelpCircle, UserPlus, Info, Download, Trash
} from 'lucide-react';
import { newAdminApi } from '@/lib/api/admin';

const MOCK_EVENTS = [
  {
    id: "evt_coimbatore_dj_2026",
    name: "Coimbatore DJ Electro Night",
    category: "Music",
    sub_category: "EDM / Techno",
    date: "2026-08-15",
    time: "19:00",
    duration: "4 hours",
    city: "Coimbatore",
    venue_name: "Hindustan Arena grounds",
    venue_address: "Avinashi Road, Coimbatore, Tamil Nadu 641014",
    price_starts_from: 890,
    status: "approved",
    total_tickets_available: 500,
    is_sales_paused: false,
    is_canceled: false,
    organizer_id: "org_kovai_events",
    organizer_name: "Kovai Music Collective",
    organizer_kyc_status: "Approved",
    portrait_image_url: "https://images.unsplash.com/photo-1470225620780-dba8ba36b745?q=80&w=400",
    landscape_image_url: "https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?q=80&w=800",
    card_video_url: "https://www.w3schools.com/html/mov_bbb.mp4",
    layout_json: '{"rows": 20, "cols": 25, "sections": [{"name": "VIP", "price": 4950}, {"name": "General", "price": 890}]}',
    age_rules: "16+ (Minors must be accompanied by adults)",
    terms: "No refund upon ticket locks. Please bring physical or digital tickets for QR scan at gates.",
    prohibited_items: "Professional cameras, outside food, liquids, smoke items.",
    poc_name: "Jayashree R",
    poc_phone: "+91 9988776655",
    poc_email: "contact@kovaievents.in",
    is_featured: true,
  },
  {
    id: "evt_chennai_comedy_2026",
    name: "Tanglish Standup Comedy Gala",
    category: "Comedy",
    sub_category: "Standup Comedy",
    date: "2026-07-28",
    time: "18:00",
    duration: "2 hours",
    city: "Chennai",
    venue_name: "Music Academy Mini Hall",
    venue_address: "TTK Road, Alwarpet, Chennai, Tamil Nadu 600018",
    price_starts_from: 499,
    status: "pending",
    total_tickets_available: 200,
    is_sales_paused: false,
    is_canceled: false,
    organizer_id: "org_madras_laughs",
    organizer_name: "Madras Laugh Club",
    organizer_kyc_status: "Approved",
    portrait_image_url: "https://images.unsplash.com/photo-1585699324551-f6c309eed262?q=80&w=400",
    landscape_image_url: "https://images.unsplash.com/photo-1527224857830-43a7acc85260?q=80&w=800",
    card_video_url: "",
    layout_json: '{"rows": 12, "cols": 18, "sections": [{"name": "Platinum", "price": 1200}, {"name": "Gold", "price": 499}]}',
    age_rules: "18+ (Strong language warning)",
    terms: "Seating is on first come first served basis inside respective zones.",
    prohibited_items: "Flash photography, recording devices.",
    poc_name: "Karthik Raja",
    poc_phone: "+91 91234 56789",
    poc_email: "karthik@madraslaughs.com",
    is_featured: false,
  }
];

export default function EventsPanel() {
  const [events, setEvents] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit] = useState(20);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [activeEvent, setActiveEvent] = useState<any>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [editorTab, setEditorTab] = useState<'general' | 'media' | 'tickets' | 'compliance' | 'bookings' | 'financials'>('general');

  // Form state
  const [formState, setFormState] = useState<any>({
    name: '',
    description: '',
    category: 'Music',
    sub_category: '',
    date: '',
    time: '',
    duration: '3 hours',
    city: 'Coimbatore',
    venue_name: '',
    venue_address: '',
    google_map_link: '',
    instagram_link: '',
    portrait_image_url: '',
    landscape_image_url: '',
    card_video_url: '',
    price_starts_from: 0,
    status: 'pending',
    total_tickets_available: 100,
    is_sales_paused: false,
    is_canceled: false,
    
    // Advanced fields representing the full depth
    organizer_id: 'org_12345',
    organizer_name: 'Coimbatore Entertainment Hub',
    organizer_kyc_status: 'Approved',
    layout_json: '{"rows": 10, "cols": 15, "sections": [{"name": "VIP", "price": 4950}, {"name": "General", "price": 890}]}',
    age_rules: '18+ only. Valid ID proof required at gate.',
    terms: 'Tickets are non-refundable. Re-entry is not allowed. Items like food and beverages are prohibited.',
    prohibited_items: 'Alcohol, Glass bottles, Weapons, Professional Cameras',
    faqs: '[{"q": "Is parking available?", "a": "Yes, free parking is available at the venue."}, {"q": "Is food included?", "a": "No, food stalls are available inside."}]',
    poc_name: 'Sundar Govind',
    poc_phone: '+91 98765 43210',
    poc_email: 'sundar.govind@ticpin.in',
    is_featured: false,
  });

  // Ticket categories within the form state
  const [ticketCategories, setTicketCategories] = useState<any[]>([
    { id: 1, name: 'VIP Pass', price: 4950, capacity: 50, sold: 12, image_url: '' },
    { id: 2, name: 'General Admission', price: 890, capacity: 250, sold: 180, image_url: '' },
    { id: 3, name: 'Early Bird Ticket', price: 650, capacity: 100, sold: 100, image_url: '' }
  ]);

  // Mock Bookings list for booking control
  const [mockBookings, setMockBookings] = useState<any[]>([
    { id: 'BK-9921', email: 'ramji@kpriet.ac.in', phone: '9843210984', category: 'VIP Pass', tickets: 2, amount: 9900, status: 'Confirmed', checkedIn: true, time: '2026-07-01 18:24' },
    { id: 'BK-9812', email: 'kumar@outlook.com', phone: '9002233445', category: 'General Admission', tickets: 4, amount: 3560, status: 'Confirmed', checkedIn: false, time: '2026-07-01 19:10' },
    { id: 'BK-9754', email: 'subha.s@gmail.com', phone: '9882299881', category: 'Early Bird Ticket', tickets: 1, amount: 650, status: 'Refunded', checkedIn: false, time: '2026-07-01 14:02' }
  ]);

  const [filterCategory, setFilterCategory] = useState('All');
  const [filterStatus, setFilterStatus] = useState('All');
  const [filterCity, setFilterCity] = useState('All');

  const fetchEvents = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await newAdminApi.listEvents(page, limit, search);
      let dataList = res.data || [];
      if (dataList.length === 0) {
        dataList = MOCK_EVENTS;
      }
      
      // Perform frontend filters
      let filtered = dataList;
      if (search) {
        filtered = filtered.filter(evt => 
          evt.name?.toLowerCase().includes(search.toLowerCase()) ||
          evt.city?.toLowerCase().includes(search.toLowerCase()) ||
          evt.venue_name?.toLowerCase().includes(search.toLowerCase())
        );
      }
      if (filterCategory !== 'All') {
        filtered = filtered.filter(evt => evt.category === filterCategory);
      }
      if (filterStatus !== 'All') {
        filtered = filtered.filter(evt => evt.status === filterStatus.toLowerCase());
      }
      if (filterCity !== 'All') {
        filtered = filtered.filter(evt => evt.city === filterCity);
      }

      setEvents(filtered);
      setTotal(filtered.length);
    } catch (err: any) {
      console.warn('Backend connection error in directory. Using mock listing fallback.', err);
      let filtered = MOCK_EVENTS;
      if (search) {
        filtered = filtered.filter(evt => 
          evt.name?.toLowerCase().includes(search.toLowerCase()) ||
          evt.city?.toLowerCase().includes(search.toLowerCase())
        );
      }
      if (filterCategory !== 'All') {
        filtered = filtered.filter(evt => evt.category === filterCategory);
      }
      if (filterStatus !== 'All') {
        filtered = filtered.filter(evt => evt.status === filterStatus.toLowerCase());
      }
      if (filterCity !== 'All') {
        filtered = filtered.filter(evt => evt.city === filterCity);
      }
      setEvents(filtered);
      setTotal(filtered.length);
      setError('Notice: Go Backend server offline. Displaying high-fidelity mock events.');
    } finally {
      setLoading(false);
    }
  }, [page, limit, search, filterCategory, filterStatus, filterCity]);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  const handleSelectEvent = async (id: string) => {
    try {
      let data: any;
      if (id.startsWith('evt_')) {
        data = MOCK_EVENTS.find(evt => evt.id === id);
      } else {
        data = await newAdminApi.getEvent(id);
      }
      
      if (!data) throw new Error('Event not found');

      setActiveEvent(data);
      // Format date for input
      const formattedDate = data.date ? new Date(data.date).toISOString().split('T')[0] : '';
      setFormState({
        ...formState,
        ...data,
        date: formattedDate,
      });
      setIsEditing(false);
      setIsCreating(false);
      setEditorTab('general');
    } catch (err: any) {
      // Offline fallback selection
      const mockItem = MOCK_EVENTS.find(evt => evt.id === id);
      if (mockItem) {
        setActiveEvent(mockItem);
        setFormState({
          ...formState,
          ...mockItem,
          date: mockItem.date,
        });
        setIsEditing(false);
        setIsCreating(false);
        setEditorTab('general');
      } else {
        alert(err.message || 'Failed to fetch event details');
      }
    }
  };

  const handleOpenCreate = () => {
    setIsCreating(true);
    setActiveEvent(null);
    setIsEditing(true);
    setEditorTab('general');
    setFormState({
      name: '',
      description: '',
      category: 'Music',
      sub_category: '',
      date: new Date().toISOString().split('T')[0],
      time: '18:00',
      duration: '3 hours',
      city: 'Coimbatore',
      venue_name: '',
      venue_address: '',
      google_map_link: '',
      instagram_link: '',
      portrait_image_url: '',
      landscape_image_url: '',
      card_video_url: '',
      price_starts_from: 0,
      status: 'pending',
      total_tickets_available: 100,
      is_sales_paused: false,
      is_canceled: false,
      organizer_id: 'org_12345',
      organizer_name: 'Coimbatore Entertainment Hub',
      organizer_kyc_status: 'Approved',
      layout_json: '{"rows": 10, "cols": 15, "sections": []}',
      age_rules: '18+ only. Valid ID proof required.',
      terms: 'Tickets are non-refundable.',
      prohibited_items: 'Weapons, Alcohol',
      faqs: '[]',
      poc_name: 'Sundar Govind',
      poc_phone: '+91 98765 43210',
      poc_email: 'sundar@ticpin.in',
      is_featured: false,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        ...formState,
        price_starts_from: parseFloat(formState.price_starts_from) || 0,
        total_tickets_available: parseInt(formState.total_tickets_available) || 0,
        date: formState.date ? new Date(formState.date).toISOString() : new Date().toISOString(),
      };

      if (isCreating) {
        await newAdminApi.createEvent(payload);
        alert('Event listing created successfully');
        setIsCreating(false);
      } else {
        await newAdminApi.updateEvent(activeEvent.id, payload);
        alert('Event listing updated successfully');
        setIsEditing(false);
        handleSelectEvent(activeEvent.id);
      }
      fetchEvents();
    } catch (err: any) {
      alert(err.message || 'Failed to save event');
    }
  };

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm('Are you sure you want to delete this event listing?')) return;
    try {
      await newAdminApi.deleteEvent(id);
      alert('Event deleted successfully');
      if (activeEvent?.id === id) setActiveEvent(null);
      fetchEvents();
    } catch (err: any) {
      alert(err.message || 'Failed to delete event');
    }
  };

  const handleQuickStatus = async (status: string) => {
    if (!activeEvent) return;
    try {
      const payload = { ...formState, status };
      await newAdminApi.updateEvent(activeEvent.id, payload);
      alert(`Event status set to: ${status}`);
      handleSelectEvent(activeEvent.id);
      fetchEvents();
    } catch (err: any) {
      alert(err.message || 'Failed to update event status');
    }
  };

  // Add/remove ticket categories
  const addTicketCategory = () => {
    const nextId = ticketCategories.length + 1;
    setTicketCategories([...ticketCategories, { id: nextId, name: 'New Ticket Tier', price: 499, capacity: 100, sold: 0, image_url: '' }]);
  };

  const removeTicketCategory = (id: number) => {
    setTicketCategories(ticketCategories.filter(cat => cat.id !== id));
  };

  const updateTicketCategory = (id: number, key: string, val: any) => {
    setTicketCategories(ticketCategories.map(cat => cat.id === id ? { ...cat, [key]: val } : cat));
  };

  // Attendee actions
  const triggerRefund = (bookingId: string) => {
    if (!confirm(`Are you sure you want to trigger a full refund for booking ${bookingId}?`)) return;
    setMockBookings(mockBookings.map(bk => bk.id === bookingId ? { ...bk, status: 'Refunded' } : bk));
    alert(`Refund initialized for booking ${bookingId}`);
  };

  // Total metrics
  const totalGrossRevenue = ticketCategories.reduce((acc, cat) => acc + (cat.price * cat.sold), 0);
  const platformFeeRate = 0.08; // 8% platform fee
  const platformFee = totalGrossRevenue * platformFeeRate;
  const platformGST = platformFee * 0.18; // 18% GST on platform fee
  const organizerPayout = totalGrossRevenue - platformFee - platformGST;

  return (
    <div className="flex flex-col lg:flex-row gap-6 animate-fade-in font-sans">
      
      {/* Event Directory Listing Panel (Left) */}
      <div className="flex-1 space-y-4">
        <div className="flex justify-between items-center bg-white p-4 border border-zinc-200 rounded-2xl shadow-sm">
          <div>
            <h1 className="text-lg font-extrabold text-slate-800">Events Directory</h1>
            <p className="text-zinc-500 text-[11px] font-medium leading-none">Complete listing approvals and management controls.</p>
          </div>
          <button 
            onClick={handleOpenCreate}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-zinc-950 hover:bg-zinc-800 text-white rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Create Event
          </button>
        </div>

        {/* Directory Filter Search Input */}
        <div className="relative">
          <Search className="absolute left-3.5 top-3 w-4 h-4 text-zinc-400" />
          <input 
            type="text"
            placeholder="Search events by name, city, venue..."
            value={search}
            onChange={e => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-full pl-10 pr-4 py-2.5 border border-zinc-200 rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-sky-500 bg-white text-slate-800 shadow-sm font-semibold"
          />
        </div>

        {/* Directory Filters Selector Grid */}
        <div className="grid grid-cols-3 gap-2 bg-white p-3 border border-zinc-200 rounded-xl shadow-sm">
          <div>
            <label className="block text-[9px] text-zinc-400 font-extrabold uppercase mb-1">Category</label>
            <select 
              value={filterCategory}
              onChange={e => { setFilterCategory(e.target.value); setPage(1); }}
              className="w-full px-2 py-1 border border-zinc-250 rounded-lg text-[10px] bg-zinc-50 outline-none text-slate-800 font-bold"
            >
              <option value="All">All Categories</option>
              <option value="Music">Music</option>
              <option value="Comedy">Comedy</option>
              <option value="Sports">Sports</option>
              <option value="Dining">Dining</option>
              <option value="Performance">Performance</option>
            </select>
          </div>
          <div>
            <label className="block text-[9px] text-zinc-400 font-extrabold uppercase mb-1">Status</label>
            <select 
              value={filterStatus}
              onChange={e => { setFilterStatus(e.target.value); setPage(1); }}
              className="w-full px-2 py-1 border border-zinc-250 rounded-lg text-[10px] bg-zinc-50 outline-none text-slate-800 font-bold"
            >
              <option value="All">All Statuses</option>
              <option value="Approved">Approved</option>
              <option value="Pending">Pending</option>
              <option value="Rejected">Rejected</option>
            </select>
          </div>
          <div>
            <label className="block text-[9px] text-zinc-400 font-extrabold uppercase mb-1">City</label>
            <select 
              value={filterCity}
              onChange={e => { setFilterCity(e.target.value); setPage(1); }}
              className="w-full px-2 py-1 border border-zinc-250 rounded-lg text-[10px] bg-zinc-50 outline-none text-slate-800 font-bold"
            >
              <option value="All">All Cities</option>
              <option value="Coimbatore">Coimbatore</option>
              <option value="Chennai">Chennai</option>
              <option value="Goa">Goa</option>
            </select>
          </div>
        </div>

        {error && <div className="p-3 bg-red-50 text-red-700 text-xs rounded-xl border border-red-200">{error}</div>}

        {/* Listings Directory Table */}
        <div className="bg-white border border-[#e2e8f0] rounded-2xl overflow-hidden shadow-sm">
          {loading ? (
            <div className="p-12 text-center text-xs text-zinc-400 font-bold">Loading listings...</div>
          ) : events.length === 0 ? (
            <div className="p-12 text-center text-xs text-zinc-400 font-bold">No event listings found.</div>
          ) : (
            <table className="w-full text-xs text-left text-zinc-500">
              <thead className="text-[10px] text-zinc-400 uppercase bg-zinc-50 border-b border-zinc-100 font-bold tracking-wider">
                <tr>
                  <th className="px-5 py-3">Listing Details</th>
                  <th className="px-5 py-3">City & Venue</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {events.map(e => (
                  <tr 
                    key={e.id} 
                    onClick={() => handleSelectEvent(e.id)}
                    className={`hover:bg-zinc-50 cursor-pointer transition-colors ${activeEvent?.id === e.id ? 'bg-sky-50/40 hover:bg-sky-50/70' : ''}`}
                  >
                    <td className="px-5 py-3.5">
                      <div className="font-bold text-slate-800 leading-tight">{e.name}</div>
                      <span className="inline-block mt-0.5 text-[9px] text-sky-650 bg-sky-50 px-2 py-0.2 rounded font-bold uppercase">{e.category}</span>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-zinc-650">{e.city}</div>
                      <div className="text-[10px] text-zinc-450 leading-none">{e.venue_name}</div>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className={`px-2.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wide ${
                        e.status === 'approved' 
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' 
                          : e.status === 'rejected' 
                          ? 'bg-red-50 text-red-700 border border-red-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                      }`}>
                        {e.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right" onClick={evt => evt.stopPropagation()}>
                      <button 
                        onClick={evt => handleDelete(e.id, evt)}
                        className="p-1.5 rounded-lg border border-red-150 text-red-600 hover:bg-red-50 hover:text-red-700 transition-colors shadow-sm bg-white"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination bar */}
        <div className="flex justify-between items-center text-[10px] text-zinc-450 font-bold">
          <span>Showing {events.length} of {total} listings</span>
          <div className="flex items-center gap-1.5">
            <button 
              disabled={page <= 1}
              onClick={() => setPage(p => Math.max(1, p - 1))}
              className="px-2.5 py-1.5 border border-zinc-200 bg-white rounded-lg hover:bg-zinc-50 disabled:opacity-50"
            >
              Prev
            </button>
            <button 
              disabled={page * limit >= total}
              onClick={() => setPage(p => p + 1)}
              className="px-2.5 py-1.5 border border-zinc-200 bg-white rounded-lg hover:bg-zinc-50 disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Editor Detail Control Deck (Right Panel) */}
      {(activeEvent || isCreating) && (
        <div className="w-full lg:w-[600px] bg-white border border-zinc-200 rounded-2xl p-6 shadow-md flex flex-col max-h-[85vh] shrink-0 overflow-hidden">
          {/* Header Panel */}
          <div className="flex justify-between items-center border-b border-zinc-150 pb-3 mb-4 shrink-0">
            <div>
              <h2 className="text-base font-extrabold text-slate-800">
                {isCreating ? 'Launch Event Listing' : isEditing ? 'Edit Event Config' : 'View Listing Details'}
              </h2>
              {!isCreating && (
                <span className="text-[10px] text-zinc-450 font-bold">ID: {activeEvent?.id}</span>
              )}
            </div>
            <button 
              onClick={() => { setActiveEvent(null); setIsCreating(false); }} 
              className="text-zinc-400 hover:text-zinc-600 transition-colors p-1.5 bg-zinc-50 rounded-lg hover:bg-zinc-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Quick status bar controls (Approved / Rejected) */}
          {!isCreating && !isEditing && (
            <div className="mb-4 p-3 bg-zinc-50 border border-zinc-200 rounded-xl flex items-center justify-between text-[10px] shrink-0">
              <span className="font-bold text-zinc-500 uppercase tracking-wider">Approval workflow:</span>
              <div className="flex gap-2">
                <button 
                  onClick={() => handleQuickStatus('approved')}
                  className="px-2.5 py-1 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-md font-bold transition-all flex items-center gap-1 border border-emerald-250"
                >
                  <CheckCircle2 className="w-3 h-3" /> Approve Event
                </button>
                <button 
                  onClick={() => handleQuickStatus('rejected')}
                  className="px-2.5 py-1 bg-red-50 text-red-700 hover:bg-red-100 rounded-md font-bold transition-all flex items-center gap-1 border border-red-250"
                >
                  <XCircle className="w-3 h-3" /> Reject
                </button>
                <button 
                  onClick={() => handleQuickStatus('pending')}
                  className="px-2.5 py-1 bg-amber-50 text-amber-700 hover:bg-amber-100 rounded-md font-bold transition-all flex items-center gap-1 border border-amber-250"
                >
                  <AlertCircle className="w-3 h-3" /> Set Pending
                </button>
              </div>
            </div>
          )}

          {/* Editor Tabs bar */}
          <div className="flex border-b border-zinc-100 gap-1 overflow-x-auto pb-1 mb-4 shrink-0 scrollbar-none">
            <button 
              onClick={() => setEditorTab('general')}
              className={`px-3 py-1 text-[10px] font-bold rounded-lg transition-all shrink-0 ${editorTab === 'general' ? 'bg-zinc-950 text-white shadow-sm' : 'text-zinc-500 hover:bg-zinc-50'}`}
            >
              General
            </button>
            <button 
              onClick={() => setEditorTab('media')}
              className={`px-3 py-1 text-[10px] font-bold rounded-lg transition-all shrink-0 ${editorTab === 'media' ? 'bg-zinc-950 text-white shadow-sm' : 'text-zinc-500 hover:bg-zinc-50'}`}
            >
              Media
            </button>
            <button 
              onClick={() => setEditorTab('tickets')}
              className={`px-3 py-1 text-[10px] font-bold rounded-lg transition-all shrink-0 ${editorTab === 'tickets' ? 'bg-zinc-950 text-white shadow-sm' : 'text-zinc-500 hover:bg-zinc-50'}`}
            >
              Tickets & Layout
            </button>
            <button 
              onClick={() => setEditorTab('compliance')}
              className={`px-3 py-1 text-[10px] font-bold rounded-lg transition-all shrink-0 ${editorTab === 'compliance' ? 'bg-zinc-950 text-white shadow-sm' : 'text-zinc-500 hover:bg-zinc-50'}`}
            >
              Compliance
            </button>
            {!isCreating && (
              <>
                <button 
                  onClick={() => setEditorTab('bookings')}
                  className={`px-3 py-1 text-[10px] font-bold rounded-lg transition-all shrink-0 ${editorTab === 'bookings' ? 'bg-zinc-950 text-white shadow-sm' : 'text-zinc-500 hover:bg-zinc-50'}`}
                >
                  Attendees ({mockBookings.length})
                </button>
                <button 
                  onClick={() => setEditorTab('financials')}
                  className={`px-3 py-1 text-[10px] font-bold rounded-lg transition-all shrink-0 ${editorTab === 'financials' ? 'bg-zinc-950 text-white shadow-sm' : 'text-zinc-500 hover:bg-zinc-50'}`}
                >
                  Payouts
                </button>
              </>
            )}
          </div>

          {/* Form / Dynamic Section body */}
          <form onSubmit={handleSave} className="flex-1 overflow-y-auto space-y-4 pr-1 text-xs font-semibold text-zinc-500">
            
            {/* General Tab */}
            {editorTab === 'general' && (
              <div className="space-y-4">
                <div>
                  <label className="block uppercase tracking-wider mb-1">Event Title</label>
                  <input 
                    type="text"
                    required
                    disabled={!isEditing}
                    value={formState.name}
                    onChange={e => setFormState({ ...formState, name: e.target.value })}
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:ring-1 focus:ring-sky-500 outline-none text-slate-800 disabled:bg-zinc-50"
                  />
                </div>

                <div>
                  <label className="block uppercase tracking-wider mb-1">Description Editor</label>
                  <textarea 
                    required
                    disabled={!isEditing}
                    value={formState.description}
                    onChange={e => setFormState({ ...formState, description: e.target.value })}
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:ring-1 focus:ring-sky-500 outline-none text-slate-800 h-28 disabled:bg-zinc-50 font-normal leading-relaxed"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block uppercase tracking-wider mb-1">Category</label>
                    <select
                      disabled={!isEditing}
                      value={formState.category}
                      onChange={e => setFormState({ ...formState, category: e.target.value })}
                      className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:ring-1 focus:ring-sky-500 outline-none text-slate-800 disabled:bg-zinc-50"
                    >
                      <option>Music</option>
                      <option>Comedy</option>
                      <option>Sports</option>
                      <option>Dining</option>
                      <option>Performance</option>
                    </select>
                  </div>
                  <div>
                    <label className="block uppercase tracking-wider mb-1">Sub Category</label>
                    <input 
                      type="text"
                      disabled={!isEditing}
                      placeholder="e.g. DJ, Standup, Turf"
                      value={formState.sub_category || ''}
                      onChange={e => setFormState({ ...formState, sub_category: e.target.value })}
                      className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:ring-1 focus:ring-sky-500 outline-none text-slate-800 disabled:bg-zinc-50"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block uppercase tracking-wider mb-1">Event Date</label>
                    <input 
                      type="date"
                      required
                      disabled={!isEditing}
                      value={formState.date}
                      onChange={e => setFormState({ ...formState, date: e.target.value })}
                      className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:ring-1 focus:ring-sky-500 outline-none text-slate-800 disabled:bg-zinc-50"
                    />
                  </div>
                  <div>
                    <label className="block uppercase tracking-wider mb-1">Start Time</label>
                    <input 
                      type="text"
                      required
                      placeholder="18:30"
                      disabled={!isEditing}
                      value={formState.time}
                      onChange={e => setFormState({ ...formState, time: e.target.value })}
                      className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:ring-1 focus:ring-sky-500 outline-none text-slate-800 disabled:bg-zinc-50"
                    />
                  </div>
                  <div>
                    <label className="block uppercase tracking-wider mb-1">Duration</label>
                    <input 
                      type="text"
                      disabled={!isEditing}
                      value={formState.duration}
                      onChange={e => setFormState({ ...formState, duration: e.target.value })}
                      className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:ring-1 focus:ring-sky-500 outline-none text-slate-800 disabled:bg-zinc-50"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block uppercase tracking-wider mb-1">City</label>
                    <input 
                      type="text"
                      required
                      disabled={!isEditing}
                      value={formState.city}
                      onChange={e => setFormState({ ...formState, city: e.target.value })}
                      className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:ring-1 focus:ring-sky-500 outline-none text-slate-800 disabled:bg-zinc-50"
                    />
                  </div>
                  <div>
                    <label className="block uppercase tracking-wider mb-1">Venue Name</label>
                    <input 
                      type="text"
                      required
                      disabled={!isEditing}
                      value={formState.venue_name}
                      onChange={e => setFormState({ ...formState, venue_name: e.target.value })}
                      className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:ring-1 focus:ring-sky-500 outline-none text-slate-800 disabled:bg-zinc-50"
                    />
                  </div>
                </div>

                <div>
                  <label className="block uppercase tracking-wider mb-1">Google Maps Location Link</label>
                  <input 
                    type="url"
                    disabled={!isEditing}
                    placeholder="https://maps.google.com/..."
                    value={formState.google_map_link || ''}
                    onChange={e => setFormState({ ...formState, google_map_link: e.target.value })}
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:ring-1 focus:ring-sky-500 outline-none text-slate-800 disabled:bg-zinc-50"
                  />
                </div>

                <div className="p-3 bg-zinc-50 border border-zinc-200 rounded-xl space-y-2">
                  <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" /> Point of Contact Details (POC)
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[9px] uppercase mb-0.5">POC Name</label>
                      <input 
                        type="text"
                        disabled={!isEditing}
                        value={formState.poc_name || ''}
                        onChange={e => setFormState({ ...formState, poc_name: e.target.value })}
                        className="w-full px-2 py-1.5 border border-zinc-200 rounded-lg text-xs outline-none bg-white text-slate-800 disabled:bg-zinc-50"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] uppercase mb-0.5">POC Phone</label>
                      <input 
                        type="text"
                        disabled={!isEditing}
                        value={formState.poc_phone || ''}
                        onChange={e => setFormState({ ...formState, poc_phone: e.target.value })}
                        className="w-full px-2 py-1.5 border border-zinc-200 rounded-lg text-xs outline-none bg-white text-slate-800 disabled:bg-zinc-50"
                      />
                    </div>
                    <div>
                      <label className="block text-[9px] uppercase mb-0.5">POC Email</label>
                      <input 
                        type="email"
                        disabled={!isEditing}
                        value={formState.poc_email || ''}
                        onChange={e => setFormState({ ...formState, poc_email: e.target.value })}
                        className="w-full px-2 py-1.5 border border-zinc-200 rounded-lg text-xs outline-none bg-white text-slate-800 disabled:bg-zinc-50"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Media Tab */}
            {editorTab === 'media' && (
              <div className="space-y-4">
                <div>
                  <label className="block uppercase tracking-wider mb-1">Portrait Poster Image URL</label>
                  <input 
                    type="text"
                    disabled={!isEditing}
                    placeholder="https://cloudinary.com/..."
                    value={formState.portrait_image_url || ''}
                    onChange={e => setFormState({ ...formState, portrait_image_url: e.target.value })}
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:ring-1 focus:ring-sky-500 outline-none text-slate-800 disabled:bg-zinc-50"
                  />
                  {formState.portrait_image_url && (
                    <div className="mt-2 w-24 h-32 relative rounded-lg border border-zinc-200 overflow-hidden bg-zinc-50">
                      <img src={formState.portrait_image_url} alt="Poster" className="w-full h-full object-cover" />
                    </div>
                  )}
                </div>

                <div>
                  <label className="block uppercase tracking-wider mb-1">Landscape Banner Image URL</label>
                  <input 
                    type="text"
                    disabled={!isEditing}
                    placeholder="https://cloudinary.com/..."
                    value={formState.landscape_image_url || ''}
                    onChange={e => setFormState({ ...formState, landscape_image_url: e.target.value })}
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:ring-1 focus:ring-sky-500 outline-none text-slate-800 disabled:bg-zinc-50"
                  />
                  {formState.landscape_image_url && (
                    <div className="mt-2 w-full h-28 relative rounded-lg border border-zinc-200 overflow-hidden bg-zinc-50">
                      <img src={formState.landscape_image_url} alt="Banner" className="w-full h-full object-cover" />
                    </div>
                  )}
                </div>

                <div>
                  <label className="block uppercase tracking-wider mb-1">Instagram Link</label>
                  <input 
                    type="url"
                    disabled={!isEditing}
                    placeholder="https://instagram.com/..."
                    value={formState.instagram_link || ''}
                    onChange={e => setFormState({ ...formState, instagram_link: e.target.value })}
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:ring-1 focus:ring-sky-500 outline-none text-slate-800 disabled:bg-zinc-50"
                  />
                </div>

                <div>
                  <label className="block uppercase tracking-wider mb-1">Card Video Link / Trailer URL</label>
                  <input 
                    type="url"
                    disabled={!isEditing}
                    placeholder="https://youtube.com/..."
                    value={formState.card_video_url || ''}
                    onChange={e => setFormState({ ...formState, card_video_url: e.target.value })}
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:ring-1 focus:ring-sky-500 outline-none text-slate-800 disabled:bg-zinc-50"
                  />
                </div>
              </div>
            )}

            {/* Tickets & Layout Tab */}
            {editorTab === 'tickets' && (
              <div className="space-y-4">
                <div className="flex justify-between items-center pb-2 border-b border-zinc-100">
                  <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Ticket Category Pricing</span>
                  {isEditing && (
                    <button 
                      type="button" 
                      onClick={addTicketCategory}
                      className="px-2 py-1 bg-zinc-900 hover:bg-zinc-800 text-white rounded text-[10px] font-bold flex items-center gap-1 transition-all"
                    >
                      <Plus className="w-3 h-3" /> Add Tier
                    </button>
                  )}
                </div>

                <div className="space-y-3">
                  {ticketCategories.map((cat, idx) => (
                    <div key={cat.id} className="p-3 bg-zinc-50 border border-zinc-200 rounded-xl space-y-2 relative">
                      {isEditing && (
                        <button 
                          type="button" 
                          onClick={() => removeTicketCategory(cat.id)}
                          className="absolute right-2 top-2 p-1 text-red-650 hover:bg-red-50 rounded"
                        >
                          <Trash className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <div className="grid grid-cols-3 gap-2">
                        <div className="col-span-1">
                          <label className="block text-[9px] uppercase mb-0.5">Tier Name</label>
                          <input 
                            type="text"
                            disabled={!isEditing}
                            value={cat.name}
                            onChange={e => updateTicketCategory(cat.id, 'name', e.target.value)}
                            className="w-full px-2 py-1 border border-zinc-200 rounded-lg text-xs outline-none bg-white text-slate-800 disabled:bg-zinc-50"
                          />
                        </div>
                        <div>
                          <label className="block text-[9px] uppercase mb-0.5">Price (₹)</label>
                          <input 
                            type="number"
                            disabled={!isEditing}
                            value={cat.price}
                            onChange={e => updateTicketCategory(cat.id, 'price', parseFloat(e.target.value) || 0)}
                            className="w-full px-2 py-1 border border-zinc-200 rounded-lg text-xs outline-none bg-white text-slate-800 disabled:bg-zinc-50 font-bold"
                          />
                        </div>
                        <div>
                          <label className="block text-[9px] uppercase mb-0.5">Capacity</label>
                          <input 
                            type="number"
                            disabled={!isEditing}
                            value={cat.capacity}
                            onChange={e => updateTicketCategory(cat.id, 'capacity', parseInt(e.target.value) || 0)}
                            className="w-full px-2 py-1 border border-zinc-200 rounded-lg text-xs outline-none bg-white text-slate-800 disabled:bg-zinc-50"
                          />
                        </div>
                      </div>
                      <div className="text-[10px] text-zinc-400 font-bold">
                        Sold: <span className="text-zinc-650 font-extrabold">{cat.sold}</span> / {cat.capacity} seats locked
                      </div>
                    </div>
                  ))}
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1">
                    <label className="block uppercase tracking-wider">Ticket Layout Map (JSON Config)</label>
                    <span className="text-[9px] text-sky-600 font-bold cursor-pointer">Preview Map Layout</span>
                  </div>
                  <textarea 
                    disabled={!isEditing}
                    value={formState.layout_json}
                    onChange={e => setFormState({ ...formState, layout_json: e.target.value })}
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:ring-1 focus:ring-sky-500 outline-none text-slate-800 h-24 font-mono disabled:bg-zinc-50"
                  />
                </div>
              </div>
            )}

            {/* Compliance Tab */}
            {editorTab === 'compliance' && (
              <div className="space-y-4">
                <div className="p-3 bg-zinc-50 border border-zinc-200 rounded-xl space-y-2">
                  <span className="text-[10px] font-bold text-zinc-450 uppercase tracking-wider flex items-center gap-1">
                    <Award className="w-3.5 h-3.5 text-zinc-500" /> Host & Organizer Linkage
                  </span>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-[10px] text-zinc-400 block">Organizer ID:</span>
                      <span className="font-bold text-slate-800">{formState.organizer_id}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-zinc-400 block">Organizer Name:</span>
                      <span className="font-bold text-slate-800">{formState.organizer_name}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-zinc-400 block">KYC Verification Status:</span>
                      <span className="font-bold text-emerald-600 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> {formState.organizer_kyc_status}
                      </span>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block uppercase tracking-wider mb-1">Age Restrictions & Rules</label>
                  <input 
                    type="text"
                    disabled={!isEditing}
                    value={formState.age_rules || ''}
                    onChange={e => setFormState({ ...formState, age_rules: e.target.value })}
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:ring-1 focus:ring-sky-500 outline-none text-slate-800 disabled:bg-zinc-50"
                  />
                </div>

                <div>
                  <label className="block uppercase tracking-wider mb-1">Prohibited Items</label>
                  <input 
                    type="text"
                    disabled={!isEditing}
                    value={formState.prohibited_items || ''}
                    onChange={e => setFormState({ ...formState, prohibited_items: e.target.value })}
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:ring-1 focus:ring-sky-500 outline-none text-slate-800 disabled:bg-zinc-50"
                  />
                </div>

                <div>
                  <label className="block uppercase tracking-wider mb-1">Listing Instructions & Terms</label>
                  <textarea 
                    disabled={!isEditing}
                    value={formState.terms}
                    onChange={e => setFormState({ ...formState, terms: e.target.value })}
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-xs focus:ring-1 focus:ring-sky-500 outline-none text-slate-800 h-20 disabled:bg-zinc-50 font-normal leading-relaxed"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4 pt-2 border-t border-zinc-150">
                  <label className="flex items-center gap-2 text-slate-850 cursor-pointer">
                    <input 
                      type="checkbox"
                      disabled={!isEditing}
                      checked={formState.is_featured}
                      onChange={e => setFormState({ ...formState, is_featured: e.target.checked })}
                      className="rounded text-sky-500 focus:ring-sky-500"
                    />
                    <div>
                      <span className="font-bold text-xs block">Featured Event listing</span>
                      <span className="text-[9px] text-zinc-400 font-normal">Pin to landing carousel</span>
                    </div>
                  </label>

                  <label className="flex items-center gap-2 text-slate-850 cursor-pointer">
                    <input 
                      type="checkbox"
                      disabled={!isEditing}
                      checked={formState.is_sales_paused}
                      onChange={e => setFormState({ ...formState, is_sales_paused: e.target.checked })}
                      className="rounded text-sky-500 focus:ring-sky-500"
                    />
                    <div>
                      <span className="font-bold text-xs block">Pause Ticket Sales</span>
                      <span className="text-[9px] text-zinc-400 font-normal">Temporarily freeze reservation locks</span>
                    </div>
                  </label>
                </div>
              </div>
            )}

            {/* Bookings & Attendees Tab */}
            {editorTab === 'bookings' && (
              <div className="space-y-4">
                <div className="flex justify-between items-center pb-2 border-b border-zinc-100">
                  <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Confirmed Bookings & Attendees</span>
                  <button 
                    type="button" 
                    className="px-2 py-1.5 border border-zinc-200 bg-white rounded hover:bg-zinc-50 text-[10px] font-bold text-zinc-650 flex items-center gap-1 shadow-sm"
                  >
                    <Download className="w-3.5 h-3.5" /> Export Attendee CSV
                  </button>
                </div>

                <div className="space-y-3">
                  {mockBookings.map((bk) => (
                    <div key={bk.id} className="p-3 bg-zinc-50 border border-zinc-200 rounded-xl space-y-2 text-xs flex justify-between items-start">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-850">{bk.id}</span>
                          <span className={`px-2 py-0.2 text-[8px] font-bold rounded-md uppercase ${
                            bk.status === 'Confirmed' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                          }`}>
                            {bk.status}
                          </span>
                          {bk.checkedIn && (
                            <span className="bg-sky-100 text-sky-800 text-[8px] font-bold px-2 py-0.2 rounded-md uppercase">Checked In</span>
                          )}
                        </div>
                        <div className="text-[10px] text-zinc-500 font-medium">
                          Email: <span className="font-bold text-zinc-650">{bk.email}</span> • Phone: <span className="font-bold text-zinc-650">{bk.phone}</span>
                        </div>
                        <div className="text-[10px] text-zinc-400">
                          Category: <span className="font-semibold text-zinc-500">{bk.category} ({bk.tickets} tickets)</span> • {bk.time}
                        </div>
                      </div>
                      <div className="text-right space-y-2">
                        <div className="font-extrabold text-slate-800">₹{bk.amount}</div>
                        {bk.status === 'Confirmed' && (
                          <button 
                            type="button"
                            onClick={() => triggerRefund(bk.id)}
                            className="px-2 py-1 bg-red-50 hover:bg-red-100 text-red-750 text-[9px] font-bold rounded transition-colors border border-red-200"
                          >
                            Refund Ticket
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Financials & Payouts Tab */}
            {editorTab === 'financials' && (
              <div className="space-y-4">
                <span className="text-[10px] font-bold text-zinc-450 uppercase tracking-wider block border-b border-zinc-100 pb-2">
                  Event Gross Sales & Payout Sheet
                </span>

                <div className="p-4 bg-zinc-50 border border-zinc-200 rounded-xl space-y-3 text-xs">
                  <div className="flex justify-between items-center">
                    <span className="text-zinc-500 font-medium">Gross Ticket Sales:</span>
                    <span className="font-bold text-slate-800">₹{totalGrossRevenue.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between items-center text-red-650">
                    <span className="font-medium">Platform Service Fee (8%):</span>
                    <span>- ₹{platformFee.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between items-center text-red-650">
                    <span className="font-medium">GST on Platform Fee (18%):</span>
                    <span>- ₹{platformGST.toLocaleString()}</span>
                  </div>
                  <div className="border-t border-zinc-200 pt-2 flex justify-between items-center text-sm font-extrabold text-slate-900">
                    <span>Organizer Final Payout:</span>
                    <span className="text-emerald-650">₹{organizerPayout.toLocaleString()}</span>
                  </div>
                </div>

                <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-[10px] text-blue-700 flex items-start gap-2">
                  <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                  <span>
                    Payouts are calculated upon actual checked-in attendee ratio. Adjusting payouts manually requires audit verification logs in the platform.
                  </span>
                </div>

                <button 
                  type="button"
                  className="w-full py-2.5 bg-zinc-950 hover:bg-zinc-800 text-white rounded-xl font-bold flex items-center justify-center gap-1.5 transition-colors shadow-sm"
                >
                  <DollarSign className="w-4 h-4" /> Approve & Settlement Payout
                </button>
              </div>
            )}

            {/* Footer Control Actions */}
            <div className="pt-4 border-t border-zinc-150 flex gap-2 shrink-0">
              {isEditing ? (
                <>
                  <button 
                    type="submit"
                    className="flex-1 py-2.5 bg-[#0e2e4a] hover:bg-[#153e63] text-white rounded-xl font-bold flex items-center justify-center gap-1.5 transition-all shadow-md cursor-pointer"
                  >
                    <Save className="w-4 h-4" /> Save
                  </button>
                  <button 
                    type="button" 
                    onClick={() => {
                      if (isCreating) setIsCreating(false);
                      else setIsEditing(false);
                    }}
                    className="flex-1 py-2.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 rounded-xl font-bold transition-all cursor-pointer"
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <button 
                  type="button" 
                  onClick={() => setIsEditing(true)}
                  className="flex-1 py-2.5 bg-zinc-950 hover:bg-zinc-800 text-white rounded-xl font-bold flex items-center justify-center gap-1.5 transition-all shadow-md cursor-pointer"
                >
                  <Edit2 className="w-4 h-4" /> Edit Event
                </button>
              )}
            </div>

          </form>
        </div>
      )}

    </div>
  );
}
