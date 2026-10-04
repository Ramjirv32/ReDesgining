'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { 
  Search, Plus, Trash2, Edit2, Save, X, Calendar, MapPin, Tag, 
  ImageIcon, Users, Award, CheckCircle2,
  XCircle, AlertCircle, Info, Download, Trash, Upload, Loader2
} from 'lucide-react';
import { newAdminApi, uploadAdminMedia } from '@/lib/api/admin';

// Helper to calculate end date from event date, start time, and duration
function computeAutoEndDate(dateStr: string, timeStr: string, durationStr: string): string {
  if (!dateStr) return '';
  const cleanDate = dateStr.split('T')[0];
  const dateParts = cleanDate.split('-');
  if (dateParts.length < 3) return '';
  const year = parseInt(dateParts[0], 10);
  const month = parseInt(dateParts[1], 10) - 1;
  const day = parseInt(dateParts[2], 10);

  let hour = 18;
  let minute = 0;
  if (timeStr) {
    const str = timeStr.trim();
    const isPM = /pm/i.test(str);
    const isAM = /am/i.test(str);
    const cleanTime = str.replace(/am|pm/gi, '').trim();
    const timeParts = cleanTime.split(':');
    if (timeParts.length >= 1) {
      let h = parseInt(timeParts[0], 10) || 0;
      const m = timeParts.length >= 2 ? parseInt(timeParts[1], 10) || 0 : 0;
      if (isPM && h < 12) h += 12;
      if (isAM && h === 12) h = 0;
      hour = h;
      minute = m;
    }
  }

  const startDate = new Date(year, month, day, hour, minute, 0);
  if (isNaN(startDate.getTime())) return '';

  let durationMinutes = 240; // Default 4 hours
  if (durationStr) {
    const trimmed = durationStr.toLowerCase().trim();
    const daysMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*(?:day|days|d)/);
    const hoursMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*(?:hour|hours|hr|hrs|h)/);
    const minsMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*(?:min|mins|minute|minutes|m)/);
    
    if (daysMatch) {
      durationMinutes = parseFloat(daysMatch[1]) * 24 * 60;
    } else if (hoursMatch) {
      durationMinutes = parseFloat(hoursMatch[1]) * 60;
      if (minsMatch) {
        durationMinutes += parseFloat(minsMatch[1]);
      }
    } else if (minsMatch) {
      durationMinutes = parseFloat(minsMatch[1]);
    } else {
      const num = parseFloat(trimmed);
      if (!isNaN(num) && num > 0) {
        durationMinutes = num <= 24 ? num * 60 : num;
      }
    }
  }

  const endDate = new Date(startDate.getTime() + durationMinutes * 60 * 1000);
  const endYear = endDate.getFullYear();
  const endMonth = String(endDate.getMonth() + 1).padStart(2, '0');
  const endDay = String(endDate.getDate()).padStart(2, '0');
  const endHour = String(endDate.getHours()).padStart(2, '0');
  const endMinute = String(endDate.getMinutes()).padStart(2, '0');

  return `${endYear}-${endMonth}-${endDay}T${endHour}:${endMinute}`;
}

// Helper for 12-hour AM/PM Time Input (e.g. Start Time)
function AmPmTimeInput({
  value,
  onChange,
  disabled,
  label,
}: {
  value: string;
  onChange: (val: string) => void;
  disabled?: boolean;
  label?: string;
}) {
  const parse = (str: string) => {
    if (!str) return { hour: '12', minute: '00', ampm: 'PM' as const };
    if (/am|pm/i.test(str)) {
      const isPM = /pm/i.test(str);
      const clean = str.replace(/am|pm/gi, '').trim();
      const parts = clean.split(':');
      let h = parseInt(parts[0], 10) || 12;
      const m = parts[1] ? parts[1].slice(0, 2).padStart(2, '0') : '00';
      return { hour: String(h).padStart(2, '0'), minute: m, ampm: isPM ? ('PM' as const) : ('AM' as const) };
    }
    const parts = str.trim().split(':');
    let h = parseInt(parts[0], 10) || 0;
    const m = parts[1] ? parts[1].slice(0, 2).padStart(2, '0') : '00';
    const ampm = h >= 12 ? ('PM' as const) : ('AM' as const);
    h = h % 12;
    if (h === 0) h = 12;
    return { hour: String(h).padStart(2, '0'), minute: m, ampm };
  };

  const current = parse(value);

  const update = (h: string, m: string, a: 'AM' | 'PM') => {
    let hourNum = parseInt(h, 10) || 12;
    if (a === 'PM' && hourNum < 12) hourNum += 12;
    if (a === 'AM' && hourNum === 12) hourNum = 0;
    const time24 = `${String(hourNum).padStart(2, '0')}:${m}`;
    onChange(time24);
  };

  return (
    <div>
      {label && <label className="mb-2 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">{label}</label>}
      <div className="h-11 flex items-center justify-between gap-1 bg-white border border-[#d4dbe0] rounded-sm px-2 focus-within:border-[#2b5263] transition">
        <select
          disabled={disabled}
          value={current.hour}
          onChange={e => update(e.target.value, current.minute, current.ampm)}
          className="h-8 flex-1 min-w-0 rounded border border-[#e1e7eb] px-1 text-center text-xs font-bold text-[#2a3e4b] outline-none focus:border-[#2b5263] bg-white disabled:bg-[#f7fafc]"
        >
          {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')).map(h => (
            <option key={h} value={h}>{h}</option>
          ))}
        </select>
        <span className="font-bold text-[#6e8591] text-xs px-0.5">:</span>
        <select
          disabled={disabled}
          value={current.minute}
          onChange={e => update(current.hour, e.target.value, current.ampm)}
          className="h-8 flex-1 min-w-0 rounded border border-[#e1e7eb] px-1 text-center text-xs font-bold text-[#2a3e4b] outline-none focus:border-[#2b5263] bg-white disabled:bg-[#f7fafc]"
        >
          {['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'].map(m => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
        <div className="inline-flex shrink-0 rounded bg-[#eef3f6] p-0.5 ml-1 border border-[#d5dee5]">
          <button
            type="button"
            disabled={disabled}
            onClick={() => update(current.hour, current.minute, 'AM')}
            className={`px-2 py-1 text-[10px] font-extrabold rounded transition-all cursor-pointer ${current.ampm === 'AM' ? 'bg-[#264755] text-white shadow-sm' : 'text-[#506774] hover:text-[#213844]'}`}
          >
            AM
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => update(current.hour, current.minute, 'PM')}
            className={`px-2 py-1 text-[10px] font-extrabold rounded transition-all cursor-pointer ${current.ampm === 'PM' ? 'bg-[#264755] text-white shadow-sm' : 'text-[#506774] hover:text-[#213844]'}`}
          >
            PM
          </button>
        </div>
      </div>
      <div className="mt-1 text-[11px] font-semibold text-[#1d6fa5] flex items-center gap-1">
        <span>⏰</span> {current.hour}:{current.minute} {current.ampm}
      </div>
    </div>
  );
}

// Helper for 12-hour AM/PM DateTime Picker (e.g. for Event End Date, Ticket Open Date, Ticket Close Date)
function AmPmDateTimePicker({
  value,
  onChange,
  disabled,
  label,
  isAutoCalculated,
}: {
  value: string;
  onChange: (val: string) => void;
  disabled?: boolean;
  label?: string;
  isAutoCalculated?: boolean;
}) {
  const parse = (valStr: string) => {
    if (!valStr) return { date: '', hour: '12', minute: '00', ampm: 'PM' as const };
    let d: Date;
    if (valStr.includes('T')) {
      d = new Date(valStr);
    } else if (valStr.includes(' ')) {
      d = new Date(valStr.replace(' ', 'T'));
    } else {
      return { date: valStr, hour: '12', minute: '00', ampm: 'PM' as const };
    }
    if (isNaN(d.getTime())) return { date: '', hour: '12', minute: '00', ampm: 'PM' as const };

    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    let h = d.getHours();
    const m = String(d.getMinutes()).padStart(2, '0');
    const ampm: 'AM' | 'PM' = h >= 12 ? 'PM' : 'AM';
    h = h % 12;
    if (h === 0) h = 12;
    return { date: dateStr, hour: String(h).padStart(2, '0'), minute: m, ampm };
  };

  const current = parse(value);

  const update = (date: string, h: string, m: string, a: 'AM' | 'PM') => {
    if (isAutoCalculated) return;
    if (!date) {
      onChange('');
      return;
    }
    let hourNum = parseInt(h, 10) || 12;
    if (a === 'PM' && hourNum < 12) hourNum += 12;
    if (a === 'AM' && hourNum === 12) hourNum = 0;
    const isoStr = `${date}T${String(hourNum).padStart(2, '0')}:${m}`;
    onChange(isoStr);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        {label && <label className="block text-[10px] font-bold uppercase tracking-wide text-[#6e8591]">{label}</label>}
        {isAutoCalculated && (
          <span className="text-[9px] bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded font-bold uppercase tracking-wider">
            Auto-calculated
          </span>
        )}
      </div>
      
      {/* Date Field */}
      <input
        type="date"
        disabled={disabled || isAutoCalculated}
        value={current.date}
        onChange={e => update(e.target.value, current.hour, current.minute, current.ampm)}
        className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs font-semibold text-[#2a3e4b] outline-none focus:border-[#2b5263] disabled:bg-[#f7fafc] bg-white"
      />

      {/* Time & AM/PM Selector */}
      <div className={`h-9 flex items-center justify-between gap-1 bg-white border border-[#d4dbe0] rounded-sm px-1.5 ${isAutoCalculated ? 'bg-[#f7fafc]' : ''}`}>
        <select
          disabled={disabled || isAutoCalculated}
          value={current.hour}
          onChange={e => update(current.date, e.target.value, current.minute, current.ampm)}
          className="h-7 flex-1 min-w-0 rounded border border-[#e1e7eb] px-1 text-center text-xs font-bold text-[#2a3e4b] outline-none focus:border-[#2b5263] bg-white disabled:bg-[#f7fafc]"
        >
          {Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')).map(h => (
            <option key={h} value={h}>{h}</option>
          ))}
        </select>
        <span className="font-bold text-[#6e8591] text-xs px-0.5">:</span>
        <select
          disabled={disabled || isAutoCalculated}
          value={current.minute}
          onChange={e => update(current.date, current.hour, e.target.value, current.ampm)}
          className="h-7 flex-1 min-w-0 rounded border border-[#e1e7eb] px-1 text-center text-xs font-bold text-[#2a3e4b] outline-none focus:border-[#2b5263] bg-white disabled:bg-[#f7fafc]"
        >
          {['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'].map(m => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>

        <div className="inline-flex shrink-0 rounded bg-[#eef3f6] p-0.5 ml-1 border border-[#d5dee5]">
          <button
            type="button"
            disabled={disabled || isAutoCalculated}
            onClick={() => update(current.date, current.hour, current.minute, 'AM')}
            className={`px-1.5 py-0.5 text-[10px] font-extrabold rounded transition-all ${!isAutoCalculated && !disabled ? 'cursor-pointer' : ''} ${current.ampm === 'AM' ? 'bg-[#264755] text-white shadow-sm' : 'text-[#506774] hover:text-[#213844]'}`}
          >
            AM
          </button>
          <button
            type="button"
            disabled={disabled || isAutoCalculated}
            onClick={() => update(current.date, current.hour, current.minute, 'PM')}
            className={`px-1.5 py-0.5 text-[10px] font-extrabold rounded transition-all ${!isAutoCalculated && !disabled ? 'cursor-pointer' : ''} ${current.ampm === 'PM' ? 'bg-[#264755] text-white shadow-sm' : 'text-[#506774] hover:text-[#213844]'}`}
          >
            PM
          </button>
        </div>
      </div>

      {current.date ? (
        <div className="text-[11px] font-semibold text-[#1d6fa5] flex items-center gap-1">
          <span>📅</span> {current.date} at {current.hour}:{current.minute} {current.ampm}
        </div>
      ) : isAutoCalculated && (
        <div className="text-[10px] text-slate-400 italic">
          Auto-computed from Event Date & Duration
        </div>
      )}
    </div>
  );
}

function getLifecycleStatus(event: any): string {
  const approval = String(event.status || '').toLowerCase();
  if (approval !== 'approved') return approval || 'pending';
  const endValue = event.event_end_date || event.eventEndDate || event.date;
  if (!endValue) return 'approved';
  const end = new Date(endValue);
  if (Number.isNaN(end.getTime())) return 'approved';
  if (!event.event_end_date && !event.eventEndDate) {
    end.setHours(23, 59, 59, 999);
  }
  return end.getTime() < Date.now() ? 'completed' : 'approved';
}

export default function EventsPanel() {
  const router = useRouter();
  const [events, setEvents] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState<string | null>(null);
  const [error, setError] = useState('');

  const [activeEvent, setActiveEvent] = useState<any>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [editorTab, setEditorTab] = useState<'general' | 'media' | 'tickets' | 'compliance' | 'artists-faqs' | 'qr'>('general');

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
    youtube_video_url: '',
    gallery_urls: [],
    price_starts_from: 0,
    status: 'pending',
    total_tickets_available: 100,
    is_sales_paused: false,
    is_canceled: false,
    is_featured: false,
    is_layout_based: false,
    layout_json: '{"rows": 10, "cols": 15, "sections": []}',
    age_rules: '18+ only. Valid ID proof required.',
    terms: 'Tickets are non-refundable.',
    event_instructions: '',
    prohibited_items: 'Weapons, Alcohol',
    
    // Guide sub-object
    guide: {
      languages: [],
      min_age: 0,
      ticket_required_above_age: 0,
      venue_type: 'Indoor',
      audience_type: 'Seated',
      is_kid_friendly: false,
      is_pet_friendly: false,
      gates_open_before: false,
      gates_open_before_value: 1,
      gates_open_before_unit: 'Hours'
    },

    // Payment sub-object
    payment: {
      organizer_name: 'Coimbatore Entertainment Hub',
      gstin: '',
      account_number: '',
      ifsc: '',
      account_type: 'Current'
    },

    // Lists
    points_of_contact: [],
    sales_notifications: [],
    artists: [],
    faqs: [],

    // Dates
    ticket_open_date: '',
    ticket_close_date: '',
    event_end_date: '',
    timezone: 'Asia/Kolkata',

    // Organizer details
    organizer_id: 'org_12345',
    organizer_name: 'Coimbatore Entertainment Hub',
    organizer_kyc_status: 'Approved',
  });

  // Ticket categories within the form state
  const [ticketCategories, setTicketCategories] = useState<any[]>([
    { id: 1, name: 'VIP Pass', price: 4950, capacity: 50, sold: 12, image_url: '', has_image: false },
    { id: 2, name: 'General Admission', price: 890, capacity: 250, sold: 180, image_url: '', has_image: false },
    { id: 3, name: 'Early Bird Ticket', price: 650, capacity: 100, sold: 100, image_url: '', has_image: false }
  ]);

  useEffect(() => {
    const isLayout = sessionStorage.getItem('is-layout-based') === 'true';
    if (isLayout) {
      try {
        const draftFormStr = sessionStorage.getItem('admin-event-draft-formState');
        const draftIsCreating = sessionStorage.getItem('admin-event-draft-is-creating') === 'true';
        const draftActiveStr = sessionStorage.getItem('admin-event-draft-active');
        const layoutJsonStr = sessionStorage.getItem('ticket-layout-json') || '';
        const layoutCatsStr = sessionStorage.getItem('ticket-layout-categories');

        if (draftFormStr) {
          const parsedForm = JSON.parse(draftFormStr);
          parsedForm.is_layout_based = true;
          parsedForm.layout_json = layoutJsonStr;
          setFormState(parsedForm);
        } else {
          setFormState((prev: any) => ({
            ...prev,
            is_layout_based: true,
            layout_json: layoutJsonStr
          }));
        }

        if (layoutCatsStr) {
          const parsedCats = JSON.parse(layoutCatsStr);
          const mappedCats = parsedCats.map((cat: any, idx: number) => ({
            id: idx + 1,
            name: cat.name,
            price: parseFloat(cat.price) || 0,
            capacity: parseInt(cat.capacity) || 0,
            sold: 0,
            image_url: cat.image_url || '',
            has_image: !!cat.image_url,
          }));
          setTicketCategories(mappedCats);
        }

        setIsCreating(draftIsCreating);
        if (draftActiveStr) {
          setActiveEvent(JSON.parse(draftActiveStr));
        }
        setIsEditing(true);
        setEditorTab('tickets');
      } catch (e) {
        console.error("Error restoring admin event layout draft:", e);
      } finally {
        sessionStorage.removeItem('is-layout-based');
        sessionStorage.removeItem('ticket-layout-json');
        sessionStorage.removeItem('ticket-layout-categories');
        sessionStorage.removeItem('admin-event-draft-formState');
        sessionStorage.removeItem('admin-event-draft-is-creating');
        sessionStorage.removeItem('admin-event-draft-active');
        sessionStorage.removeItem('ticket-editor-return-url');
      }
    }
  }, []);

  const handleNavigateToLayoutEditor = () => {
    sessionStorage.setItem('admin-event-draft-formState', JSON.stringify(formState));
    sessionStorage.setItem('admin-event-draft-is-creating', String(isCreating));
    if (activeEvent) {
      sessionStorage.setItem('admin-event-draft-active', JSON.stringify(activeEvent));
    } else {
      sessionStorage.removeItem('admin-event-draft-active');
    }
    
    if (formState.layout_json) {
      sessionStorage.setItem('ticket-layout-json', formState.layout_json);
    } else {
      sessionStorage.removeItem('ticket-layout-json');
    }
    
    sessionStorage.setItem('ticket-editor-return-url', window.location.pathname);
    router.push('/ticket-layout-editor');
  };

  const [filterCategory, setFilterCategory] = useState('All');
  const [filterStatus, setFilterStatus] = useState('All');
  const [filterCity, setFilterCity] = useState('All');
  const [filterVenue, setFilterVenue] = useState('');
  const [filterOrganizer, setFilterOrganizer] = useState('');
  const [filterPocName, setFilterPocName] = useState('');
  const [filterPocEmail, setFilterPocEmail] = useState('');
  const [filterPocPhone, setFilterPocPhone] = useState('');
  const [filterFeatured, setFilterFeatured] = useState('All'); // All | Featured | Standard
  const [filterSalesPaused, setFilterSalesPaused] = useState('All'); // All | Active | Paused
  const [rawEvents, setRawEvents] = useState<any[]>([]);

  const fetchEvents = useCallback(async (pageNum = page) => {
    setLoading(true);
    setError('');
    try {
      const res = await newAdminApi.listEvents(pageNum, limit, search);
      setRawEvents(res.data || []);
      setTotal(res.total || 0);
    } catch (err: any) {
      console.error('Failed to fetch events:', err);
      setError('Failed to load events. Please check your connection.');
      setRawEvents([]);
    } finally {
      setLoading(false);
    }
  }, [page, limit, search]);

  useEffect(() => {
    void fetchEvents(page);
  }, [page, limit, search]);

  // Auto-calculate event end date based on event date, start time, and duration
  useEffect(() => {
    if (formState.date) {
      const autoEnd = computeAutoEndDate(formState.date, formState.time, formState.duration);
      if (autoEnd && autoEnd !== formState.event_end_date) {
        setFormState((prev: any) => ({ ...prev, event_end_date: autoEnd }));
      }
    }
  }, [formState.date, formState.time, formState.duration]);

  // Frontend filtering logic across any metadata field
  const filteredEvents = useMemo(() => {
    let list = [...rawEvents];
    if (search.trim()) {
      const query = search.toLowerCase();
      list = list.filter(evt => 
        evt.name?.toLowerCase().includes(query) ||
        evt.city?.toLowerCase().includes(query) ||
        evt.venue_name?.toLowerCase().includes(query) ||
        evt.venue_address?.toLowerCase().includes(query) ||
        evt.category?.toLowerCase().includes(query) ||
        evt.sub_category?.toLowerCase().includes(query) ||
        evt.organizer_name?.toLowerCase().includes(query) ||
        evt.poc_name?.toLowerCase().includes(query) ||
        evt.poc_email?.toLowerCase().includes(query) ||
        evt.poc_phone?.toLowerCase().includes(query)
      );
    }
    if (filterCategory !== 'All') {
      list = list.filter(evt => evt.category?.toLowerCase() === filterCategory.toLowerCase());
    }
    if (filterStatus !== 'All') {
      list = list.filter(evt => getLifecycleStatus(evt) === filterStatus.toLowerCase());
    }
    if (filterCity !== 'All') {
      list = list.filter(evt => evt.city?.toLowerCase() === filterCity.toLowerCase());
    }
    if (filterVenue.trim()) {
      const q = filterVenue.toLowerCase();
      list = list.filter(evt => 
        evt.venue_name?.toLowerCase().includes(q) || 
        evt.venue_address?.toLowerCase().includes(q)
      );
    }
    if (filterOrganizer.trim()) {
      const q = filterOrganizer.toLowerCase();
      list = list.filter(evt => 
        evt.organizer_name?.toLowerCase().includes(q) || 
        evt.organizer_id?.toLowerCase().includes(q)
      );
    }
    if (filterPocName.trim()) {
      list = list.filter(evt => evt.poc_name?.toLowerCase().includes(filterPocName.toLowerCase()));
    }
    if (filterPocEmail.trim()) {
      list = list.filter(evt => evt.poc_email?.toLowerCase().includes(filterPocEmail.toLowerCase()));
    }
    if (filterPocPhone.trim()) {
      list = list.filter(evt => evt.poc_phone?.toLowerCase().includes(filterPocPhone.toLowerCase()));
    }
    if (filterFeatured !== 'All') {
      list = list.filter(evt => !!evt.is_featured === (filterFeatured === 'Featured'));
    }
    if (filterSalesPaused !== 'All') {
      list = list.filter(evt => !!evt.is_sales_paused === (filterSalesPaused === 'Paused'));
    }
    return list;
  }, [rawEvents, search, filterCategory, filterStatus, filterCity, filterVenue, filterOrganizer, filterPocName, filterPocEmail, filterPocPhone, filterFeatured, filterSalesPaused]);

  // Server-side pagination — totals come from backend
  const paginatedEvents = rawEvents; // backend already sliced
  const totalPages = Math.ceil(total / limit) || 1;

  // Reset page when search changes
  useEffect(() => {
    setPage(1);
  }, [search]);

  // Page Numbers List Helper
  const getPageNumbers = () => {
    const pages: (number | string)[] = [];
    if (totalPages <= 10) {
      for (let i = 1; i <= totalPages; i++) {
        pages.push(i);
      }
    } else {
      if (page <= 6) {
        for (let i = 1; i <= 8; i++) {
          pages.push(i);
        }
        pages.push('...');
        pages.push(totalPages - 1);
        pages.push(totalPages);
      } else if (page >= totalPages - 5) {
        pages.push(1);
        pages.push(2);
        pages.push('...');
        for (let i = totalPages - 7; i <= totalPages; i++) {
          pages.push(i);
        }
      } else {
        pages.push(1);
        pages.push(2);
        pages.push('...');
        for (let i = page - 2; i <= page + 2; i++) {
          pages.push(i);
        }
        pages.push('...');
        pages.push(totalPages - 1);
        pages.push(totalPages);
      }
    }
    return pages;
  };

  const formatToDateInput = (dateStr: any) => {
    if (!dateStr) return '';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return '';
      const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
      return formatter.format(d);
    } catch {
      return '';
    }
  };

  const formatToDateTimeInput = (dateStr: any) => {
    if (!dateStr) return '';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return '';
      const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      });
      const parts = formatter.formatToParts(d);
      const getPart = (type: string) => parts.find(p => p.type === type)?.value || '00';
      const year = getPart('year');
      const month = getPart('month');
      const day = getPart('day');
      let hour = getPart('hour');
      if (hour === '24') hour = '00';
      const minute = getPart('minute');
      return `${year}-${month}-${day}T${hour}:${minute}`;
    } catch {
      return '';
    }
  };

  const handleSelectEvent = async (id: string, editMode: boolean = false, tab: 'general' | 'tickets' | 'media' | 'compliance' | 'artists-faqs' = 'general') => {
    try {
      const data = await newAdminApi.getEvent(id);
      if (!data) throw new Error('Event not found');

      setActiveEvent(data);
      
      const formattedDate = formatToDateInput(data.date);
      const formattedOpenDate = formatToDateTimeInput(data.ticket_open_date);
      const formattedCloseDate = formatToDateTimeInput(data.ticket_close_date);
      const formattedEndDate = formatToDateTimeInput(data.event_end_date);

      let prohibitedStr = '';
      if (Array.isArray(data.prohibited_items)) {
        prohibitedStr = data.prohibited_items.join(', ');
      } else if (typeof data.prohibited_items === 'string') {
        prohibitedStr = data.prohibited_items;
      }

      setFormState({
        ...formState,
        ...data,
        date: formattedDate,
        ticket_open_date: formattedOpenDate,
        ticket_close_date: formattedCloseDate,
        event_end_date: formattedEndDate,
        prohibited_items: prohibitedStr,
        guide: {
          ...formState.guide,
          ...(data.guide || {})
        },
        payment: {
          ...formState.payment,
          ...(data.payment || {})
        },
        points_of_contact: data.points_of_contact || [],
        sales_notifications: data.sales_notifications || [],
        artists: data.artists || [],
        faqs: data.faqs || [],
      });

      if (data.is_layout_based) {
        setTicketCategories([]);
      } else if (data.ticket_categories) {
        setTicketCategories(data.ticket_categories);
      } else {
        setTicketCategories([]);
      }
      setIsEditing(editMode);
      setIsCreating(false);
      setEditorTab(tab);
    } catch (err: any) {
      alert(err.message || 'Failed to fetch event details');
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
      youtube_video_url: '',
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
      event_instructions: '',
      prohibited_items: 'Weapons, Alcohol',
      gallery_urls: [],
      guide: {
        languages: [],
        min_age: 0,
        ticket_required_above_age: 0,
        venue_type: 'Indoor',
        audience_type: 'Seated',
        is_kid_friendly: false,
        is_pet_friendly: false,
        gates_open_before: false,
        gates_open_before_value: 1,
        gates_open_before_unit: 'Hours'
      },
      payment: {
        organizer_name: 'Coimbatore Entertainment Hub',
        gstin: '',
        account_number: '',
        ifsc: '',
        account_type: 'Current'
      },
      points_of_contact: [],
      sales_notifications: [],
      artists: [],
      faqs: [],
      ticket_open_date: '',
      ticket_close_date: '',
      event_end_date: '',
      timezone: 'Asia/Kolkata',
      is_featured: false,
    });
    setTicketCategories([]);
  };

  const normalizeDateToISO = (val?: string): string | null => {
    if (!val) return null;
    try {
      if (val.includes('+') || val.endsWith('Z')) {
        const d = new Date(val);
        return isNaN(d.getTime()) ? null : d.toISOString();
      }
      if (val.includes('T')) {
        const d = new Date(`${val}:00+05:30`);
        return isNaN(d.getTime()) ? null : d.toISOString();
      }
      const d = new Date(`${val}T00:00:00+05:30`);
      return isNaN(d.getTime()) ? null : d.toISOString();
    } catch {
      return null;
    }
  };

  const prepareEventPayload = (state: any, categories: any[]) => {
    let prohibitedArr: string[] = [];
    if (typeof state.prohibited_items === 'string') {
      prohibitedArr = state.prohibited_items.split(',').map((s: string) => s.trim()).filter(Boolean);
    } else if (Array.isArray(state.prohibited_items)) {
      prohibitedArr = state.prohibited_items;
    }

    return {
      ...state,
      ticket_categories: state.is_layout_based ? [] : categories,
      price_starts_from: parseFloat(state.price_starts_from) || 0,
      total_tickets_available: parseInt(state.total_tickets_available) || 0,
      prohibited_items: prohibitedArr,
      date: state.date ? (normalizeDateToISO(state.date) || new Date().toISOString()) : new Date().toISOString(),
      ticket_open_date: normalizeDateToISO(state.ticket_open_date),
      ticket_close_date: normalizeDateToISO(state.ticket_close_date),
      event_end_date: normalizeDateToISO(state.event_end_date || computeAutoEndDate(state.date, state.time, state.duration)),
    };
  };

  const handleSave = async (e?: React.FormEvent | React.MouseEvent) => {
    if (e) e.preventDefault();
    setSaving(true);
    try {
      const payload = prepareEventPayload(formState, ticketCategories);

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
    } finally {
      setSaving(false);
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
    setUpdatingStatus(status);
    try {
      await newAdminApi.updateEventStatus(activeEvent.id, status);
      setFormState((prev: any) => ({ ...prev, status }));
      setActiveEvent((prev: any) => prev ? { ...prev, status } : prev);
      alert(`Event status set to: ${status}`);
      await handleSelectEvent(activeEvent.id);
      await fetchEvents();
    } catch (err: any) {
      alert(err.message || 'Failed to update event status');
    } finally {
      setUpdatingStatus(null);
    }
  };

  // Add/remove ticket categories
  const addTicketCategory = () => {
    const nextId = ticketCategories.length + 1;
    setTicketCategories([...ticketCategories, { id: nextId, name: 'New Ticket Tier', price: 499, capacity: 100, sold: 0, image_url: '', has_image: false }]);
  };

  const removeTicketCategory = (idx: number) => {
    setTicketCategories(ticketCategories.filter((_, i) => i !== idx));
  };

  const updateTicketCategory = (idx: number, key: string, val: any) => {
    setTicketCategories(ticketCategories.map((cat, i) => i === idx ? { ...cat, [key]: val } : cat));
  };

  const [uploading, setUploading] = useState<Record<string, boolean>>({});

  const handleMediaUpload = async (key: string, file: File) => {
    setUploading(prev => ({ ...prev, [key]: true }));
    try {
      const url = await uploadAdminMedia(file);
      if (key === 'portrait') {
        setFormState((prev: any) => ({ ...prev, portrait_image_url: url }));
      } else if (key === 'landscape') {
        setFormState((prev: any) => ({ ...prev, landscape_image_url: url }));
      } else if (key === 'qr_template') {
        setFormState((prev: any) => ({ ...prev, qr_template_url: url }));
      } else if (key.startsWith('ticket-')) {
        const ticketIdx = parseInt(key.split('-')[1], 10);
        setTicketCategories((prev: any[]) =>
          prev.map((cat, i) => (i === ticketIdx ? { ...cat, image_url: url } : cat))
        );
      } else if (key === 'gallery-add') {
        setFormState((prev: any) => ({
          ...prev,
          gallery_urls: [...(prev.gallery_urls || []), url]
        }));
      } else if (key.startsWith('gallery-replace-')) {
        const idx = parseInt(key.split('-')[2], 10);
        setFormState((prev: any) => {
          const updated = [...(prev.gallery_urls || [])];
          updated[idx] = url;
          return { ...prev, gallery_urls: updated };
        });
      }
    } catch (err: any) {
      alert('Upload failed: ' + (err.message || err));
    } finally {
      setUploading(prev => ({ ...prev, [key]: false }));
    }
  };

  const handleMultipleMediaUpload = async (files: File[]) => {
    setUploading(prev => ({ ...prev, 'gallery-add': true }));
    const uploadedUrls: string[] = [];
    for (const file of files) {
      try {
        const url = await uploadAdminMedia(file);
        uploadedUrls.push(url);
      } catch (err: any) {
        alert(`Upload failed for file "${file.name}": ` + (err.message || err));
      }
    }
    if (uploadedUrls.length > 0) {
      setFormState((prev: any) => ({
        ...prev,
        gallery_urls: [...(prev.gallery_urls || []), ...uploadedUrls]
      }));
    }
    setUploading(prev => ({ ...prev, 'gallery-add': false }));
  };

  const handleArtistImageUpload = async (artistIdx: number, file: File) => {
    const key = `artist-${artistIdx}`;
    setUploading(prev => ({ ...prev, [key]: true }));
    try {
      const url = await uploadAdminMedia(file);
      setFormState((prev: any) => {
        const updated = [...prev.artists];
        updated[artistIdx] = { ...updated[artistIdx], image_url: url };
        return { ...prev, artists: updated };
      });
    } catch (err: any) {
      alert('Artist image upload failed: ' + (err.message || err));
    } finally {
      setUploading(prev => ({ ...prev, [key]: false }));
    }
  };

  const deleteTicketCategoryImage = (idx: number) => {
    setTicketCategories(prev =>
      prev.map((cat, i) => (i === idx ? { ...cat, image_url: '' } : cat))
    );
  };

  const deleteGalleryImage = (idx: number) => {
    setFormState((prev: any) => {
      const updated = (prev.gallery_urls || []).filter((_: any, i: number) => i !== idx);
      return { ...prev, gallery_urls: updated };
    });
  };

  const resetAllFilters = () => {
    setSearch('');
    setFilterCategory('All');
    setFilterStatus('All');
    setFilterCity('All');
    setFilterVenue('');
    setFilterOrganizer('');
    setFilterPocName('');
    setFilterPocEmail('');
    setFilterPocPhone('');
    setFilterFeatured('All');
    setFilterSalesPaused('All');
    setPage(1);
  };

  const triggerImageUpdate = (id: string, eventObj: any) => {
    handleSelectEvent(id, true, 'media');
  };

  const exportEventData = () => {
    const csvContent = "data:text/csv;charset=utf-8," 
      + ["Event ID,Name,Category,Sub Category,Date,Time,City,Venue,Price From,Capacity,Status,Featured,Organizer"].join(",") + "\n"
      + (filteredEvents || []).map((evt: any) => {
        if (!evt) return '';
        return `"${evt.id || ''}","${evt.name || ''}","${evt.category || ''}","${evt.sub_category || ''}","${evt.date || ''}","${evt.time || ''}","${evt.city || ''}","${evt.venue_name || ''}",${evt.price_starts_from || 0},${evt.total_tickets_available || 0},"${evt.status || ''}",${!!evt.is_featured},"${evt.organizer_name || ''}"`;
      }).filter(Boolean).join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `events_directory_data.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="flex h-full gap-5 bg-[#eef3f6] p-6 font-sans text-[#2a3e4b]">
      
      {/* Event Directory Listing Panel (Left) */}
      <div className="flex flex-1 flex-col overflow-hidden rounded-sm border border-[#d5dee5] bg-white shadow-sm">
        {/* Header Block */}
        <div className="rounded-t-sm border-b border-[#b8c7d0] bg-[#264755] px-6 py-4 text-white shadow-sm">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h1 className="text-[22px] font-semibold tracking-tight">Events Directory</h1>
              <p className="text-[#b8c7d0] text-xs font-medium mt-1">Complete listing approvals, organizer compliance, and ticket sales auditing.</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={exportEventData}
                className="flex items-center gap-1.5 px-3 py-1.5 border border-[#d4dbe0]/30 hover:bg-[#203e4b] text-white rounded-sm text-xs font-semibold transition-all cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Export Event Data
              </button>
              <button 
                type="button"
                onClick={handleOpenCreate}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-[#0bb35f] hover:bg-[#0a9d54] text-white rounded-sm text-xs font-semibold transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Create Event
              </button>
            </div>
          </div>
        </div>

        {/* Top-aligned Filter Area */}
        <div className="space-y-4 border-b border-[#d5dee5] bg-[#eef3f6] p-5">
          <div className="rounded-sm border border-[#d9e1e6] bg-white p-4 shadow-sm">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3 lg:grid-cols-6">
              {/* Row 1 */}
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7f96a2]" />
                <input
                  type="text"
                  placeholder="Search keywords..."
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  className="h-12 w-full rounded-sm border border-[#d4dbe0] pl-10 pr-4 text-sm outline-none transition focus:border-[#2b5263] text-[#2a3e4b]"
                />
              </div>

              <select
                value={filterCategory}
                onChange={e => setFilterCategory(e.target.value)}
                className="h-12 rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263] text-[#2a3e4b] bg-white"
              >
                <option value="All">All Categories</option>
                <option value="Music">Music</option>
                <option value="Comedy">Comedy</option>
                <option value="Sports">Sports</option>
                <option value="Dining">Dining</option>
                <option value="Performance">Performance</option>
              </select>

              <select
                value={filterCity}
                onChange={e => setFilterCity(e.target.value)}
                className="h-12 rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263] text-[#2a3e4b] bg-white"
              >
                <option value="All">All Cities</option>
                <option value="Coimbatore">Coimbatore</option>
                <option value="Chennai">Chennai</option>
                <option value="Goa">Goa</option>
              </select>

              <select
                value={filterStatus}
                onChange={e => setFilterStatus(e.target.value)}
                className="h-12 rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263] text-[#2a3e4b] bg-white"
              >
                <option value="All">All Statuses</option>
                <option value="Approved">Approved</option>
                <option value="Completed">Completed</option>
                <option value="Pending">Pending</option>
                <option value="Rejected">Rejected</option>
              </select>

              <select
                value={filterFeatured}
                onChange={e => setFilterFeatured(e.target.value)}
                className="h-12 rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263] text-[#2a3e4b] bg-white"
              >
                <option value="All">Featured: All</option>
                <option value="Featured">Featured Only</option>
                <option value="Standard">Standard Only</option>
              </select>

              <select
                value={filterSalesPaused}
                onChange={e => setFilterSalesPaused(e.target.value)}
                className="h-12 rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263] text-[#2a3e4b] bg-white"
              >
                <option value="All">Sales: All</option>
                <option value="Active">Active Sales</option>
                <option value="Paused">Paused Sales</option>
              </select>

              {/* Row 2 */}
              <input
                type="text"
                placeholder="Venue / Address"
                value={filterVenue}
                onChange={e => setFilterVenue(e.target.value)}
                className="h-12 rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263] text-[#2a3e4b] bg-white"
              />

              <input
                type="text"
                placeholder="Organizer Name/ID"
                value={filterOrganizer}
                onChange={e => setFilterOrganizer(e.target.value)}
                className="h-12 rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263] text-[#2a3e4b] bg-white"
              />

              <input
                type="text"
                placeholder="POC Name"
                value={filterPocName}
                onChange={e => setFilterPocName(e.target.value)}
                className="h-12 rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263] text-[#2a3e4b] bg-white"
              />

              <input
                type="text"
                placeholder="POC Email"
                value={filterPocEmail}
                onChange={e => setFilterPocEmail(e.target.value)}
                className="h-12 rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263] text-[#2a3e4b] bg-white"
              />

              <input
                type="text"
                placeholder="POC Phone"
                value={filterPocPhone}
                onChange={e => setFilterPocPhone(e.target.value)}
                className="h-12 rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263] text-[#2a3e4b] bg-white"
              />

              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex h-12 items-center justify-center rounded-sm border border-[#d4dbe0] px-4 text-sm font-semibold text-[#506774] transition hover:bg-[#f6f9fb] cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable Card List */}
        <div className="flex-1 overflow-y-auto p-6 bg-[#fbfcfd]">
          {error && <div className="mb-4 rounded-sm border border-red-200 bg-red-50 p-3 text-xs font-bold text-red-700">{error}</div>}

          <div className="space-y-4">
            {loading ? (
              <div className="p-12 text-center text-xs text-[#7b8f9c] font-bold bg-white border border-[#d3dde4] rounded-sm shadow-sm">Loading events database...</div>
            ) : (paginatedEvents || []).length === 0 ? (
              <div className="p-12 text-center text-xs text-[#7b8f9c] font-bold bg-white border border-[#d3dde4] rounded-sm shadow-sm">No events match your current filter parameters.</div>
            ) : (
              (paginatedEvents || []).map((e: any, index: number) => e ? (
                <div 
                  key={`${e.id || 'event'}-${index}`}
                  onClick={() => e.id && handleSelectEvent(e.id)}
                  className={`flex flex-col md:flex-row bg-white border p-5 gap-4 transition-all duration-200 hover:shadow-sm cursor-pointer rounded-sm ${
                    activeEvent?.id === e.id 
                      ? 'border-[#2b5263] bg-[#f8fbfd] ring-1 ring-[#2b5263]/30' 
                      : 'border-[#d3dde4] hover:bg-[#fafcfd]'
                  }`}
                >
                  {/* Media Cover column */}
                  <div className="w-full md:w-36 flex flex-col items-center shrink-0 gap-2">
                    <div className="w-full h-24 rounded-sm overflow-hidden border border-[#e2e8ec] bg-[#fbfcfd] relative">
                      <img 
                        src={e.portrait_image_url || e.landscape_image_url || 'https://images.unsplash.com/photo-1501281668745-f7f57925c3b4?q=80&w=400'} 
                        alt={e.name} 
                        className="w-full h-full object-cover" 
                      />
                    </div>
                    <button
                      type="button"
                      onClick={(evt) => {
                        evt.stopPropagation();
                        triggerImageUpdate(e.id, e);
                      }}
                      className="text-[10px] font-bold text-[#1f68b3] hover:text-[#0f4d89] flex items-center gap-1 cursor-pointer bg-[#f0f5fa] hover:bg-[#e2eef9] px-2 py-1 rounded-sm w-full justify-center transition-colors"
                    >
                      <ImageIcon className="w-3.5 h-3.5" /> Update Image
                    </button>
                  </div>

                  {/* Listing Information column */}
                  <div className="flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold text-[#213844] text-base leading-snug">{e.name}</h3>
                      <span className={`px-2 py-0.5 rounded-sm text-[11px] font-semibold uppercase tracking-wide border ${
                        getLifecycleStatus(e) === 'approved'
                          ? 'bg-[#eef9f0] text-[#1d8a43] border-[#b9dfcc]' 
                          : getLifecycleStatus(e) === 'completed'
                          ? 'bg-[#f1f3f5] text-[#59636b] border-[#d5dbe0]'
                          : getLifecycleStatus(e) === 'rejected'
                          ? 'bg-[#fff5f5] text-[#af4242] border-[#efc6c6]'
                          : 'bg-[#fffbf0] text-[#a27b0f] border-[#f5ebc3]'
                      }`}>
                        {getLifecycleStatus(e)}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-sm text-[#506774]">
                      <div className="flex items-center gap-1.5 truncate">
                        <Users className="w-3.5 h-3.5 text-[#7b8f9c] shrink-0" />
                        <span>Organizer: <span className="font-semibold text-[#2a3e4b]">{e.organizer_email || e.poc_email || e.organizer_name || 'N/A'}</span></span>
                      </div>
                      <div className="flex items-center gap-1.5 truncate">
                        <Calendar className="w-3.5 h-3.5 text-[#7b8f9c] shrink-0" />
                        <span>Date: <span className="font-semibold text-[#2a3e4b]">{e.date ? e.date.split('T')[0] : 'N/A'}</span>{e.time ? <> at <span className="text-[#2a3e4b] font-semibold">{(() => {
                          const parts = (e.time || '').trim().split(':');
                          if (parts.length >= 2) {
                            let h = parseInt(parts[0], 10);
                            const m = parts[1];
                            if (!isNaN(h)) {
                              const ampm = h >= 12 ? 'PM' : 'AM';
                              h = h % 12;
                              if (h === 0) h = 12;
                              return `${String(h).padStart(2, '0')}:${m} ${ampm}`;
                            }
                          }
                          return e.time;
                        })()}</span></> : ''}</span>
                      </div>
                      <div className="flex items-center gap-1.5 truncate">
                        <Award className="w-3.5 h-3.5 text-[#7b8f9c] shrink-0" />
                        <span className="truncate">Category: <span className="font-semibold text-[#2a3e4b]">{e.category} / {e.sub_category || 'General'}</span></span>
                      </div>
                      <div className="flex items-center gap-1.5 truncate">
                        <Users className="w-3.5 h-3.5 text-[#7b8f9c] shrink-0" />
                        <span>Cap: <span className="font-semibold text-[#2a3e4b]">{e.total_tickets_available} max</span> | Feat: <span className="font-semibold text-[#2a3e4b]">{e.is_featured ? 'Yes' : 'No'}</span></span>
                      </div>
                      <div className="flex items-center gap-1.5 sm:col-span-2 truncate">
                        <MapPin className="w-3.5 h-3.5 text-[#7b8f9c] shrink-0" />
                        <span className="truncate flex items-center flex-wrap gap-1">
                          Venue: <span className="font-semibold text-[#2a3e4b]">{e.venue_name || e.venue_address || e.city}, {e.city}</span>
                          {(e.venue_name || e.venue_address || e.city) && (
                            <a 
                              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([e.venue_name, e.venue_address, e.city].filter(Boolean).join(', '))}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(evt) => evt.stopPropagation()}
                              className="ml-1.5 text-xs font-semibold text-[#1f68b3] hover:text-[#0f4d89] underline inline-flex items-center gap-0.5"
                            >
                              (Google Maps 📍)
                            </a>
                          )}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Operations Quick links column */}
                  <div 
                    className="w-full md:w-48 border-t md:border-t-0 md:border-l border-[#edf1f4] pt-3 md:pt-0 md:pl-4 flex flex-row md:flex-col justify-between items-start md:items-end gap-3"
                    onClick={evt => evt.stopPropagation()}
                  >
                    <div className="space-y-1 text-left md:text-right text-xs">
                      <button
                        type="button"
                        onClick={() => handleSelectEvent(e.id, true, 'general')}
                        className="block text-[11px] font-bold text-[#1f68b3] hover:underline hover:text-[#0f4d89] cursor-pointer"
                      >
                        ✏️ Edit details
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectEvent(e.id, true, 'tickets')}
                        className="block text-[11px] font-bold text-[#1f68b3] hover:underline hover:text-[#0f4d89] cursor-pointer"
                      >
                        🎫 Add Ticket Tier
                      </button>
                      <button
                        type="button"
                        onClick={(evt) => handleDelete(e.id, evt)}
                        className="block text-[11px] font-bold text-red-600 hover:underline hover:text-red-800 cursor-pointer"
                      >
                        🗑️ Delete Event
                      </button>
                      <div className="text-[10px] text-[#7b8f9c] font-semibold mt-1">
                        KYC: <span className="font-bold text-emerald-600">{e.organizer_kyc_status || 'Approved'}</span>
                      </div>
                      <div className="text-[10px] text-[#7b8f9c] font-semibold">
                        Sales: <span className={`font-bold ${e.is_sales_paused ? 'text-[#c84d4d]' : 'text-emerald-600'}`}>{e.is_sales_paused ? 'Paused' : 'Active'}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSelectEvent(e.id, false, 'general')}
                      className="px-3 py-1.5 border border-[#d4dbe0] hover:bg-[#f6f9fb] rounded-sm text-[11px] font-semibold text-[#506774] shadow-sm flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      View More →
                    </button>
                  </div>
                </div>
              ) : null)
            )}
          </div>
        </div>

        {/* Pagination footer bar */}
        {totalPages > 1 && (
          <div className="flex flex-col sm:flex-row items-center justify-between border-t border-[#d5dee5] bg-[#fbfcfd] px-5 py-3.5 gap-4 select-none">
            {/* Entry selection */}
            <div className="flex items-center gap-2 text-xs font-semibold text-[#506774]">
              <span>Show</span>
              <select
                value={limit}
                onChange={(e) => {
                  setLimit(Number(e.target.value));
                  setPage(1);
                }}
                className="h-8 rounded-sm border border-[#d4dbe0] bg-white px-2 text-xs outline-none transition focus:border-[#2b5263] cursor-pointer font-bold"
              >
                <option value={20}>20</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
              <span>entries</span>
            </div>

            <span className="text-[11px] text-[#7b8f9c] font-semibold">
              Showing {(page - 1) * limit + 1} - {Math.min(page * limit, filteredEvents.length)} of {filteredEvents.length} events
            </span>

            {/* Page numbers */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={page === 1}
                onClick={() => setPage(p => Math.max(1, p - 1))}
                className="flex h-8 w-8 items-center justify-center rounded-sm border border-[#d4dbe0] bg-white text-xs font-bold text-[#506774] transition hover:bg-[#f6f9fb] disabled:opacity-40 disabled:hover:bg-white cursor-pointer"
              >
                «
              </button>
              
              {getPageNumbers().map((p, idx) => (
                <button
                  key={idx}
                  type="button"
                  disabled={p === '...'}
                  onClick={() => typeof p === 'number' && setPage(p)}
                  className={`flex h-8 min-w-[32px] items-center justify-center px-1.5 rounded-sm border text-xs font-bold transition ${
                    p === page
                      ? 'border-[#264755] bg-[#264755] text-white cursor-default'
                      : p === '...'
                      ? 'border-transparent bg-transparent text-[#7b8f9c] cursor-default'
                      : 'border-[#d4dbe0] bg-white text-[#506774] hover:bg-[#f6f9fb] cursor-pointer'
                  }`}
                >
                  {p}
                </button>
              ))}

              <button
                type="button"
                disabled={page === totalPages}
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                className="flex h-8 w-8 items-center justify-center rounded-sm border border-[#d4dbe0] bg-white text-xs font-bold text-[#506774] transition hover:bg-[#f6f9fb] disabled:opacity-40 disabled:hover:bg-white cursor-pointer"
              >
                »
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Editor Detail Control Deck (Right Panel Drawer) */}
      {(activeEvent || isCreating) && (
        <aside className="w-full lg:w-[480px] bg-white border border-[#d5dee5] rounded-sm shadow-md flex flex-col max-h-[85vh] shrink-0 overflow-hidden">
          {/* Header Panel */}
          <div className="flex justify-between items-center border-b border-[#d9e1e6] bg-[#fbfcfd] px-5 py-4 shrink-0">
            <div>
              <h2 className="text-lg font-semibold text-[#213844]">
                {isCreating ? 'Create Event' : isEditing ? 'Edit Event Config' : 'Event Details'}
              </h2>
              {!isCreating && (
                <span className="text-[11px] font-bold uppercase tracking-[0.24em] text-[#728994]">ID: {activeEvent?.id}</span>
              )}
            </div>
            <button 
              type="button"
              onClick={() => { setActiveEvent(null); setIsCreating(false); }} 
              className="text-zinc-400 hover:text-zinc-650 transition-colors p-1.5 bg-zinc-50 rounded-sm hover:bg-zinc-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Quick status bar controls (Approved / Rejected) */}
          {!isCreating && !isEditing && (
            <div className="px-5 py-3 bg-[#fbfcfd] border-b border-[#e5ecef] flex items-center justify-between text-xs shrink-0">
              <span className="font-bold text-[#6e8591] uppercase tracking-wide text-[10px]">Approval status:</span>
              <div className="flex gap-2">
                <button 
                  type="button"
                  onClick={() => handleQuickStatus('approved')}
                  disabled={updatingStatus !== null}
                  className="px-2.5 py-1 bg-[#eef9f0] text-[#1d8a43] hover:bg-[#e2f5e7] rounded-sm font-semibold transition-all flex items-center gap-1 border border-[#b9dfcc] cursor-pointer disabled:opacity-50"
                >
                  {updatingStatus === 'approved' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />} Approve
                </button>
                <button 
                  type="button"
                  onClick={() => handleQuickStatus('rejected')}
                  disabled={updatingStatus !== null}
                  className="px-2.5 py-1 bg-[#fff5f5] text-[#af4242] hover:bg-[#ffebeb] rounded-sm font-semibold transition-all flex items-center gap-1 border border-[#efc6c6] cursor-pointer disabled:opacity-50"
                >
                  {updatingStatus === 'rejected' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <XCircle className="w-3.5 h-3.5" />} Reject
                </button>
                <button 
                  type="button"
                  onClick={() => handleQuickStatus('pending')}
                  disabled={updatingStatus !== null}
                  className="px-2.5 py-1 bg-[#fffbf0] text-[#a27b0f] hover:bg-[#fff7d6] rounded-sm font-semibold transition-all flex items-center gap-1 border border-[#f5ebc3] cursor-pointer disabled:opacity-50"
                >
                  {updatingStatus === 'pending' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <AlertCircle className="w-3.5 h-3.5" />} Set Pending
                </button>
              </div>
            </div>
          )}

          {/* Editor Tabs bar */}
          <div className="flex border-b border-[#e5ecef] bg-[#fbfcfd] px-5 py-2 gap-1 overflow-x-auto shrink-0 scrollbar-none">
            <button 
              type="button"
              onClick={() => setEditorTab('general')}
              className={`px-3 py-1 text-xs font-semibold rounded-sm transition-all shrink-0 ${editorTab === 'general' ? 'bg-[#264755] text-white shadow-sm' : 'text-[#506774] hover:bg-[#f6f9fb]'}`}
            >
              General
            </button>
            <button 
              type="button"
              onClick={() => setEditorTab('media')}
              className={`px-3 py-1 text-xs font-semibold rounded-sm transition-all shrink-0 ${editorTab === 'media' ? 'bg-[#264755] text-white shadow-sm' : 'text-[#506774] hover:bg-[#f6f9fb]'}`}
            >
              Media
            </button>
            <button 
              type="button"
              onClick={() => setEditorTab('tickets')}
              className={`px-3 py-1 text-xs font-semibold rounded-sm transition-all shrink-0 ${editorTab === 'tickets' ? 'bg-[#264755] text-white shadow-sm' : 'text-[#506774] hover:bg-[#f6f9fb]'}`}
            >
              Tickets & Layout
            </button>
            <button 
              type="button"
              onClick={() => setEditorTab('compliance')}
              className={`px-3 py-1 text-xs font-semibold rounded-sm transition-all shrink-0 ${editorTab === 'compliance' ? 'bg-[#264755] text-white shadow-sm' : 'text-[#506774] hover:bg-[#f6f9fb]'}`}
            >
              Compliance
            </button>
            <button 
              type="button"
              onClick={() => setEditorTab('artists-faqs')}
              className={`px-3 py-1 text-xs font-semibold rounded-sm transition-all shrink-0 ${editorTab === 'artists-faqs' ? 'bg-[#264755] text-white shadow-sm' : 'text-[#506774] hover:bg-[#f6f9fb]'}`}
            >
              Artists & FAQs
            </button>
            <button 
              type="button"
              onClick={() => setEditorTab('qr')}
              className={`px-3 py-1 text-xs font-semibold rounded-sm transition-all shrink-0 ${editorTab === 'qr' ? 'bg-[#264755] text-white shadow-sm' : 'text-[#506774] hover:bg-[#f6f9fb]'}`}
            >
              QR
            </button>
          </div>

          {/* Form Section body */}
          <form onSubmit={(e) => e.preventDefault()} className="flex-1 overflow-y-auto p-5 space-y-4 text-xs font-semibold text-[#506774] bg-white">
            
            {/* General Tab */}
            {editorTab === 'general' && (
              <div className="space-y-4">
                <div>
                  <label className="mb-2 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Event Title</label>
                  <input 
                    type="text"
                    required
                    disabled={!isEditing}
                    value={formState.name}
                    onChange={e => setFormState({ ...formState, name: e.target.value })}
                    className="h-11 w-full rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263] disabled:bg-[#f7fafc] text-[#2a3e4b] font-normal"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Description Editor</label>
                  <textarea 
                    required
                    disabled={!isEditing}
                    value={formState.description}
                    onChange={e => setFormState({ ...formState, description: e.target.value })}
                    className="w-full rounded-sm border border-[#d4dbe0] p-4 text-sm outline-none transition focus:border-[#2b5263] disabled:bg-[#f7fafc] text-[#2a3e4b] font-normal h-28"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="mb-2 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Category</label>
                    <select
                      disabled={!isEditing}
                      value={formState.category}
                      onChange={e => setFormState({ ...formState, category: e.target.value })}
                      className="h-11 w-full rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263] disabled:bg-[#f7fafc] text-[#2a3e4b] bg-white font-normal"
                    >
                      <option>Music</option>
                      <option>Comedy</option>
                      <option>Sports</option>
                      <option>Dining</option>
                      <option>Performance</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-2 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Sub Category</label>
                    <input 
                      type="text"
                      disabled={!isEditing}
                      placeholder="e.g. DJ, Standup, Turf"
                      value={formState.sub_category || ''}
                      onChange={e => setFormState({ ...formState, sub_category: e.target.value })}
                      className="h-11 w-full rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263] disabled:bg-[#f7fafc] text-[#2a3e4b] font-normal"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="mb-2 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Event Date</label>
                    <input 
                      type="date"
                      required
                      disabled={!isEditing}
                      value={formState.date}
                      onChange={e => setFormState({ ...formState, date: e.target.value })}
                      className="h-11 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs font-semibold outline-none transition focus:border-[#2b5263] disabled:bg-[#f7fafc] text-[#2a3e4b] bg-white font-normal"
                    />
                  </div>
                  <div>
                    <AmPmTimeInput 
                      label="Start Time"
                      disabled={!isEditing}
                      value={formState.time}
                      onChange={val => setFormState({ ...formState, time: val })}
                    />
                  </div>
                  <div>
                    <label className="mb-2 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Duration</label>
                    <input 
                      type="text"
                      disabled={!isEditing}
                      placeholder="e.g. 4 Hours"
                      value={formState.duration}
                      onChange={e => setFormState({ ...formState, duration: e.target.value })}
                      className="h-11 w-full rounded-sm border border-[#d4dbe0] px-3 text-sm outline-none transition focus:border-[#2b5263] disabled:bg-[#f7fafc] text-[#2a3e4b] font-normal"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="mb-2 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">City</label>
                    <input 
                      type="text"
                      required
                      disabled={!isEditing}
                      value={formState.city}
                      onChange={e => setFormState({ ...formState, city: e.target.value })}
                      className="h-11 w-full rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263] disabled:bg-[#f7fafc] text-[#2a3e4b] font-normal"
                    />
                  </div>
                  <div>
                    <label className="mb-2 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Venue Name</label>
                    <input 
                      type="text"
                      required
                      disabled={!isEditing}
                      value={formState.venue_name}
                      onChange={e => setFormState({ ...formState, venue_name: e.target.value })}
                      className="h-11 w-full rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263] disabled:bg-[#f7fafc] text-[#2a3e4b] font-normal"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Venue Address</label>
                  <textarea 
                    disabled={!isEditing}
                    value={formState.venue_address || ''}
                    onChange={e => setFormState({ ...formState, venue_address: e.target.value })}
                    className="w-full rounded-sm border border-[#d4dbe0] p-4 text-sm outline-none transition focus:border-[#2b5263] disabled:bg-[#f7fafc] text-[#2a3e4b] font-normal h-20"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="mb-2 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Google Maps Location Link</label>
                    <input 
                      type="url"
                      disabled={!isEditing}
                      placeholder="https://maps.google.com/..."
                      value={formState.google_map_link || ''}
                      onChange={e => setFormState({ ...formState, google_map_link: e.target.value })}
                      className="h-11 w-full rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263] disabled:bg-[#f7fafc] text-[#2a3e4b] font-normal"
                    />
                  </div>
                  <div>
                    <label className="mb-2 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Timezone</label>
                    <input 
                      type="text"
                      disabled={!isEditing}
                      placeholder="Asia/Kolkata"
                      value={formState.timezone || 'Asia/Kolkata'}
                      onChange={e => setFormState({ ...formState, timezone: e.target.value })}
                      className="h-11 w-full rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263] disabled:bg-[#f7fafc] text-[#2a3e4b] font-normal"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-3 lg:grid-cols-2 gap-3 p-3 bg-[#f8fbfd] border border-[#dce4e9] rounded-sm">
                  <div>
                    <AmPmDateTimePicker 
                      label="Event End Date"
                      disabled={true}
                      isAutoCalculated={true}
                      value={formState.event_end_date}
                      onChange={() => {}}
                    />
                  </div>
                  <div>
                    <AmPmDateTimePicker 
                      label="Ticket Open Date"
                      disabled={!isEditing}
                      value={formState.ticket_open_date}
                      onChange={val => setFormState({ ...formState, ticket_open_date: val })}
                    />
                  </div>
                  <div>
                    <AmPmDateTimePicker 
                      label="Ticket Close Date"
                      disabled={!isEditing}
                      value={formState.ticket_close_date}
                      onChange={val => setFormState({ ...formState, ticket_close_date: val })}
                    />
                  </div>
                </div>

                {/* POC section */}
                <div className="p-4 bg-[#f8fbfd] border border-[#dce4e9] rounded-sm space-y-3">
                  <div className="flex justify-between items-center border-b border-[#edf1f4] pb-1.5">
                    <span className="text-[10px] font-bold text-[#6e8591] uppercase tracking-wider flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" /> Points of Contact (POC)
                    </span>
                    {isEditing && (
                      <button
                        type="button"
                        onClick={() => {
                          setFormState((prev: any) => ({
                            ...prev,
                            points_of_contact: [...(prev.points_of_contact || []), { name: '', email: '', mobile: '' }]
                          }));
                        }}
                        className="text-[10px] font-bold text-[#1f68b3] hover:underline cursor-pointer bg-transparent border-none"
                      >
                        + Add POC
                      </button>
                    )}
                  </div>
                  <div className="space-y-3">
                    {(formState.points_of_contact || []).map((poc: any, idx: number) => (
                      <div key={idx} className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-3 bg-white border border-[#edf1f4] rounded-sm relative">
                        {isEditing && (
                          <button
                            type="button"
                            onClick={() => {
                              setFormState((prev: any) => ({
                                ...prev,
                                points_of_contact: prev.points_of_contact.filter((_: any, i: number) => i !== idx)
                              }));
                            }}
                            className="absolute -top-1.5 -right-1.5 bg-[#fff5f5] text-[#af4242] border border-[#efc6c6] rounded-full p-0.5 hover:bg-[#ffebeb] transition cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                        <div>
                          <label className="mb-0.5 block text-[9px] uppercase text-[#6e8591]">Name</label>
                          <input
                            type="text"
                            disabled={!isEditing}
                            value={poc.name || ''}
                            onChange={e => {
                              const updated = [...formState.points_of_contact];
                              updated[idx] = { ...poc, name: e.target.value };
                              setFormState({ ...formState, points_of_contact: updated });
                            }}
                            className="h-8 w-full rounded-sm border border-[#d4dbe0] px-2 text-xs outline-none focus:border-[#2b5263] bg-white font-normal"
                          />
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[9px] uppercase text-[#6e8591]">Email</label>
                          <input
                            type="email"
                            disabled={!isEditing}
                            value={poc.email || ''}
                            onChange={e => {
                              const updated = [...formState.points_of_contact];
                              updated[idx] = { ...poc, email: e.target.value };
                              setFormState({ ...formState, points_of_contact: updated });
                            }}
                            className="h-8 w-full rounded-sm border border-[#d4dbe0] px-2 text-xs outline-none focus:border-[#2b5263] bg-white font-normal"
                          />
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[9px] uppercase text-[#6e8591]">Mobile</label>
                          <input
                            type="text"
                            disabled={!isEditing}
                            value={poc.mobile || ''}
                            onChange={e => {
                              const updated = [...formState.points_of_contact];
                              updated[idx] = { ...poc, mobile: e.target.value };
                              setFormState({ ...formState, points_of_contact: updated });
                            }}
                            className="h-8 w-full rounded-sm border border-[#d4dbe0] px-2 text-xs outline-none focus:border-[#2b5263] bg-white font-normal"
                          />
                        </div>
                      </div>
                    ))}
                    {(formState.points_of_contact || []).length === 0 && (
                      <span className="text-[10px] text-[#7b8f9c] italic block">No Points of Contact defined.</span>
                    )}
                  </div>
                </div>

                {/* Sales Notifications section */}
                <div className="p-4 bg-[#f8fbfd] border border-[#dce4e9] rounded-sm space-y-3">
                  <div className="flex justify-between items-center border-b border-[#edf1f4] pb-1.5">
                    <span className="text-[10px] font-bold text-[#6e8591] uppercase tracking-wider flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" /> Sales Notification Contacts
                    </span>
                    {isEditing && (
                      <button
                        type="button"
                        onClick={() => {
                          setFormState((prev: any) => ({
                            ...prev,
                            sales_notifications: [...(prev.sales_notifications || []), { email: '', mobile: '' }]
                          }));
                        }}
                        className="text-[10px] font-bold text-[#1f68b3] hover:underline cursor-pointer bg-transparent border-none"
                      >
                        + Add Contact
                      </button>
                    )}
                  </div>
                  <div className="space-y-3">
                    {(formState.sales_notifications || []).map((notif: any, idx: number) => (
                      <div key={idx} className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 bg-white border border-[#edf1f4] rounded-sm relative">
                        {isEditing && (
                          <button
                            type="button"
                            onClick={() => {
                              setFormState((prev: any) => ({
                                ...prev,
                                sales_notifications: prev.sales_notifications.filter((_: any, i: number) => i !== idx)
                              }));
                            }}
                            className="absolute -top-1.5 -right-1.5 bg-[#fff5f5] text-[#af4242] border border-[#efc6c6] rounded-full p-0.5 hover:bg-[#ffebeb] transition cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                        <div>
                          <label className="mb-0.5 block text-[9px] uppercase text-[#6e8591]">Email</label>
                          <input
                            type="email"
                            disabled={!isEditing}
                            value={notif.email || ''}
                            onChange={e => {
                              const updated = [...formState.sales_notifications];
                              updated[idx] = { ...notif, email: e.target.value };
                              setFormState({ ...formState, sales_notifications: updated });
                            }}
                            className="h-8 w-full rounded-sm border border-[#d4dbe0] px-2 text-xs outline-none focus:border-[#2b5263] bg-white font-normal"
                          />
                        </div>
                        <div>
                          <label className="mb-0.5 block text-[9px] uppercase text-[#6e8591]">Mobile</label>
                          <input
                            type="text"
                            disabled={!isEditing}
                            value={notif.mobile || ''}
                            onChange={e => {
                              const updated = [...formState.sales_notifications];
                              updated[idx] = { ...notif, mobile: e.target.value };
                              setFormState({ ...formState, sales_notifications: updated });
                            }}
                            className="h-8 w-full rounded-sm border border-[#d4dbe0] px-2 text-xs outline-none focus:border-[#2b5263] bg-white font-normal"
                          />
                        </div>
                      </div>
                    ))}
                    {(formState.sales_notifications || []).length === 0 && (
                      <span className="text-[10px] text-[#7b8f9c] italic block">No sales notification contacts defined.</span>
                    )}
                  </div>
                </div>

              </div>
            )}

            {/* Media Tab */}
            {editorTab === 'media' && (
              <div className="space-y-5">
                {/* Portrait poster */}
                <div className="space-y-1.5">
                  <label className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Portrait Poster Image</label>
                  <input
                    type="file"
                    id="upload-portrait"
                    accept="image/*"
                    className="hidden"
                    onChange={e => {
                      const f = e.target.files?.[0];
                      if (f) void handleMediaUpload('portrait', f);
                      e.currentTarget.value = '';
                    }}
                  />
                  <div className="flex items-center gap-4 mt-2">
                    {formState.portrait_image_url ? (
                      <div className="relative w-28 h-36 rounded-sm overflow-hidden border border-[#d4dbe0]">
                        <img src={formState.portrait_image_url} alt="Portrait Poster" className="w-full h-full object-cover" />
                      </div>
                    ) : (
                      <div className="w-28 h-36 border border-dashed border-[#d4dbe0] bg-[#fbfcfd] flex items-center justify-center text-xs text-[#7f96a2] rounded-sm font-semibold">
                        No Poster
                      </div>
                    )}
                    {isEditing && (
                      <div className="flex flex-col gap-2">
                        <button
                          type="button"
                          onClick={() => document.getElementById('upload-portrait')?.click()}
                          className="px-3 py-1.5 bg-[#264755] hover:bg-[#203e4b] text-white rounded-sm text-xs font-semibold cursor-pointer"
                        >
                          {uploading['portrait'] ? 'Uploading...' : 'Replace Image'}
                        </button>
                        {formState.portrait_image_url && (
                          <button
                            type="button"
                            onClick={() => setFormState((prev: any) => ({ ...prev, portrait_image_url: '' }))}
                            className="px-3 py-1.5 bg-[#c84d4d] hover:bg-[#b54141] text-white rounded-sm text-xs font-semibold cursor-pointer"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Landscape Banner */}
                <div className="space-y-1.5">
                  <label className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Landscape Banner Image</label>
                  <input
                    type="file"
                    id="upload-landscape"
                    accept="image/*"
                    className="hidden"
                    onChange={e => {
                      const f = e.target.files?.[0];
                      if (f) void handleMediaUpload('landscape', f);
                      e.currentTarget.value = '';
                    }}
                  />
                  <div className="flex flex-col gap-3 mt-2">
                    {formState.landscape_image_url ? (
                      <div className="relative w-full h-32 rounded-sm overflow-hidden border border-[#d4dbe0]">
                        <img src={formState.landscape_image_url} alt="Landscape Banner" className="w-full h-full object-cover" />
                      </div>
                    ) : (
                      <div className="w-full h-32 border border-dashed border-[#d4dbe0] bg-[#fbfcfd] flex items-center justify-center text-xs text-[#7f96a2] rounded-sm font-semibold">
                        No Banner
                      </div>
                    )}
                    {isEditing && (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => document.getElementById('upload-landscape')?.click()}
                          className="px-3 py-1.5 bg-[#264755] hover:bg-[#203e4b] text-white rounded-sm text-xs font-semibold cursor-pointer"
                        >
                          {uploading['landscape'] ? 'Uploading...' : 'Replace Image'}
                        </button>
                        {formState.landscape_image_url && (
                          <button
                            type="button"
                            onClick={() => setFormState((prev: any) => ({ ...prev, landscape_image_url: '' }))}
                            className="px-3 py-1.5 bg-[#c84d4d] hover:bg-[#b54141] text-white rounded-sm text-xs font-semibold cursor-pointer"
                          >
                            Delete
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Gallery Images */}
                <div className="space-y-1.5">
                  <label className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Gallery Images</label>
                  <input
                    type="file"
                    id="upload-gallery-add"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={e => {
                      const files = Array.from(e.target.files || []);
                      if (files.length > 0) {
                        void handleMultipleMediaUpload(files);
                      }
                      e.currentTarget.value = '';
                    }}
                  />
                  <div className="grid grid-cols-4 gap-3 mt-2">
                    {(formState.gallery_urls || []).map((url: string, idx: number) => (
                      <div key={idx} className="relative group rounded-sm border border-[#d4dbe0] overflow-hidden w-full h-20 bg-zinc-50">
                        <img src={url} alt={`Gallery ${idx + 1}`} className="w-full h-full object-cover" />
                        {isEditing && (
                          <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1 p-1">
                            <button
                              type="button"
                              onClick={() => {
                                const input = document.getElementById(`upload-gallery-replace-${idx}`);
                                if (input) input.click();
                              }}
                              className="text-[10px] text-white bg-[#264755] px-1.5 py-0.5 rounded-sm w-full text-center hover:bg-[#203e4b] cursor-pointer"
                            >
                              Replace
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteGalleryImage(idx)}
                              className="text-[10px] text-white bg-[#c84d4d] px-1.5 py-0.5 rounded-sm w-full text-center hover:bg-[#b54141] cursor-pointer"
                            >
                              Delete
                            </button>
                            <input
                              type="file"
                              id={`upload-gallery-replace-${idx}`}
                              accept="image/*"
                              className="hidden"
                              onChange={e => {
                                const f = e.target.files?.[0];
                                if (f) void handleMediaUpload(`gallery-replace-${idx}`, f);
                                e.currentTarget.value = '';
                              }}
                            />
                          </div>
                        )}
                      </div>
                    ))}
                    {isEditing && (
                      <button
                        type="button"
                        onClick={() => document.getElementById('upload-gallery-add')?.click()}
                        className="border border-dashed border-[#d4dbe0] bg-[#fbfcfd] flex flex-col items-center justify-center w-full h-20 text-[#7f96a2] hover:bg-[#f6f9fb] transition rounded-sm cursor-pointer"
                      >
                        {uploading['gallery-add'] ? (
                          <span className="text-[10px] font-semibold">Uploading...</span>
                        ) : (
                          <>
                            <Plus className="h-5 w-5 mb-1" />
                            <span className="text-[10px] font-semibold">Add Image</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Instagram Link</label>
                  <input 
                    type="url"
                    disabled={!isEditing}
                    placeholder="https://instagram.com/..."
                    value={formState.instagram_link || ''}
                    onChange={e => setFormState({ ...formState, instagram_link: e.target.value })}
                    className="h-11 w-full rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263] disabled:bg-[#f7fafc] text-[#2a3e4b] font-normal"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Card Video Link / Trailer URL</label>
                  <input 
                    type="url"
                    disabled={!isEditing}
                    placeholder="https://youtube.com/..."
                    value={formState.card_video_url || ''}
                    onChange={e => setFormState({ ...formState, card_video_url: e.target.value })}
                    className="h-11 w-full rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263] disabled:bg-[#f7fafc] text-[#2a3e4b] font-normal"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Youtube Video URL</label>
                  <input 
                    type="url"
                    disabled={!isEditing}
                    placeholder="https://youtube.com/watch?v=..."
                    value={formState.youtube_video_url || ''}
                    onChange={e => setFormState({ ...formState, youtube_video_url: e.target.value })}
                    className="h-11 w-full rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263] disabled:bg-[#f7fafc] text-[#2a3e4b] font-normal"
                  />
                </div>
              </div>
            )}

            {/* Tickets & Layout Tab */}
            {editorTab === 'tickets' && (
              <div className="space-y-4">
                {/* Seating Mode Selector */}
                <div className="flex items-center justify-between p-3.5 bg-[#f8fbfd] border border-[#dce4e9] rounded-sm">
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      id="is-layout-based-seating"
                      disabled={!isEditing}
                      checked={!!formState.is_layout_based}
                      onChange={e => {
                        const checked = e.target.checked;
                        setFormState({ ...formState, is_layout_based: checked });
                        if (checked) {
                          setTicketCategories([]);
                        }
                      }}
                      className="rounded text-sky-500 focus:ring-sky-500 w-4 h-4 cursor-pointer"
                    />
                    <label htmlFor="is-layout-based-seating" className="cursor-pointer">
                      <span className="font-bold text-xs block text-[#213844]">Layout Based Seating</span>
                      <span className="text-[10px] text-[#7b8f9c] font-normal">Enable interactive visual seat selection venue layout</span>
                    </label>
                  </div>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-sm uppercase tracking-wider ${formState.is_layout_based ? 'bg-[#e2f1ff] text-[#1b64a5]' : 'bg-[#eef3f6] text-[#556976]'}`}>
                    {formState.is_layout_based ? 'Interactive Layout' : 'Category / Tier Based'}
                  </span>
                </div>

                {formState.is_layout_based ? (
                  /* Layout Based Configuration */
                  <div className="space-y-4">
                    <div className="p-4 bg-[#f0f7fb] border border-[#cbe3f5] rounded-sm flex items-start gap-3">
                      <Info className="w-5 h-5 text-[#1f68b3] shrink-0 mt-0.5" />
                      <div className="text-xs text-[#2b4d63] leading-relaxed">
                        <p className="font-bold text-[#1b3e54] mb-1">Interactive Venue Map Seating</p>
                        <p>
                          Ticket tier names, seating capacities, and tier pricing (₹) are configured directly inside the <strong>Venue Map Layout Designer</strong>. Direct tier editing is disabled here so that prices and seat quotas stay strictly synchronized with the interactive venue map.
                        </p>
                      </div>
                    </div>

                    <div className="p-4 bg-white border border-[#dce4e9] rounded-sm space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <h4 className="text-xs font-bold text-[#213844]">Venue Map Layout Designer</h4>
                          <p className="text-[11px] text-[#7b8f9c]">Design interactive seat sections, set individual seat prices, and tier quotas.</p>
                        </div>
                        <button
                          type="button"
                          disabled={!isEditing}
                          onClick={handleNavigateToLayoutEditor}
                          className="inline-flex items-center gap-1.5 bg-[#1b303b] hover:bg-[#2b4250] text-white rounded-sm h-9 px-3.5 text-xs font-bold transition shadow-sm disabled:opacity-50 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Design Venue Map Layout
                        </button>
                      </div>

                      <div className="pt-2 border-t border-[#edf1f4]">
                        <div className="flex justify-between items-center mb-1">
                          <label className="block text-[10px] font-bold uppercase tracking-wide text-[#6e8591]">Ticket Layout Map (JSON Config)</label>
                          <span className="text-[10px] text-[#1f68b3] font-semibold hover:underline cursor-pointer">Preview Map Layout</span>
                        </div>
                        <textarea 
                          disabled={!isEditing}
                          value={formState.layout_json || ''}
                          onChange={e => setFormState({ ...formState, layout_json: e.target.value })}
                          placeholder='{"sections": [...] }'
                          className="w-full rounded-sm border border-[#d4dbe0] p-3 text-xs outline-none transition focus:border-[#2b5263] disabled:bg-[#f7fafc] text-[#2a3e4b] h-32 font-mono font-normal"
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  /* Standard Category / Tier Pricing */
                  <div className="space-y-4">
                    <div className="flex justify-between items-center pb-2 border-b border-[#edf1f4]">
                      <div>
                        <span className="text-[10px] font-bold text-[#6e8591] uppercase tracking-wider block">Ticket Category Pricing</span>
                        <span className="text-[10px] text-[#7b8f9c]">Standard tier-based tickets (e.g. VIP, General, Early Bird).</span>
                      </div>
                      {isEditing && (
                        <button 
                          type="button" 
                          onClick={addTicketCategory}
                          className="px-2.5 py-1 bg-[#264755] hover:bg-[#203e4b] text-white rounded-sm text-[10px] font-bold flex items-center gap-1 transition-all cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" /> Add Tier
                        </button>
                      )}
                    </div>

                    <div className="space-y-3">
                      {(ticketCategories || []).map((cat, idx) => cat ? (
                        <div key={idx} className="p-4 bg-[#f8fbfd] border border-[#dce4e9] rounded-sm space-y-3 relative">
                          {isEditing && (
                            <button 
                              type="button" 
                              onClick={() => removeTicketCategory(idx)}
                              className="absolute right-2 top-2 p-1 text-[#c84d4d] hover:bg-[#fff5f5] rounded-sm"
                            >
                              <Trash className="w-4 h-4" />
                            </button>
                          )}
                          <div className="grid grid-cols-3 gap-2">
                            <div className="col-span-1">
                              <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[#6e8591]">Tier Name</label>
                              <input 
                                type="text"
                                disabled={!isEditing}
                                value={cat.name || ''}
                                onChange={e => updateTicketCategory(idx, 'name', e.target.value)}
                                className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] disabled:bg-[#f7fafc] text-[#2a3e4b] font-normal bg-white"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[#6e8591]">Price (₹)</label>
                              <input 
                                type="number"
                                disabled={!isEditing}
                                value={cat.price}
                                onChange={e => updateTicketCategory(idx, 'price', parseFloat(e.target.value) || 0)}
                                className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] disabled:bg-[#f7fafc] text-[#2a3e4b] font-semibold bg-white"
                              />
                            </div>
                            <div>
                              <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[#6e8591]">Capacity</label>
                              <input 
                                type="number"
                                disabled={!isEditing}
                                value={cat.capacity}
                                onChange={e => updateTicketCategory(idx, 'capacity', parseInt(e.target.value) || 0)}
                                className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none transition focus:border-[#2b5263] disabled:bg-[#f7fafc] text-[#2a3e4b] font-normal bg-white"
                              />
                            </div>
                          </div>

                          {/* Ticket image details with Upload option */}
                          <div className="space-y-2 pt-1 border-t border-[#edf1f4] mt-2">
                            <label className="flex items-center gap-1.5 text-xs text-[#506774] cursor-pointer">
                              <input
                                type="checkbox"
                                disabled={!isEditing}
                                checked={cat.has_image}
                                onChange={e => updateTicketCategory(idx, 'has_image', e.target.checked)}
                                className="rounded text-sky-500 focus:ring-sky-500"
                              />
                              <span>Has Image</span>
                            </label>
                            {cat.has_image && (
                              <div className="space-y-1.5">
                                <label className="block text-[10px] font-bold uppercase tracking-wide text-[#6e8591]">Category Image</label>
                                <input
                                  type="file"
                                  id={`upload-ticket-${idx}`}
                                  accept="image/*"
                                  className="hidden"
                                  onChange={e => {
                                    const f = e.target.files?.[0];
                                    if (f) void handleMediaUpload(`ticket-${idx}`, f);
                                    e.currentTarget.value = '';
                                  }}
                                />
                                <div className="flex items-center gap-3">
                                  {cat.image_url ? (
                                    <div className="relative w-14 h-14 rounded-sm overflow-hidden border border-[#d4dbe0]">
                                      <img src={cat.image_url} alt={cat.name} className="w-full h-full object-cover" />
                                    </div>
                                  ) : (
                                    <div className="w-14 h-14 border border-dashed border-[#d4dbe0] bg-[#fbfcfd] flex items-center justify-center text-[10px] text-[#7f96a2] rounded-sm font-semibold">
                                      No Image
                                    </div>
                                  )}
                                  {isEditing && (
                                    <div className="flex gap-2">
                                      <button
                                        type="button"
                                        onClick={() => document.getElementById(`upload-ticket-${idx}`)?.click()}
                                        className="px-2.5 py-1 bg-[#264755] hover:bg-[#203e4b] text-white rounded-sm text-xs font-semibold cursor-pointer"
                                      >
                                        {uploading[`ticket-${idx}`] ? 'Uploading...' : 'Replace'}
                                      </button>
                                      {cat.image_url && (
                                        <button
                                          type="button"
                                          onClick={() => deleteTicketCategoryImage(idx)}
                                          className="px-2.5 py-1 bg-[#c84d4d] hover:bg-[#b54141] text-white rounded-sm text-xs font-semibold cursor-pointer"
                                        >
                                          Delete
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="text-[10px] text-[#7b8f9c] font-semibold pt-1">
                            Sold: <span className="text-[#2a3e4b] font-bold">{cat.sold}</span> / {cat.capacity} seats locked
                          </div>
                        </div>
                      ) : null)}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Compliance Tab */}
            {editorTab === 'compliance' && (
              <div className="space-y-4">
                <div className="p-3 bg-[#f8fbfd] border border-[#dce4e9] rounded-sm space-y-2">
                  <span className="text-[10px] font-bold text-[#6e8591] uppercase tracking-wider flex items-center gap-1 border-b border-[#edf1f4] pb-1">
                    <Award className="w-3.5 h-3.5 text-zinc-500" /> Host & Organizer Linkage
                  </span>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-[10px] text-[#7b8f9c] block font-semibold">Organizer Name:</span>
                      <span className="font-bold text-[#213844]">{formState.organizer_name}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#7b8f9c] block font-semibold">KYC Verification Status:</span>
                      <span className="font-bold text-emerald-600 flex items-center gap-1 mt-0.5">
                        <CheckCircle2 className="w-3.5 h-3.5" /> {formState.organizer_kyc_status}
                      </span>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="mb-2 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Age Restrictions & Rules</label>
                  <input 
                    type="text"
                    disabled={!isEditing}
                    value={formState.age_rules || ''}
                    onChange={e => setFormState({ ...formState, age_rules: e.target.value })}
                    className="h-11 w-full rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263] disabled:bg-[#f7fafc] text-[#2a3e4b] font-normal"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Prohibited Items (comma separated)</label>
                  <input 
                    type="text"
                    disabled={!isEditing}
                    value={formState.prohibited_items || ''}
                    onChange={e => setFormState({ ...formState, prohibited_items: e.target.value })}
                    className="h-11 w-full rounded-sm border border-[#d4dbe0] px-4 text-sm outline-none transition focus:border-[#2b5263] disabled:bg-[#f7fafc] text-[#2a3e4b] font-normal"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Event Instructions</label>
                  <textarea 
                    disabled={!isEditing}
                    value={formState.event_instructions || ''}
                    onChange={e => setFormState({ ...formState, event_instructions: e.target.value })}
                    className="w-full rounded-sm border border-[#d4dbe0] p-4 text-sm outline-none transition focus:border-[#2b5263] disabled:bg-[#f7fafc] text-[#2a3e4b] h-20 font-normal leading-relaxed"
                  />
                </div>

                <div>
                  <label className="mb-2 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Listing Instructions & Terms</label>
                  <textarea 
                    disabled={!isEditing}
                    value={formState.terms || ''}
                    onChange={e => setFormState({ ...formState, terms: e.target.value })}
                    className="w-full rounded-sm border border-[#d4dbe0] p-4 text-sm outline-none transition focus:border-[#2b5263] disabled:bg-[#f7fafc] text-[#2a3e4b] h-20 font-normal leading-relaxed"
                  />
                </div>

                {/* Event Guide */}
                <div className="p-4 bg-[#f8fbfd] border border-[#dce4e9] rounded-sm space-y-3">
                  <span className="text-[10px] font-bold text-[#6e8591] uppercase tracking-wider flex items-center gap-1 border-b border-[#edf1f4] pb-1.5">
                    ⚙️ Event Guide & Attributes
                  </span>
                  
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-wide text-[#6e8591]">Min Age</label>
                      <input
                        type="number"
                        disabled={!isEditing}
                        value={formState.guide?.min_age ?? 0}
                        onChange={e => setFormState({
                          ...formState,
                          guide: { ...formState.guide, min_age: parseInt(e.target.value) || 0 }
                        })}
                        className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none focus:border-[#2b5263] bg-white font-normal"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-wide text-[#6e8591]">Ticket Needed Above Age</label>
                      <input
                        type="number"
                        disabled={!isEditing}
                        value={formState.guide?.ticket_required_above_age ?? 0}
                        onChange={e => setFormState({
                          ...formState,
                          guide: { ...formState.guide, ticket_required_above_age: parseInt(e.target.value) || 0 }
                        })}
                        className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none focus:border-[#2b5263] bg-white font-normal"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-wide text-[#6e8591]">Venue Type</label>
                      <select
                        disabled={!isEditing}
                        value={formState.guide?.venue_type || 'Indoor'}
                        onChange={e => setFormState({
                          ...formState,
                          guide: { ...formState.guide, venue_type: e.target.value }
                        })}
                        className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none focus:border-[#2b5263] bg-white font-normal"
                      >
                        <option>Indoor</option>
                        <option>Outdoor</option>
                        <option>Hybrid</option>
                      </select>
                    </div>
                    <div>
                      <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-wide text-[#6e8591]">Audience Type</label>
                      <select
                        disabled={!isEditing}
                        value={formState.guide?.audience_type || 'Seated'}
                        onChange={e => setFormState({
                          ...formState,
                          guide: { ...formState.guide, audience_type: e.target.value }
                        })}
                        className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none focus:border-[#2b5263] bg-white font-normal"
                      >
                        <option>Seated</option>
                        <option>Standing</option>
                        <option>Mixed</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-wide text-[#6e8591]">Languages (comma separated)</label>
                    <input
                      type="text"
                      disabled={!isEditing}
                      placeholder="e.g. English, Tamil"
                      value={Array.isArray(formState.guide?.languages) ? formState.guide.languages.join(', ') : ''}
                      onChange={e => setFormState({
                        ...formState,
                        guide: {
                          ...formState.guide,
                          languages: e.target.value.split(',').map((s: string) => s.trim()).filter(Boolean)
                        }
                      })}
                      className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none focus:border-[#2b5263] bg-white font-normal"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-2">
                    <label className="flex items-center gap-1.5 text-xs text-[#506774] cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!isEditing}
                        checked={!!formState.guide?.is_kid_friendly}
                        onChange={e => setFormState({
                          ...formState,
                          guide: { ...formState.guide, is_kid_friendly: e.target.checked }
                        })}
                        className="rounded text-sky-500 focus:ring-sky-500"
                      />
                      <span>Kid Friendly</span>
                    </label>

                    <label className="flex items-center gap-1.5 text-xs text-[#506774] cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!isEditing}
                        checked={!!formState.guide?.is_pet_friendly}
                        onChange={e => setFormState({
                          ...formState,
                          guide: { ...formState.guide, is_pet_friendly: e.target.checked }
                        })}
                        className="rounded text-sky-500 focus:ring-sky-500"
                      />
                      <span>Pet Friendly</span>
                    </label>
                  </div>

                  <div className="pt-2 border-t border-[#edf1f4] space-y-2">
                    <label className="flex items-center gap-1.5 text-xs text-[#506774] cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!isEditing}
                        checked={!!formState.guide?.gates_open_before}
                        onChange={e => setFormState({
                          ...formState,
                          guide: { ...formState.guide, gates_open_before: e.target.checked }
                        })}
                        className="rounded text-sky-500 focus:ring-sky-500"
                      />
                      <span>Gates Open Before Event</span>
                    </label>

                    {formState.guide?.gates_open_before && (
                      <div className="grid grid-cols-2 gap-3 pl-5">
                        {(() => {
                          const val = formState.guide?.gates_open_before_value ?? 0;
                          const u = (formState.guide?.gates_open_before_unit || 'Minutes').toLowerCase();
                          let curH = 0;
                          let curM = 0;
                          if (u.startsWith('hour') && !u.includes('min')) {
                            curH = val;
                            curM = 0;
                          } else {
                            curH = Math.floor(val / 60);
                            curM = val % 60;
                          }

                          const updateHM = (h: number, m: number) => {
                            let newVal = 0;
                            let newUnit = 'Minutes';
                            if (h > 0 && m > 0) {
                              newVal = h * 60 + m;
                              newUnit = 'Minutes';
                            } else if (h > 0 && m === 0) {
                              newVal = h;
                              newUnit = 'Hours';
                            } else {
                              newVal = m || 30;
                              newUnit = 'Minutes';
                            }
                            setFormState({
                              ...formState,
                              guide: {
                                ...formState.guide,
                                gates_open_before_value: newVal,
                                gates_open_before_unit: newUnit
                              }
                            });
                          };

                          return (
                            <>
                              <div>
                                <label className="mb-0.5 block text-[9px] uppercase text-[#6e8591]">Hours</label>
                                <select
                                  disabled={!isEditing}
                                  value={curH}
                                  onChange={e => updateHM(parseInt(e.target.value) || 0, curM)}
                                  className="h-8 w-full rounded-sm border border-[#d4dbe0] px-2 text-xs outline-none focus:border-[#2b5263] bg-white font-normal"
                                >
                                  {[...Array(25)].map((_, i) => (
                                    <option key={i} value={i}>{i} {i === 1 ? 'Hour' : 'Hours'}</option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label className="mb-0.5 block text-[9px] uppercase text-[#6e8591]">Minutes</label>
                                <select
                                  disabled={!isEditing}
                                  value={curM}
                                  onChange={e => updateHM(curH, parseInt(e.target.value) || 0)}
                                  className="h-8 w-full rounded-sm border border-[#d4dbe0] px-2 text-xs outline-none focus:border-[#2b5263] bg-white font-normal"
                                >
                                  {[0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55].map(m => (
                                    <option key={m} value={m}>{m} Minutes</option>
                                  ))}
                                </select>
                              </div>
                            </>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                </div>

                {/* Payment settlements */}
                <div className="p-4 bg-[#f8fbfd] border border-[#dce4e9] rounded-sm space-y-3">
                  <span className="text-[10px] font-bold text-[#6e8591] uppercase tracking-wider flex items-center gap-1 border-b border-[#edf1f4] pb-1.5">
                    💳 Payment Settlement Config
                  </span>
                  <div>
                    <label className="mb-1 block text-[9px] uppercase text-[#6e8591]">Beneficiary Name</label>
                    <input
                      type="text"
                      disabled={!isEditing}
                      value={formState.payment?.organizer_name || ''}
                      onChange={e => setFormState({
                        ...formState,
                        payment: { ...formState.payment, organizer_name: e.target.value }
                      })}
                      className="h-9 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none focus:border-[#2b5263] bg-white font-normal"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-[9px] uppercase text-[#6e8591]">GSTIN</label>
                      <input
                        type="text"
                        disabled={!isEditing}
                        value={formState.payment?.gstin || ''}
                        onChange={e => setFormState({
                          ...formState,
                          payment: { ...formState.payment, gstin: e.target.value }
                        })}
                        className="h-9 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none focus:border-[#2b5263] bg-white font-normal"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[9px] uppercase text-[#6e8591]">Account Type</label>
                      <select
                        disabled={!isEditing}
                        value={formState.payment?.account_type || 'Current'}
                        onChange={e => setFormState({
                          ...formState,
                          payment: { ...formState.payment, account_type: e.target.value }
                        })}
                        className="h-9 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none focus:border-[#2b5263] bg-white font-normal"
                      >
                        <option>Current</option>
                        <option>Savings</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-[9px] uppercase text-[#6e8591]">Account Number</label>
                      <input
                        type="text"
                        disabled={!isEditing}
                        value={formState.payment?.account_number || ''}
                        onChange={e => setFormState({
                          ...formState,
                          payment: { ...formState.payment, account_number: e.target.value }
                        })}
                        className="h-9 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none focus:border-[#2b5263] bg-white font-normal"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[9px] uppercase text-[#6e8591]">IFSC Code</label>
                      <input
                        type="text"
                        disabled={!isEditing}
                        value={formState.payment?.ifsc || ''}
                        onChange={e => setFormState({
                          ...formState,
                          payment: { ...formState.payment, ifsc: e.target.value }
                        })}
                        className="h-9 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none focus:border-[#2b5263] bg-white font-normal"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 pt-2 border-t border-[#edf1f4]">
                  <label className="flex items-center gap-2 text-slate-850 cursor-pointer">
                    <input 
                      type="checkbox"
                      disabled={!isEditing}
                      checked={formState.is_featured}
                      onChange={e => setFormState({ ...formState, is_featured: e.target.checked })}
                      className="rounded text-sky-500 focus:ring-sky-500"
                    />
                    <div>
                      <span className="font-bold text-xs block text-[#213844]">Featured Event listing</span>
                      <span className="text-[9px] text-[#7b8f9c] font-semibold">Pin to landing carousel</span>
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
                      <span className="font-bold text-xs block text-[#213844]">Pause Ticket Sales</span>
                      <span className="text-[9px] text-[#7b8f9c] font-semibold">Temporarily freeze reservation locks</span>
                    </div>
                  </label>
                </div>
              </div>
            )}

            {/* Artists & FAQs Tab */}
            {editorTab === 'artists-faqs' && (
              <div className="space-y-5">
                {/* Artists Section */}
                <div className="space-y-3">
                  <div className="flex justify-between items-center pb-1.5 border-b border-[#edf1f4]">
                    <span className="text-[10px] font-bold text-[#6e8591] uppercase tracking-wider">Lineup & Artists</span>
                    {isEditing && (
                      <button
                        type="button"
                        onClick={() => {
                          setFormState((prev: any) => ({
                            ...prev,
                            artists: [...(prev.artists || []), { name: '', image_url: '', description: '' }]
                          }));
                        }}
                        className="text-[10px] font-bold text-[#1f68b3] hover:underline cursor-pointer bg-transparent border-none"
                      >
                        + Add Artist
                      </button>
                    )}
                  </div>

                  <div className="space-y-3">
                    {(formState.artists || []).map((artist: any, idx: number) => (
                      <div key={idx} className="p-4 bg-[#f8fbfd] border border-[#dce4e9] rounded-sm space-y-3 relative">
                        {isEditing && (
                          <button
                            type="button"
                            onClick={() => {
                              setFormState((prev: any) => ({
                                ...prev,
                                artists: prev.artists.filter((_: any, i: number) => i !== idx)
                              }));
                            }}
                            className="absolute right-2 top-2 p-1 text-[#c84d4d] hover:bg-[#fff5f5] rounded-sm"
                          >
                            <Trash className="w-4 h-4" />
                          </button>
                        )}

                        <div className="grid grid-cols-4 gap-2">
                          <div className="col-span-2">
                            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[#6e8591]">Artist Name</label>
                            <input
                              type="text"
                              disabled={!isEditing}
                              value={artist.name || ''}
                              onChange={e => {
                                const updated = [...formState.artists];
                                updated[idx] = { ...artist, name: e.target.value };
                                setFormState({ ...formState, artists: updated });
                              }}
                              className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none focus:border-[#2b5263] bg-white font-normal"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[#6e8591]">Order No.</label>
                            <input
                              type="number"
                              min="1"
                              disabled={!isEditing}
                              placeholder="1"
                              value={artist.order_number ?? (idx + 1)}
                              onChange={e => {
                                const updated = [...formState.artists];
                                updated[idx] = { ...artist, order_number: parseInt(e.target.value, 10) || 0 };
                                setFormState({ ...formState, artists: updated });
                              }}
                              className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none focus:border-[#2b5263] bg-white font-normal"
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[#6e8591]">Artist Image</label>
                            <input
                              type="file"
                              id={`upload-artist-${idx}`}
                              accept="image/*"
                              className="hidden"
                              onChange={e => {
                                const f = e.target.files?.[0];
                                if (f) void handleArtistImageUpload(idx, f);
                                e.currentTarget.value = '';
                              }}
                            />
                            <div className="flex items-center gap-2 mt-1">
                              {artist.image_url ? (
                                <div className="relative w-10 h-10 rounded-full overflow-hidden border border-[#d4dbe0]">
                                  <img src={artist.image_url} alt={artist.name} className="w-full h-full object-cover" />
                                </div>
                              ) : (
                                <div className="w-10 h-10 border border-dashed border-[#d4dbe0] bg-[#fbfcfd] flex items-center justify-center text-[9px] text-[#7f96a2] rounded-full font-semibold">
                                  No Image
                                </div>
                              )}
                              {isEditing && (
                                <button
                                  type="button"
                                  disabled={!!uploading[`artist-${idx}`]}
                                  onClick={() => document.getElementById(`upload-artist-${idx}`)?.click()}
                                  className="text-[10px] text-[#1f68b3] hover:underline cursor-pointer bg-transparent border-none disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                  {uploading[`artist-${idx}`] ? 'Uploading...' : 'Upload'}
                                </button>
                              )}
                            </div>
                          </div>
                        </div>

                        <div>
                          <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[#6e8591]">Bio / Description</label>
                          <textarea
                            disabled={!isEditing}
                            value={artist.description || ''}
                            onChange={e => {
                              const updated = [...formState.artists];
                              updated[idx] = { ...artist, description: e.target.value };
                              setFormState({ ...formState, artists: updated });
                            }}
                            className="w-full rounded-sm border border-[#d4dbe0] p-2 text-xs outline-none transition focus:border-[#2b5263] bg-white h-16 font-normal"
                          />
                        </div>
                      </div>
                    ))}
                    {(formState.artists || []).length === 0 && (
                      <span className="text-[10px] text-[#7b8f9c] italic block">No lineup artists defined.</span>
                    )}
                  </div>
                </div>

                {/* FAQs Section */}
                <div className="space-y-3 pt-3 border-t border-[#edf1f4]">
                  <div className="flex justify-between items-center pb-1.5 border-b border-[#edf1f4]">
                    <span className="text-[10px] font-bold text-[#6e8591] uppercase tracking-wider">Frequently Asked Questions (FAQ)</span>
                    {isEditing && (
                      <button
                        type="button"
                        onClick={() => {
                          setFormState((prev: any) => ({
                            ...prev,
                            faqs: [...(prev.faqs || []), { question: '', answer: '' }]
                          }));
                        }}
                        className="text-[10px] font-bold text-[#1f68b3] hover:underline cursor-pointer bg-transparent border-none"
                      >
                        + Add FAQ
                      </button>
                    )}
                  </div>

                  <div className="space-y-3">
                    {(formState.faqs || []).map((faq: any, idx: number) => (
                      <div key={idx} className="p-4 bg-[#f8fbfd] border border-[#dce4e9] rounded-sm space-y-2 relative">
                        {isEditing && (
                          <button
                            type="button"
                            onClick={() => {
                              setFormState((prev: any) => ({
                                ...prev,
                                faqs: prev.faqs.filter((_: any, i: number) => i !== idx)
                              }));
                            }}
                            className="absolute right-2 top-2 p-1 text-[#c84d4d] hover:bg-[#fff5f5] rounded-sm"
                          >
                            <Trash className="w-4 h-4" />
                          </button>
                        )}

                        <div>
                          <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[#6e8591]">Question</label>
                          <input
                            type="text"
                            disabled={!isEditing}
                            value={faq.question || ''}
                            onChange={e => {
                              const updated = [...formState.faqs];
                              updated[idx] = { ...faq, question: e.target.value };
                              setFormState({ ...formState, faqs: updated });
                            }}
                            className="h-10 w-full rounded-sm border border-[#d4dbe0] px-3 text-xs outline-none focus:border-[#2b5263] bg-white font-normal"
                          />
                        </div>

                        <div>
                          <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[#6e8591]">Answer</label>
                          <textarea
                            disabled={!isEditing}
                            value={faq.answer || ''}
                            onChange={e => {
                              const updated = [...formState.faqs];
                              updated[idx] = { ...faq, answer: e.target.value };
                              setFormState({ ...formState, faqs: updated });
                            }}
                            className="w-full rounded-sm border border-[#d4dbe0] p-2 text-xs outline-none transition focus:border-[#2b5263] bg-white h-16 font-normal"
                          />
                        </div>
                      </div>
                    ))}
                    {(formState.faqs || []).length === 0 && (
                      <span className="text-[10px] text-[#7b8f9c] italic block">No FAQ items defined.</span>
                    )}
                  </div>
                </div>

              </div>
            )}

            {/* QR Confirmation Tab */}
            {editorTab === 'qr' && (
              <div className="space-y-4">
                <div className="p-4 bg-[#f8fbfd] border border-[#dce4e9] rounded-sm space-y-3">
                  <div className="flex justify-between items-center border-b border-[#edf1f4] pb-1.5">
                    <span className="text-[10px] font-bold text-[#6e8591] uppercase tracking-wider">
                      QR Confirmation Template
                    </span>
                  </div>
                  
                  <div className="space-y-1.5">
                    <label className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-[#6e8591]">Template Image</label>
                    <input
                      type="file"
                      id="upload-qr-template"
                      accept="image/*"
                      className="hidden"
                      onChange={e => {
                        const f = e.target.files?.[0];
                        if (f) void handleMediaUpload('qr_template', f);
                        e.currentTarget.value = '';
                      }}
                    />
                    <div className="flex flex-col gap-3 mt-2">
                      {formState.qr_template_url ? (
                        <div className="relative w-full max-w-sm rounded-sm overflow-hidden border border-[#d4dbe0]">
                          <img src={formState.qr_template_url} alt="QR Template" className="w-full object-cover" />
                        </div>
                      ) : (
                        <div className="w-full h-32 border border-dashed border-[#d4dbe0] bg-[#fbfcfd] flex items-center justify-center text-xs text-[#7f96a2] rounded-sm font-semibold">
                          No QR Template Uploaded
                        </div>
                      )}
                      {isEditing && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => document.getElementById('upload-qr-template')?.click()}
                            className="px-3 py-1.5 bg-[#264755] hover:bg-[#203e4b] text-white rounded-sm text-xs font-semibold cursor-pointer"
                          >
                            {uploading['qr_template'] ? 'Uploading...' : formState.qr_template_url ? 'Replace Image' : 'Upload Image'}
                          </button>
                          {formState.qr_template_url && (
                            <button
                              type="button"
                              onClick={() => setFormState((prev: any) => ({ ...prev, qr_template_url: '' }))}
                              className="px-3 py-1.5 bg-[#c84d4d] hover:bg-[#b54141] text-white rounded-sm text-xs font-semibold cursor-pointer"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="mt-3 text-[10px] text-[#7b8f9c] leading-relaxed">
                      <p>Upload a custom template for WhatsApp ticket confirmations. If no template is uploaded, the default plain QR code will be sent.</p>
                      <p><strong>Note:</strong> The white box for the QR code placement must be located exactly at X:255, Y:435 with a size of 569x569.</p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Footer Control Actions */}
            <div className="pt-4 border-t border-[#edf1f4] flex gap-2 shrink-0">
              {isEditing ? (
                <>
                  <button 
                    type="button"
                    onClick={handleSave}
                    disabled={saving}
                    className="flex-1 py-2.5 bg-[#264755] hover:bg-[#203e4b] text-white rounded-sm font-semibold flex items-center justify-center gap-1.5 transition-all shadow-sm cursor-pointer text-sm disabled:opacity-50"
                  >
                    {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Save
                  </button>
                  <button 
                    type="button" 
                    onClick={() => {
                      if (isCreating) setIsCreating(false);
                      else setIsEditing(false);
                    }}
                    className="flex-1 py-2.5 border border-[#d4dbe0] text-[#506774] hover:bg-[#f6f9fb] rounded-sm font-semibold transition-all cursor-pointer text-sm"
                  >
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  <button 
                    type="button" 
                    onClick={() => setIsEditing(true)}
                    className="flex-1 py-2.5 bg-[#264755] hover:bg-[#203e4b] text-white rounded-sm font-semibold flex items-center justify-center gap-1.5 transition-all shadow-sm cursor-pointer text-sm"
                  >
                    <Edit2 className="w-4 h-4" /> Edit Event
                  </button>
                  <button 
                    type="button" 
                    onClick={(e) => handleDelete(activeEvent.id, e)}
                    className="flex-1 py-2.5 bg-red-600 hover:bg-red-700 text-white rounded-sm font-semibold flex items-center justify-center gap-1.5 transition-all shadow-sm cursor-pointer text-sm"
                  >
                    <Trash2 className="w-4 h-4" /> Delete Event
                  </button>
                </>
              )}
            </div>

          </form>
        </aside>
      )}

    </div>
  );
}
