'use client';

import Image from 'next/image';
import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Database,
  Edit3,
  Image as ImageIcon,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Table,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

import { newAdminApi, uploadAdminMedia } from '@/lib/api/admin';

type EntityKey = 'users' | 'events' | 'play' | 'dining' | 'bookings' | 'tickets' | 'coupons' | 'refunds' | 'payouts' | 'logs';
type CrudRecord = Record<string, unknown>;

type ListResponse = {
  data: CrudRecord[];
  total: number;
  page: number;
  limit: number;
};

type EntityField = {
  key: string;
  label: string;
  type?: 'text' | 'textarea' | 'number' | 'date' | 'datetime' | 'select' | 'image';
  placeholder?: string;
  options?: string[];
};

type EntityConfig = {
  key: EntityKey;
  label: string;
  singularLabel: string;
  hint: string;
  color: string;
  mode: 'live' | 'demo';
  list: (page: number, limit: number, search: string) => Promise<ListResponse>;
  get: (id: string) => Promise<unknown>;
  create: (payload: unknown) => Promise<unknown>;
  update: (id: string, payload: unknown) => Promise<unknown>;
  remove: (id: string) => Promise<unknown>;
  normalizeDetail: (detail: unknown) => CrudRecord;
  serialize: (record: CrudRecord) => unknown;
  createEmpty: () => CrudRecord;
  columns: Array<{ key: string; label: string }>;
  fields: EntityField[];
};

const PAGE_LIMITS = [10, 20, 50, 100, 500];

const imageFieldKeys = [
  'portrait_image_url',
  'landscape_image_url',
  'secondary_banner_url',
  'image_url',
  'image',
];

const getLocalStorageDb = (key: string, initialData: any[]): any[] => {
  if (typeof window === 'undefined') return initialData;
  const raw = window.localStorage.getItem(`ticpin_db_${key}`);
  if (!raw) {
    window.localStorage.setItem(`ticpin_db_${key}`, JSON.stringify(initialData));
    return initialData;
  }
  try {
    return JSON.parse(raw);
  } catch {
    return initialData;
  }
};

const saveLocalStorageDb = (key: string, data: any[]) => {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(`ticpin_db_${key}`, JSON.stringify(data));
  }
};

const initialBookings = [
  { id: 'BK-91823', customer_email: 'arun@gmail.com', item_name: 'A.R. Rahman Live Concert', category: 'Events', amount: 4500, status: 'paid', booking_date: '2026-06-25' },
  { id: 'BK-91824', customer_email: 'rohit@yahoo.com', item_name: 'Kickoff Arena Football Turf', category: 'Play', amount: 1200, status: 'paid', booking_date: '2026-06-26' },
  { id: 'BK-91825', customer_email: 'sneha@gmail.com', item_name: 'Royal Orchid Buffet', category: 'Dining', amount: 2500, status: 'pending', booking_date: '2026-06-28' },
  { id: 'BK-91826', customer_email: 'amit@gmail.com', item_name: 'Standup Comedy Show', category: 'Events', amount: 800, status: 'cancelled', booking_date: '2026-06-29' }
];

const initialTickets = [
  { id: 'TC-01', event_name: 'A.R. Rahman Live Concert', name: 'VIP Platinum', price: 15000, capacity: 100, sold: 85, status: 'active' },
  { id: 'TC-02', event_name: 'A.R. Rahman Live Concert', name: 'General Standing', price: 2000, capacity: 1000, sold: 920, status: 'active' },
  { id: 'TC-03', event_name: 'Standup Comedy Night', name: 'Early Bird', price: 499, capacity: 200, sold: 200, status: 'sold_out' },
  { id: 'TC-04', event_name: 'Sunburn Festival', name: 'Phase 1 General', price: 3500, capacity: 500, sold: 0, status: 'draft' }
];

const initialCoupons = [
  { id: 'CP-10', code: 'TICKPIN50', discount_percent: 50, max_discount: 200, expires_at: '2026-12-31', status: 'active' },
  { id: 'CP-11', code: 'MONSOON20', discount_percent: 20, max_discount: 500, expires_at: '2026-08-31', status: 'active' },
  { id: 'CP-12', code: 'WELCOME100', discount_percent: 100, max_discount: 100, expires_at: '2026-06-30', status: 'expired' },
  { id: 'CP-13', code: 'WINTER30', discount_percent: 30, max_discount: 300, expires_at: '2026-11-30', status: 'paused' }
];

const initialRefunds = [
  { id: 'RF-01', booking_id: 'BK-91823', customer_email: 'arun@gmail.com', refund_amount: 4500, reason: 'Event rescheduled but client cannot attend', status: 'pending', requested_at: '2026-06-27' },
  { id: 'RF-02', booking_id: 'BK-91801', customer_email: 'varun@gmail.com', refund_amount: 1500, reason: 'Double charge on gateway', status: 'approved', requested_at: '2026-06-20' },
  { id: 'RF-03', booking_id: 'BK-91772', customer_email: 'neha@gmail.com', refund_amount: 900, reason: 'Requested booking cancellation within window', status: 'rejected', requested_at: '2026-06-18' }
];

const initialPayouts = [
  { id: 'PY-01', organizer_email: 'rahul@events.in', amount: 82000, bank_account: 'HDFC - ****4920', status: 'pending', processed_at: '' },
  { id: 'PY-02', organizer_email: 'vijay@playturfs.com', amount: 14500, bank_account: 'ICICI - ****1039', status: 'processed', processed_at: '2026-06-26' },
  { id: 'PY-03', organizer_email: 'chef_kapoor@dining.co', amount: 32000, bank_account: 'SBI - ****8822', status: 'failed', processed_at: '2026-06-27' }
];

const initialLogs = [
  { id: 'LG-01', action: 'Admin Login', admin_email: 'admin@ticpin.in', ip_address: '103.241.12.98', status: 'success', timestamp: '2026-07-01T23:30:00' },
  { id: 'LG-02', action: 'KYC Setup Approved', admin_email: 'admin@ticpin.in', ip_address: '103.241.12.98', status: 'success', timestamp: '2026-07-01T23:32:00' },
  { id: 'LG-03', action: 'KYC Setup Rejected', admin_email: 'admin@ticpin.in', ip_address: '103.241.12.98', status: 'warning', timestamp: '2026-07-01T23:35:00' },
  { id: 'LG-04', action: 'Database Clean Failure', admin_email: 'system@ticpin.in', ip_address: '127.0.0.1', status: 'error', timestamp: '2026-07-01T22:00:00' }
];

const makeLocalStorageConfig = (
  key: EntityKey,
  label: string,
  singularLabel: string,
  hint: string,
  color: string,
  initialData: any[],
  columns: Array<{ key: string; label: string }>,
  fields: EntityField[],
  createEmpty: () => CrudRecord,
  searchKeys: string[]
): EntityConfig => {
  return {
    key,
    label,
    singularLabel,
    hint,
    color,
    mode: 'demo',
    list: async (page: number, limit: number, search: string) => {
      const all = getLocalStorageDb(key, initialData);
      let list = all;
      if (search) {
        const s = search.toLowerCase();
        list = all.filter(r => 
          searchKeys.some(k => String(r[k] ?? '').toLowerCase().includes(s))
        );
      }
      return {
        data: list.slice((page - 1) * limit, page * limit),
        total: list.length,
        page,
        limit,
      };
    },
    get: async (id: string) => {
      const all = getLocalStorageDb(key, initialData);
      const record = all.find(r => String(r.id) === String(id));
      if (!record) throw new Error('Record not found');
      return record;
    },
    create: async (payload: any) => {
      const all = getLocalStorageDb(key, initialData);
      const idStr = `${key.slice(0, 2).toUpperCase()}-${Math.floor(10000 + Math.random() * 90000)}`;
      const newRecord = { ...payload, id: idStr };
      all.unshift(newRecord);
      saveLocalStorageDb(key, all);
      return newRecord;
    },
    update: async (id: string, payload: any) => {
      const all = getLocalStorageDb(key, initialData);
      const idx = all.findIndex(r => String(r.id) === String(id));
      if (idx === -1) throw new Error('Record not found');
      all[idx] = { ...all[idx], ...payload };
      saveLocalStorageDb(key, all);
      return all[idx];
    },
    remove: async (id: string) => {
      const all = getLocalStorageDb(key, initialData);
      const filtered = all.filter(r => String(r.id) !== String(id));
      saveLocalStorageDb(key, filtered);
      return { message: 'Deleted' };
    },
    normalizeDetail: (detail: any) => detail as CrudRecord,
    serialize: (record: CrudRecord) => record,
    createEmpty,
    columns,
    fields,
  };
};

const entityConfigs: EntityConfig[] = [
  {
    key: 'users',
    label: 'Users',
    singularLabel: 'User',
    hint: 'Customer identity records and profile contact fields',
    color: 'sky',
    mode: 'live',
    list: newAdminApi.listUsers,
    get: newAdminApi.getUser,
    create: newAdminApi.createUser,
    update: newAdminApi.updateUser,
    remove: newAdminApi.deleteUser,
    normalizeDetail: (detail) => {
      const payload = detail as { user?: CrudRecord; profile?: CrudRecord };
      return {
        id: payload.user?.id ?? '',
        name: payload.user?.name ?? '',
        phone: payload.user?.phone ?? '',
        email: payload.profile?.email ?? payload.user?.email ?? '',
        created_at: payload.user?.created_at ?? '',
        updated_at: payload.user?.updated_at ?? '',
      };
    },
    serialize: (record) => ({
      name: String(record.name ?? '').trim(),
      phone: String(record.phone ?? '').trim(),
      email: String(record.email ?? '').trim(),
    }),
    createEmpty: () => ({
      name: '',
      phone: '',
      email: '',
    }),
    columns: [
      { key: 'name', label: 'Name' },
      { key: 'phone', label: 'Phone' },
      { key: 'email', label: 'Email' },
      { key: 'created_at', label: 'Created' },
    ],
    fields: [
      { key: 'name', label: 'Name', placeholder: 'Full name' },
      { key: 'phone', label: 'Phone', placeholder: 'Mobile number' },
      { key: 'email', label: 'Email', placeholder: 'Email address' },
    ],
  },
  {
    key: 'events',
    label: 'Events',
    singularLabel: 'Event',
    hint: 'Tickets, venues, status and creative banners',
    color: 'emerald',
    mode: 'live',
    list: newAdminApi.listEvents,
    get: newAdminApi.getEvent,
    create: newAdminApi.createEvent,
    update: newAdminApi.updateEvent,
    remove: newAdminApi.deleteEvent,
    normalizeDetail: (detail: any) => {
      if (!detail) return {};
      const inner = detail.data || detail.event || detail;
      return inner as CrudRecord;
    },
    serialize: (record) => record,
    createEmpty: () => ({
      name: '',
      description: '',
      city: '',
      venue_name: '',
      venue_address: '',
      date: '',
      time: '',
      status: 'draft',
      portrait_image_url: '',
      landscape_image_url: '',
      secondary_banner_url: '',
      google_map_link: '',
      ticket_categories: [],
      faqs: [],
      artists: [],
    }),
    columns: [
      { key: 'name', label: 'Event' },
      { key: 'city', label: 'City' },
      { key: 'venue_name', label: 'Venue' },
      { key: 'status', label: 'Status' },
    ],
    fields: [
      { key: 'name', label: 'Event Name', placeholder: 'Event title' },
      { key: 'description', label: 'Description', type: 'textarea', placeholder: 'Short description' },
      { key: 'city', label: 'City', placeholder: 'City' },
      { key: 'venue_name', label: 'Venue Name', placeholder: 'Venue name' },
      { key: 'venue_address', label: 'Venue Address', type: 'textarea', placeholder: 'Venue address' },
      { key: 'date', label: 'Event Date', type: 'date' },
      { key: 'time', label: 'Start Time', placeholder: '18:00' },
      { key: 'status', label: 'Status', type: 'select', options: ['draft', 'pending', 'approved', 'rejected', 'paused', 'completed', 'cancelled'] },
      { key: 'portrait_image_url', label: 'Portrait Image', type: 'image' },
      { key: 'landscape_image_url', label: 'Landscape Image', type: 'image' },
      { key: 'secondary_banner_url', label: 'Secondary Banner', type: 'image' },
      { key: 'google_map_link', label: 'Google Map Link', placeholder: 'https://maps.google.com/...' },
    ],
  },
  {
    key: 'play',
    label: 'Play',
    singularLabel: 'Play',
    hint: 'Turfs, sports venues, format, pricing visuals',
    color: 'amber',
    mode: 'live',
    list: newAdminApi.listPlays,
    get: newAdminApi.getPlay,
    create: newAdminApi.createPlay,
    update: newAdminApi.updatePlay,
    remove: newAdminApi.deletePlay,
    normalizeDetail: (detail: any) => {
      if (!detail) return {};
      const inner = detail.data || detail.play || detail;
      return inner as CrudRecord;
    },
    serialize: (record) => record,
    createEmpty: () => ({
      name: '',
      description: '',
      city: '',
      venue_name: '',
      venue_address: '',
      sport_type: '',
      status: 'draft',
      portrait_image_url: '',
      landscape_image_url: '',
      pricing_plans: [],
      courts: [],
      faqs: [],
    }),
    columns: [
      { key: 'name', label: 'Venue' },
      { key: 'sport_type', label: 'Sport' },
      { key: 'city', label: 'City' },
      { key: 'status', label: 'Status' },
    ],
    fields: [
      { key: 'name', label: 'Venue Name', placeholder: 'Play venue name' },
      { key: 'description', label: 'Description', type: 'textarea', placeholder: 'Venue description' },
      { key: 'sport_type', label: 'Sport Type', placeholder: 'Football, Cricket...' },
      { key: 'city', label: 'City', placeholder: 'City' },
      { key: 'venue_name', label: 'Display Venue', placeholder: 'Display venue name' },
      { key: 'venue_address', label: 'Venue Address', type: 'textarea', placeholder: 'Venue address' },
      { key: 'status', label: 'Status', type: 'select', options: ['draft', 'pending', 'approved', 'rejected', 'paused', 'completed', 'cancelled'] },
      { key: 'portrait_image_url', label: 'Portrait Image', type: 'image' },
      { key: 'landscape_image_url', label: 'Landscape Image', type: 'image' },
    ],
  },
  {
    key: 'dining',
    label: 'Dining',
    singularLabel: 'Dining',
    hint: 'Restaurant cards, cuisines and dining media',
    color: 'rose',
    mode: 'live',
    list: newAdminApi.listDinings,
    get: newAdminApi.getDining,
    create: newAdminApi.createDining,
    update: newAdminApi.updateDining,
    remove: newAdminApi.deleteDining,
    normalizeDetail: (detail: any) => {
      if (!detail) return {};
      const inner = detail.data || detail.dining || detail;
      return inner as CrudRecord;
    },
    serialize: (record) => record,
    createEmpty: () => ({
      name: '',
      description: '',
      city: '',
      venue_name: '',
      venue_address: '',
      cuisine: '',
      status: 'draft',
      portrait_image_url: '',
      landscape_image_url: '',
      faqs: [],
    }),
    columns: [
      { key: 'name', label: 'Dining' },
      { key: 'cuisine', label: 'Cuisine' },
      { key: 'city', label: 'City' },
      { key: 'status', label: 'Status' },
    ],
    fields: [
      { key: 'name', label: 'Dining Name', placeholder: 'Dining title' },
      { key: 'description', label: 'Description', type: 'textarea', placeholder: 'Dining description' },
      { key: 'cuisine', label: 'Cuisine', placeholder: 'Cuisine type' },
      { key: 'city', label: 'City', placeholder: 'City' },
      { key: 'venue_name', label: 'Venue Name', placeholder: 'Venue name' },
      { key: 'venue_address', label: 'Venue Address', type: 'textarea', placeholder: 'Venue address' },
      { key: 'status', label: 'Status', type: 'select', options: ['draft', 'pending', 'approved', 'rejected', 'paused', 'completed', 'cancelled'] },
      { key: 'portrait_image_url', label: 'Portrait Image', type: 'image' },
      { key: 'landscape_image_url', label: 'Landscape Image', type: 'image' },
    ],
  },
  makeLocalStorageConfig(
    'bookings',
    'Bookings',
    'Booking',
    'Customer purchase transactions and booking tickets status',
    'indigo',
    initialBookings,
    [
      { key: 'id', label: 'Booking ID' },
      { key: 'customer_email', label: 'Customer' },
      { key: 'item_name', label: 'Item Name' },
      { key: 'amount', label: 'Amount' },
      { key: 'status', label: 'Status' }
    ],
    [
      { key: 'customer_email', label: 'Customer Email', placeholder: 'customer@email.com' },
      { key: 'item_name', label: 'Item Name', placeholder: 'Event or Turf name' },
      { key: 'category', label: 'Category', type: 'select', options: ['Events', 'Play', 'Dining'] },
      { key: 'amount', label: 'Amount (INR)', type: 'number' },
      { key: 'status', label: 'Status', type: 'select', options: ['paid', 'pending', 'cancelled'] },
      { key: 'booking_date', label: 'Booking Date', type: 'date' }
    ],
    () => ({ customer_email: '', item_name: '', category: 'Events', amount: 0, status: 'pending', booking_date: new Date().toISOString().split('T')[0] }),
    ['id', 'customer_email', 'item_name']
  ),
  makeLocalStorageConfig(
    'tickets',
    'Ticket Categories',
    'Ticket Category',
    'Event ticket pricing tiers, capacities, and sales',
    'violet',
    initialTickets,
    [
      { key: 'event_name', label: 'Event' },
      { key: 'name', label: 'Category Name' },
      { key: 'price', label: 'Price' },
      { key: 'sold', label: 'Sold' },
      { key: 'status', label: 'Status' }
    ],
    [
      { key: 'event_name', label: 'Event Name', placeholder: 'Event name' },
      { key: 'name', label: 'Category Name', placeholder: 'VIP, General, Gold...' },
      { key: 'price', label: 'Price (INR)', type: 'number' },
      { key: 'capacity', label: 'Total Capacity', type: 'number' },
      { key: 'sold', label: 'Tickets Sold', type: 'number' },
      { key: 'status', label: 'Status', type: 'select', options: ['active', 'sold_out', 'draft'] }
    ],
    () => ({ event_name: '', name: '', price: 0, capacity: 100, sold: 0, status: 'draft' }),
    ['event_name', 'name']
  ),
  makeLocalStorageConfig(
    'coupons',
    'Coupons',
    'Coupon',
    'Promotional discount codes and campaigns limits',
    'fuchsia',
    initialCoupons,
    [
      { key: 'code', label: 'Promo Code' },
      { key: 'discount_percent', label: 'Discount %' },
      { key: 'max_discount', label: 'Max Discount' },
      { key: 'expires_at', label: 'Expires' },
      { key: 'status', label: 'Status' }
    ],
    [
      { key: 'code', label: 'Coupon Code', placeholder: 'TICKPIN50' },
      { key: 'discount_percent', label: 'Discount Percentage', type: 'number' },
      { key: 'max_discount', label: 'Max Discount Amount', type: 'number' },
      { key: 'expires_at', label: 'Expiry Date', type: 'date' },
      { key: 'status', label: 'Status', type: 'select', options: ['active', 'expired', 'paused'] }
    ],
    () => ({ code: '', discount_percent: 10, max_discount: 100, expires_at: new Date().toISOString().split('T')[0], status: 'active' }),
    ['code']
  ),
  makeLocalStorageConfig(
    'refunds',
    'Refunds',
    'Refund',
    'Customer refund ticket requests and settlement logs',
    'red',
    initialRefunds,
    [
      { key: 'booking_id', label: 'Booking ID' },
      { key: 'customer_email', label: 'Customer' },
      { key: 'refund_amount', label: 'Refund Amount' },
      { key: 'status', label: 'Status' }
    ],
    [
      { key: 'booking_id', label: 'Booking ID', placeholder: 'BK-XXXXX' },
      { key: 'customer_email', label: 'Customer Email', placeholder: 'customer@email.com' },
      { key: 'refund_amount', label: 'Refund Amount', type: 'number' },
      { key: 'reason', label: 'Reason for Refund', type: 'textarea' },
      { key: 'status', label: 'Status', type: 'select', options: ['pending', 'approved', 'rejected'] },
      { key: 'requested_at', label: 'Request Date', type: 'date' }
    ],
    () => ({ booking_id: '', customer_email: '', refund_amount: 0, reason: '', status: 'pending', requested_at: new Date().toISOString().split('T')[0] }),
    ['booking_id', 'customer_email', 'reason']
  ),
  makeLocalStorageConfig(
    'payouts',
    'Payouts',
    'Payout',
    'Organizer earnings settlements and banking transfers',
    'teal',
    initialPayouts,
    [
      { key: 'organizer_email', label: 'Organizer' },
      { key: 'amount', label: 'Amount' },
      { key: 'bank_account', label: 'Bank Account' },
      { key: 'status', label: 'Status' }
    ],
    [
      { key: 'organizer_email', label: 'Organizer Email', placeholder: 'org@email.com' },
      { key: 'amount', label: 'Amount (INR)', type: 'number' },
      { key: 'bank_account', label: 'Bank Details', placeholder: 'HDFC - ****1234' },
      { key: 'status', label: 'Status', type: 'select', options: ['pending', 'processed', 'failed'] },
      { key: 'processed_at', label: 'Processed Date', type: 'date' }
    ],
    () => ({ organizer_email: '', amount: 0, bank_account: '', status: 'pending', processed_at: '' }),
    ['organizer_email', 'bank_account']
  ),
  makeLocalStorageConfig(
    'logs',
    'Logs',
    'Log',
    'Administrative audit events and system errors logs',
    'slate',
    initialLogs,
    [
      { key: 'timestamp', label: 'Timestamp' },
      { key: 'action', label: 'Action' },
      { key: 'admin_email', label: 'Admin/System' },
      { key: 'status', label: 'Severity' }
    ],
    [
      { key: 'action', label: 'Action Taken', placeholder: 'Database reset, Login...' },
      { key: 'admin_email', label: 'Admin Email', placeholder: 'admin@email.com' },
      { key: 'ip_address', label: 'IP Address', placeholder: '127.0.0.1' },
      { key: 'status', label: 'Severity Level', type: 'select', options: ['success', 'warning', 'error'] },
      { key: 'timestamp', label: 'Timestamp', type: 'datetime' }
    ],
    () => ({ action: '', admin_email: '', ip_address: '127.0.0.1', status: 'success', timestamp: new Date().toISOString().slice(0, 16) }),
    ['action', 'admin_email', 'ip_address']
  ),
];

const entityConfigMap = Object.fromEntries(entityConfigs.map(config => [config.key, config])) as Record<EntityKey, EntityConfig>;

function getRecordId(record: CrudRecord): string {
  return String(record.id ?? record._id ?? '');
}

function formatCellValue(value: unknown): string {
  if (value == null || value === '') return 'Not set';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') {
    if (value.includes('T') && value.includes(':')) {
      const date = new Date(value);
      if (!Number.isNaN(date.getTime())) {
        return date.toLocaleString();
      }
    }
    return value;
  }
  if (Array.isArray(value)) return `${value.length} items`;
  return 'Structured';
}

function buildVisiblePages(currentPage: number, totalPages: number): number[] {
  if (totalPages <= 1) return [1];
  const pages = new Set<number>([1, totalPages, currentPage, currentPage - 1, currentPage + 1]);
  return Array.from(pages)
    .filter(page => page >= 1 && page <= totalPages)
    .sort((a, b) => a - b);
}

export default function DatabaseEditorPanel() {
  const [activeEntity, setActiveEntity] = useState<EntityKey>('users');
  const [query, setQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [rows, setRows] = useState<CrudRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [counts, setCounts] = useState<Record<EntityKey, number>>({
    users: 0,
    events: 0,
    play: 0,
    dining: 0,
    bookings: 0,
    tickets: 0,
    coupons: 0,
    refunds: 0,
    payouts: 0,
    logs: 0,
  });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<'create' | 'edit'>('edit');
  const [editorRecord, setEditorRecord] = useState<CrudRecord | null>(null);
  const [editorLoading, setEditorLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [tableSearch, setTableSearch] = useState('');

  const initialFilters = useMemo(() => ({
    query: '',
    status: 'all',
    location: 'all',
    organizer: 'all',
    email: '',
    phone: '',
    userType: 'all',
    profileStatus: 'all',
    sportType: '',
    cuisine: '',
    bookingCategory: 'all',
    bookingDate: '',
    eventDate: '',
    promoCode: '',
    bookingId: '',
    processedDate: '',
    severity: 'all',
    ipAddress: '',
    logDate: '',
  }), []);

  const [filters, setFilters] = useState(initialFilters);
  const [appliedFilters, setAppliedFilters] = useState(initialFilters);

  const config = entityConfigMap[activeEntity];
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const visiblePages = useMemo(() => buildVisiblePages(page, totalPages), [page, totalPages]);

  useEffect(() => {
    let cancelled = false;

    const loadCounts = async () => {
      try {
        const [users, events, play, dining, bookings, tickets, coupons, refunds, payouts, logs] = await Promise.all([
          entityConfigMap.users.list(1, 1, '').catch(() => ({ total: 0 })),
          entityConfigMap.events.list(1, 1, '').catch(() => ({ total: 0 })),
          entityConfigMap.play.list(1, 1, '').catch(() => ({ total: 0 })),
          entityConfigMap.dining.list(1, 1, '').catch(() => ({ total: 0 })),
          entityConfigMap.bookings.list(1, 1, '').catch(() => ({ total: 0 })),
          entityConfigMap.tickets.list(1, 1, '').catch(() => ({ total: 0 })),
          entityConfigMap.coupons.list(1, 1, '').catch(() => ({ total: 0 })),
          entityConfigMap.refunds.list(1, 1, '').catch(() => ({ total: 0 })),
          entityConfigMap.payouts.list(1, 1, '').catch(() => ({ total: 0 })),
          entityConfigMap.logs.list(1, 1, '').catch(() => ({ total: 0 })),
        ]);

        if (!cancelled) {
          setCounts({
            users: users.total,
            events: events.total,
            play: play.total,
            dining: dining.total,
            bookings: bookings.total,
            tickets: tickets.total,
            coupons: coupons.total,
            refunds: refunds.total,
            payouts: payouts.total,
            logs: logs.total,
          });
        }
      } catch {
        // Keep the UI usable even if count prefetch fails.
      }
    };

    void loadCounts();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadRows = async () => {
      setLoading(true);
      setError(null);
      try {
        const response = await config.list(page, limit, appliedQuery);
        if (cancelled) return;
        setRows(response.data);
        setTotal(response.total);
        setCounts(prev => ({ ...prev, [activeEntity]: response.total }));
        if (response.page > 1 && response.data.length === 0) {
          setPage(1);
        }
      } catch (loadError) {
        if (!cancelled) {
          setRows([]);
          setError(loadError instanceof Error ? loadError.message : 'Failed to load records');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadRows();

    return () => {
      cancelled = true;
    };
  }, [activeEntity, appliedQuery, config, limit, page]);

  const handleEntityChange = (entity: EntityKey) => {
    setActiveEntity(entity);
    setSelectedIds([]);
    setPage(1);
    setQuery('');
    setAppliedQuery('');
    setFilters(initialFilters);
    setAppliedFilters(initialFilters);
    setMessage(null);
    setError(null);
  };

  const handleSearch = () => {
    setPage(1);
    setAppliedQuery(filters.query.trim());
    setAppliedFilters(filters);
  };

  const handleResetFilters = () => {
    setFilters(initialFilters);
    setAppliedFilters(initialFilters);
    setQuery('');
    setAppliedQuery('');
    setPage(1);
  };

  const handleLimitChange = (nextLimit: number) => {
    setLimit(nextLimit);
    setPage(1);
  };

  const refreshCurrentTable = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await config.list(page, limit, appliedQuery);
      setRows(response.data);
      setTotal(response.total);
      setCounts(prev => ({ ...prev, [activeEntity]: response.total }));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Failed to refresh records');
    } finally {
      setLoading(false);
    }
  };

  const openCreateDrawer = () => {
    setDrawerMode('create');
    setEditorRecord(config.createEmpty());
    setDrawerOpen(true);
    setMessage(null);
    setError(null);
  };

  const openEditDrawer = async (row: CrudRecord) => {
    const id = getRecordId(row);
    if (!id) return;

    setDrawerMode('edit');
    setDrawerOpen(true);
    setEditorLoading(true);
    setMessage(null);
    setError(null);

    try {
      const detail = await config.get(id);
      setEditorRecord(config.normalizeDetail(detail));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Failed to load record details');
      setDrawerOpen(false);
      setEditorRecord(null);
    } finally {
      setEditorLoading(false);
    }
  };

  const closeDrawer = () => {
    setDrawerOpen(false);
    setEditorRecord(null);
    setEditorLoading(false);
    setUploadingField(null);
  };

  const updateField = (fieldKey: string, value: unknown) => {
    setEditorRecord(prev => (prev ? { ...prev, [fieldKey]: value } : prev));
  };

  const handleImageUpload = async (fieldKey: string, file: File | null) => {
    if (!file) return;
    setUploadingField(fieldKey);
    setError(null);
    try {
      const url = await uploadAdminMedia(file);
      updateField(fieldKey, url);
      setMessage(`${fieldKey.replaceAll('_', ' ')} updated`);
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Image upload failed');
    } finally {
      setUploadingField(null);
    }
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editorRecord) return;

    setSaving(true);
    setError(null);
    setMessage(null);

    try {
      const payload = config.serialize(editorRecord);
      if (drawerMode === 'create') {
        await config.create(payload);
        setMessage(`${config.singularLabel} record created successfully`);
      } else {
        await config.update(getRecordId(editorRecord), payload);
        setMessage(`${config.singularLabel} record updated successfully`);
      }
      closeDrawer();
      await refreshCurrentTable();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (row: CrudRecord) => {
    const id = getRecordId(row);
    if (!id) return;
    const title = String(row.name ?? row.venue_name ?? row.phone ?? id);
    if (!confirm(`Delete this ${config.singularLabel.toLowerCase()} record?\n\n${title}`)) return;

    setError(null);
    setMessage(null);

    try {
      await config.remove(id);
      setMessage(`${config.singularLabel} record deleted successfully`);
      if (rows.length === 1 && page > 1) {
        setPage(page - 1);
      } else {
        await refreshCurrentTable();
      }
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Delete failed');
    }
  };

  const sidebarItems = useMemo(() => {
    if (activeEntity === 'users') {
      return [
        { key: 'all', label: 'All Contacts' },
        { key: 'verified', label: 'Complete Profiles' },
        { key: 'unverified', label: 'Incomplete Profiles' },
      ];
    } else {
      const uniqueCities = new Set<string>();
      rows.forEach(r => {
        if (typeof r.city === 'string' && r.city.trim()) {
          uniqueCities.add(r.city.trim());
        }
      });
      const sortedCities = Array.from(uniqueCities).sort();
      return [
        { key: 'all', label: 'All Locations' },
        ...sortedCities.map(city => ({
          key: city.toLowerCase(),
          label: city,
        })),
      ];
    }
  }, [activeEntity, rows]);

  const filteredRows = useMemo(() => {
    let list = rows;

    // Status Filter (status dropdown)
    if (appliedFilters.status !== 'all') {
      list = list.filter(r => String(r.status ?? '').toLowerCase() === appliedFilters.status.toLowerCase());
    }

    // Location/City Filter (location dropdown)
    if (appliedFilters.location !== 'all') {
      list = list.filter(r => String(r.city ?? '').toLowerCase() === appliedFilters.location.toLowerCase());
    }

    // Organizer Filter
    if (appliedFilters.organizer !== 'all') {
      list = list.filter(r => {
        const orgName = String(r.organizer_name ?? r.organizerName ?? (r.organizer as any)?.name ?? (r.organizer as any)?.email ?? '');
        return orgName.trim() === appliedFilters.organizer;
      });
    }

    // User Type Filter
    if (activeEntity === 'users' && appliedFilters.userType !== 'all') {
      list = list.filter(r => {
        const email = String(r.email ?? '').toLowerCase();
        const isAdmin = email.includes('admin') || email.endsWith('ticpin.in') || email.endsWith('ticpin.com') || email.endsWith('ticpin.co');
        if (appliedFilters.userType === 'admin') return isAdmin;
        if (appliedFilters.userType === 'customer') return !isAdmin;
        return true;
      });
    }

    // Profile Status Filter
    if (activeEntity === 'users' && appliedFilters.profileStatus !== 'all') {
      list = list.filter(r => {
        const isVerified = r.phone && r.email;
        if (appliedFilters.profileStatus === 'verified') return isVerified;
        if (appliedFilters.profileStatus === 'unverified') return !isVerified;
        return true;
      });
    }

    // Email Filter
    if (appliedFilters.email) {
      const em = appliedFilters.email.toLowerCase();
      list = list.filter(r => {
        const rowEmail = String(r.email ?? r.customer_email ?? r.organizer_email ?? r.admin_email ?? '').toLowerCase();
        return rowEmail.includes(em);
      });
    }

    // Phone Filter
    if (appliedFilters.phone) {
      list = list.filter(r => String(r.phone ?? '').includes(appliedFilters.phone));
    }

    // Sport Type Filter
    if (appliedFilters.sportType) {
      const sp = appliedFilters.sportType.toLowerCase();
      list = list.filter(r => String(r.sport_type ?? '').toLowerCase().includes(sp));
    }

    // Cuisine Filter
    if (appliedFilters.cuisine) {
      const cu = appliedFilters.cuisine.toLowerCase();
      list = list.filter(r => String(r.cuisine ?? '').toLowerCase().includes(cu));
    }

    // Booking Category Filter
    if (appliedFilters.bookingCategory !== 'all') {
      list = list.filter(r => String(r.category ?? '').toLowerCase() === appliedFilters.bookingCategory.toLowerCase());
    }

    // Booking Date Filter
    if (appliedFilters.bookingDate) {
      list = list.filter(r => String(r.booking_date ?? '').includes(appliedFilters.bookingDate));
    }

    // Event Date Filter
    if (appliedFilters.eventDate) {
      list = list.filter(r => String(r.date ?? '').includes(appliedFilters.eventDate));
    }

    // Promo Code Filter
    if (appliedFilters.promoCode) {
      const pc = appliedFilters.promoCode.toLowerCase();
      list = list.filter(r => String(r.code ?? '').toLowerCase().includes(pc));
    }

    // Booking ID Filter (for refunds)
    if (appliedFilters.bookingId) {
      const bid = appliedFilters.bookingId.toLowerCase();
      list = list.filter(r => String(r.booking_id ?? '').toLowerCase().includes(bid));
    }

    // Processed Date Filter (for payouts)
    if (appliedFilters.processedDate) {
      list = list.filter(r => String(r.processed_at ?? '').includes(appliedFilters.processedDate));
    }

    // Severity Filter (for logs)
    if (appliedFilters.severity !== 'all') {
      list = list.filter(r => String(r.status ?? '').toLowerCase() === appliedFilters.severity.toLowerCase());
    }

    // IP Address Filter (for logs)
    if (appliedFilters.ipAddress) {
      list = list.filter(r => String(r.ip_address ?? '').includes(appliedFilters.ipAddress));
    }

    // Log Date Filter (for logs)
    if (appliedFilters.logDate) {
      list = list.filter(r => String(r.timestamp ?? '').includes(appliedFilters.logDate));
    }

    return list;
  }, [rows, activeEntity, appliedFilters]);

  const uniqueOrganizers = useMemo(() => {
    const set = new Set<string>();
    rows.forEach(r => {
      const orgName = String(r.organizer_name ?? r.organizerName ?? (r.organizer as any)?.name ?? (r.organizer as any)?.email ?? '');
      if (orgName.trim()) {
        set.add(orgName.trim());
      }
    });
    return Array.from(set).sort();
  }, [rows]);

  const tabOptions = useMemo(() => {
    const list = [
      { key: 'users', label: 'Users', mode: entityConfigMap.users.mode },
      { key: 'events', label: 'Events', mode: entityConfigMap.events.mode },
      { key: 'play', label: 'Play', mode: entityConfigMap.play.mode },
      { key: 'dining', label: 'Dining', mode: entityConfigMap.dining.mode },
      { key: 'bookings', label: 'Bookings', mode: entityConfigMap.bookings.mode },
      { key: 'tickets', label: 'Ticket Categories', mode: entityConfigMap.tickets.mode },
      { key: 'coupons', label: 'Coupons', mode: entityConfigMap.coupons.mode },
      { key: 'refunds', label: 'Refunds', mode: entityConfigMap.refunds.mode },
      { key: 'payouts', label: 'Payouts', mode: entityConfigMap.payouts.mode },
      { key: 'logs', label: 'Logs', mode: entityConfigMap.logs.mode },
    ];
    if (!tableSearch) return list;
    return list.filter(item => item.label.toLowerCase().includes(tableSearch.toLowerCase()));
  }, [tableSearch]);

  if (drawerOpen) {
    return (
      <div className="flex h-full gap-5 bg-[#eef3f6] p-6 font-sans text-[#2a3e4b] w-full min-h-[760px] animate-fade-in flex-col">
        {/* Full Form Header */}
        <div className="rounded-t-sm border-b border-[#b8c7d0] bg-[#264755] px-6 py-4 text-white shadow-sm flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={closeDrawer}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#1b313b] border border-[#375a6a] hover:bg-[#2e4c5b] text-white rounded-sm text-[11px] font-black uppercase tracking-wider transition-all shadow-sm outline-none"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Back to Database
            </button>
            <div>
              <h1 className="text-[22px] font-semibold tracking-tight uppercase flex items-center gap-2 mt-0.5">
                <Database className="h-5.5 w-5.5 text-sky-200" />
                {drawerMode === 'create' ? 'Create Record' : 'Edit Record'} - {config.singularLabel}
              </h1>
            </div>
          </div>
          <div className="text-xs text-slate-300 font-normal">
            <span>{drawerMode === 'edit' && editorRecord ? `RECORD ID: ${getRecordId(editorRecord)}` : 'NEW RECORD DRAFT'}</span>
          </div>
        </div>

        {/* Full Form Body */}
        <div className="border-x border-b border-[#d5dee5] bg-[#eef3f6] p-6 space-y-6 flex-1 shrink-0">
          {editorLoading || !editorRecord ? (
            <div className="flex flex-1 items-center justify-center gap-2 text-sm text-[#708591] py-32 bg-white border border-[#d5dee5] rounded-sm shadow-sm">
              <Loader2 className="h-5 w-5 animate-spin text-[#264755]" />
              Loading record details...
            </div>
          ) : (
            <form onSubmit={handleSave} className="bg-white border border-[#d5dee5] rounded-sm p-8 shadow-sm space-y-6 w-full max-w-4xl mx-auto">
              {/* Messages & Errors */}
              {message && (
                <div className="rounded-sm border border-emerald-100 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
                  {message}
                </div>
              )}
              {error && (
                <div className="rounded-sm border border-rose-100 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {config.fields.map(field => {
                  const value = editorRecord[field.key];
                  const normalizedValue = typeof value === 'string' || typeof value === 'number' ? value : '';
                  const isFullWidth = field.type === 'textarea' || field.key.includes('description') || field.key.includes('address');

                  return (
                    <div key={field.key} className={`space-y-2 ${isFullWidth ? 'md:col-span-2' : ''}`}>
                      <label className="block text-[11px] font-black uppercase tracking-wider text-slate-500">
                        {field.label}
                      </label>

                      {field.type === 'textarea' ? (
                        <textarea
                          value={String(normalizedValue)}
                          onChange={e => updateField(field.key, e.target.value)}
                          rows={5}
                          placeholder={field.placeholder}
                          className="w-full rounded-sm border border-[#d5dee5] bg-white px-4 py-3 text-[11px] font-semibold text-[#1f3644] focus:outline-none focus:border-[#264755] outline-none transition"
                        />
                      ) : field.type === 'select' ? (
                        <select
                          value={String(normalizedValue)}
                          onChange={e => updateField(field.key, e.target.value)}
                          className="h-10 w-full rounded-sm border border-[#d5dee5] bg-white px-4 text-[11px] font-semibold text-[#1f3644] focus:outline-none focus:border-[#264755] outline-none transition cursor-pointer"
                        >
                          {(field.options ?? []).map(option => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                      ) : field.type === 'image' ? (
                        <div className="rounded-sm border border-[#d5dee5] bg-[#f8fbfd] p-4 flex flex-col md:flex-row gap-4 items-center">
                          <div className="w-full md:w-44 h-28 flex items-center justify-center overflow-hidden rounded-sm border border-[#d5dee5] bg-white shrink-0">
                            {typeof value === 'string' && value ? (
                              <img src={value} alt={field.label} className="h-full w-full object-cover" />
                            ) : (
                              <div className="flex flex-col items-center gap-1.5 text-[#8295a1]">
                                <ImageIcon className="h-6 w-6" />
                                <span className="text-[10px] font-bold">No Image</span>
                              </div>
                            )}
                          </div>

                          <div className="flex-1 w-full space-y-3">
                            <input
                              type="text"
                              value={String(normalizedValue)}
                              onChange={e => updateField(field.key, e.target.value)}
                              placeholder="Image URL (https://...)"
                              className="h-10 w-full rounded-sm border border-[#d5dee5] bg-white px-4 text-[11px] font-semibold text-[#1f3644] focus:outline-none focus:border-[#264755] outline-none transition"
                            />

                            <label className="inline-flex cursor-pointer items-center gap-2 rounded-sm bg-[#264755] hover:bg-[#1b313b] px-4 py-2 text-[11px] font-black uppercase tracking-wider text-white transition-all shadow-sm">
                              {uploadingField === field.key ? (
                                <Loader2 className="h-4 w-4 animate-spin text-white" />
                              ) : (
                                <Upload className="h-4 w-4 text-white" />
                              )}
                              Upload File
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={e => handleImageUpload(field.key, e.target.files?.[0] ?? null)}
                              />
                            </label>
                          </div>
                        </div>
                      ) : (
                        <input
                          type={field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : field.type === 'datetime' ? 'datetime-local' : 'text'}
                          value={String(normalizedValue)}
                          onChange={e => updateField(field.key, field.type === 'number' ? Number(e.target.value) : e.target.value)}
                          placeholder={field.placeholder}
                          className="h-10 w-full rounded-sm border border-[#d5dee5] bg-white px-4 text-[11px] font-semibold text-[#1f3644] focus:outline-none focus:border-[#264755] outline-none transition"
                        />
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Actions Footer */}
              <div className="flex items-center justify-end gap-3 pt-6 border-t border-[#edf1f4]">
                <button
                  type="button"
                  onClick={closeDrawer}
                  className="rounded-sm border border-[#d5dee5] px-6 py-2.5 text-[11px] font-black uppercase tracking-wider text-[#4e616c] hover:bg-slate-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-sm bg-[#0bb35f] hover:bg-[#0aa255] px-6 py-2.5 text-[11px] font-black uppercase tracking-wider text-white transition shadow-sm disabled:opacity-60"
                >
                  {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin text-white" /> : null}
                  {drawerMode === 'create' ? `Create ${config.singularLabel}` : 'Save Changes'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full gap-5 bg-[#eef3f6] p-6 font-sans text-[#2a3e4b] w-full min-h-[760px] animate-fade-in flex-col">
      {/* Page Header Area */}
      <div className="rounded-t-sm border-b border-[#b8c7d0] bg-[#264755] px-6 py-4 text-white shadow-sm flex items-center justify-between shrink-0">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight uppercase flex items-center gap-2">
            <Database className="h-5.5 w-5.5 text-sky-200" />
            Database Editor
          </h1>
          <p className="text-slate-300 text-xs mt-1">Configure schemas, manage live records, and view instant status lists.</p>
        </div>
        <div className="text-xs text-slate-300 font-normal">
          <span>System (Super Admin)</span> &gt; <span className="text-white font-semibold">Database Editor</span>
        </div>
      </div>

      <div className="border-x border-b border-[#d5dee5] bg-[#eef3f6] p-6 space-y-6 flex-1 flex flex-col shrink-0">
        {/* Horizontal Navigation for Database Tables */}
        <div className="bg-white border border-[#d5dee5] rounded-sm p-4 shadow-sm space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#edf1f4] pb-3">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-[#264755]">Select Database Table</span>
            </div>
            <div className="relative w-full sm:w-60">
              <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder="Search tables..."
                className="h-8 w-full rounded-sm border border-[#d5dee5] bg-white pl-8 pr-3 text-[11px] font-semibold text-slate-700 placeholder:text-slate-400 outline-none focus:border-[#264755]"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {tabOptions.map((tab) => {
              const isActive = activeEntity === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    handleEntityChange(tab.key as EntityKey);
                  }}
                  className={`px-4 py-2.5 rounded-sm font-black text-[11px] uppercase tracking-wider transition-all border flex items-center gap-2 ${
                    isActive
                      ? 'bg-[#264755] border-[#264755] text-white shadow-sm'
                      : 'bg-white border-[#d5dee5] text-[#4e616c] hover:bg-slate-50 hover:text-[#264755]'
                  }`}
                >
                  <span>{tab.label}</span>
                  {tab.mode === 'demo' ? (
                    <span className={`rounded-sm px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider ${
                      isActive ? 'bg-[#1b313b] text-white' : 'border border-[#d5dee5] bg-[#eef3f6] text-[#607986]'
                    }`}>
                      Demo
                    </span>
                  ) : null}
                  <span className={`text-[9px] px-1.5 py-0.5 rounded-sm font-black transition-all ${
                    isActive
                      ? 'bg-[#1b313b] text-white'
                      : 'bg-slate-100 text-slate-500'
                  }`}>
                    {counts[tab.key as EntityKey] ?? 0}
                  </span>
                </button>
              );
            })}
            {tabOptions.length === 0 && (
              <div className="text-xs text-slate-400 font-semibold py-1">
                No matching tables
              </div>
            )}
          </div>
        </div>

        {/* Filter Grid Card */}
        <div className="bg-white border border-[#d5dee5] rounded-sm p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-[#edf1f4] pb-3">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-[#264755]">Filter Options ({config.singularLabel})</span>
              {config.mode === 'demo' ? (
                <span className="rounded-sm border border-[#d5dee5] bg-[#eef3f6] px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-[#607986]">
                  Demo Only
                </span>
              ) : null}
            </div>
            <span className="text-[11px] text-slate-400 font-bold">
              Showing {filteredRows.length} of {total} records
            </span>
          </div>

          {config.mode === 'demo' ? (
            <div className="rounded-sm border border-[#d5dee5] bg-[#f7fafc] px-4 py-3 text-xs font-semibold text-[#607986]">
              This table is stored in browser local storage for demo/admin prototyping. Changes here do not update the backend database.
            </div>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {/* Common text search */}
            <div className="space-y-1.5">
              <label className="block text-[10px] font-bold uppercase text-slate-500">Search Keyword</label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={filters.query}
                  onChange={e => setFilters(prev => ({ ...prev, query: e.target.value }))}
                  onKeyDown={e => e.key === 'Enter' && handleSearch()}
                  placeholder={`Search ${config.singularLabel.toLowerCase()}...`}
                  className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white pl-9 pr-3 text-[11px] font-semibold text-slate-700 outline-none focus:border-[#264755]"
                />
              </div>
            </div>

            {/* Entity-specific Filters */}
            {activeEntity === 'users' && (
              <>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">E-mail ID</label>
                  <input
                    type="text"
                    value={filters.email}
                    onChange={e => setFilters(prev => ({ ...prev, email: e.target.value }))}
                    onKeyDown={e => e.key === 'Enter' && handleSearch()}
                    placeholder="Search email..."
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-slate-700 outline-none focus:border-[#264755]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">Phone Number</label>
                  <input
                    type="text"
                    value={filters.phone}
                    onChange={e => setFilters(prev => ({ ...prev, phone: e.target.value }))}
                    onKeyDown={e => e.key === 'Enter' && handleSearch()}
                    placeholder="Search phone..."
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-slate-700 outline-none focus:border-[#264755]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">User Type</label>
                  <select
                    value={filters.userType}
                    onChange={e => setFilters(prev => ({ ...prev, userType: e.target.value }))}
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-slate-700 outline-none focus:border-[#264755] cursor-pointer"
                  >
                    <option value="all">All Types</option>
                    <option value="customer">Customer Accounts</option>
                    <option value="admin">Staff / Admins</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">Profile Status</label>
                  <select
                    value={filters.profileStatus}
                    onChange={e => setFilters(prev => ({ ...prev, profileStatus: e.target.value }))}
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-slate-700 outline-none focus:border-[#264755] cursor-pointer"
                  >
                    <option value="all">All Statuses</option>
                    <option value="verified">Complete Profiles</option>
                    <option value="unverified">Incomplete Profiles</option>
                  </select>
                </div>
              </>
            )}

            {/* Events Filters */}
            {activeEntity === 'events' && (
              <>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">Event Status</label>
                  <select
                    value={filters.status}
                    onChange={e => setFilters(prev => ({ ...prev, status: e.target.value }))}
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755] cursor-pointer"
                  >
                    <option value="all">All Statuses</option>
                    <option value="draft">Draft</option>
                    <option value="pending">Pending</option>
                    <option value="approved">Approved</option>
                    <option value="rejected">Rejected</option>
                    <option value="paused">Paused</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">Location</label>
                  <select
                    value={filters.location}
                    onChange={e => setFilters(prev => ({ ...prev, location: e.target.value }))}
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755] cursor-pointer"
                  >
                    {sidebarItems.map(item => (
                      <option key={item.key} value={item.key}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </div>
                {uniqueOrganizers.length > 0 && (
                  <div className="space-y-1.5">
                    <label className="block text-[10px] font-bold uppercase text-slate-500">Organizer</label>
                    <select
                      value={filters.organizer}
                      onChange={e => setFilters(prev => ({ ...prev, organizer: e.target.value }))}
                      className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755] cursor-pointer"
                    >
                      <option value="all">All Organizers</option>
                      {uniqueOrganizers.map(org => (
                        <option key={org} value={org}>
                          {org}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">Event Date</label>
                  <input
                    type="date"
                    value={filters.eventDate}
                    onChange={e => setFilters(prev => ({ ...prev, eventDate: e.target.value }))}
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755]"
                  />
                </div>
              </>
            )}

            {/* Play Filters */}
            {activeEntity === 'play' && (
              <>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">Sport Type</label>
                  <input
                    type="text"
                    value={filters.sportType}
                    onChange={e => setFilters(prev => ({ ...prev, sportType: e.target.value }))}
                    onKeyDown={e => e.key === 'Enter' && handleSearch()}
                    placeholder="e.g. Football"
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">Play Status</label>
                  <select
                    value={filters.status}
                    onChange={e => setFilters(prev => ({ ...prev, status: e.target.value }))}
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755] cursor-pointer"
                  >
                    <option value="all">All Statuses</option>
                    <option value="draft">Draft</option>
                    <option value="pending">Pending</option>
                    <option value="approved">Approved</option>
                    <option value="rejected">Rejected</option>
                    <option value="paused">Paused</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">Location</label>
                  <select
                    value={filters.location}
                    onChange={e => setFilters(prev => ({ ...prev, location: e.target.value }))}
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755] cursor-pointer"
                  >
                    {sidebarItems.map(item => (
                      <option key={item.key} value={item.key}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </div>
                {uniqueOrganizers.length > 0 && (
                  <div className="space-y-1.5">
                    <label className="block text-[10px] font-bold uppercase text-slate-500">Organizer</label>
                    <select
                      value={filters.organizer}
                      onChange={e => setFilters(prev => ({ ...prev, organizer: e.target.value }))}
                      className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755] cursor-pointer"
                    >
                      <option value="all">All Organizers</option>
                      {uniqueOrganizers.map(org => (
                        <option key={org} value={org}>
                          {org}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </>
            )}

            {/* Dining Filters */}
            {activeEntity === 'dining' && (
              <>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">Cuisine</label>
                  <input
                    type="text"
                    value={filters.cuisine}
                    onChange={e => setFilters(prev => ({ ...prev, cuisine: e.target.value }))}
                    onKeyDown={e => e.key === 'Enter' && handleSearch()}
                    placeholder="e.g. Italian"
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">Dining Status</label>
                  <select
                    value={filters.status}
                    onChange={e => setFilters(prev => ({ ...prev, status: e.target.value }))}
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755] cursor-pointer"
                  >
                    <option value="all">All Statuses</option>
                    <option value="draft">Draft</option>
                    <option value="pending">Pending</option>
                    <option value="approved">Approved</option>
                    <option value="rejected">Rejected</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">Location</label>
                  <select
                    value={filters.location}
                    onChange={e => setFilters(prev => ({ ...prev, location: e.target.value }))}
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755] cursor-pointer"
                  >
                    {sidebarItems.map(item => (
                      <option key={item.key} value={item.key}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            {/* Bookings Filters */}
            {activeEntity === 'bookings' && (
              <>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">Customer Email</label>
                  <input
                    type="text"
                    value={filters.email}
                    onChange={e => setFilters(prev => ({ ...prev, email: e.target.value }))}
                    onKeyDown={e => e.key === 'Enter' && handleSearch()}
                    placeholder="Search email..."
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">Category</label>
                  <select
                    value={filters.bookingCategory}
                    onChange={e => setFilters(prev => ({ ...prev, bookingCategory: e.target.value }))}
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755] cursor-pointer"
                  >
                    <option value="all">All Categories</option>
                    <option value="Events">Events</option>
                    <option value="Play">Play</option>
                    <option value="Dining">Dining</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">Booking Status</label>
                  <select
                    value={filters.status}
                    onChange={e => setFilters(prev => ({ ...prev, status: e.target.value }))}
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755] cursor-pointer"
                  >
                    <option value="all">All Statuses</option>
                    <option value="paid">Paid</option>
                    <option value="pending">Pending</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">Booking Date</label>
                  <input
                    type="date"
                    value={filters.bookingDate}
                    onChange={e => setFilters(prev => ({ ...prev, bookingDate: e.target.value }))}
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755]"
                  />
                </div>
              </>
            )}

            {/* Ticket Categories Filters */}
            {activeEntity === 'tickets' && (
              <>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">Ticket Status</label>
                  <select
                    value={filters.status}
                    onChange={e => setFilters(prev => ({ ...prev, status: e.target.value }))}
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755] cursor-pointer"
                  >
                    <option value="all">All Statuses</option>
                    <option value="active">Active</option>
                    <option value="sold_out">Sold Out</option>
                    <option value="draft">Draft</option>
                  </select>
                </div>
              </>
            )}

            {/* Coupons Filters */}
            {activeEntity === 'coupons' && (
              <>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">Promo Code</label>
                  <input
                    type="text"
                    value={filters.promoCode}
                    onChange={e => setFilters(prev => ({ ...prev, promoCode: e.target.value }))}
                    onKeyDown={e => e.key === 'Enter' && handleSearch()}
                    placeholder="Search promo code..."
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">Coupon Status</label>
                  <select
                    value={filters.status}
                    onChange={e => setFilters(prev => ({ ...prev, status: e.target.value }))}
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755] cursor-pointer"
                  >
                    <option value="all">All Statuses</option>
                    <option value="active">Active</option>
                    <option value="expired">Expired</option>
                    <option value="paused">Paused</option>
                  </select>
                </div>
              </>
            )}

            {/* Refunds Filters */}
            {activeEntity === 'refunds' && (
              <>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">Booking ID</label>
                  <input
                    type="text"
                    value={filters.bookingId}
                    onChange={e => setFilters(prev => ({ ...prev, bookingId: e.target.value }))}
                    onKeyDown={e => e.key === 'Enter' && handleSearch()}
                    placeholder="BK-XXXXX"
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">Customer Email</label>
                  <input
                    type="text"
                    value={filters.email}
                    onChange={e => setFilters(prev => ({ ...prev, email: e.target.value }))}
                    onKeyDown={e => e.key === 'Enter' && handleSearch()}
                    placeholder="customer@email.com"
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">Refund Status</label>
                  <select
                    value={filters.status}
                    onChange={e => setFilters(prev => ({ ...prev, status: e.target.value }))}
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755] cursor-pointer"
                  >
                    <option value="all">All Statuses</option>
                    <option value="pending">Pending</option>
                    <option value="approved">Approved</option>
                    <option value="rejected">Rejected</option>
                  </select>
                </div>
              </>
            )}

            {/* Payouts Filters */}
            {activeEntity === 'payouts' && (
              <>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">Organizer Email</label>
                  <input
                    type="text"
                    value={filters.email}
                    onChange={e => setFilters(prev => ({ ...prev, email: e.target.value }))}
                    onKeyDown={e => e.key === 'Enter' && handleSearch()}
                    placeholder="org@email.com"
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">Payout Status</label>
                  <select
                    value={filters.status}
                    onChange={e => setFilters(prev => ({ ...prev, status: e.target.value }))}
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755] cursor-pointer"
                  >
                    <option value="all">All Statuses</option>
                    <option value="pending">Pending</option>
                    <option value="processed">Processed</option>
                    <option value="failed">Failed</option>
                  </select>
                </div>
              </>
            )}

            {/* Logs Filters */}
            {activeEntity === 'logs' && (
              <>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">Severity Level</label>
                  <select
                    value={filters.severity}
                    onChange={e => setFilters(prev => ({ ...prev, severity: e.target.value }))}
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755] cursor-pointer"
                  >
                    <option value="all">All Levels</option>
                    <option value="success">Success</option>
                    <option value="warning">Warning</option>
                    <option value="error">Error</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">Admin Email</label>
                  <input
                    type="text"
                    value={filters.email}
                    onChange={e => setFilters(prev => ({ ...prev, email: e.target.value }))}
                    onKeyDown={e => e.key === 'Enter' && handleSearch()}
                    placeholder="Search admin email..."
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">IP Address</label>
                  <input
                    type="text"
                    value={filters.ipAddress}
                    onChange={e => setFilters(prev => ({ ...prev, ipAddress: e.target.value }))}
                    onKeyDown={e => e.key === 'Enter' && handleSearch()}
                    placeholder="e.g. 192.168.1.1"
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[10px] font-bold uppercase text-slate-500">Log Date</label>
                  <input
                    type="date"
                    value={filters.logDate}
                    onChange={e => setFilters(prev => ({ ...prev, logDate: e.target.value }))}
                    className="h-9 w-full rounded-sm border border-[#d5dee5] bg-white px-3 text-[11px] font-semibold text-[#1f3644] focus:border-[#264755]"
                  />
                </div>
              </>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#edf1f4]">
            <button
              type="button"
              onClick={handleResetFilters}
              className="px-4 py-2 border border-[#d5dee5] rounded-sm text-[10px] font-black uppercase tracking-wider text-slate-500 hover:bg-slate-50 transition"
            >
              Reset Filters
            </button>
            <button
              type="button"
              onClick={handleSearch}
              className="px-6 py-2 bg-[#264755] hover:bg-[#1b313b] border border-[#264755] rounded-sm text-[10px] font-black uppercase tracking-wider text-white transition shadow-sm"
            >
              Search / Apply
            </button>
          </div>
        </div>

        {/* Full-width Section containing table and controls */}
        <section className="border border-[#d5dee5] rounded-sm bg-white shadow-sm overflow-hidden flex flex-col flex-1 min-h-[550px] w-full">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#edf1f4] bg-[#fafcfd] px-6 py-4">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-[#264755]">Table Records</span>
            </div>
            <button
              type="button"
              onClick={openCreateDrawer}
              className="inline-flex h-9 items-center gap-1.5 rounded-sm bg-[#0bb35f] hover:bg-[#0aa255] px-4 text-[11px] font-black uppercase tracking-wider text-white transition shadow-sm"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Record
            </button>
          </div>

          {/* Messages & Errors */}
          {message && (
            <div className="m-6 mb-0 rounded-sm border border-emerald-100 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 animate-fade-in">
              {message}
            </div>
          )}
          {error && (
            <div className="m-6 mb-0 rounded-sm border border-rose-100 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800 animate-fade-in">
              {error}
            </div>
          )}

          {/* List items Table */}
          <div className="overflow-x-auto flex-1">
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-32 text-xs font-bold uppercase tracking-widest text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin text-[#264755]" />
                Loading {config.label}...
              </div>
            ) : filteredRows.length === 0 ? (
              <div className="py-32 text-center text-xs font-bold uppercase tracking-widest text-slate-400">
                No matching records found
              </div>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#f8fafc] text-[#555] text-xs font-bold border-b border-[#d5dee5]">
                    <th className="px-6 py-4 font-semibold text-center w-14">
                      <input
                        type="checkbox"
                        checked={selectedIds.length === filteredRows.length && filteredRows.length > 0}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedIds(filteredRows.map(r => String(getRecordId(r))));
                          } else {
                            setSelectedIds([]);
                          }
                        }}
                        className="h-4 w-4 rounded-sm border-slate-350 text-[#264755] focus:ring-[#264755] cursor-pointer"
                      />
                    </th>
                    {config.columns.map(col => (
                      <th key={col.key} className="px-6 py-4 font-black text-[11px] uppercase tracking-wider text-slate-500">
                        {col.label}
                      </th>
                    ))}
                    <th className="px-6 py-4 font-black text-[11px] uppercase tracking-wider text-slate-500 text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map((row) => {
                    const id = getRecordId(row);
                    return (
                      <tr key={id} className="border-b border-[#edf1f4] hover:bg-slate-50 text-xs transition-colors">
                        <td className="px-6 py-4 text-center">
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(id)}
                            onChange={() => {
                              setSelectedIds(prev =>
                                prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
                              );
                            }}
                            className="h-4 w-4 rounded-sm border-slate-350 text-[#264755] focus:ring-[#264755] cursor-pointer"
                          />
                        </td>
                        {config.columns.map(col => {
                          const val = row[col.key];
                          let displayVal = '';

                          if (val && typeof val === 'object') {
                            displayVal = (val as any).name || (val as any).email || JSON.stringify(val);
                          } else {
                            displayVal = String(val ?? '');
                          }

                          if (col.key === 'created_at' || col.key === 'createdAt' || col.key.includes('date')) {
                            const d = new Date(displayVal);
                            if (!Number.isNaN(d.getTime())) {
                              displayVal = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
                            }
                          }

                          if (col.key === 'status') {
                            const statusStr = displayVal.toLowerCase();
                            let colorClass = 'bg-slate-50 text-slate-600 border-slate-200';
                            if (statusStr === 'approved' || statusStr === 'active' || statusStr === 'paid' || statusStr === 'success') {
                              colorClass = 'bg-[#e2f7eb] text-[#0bb35f] border-[#a3e9c2]';
                            } else if (statusStr === 'pending' || statusStr === 'draft' || statusStr === 'warning') {
                              colorClass = 'bg-[#fff6e6] text-[#b38f36] border-[#edd6a1]';
                            } else if (statusStr === 'rejected' || statusStr === 'failed' || statusStr === 'cancelled' || statusStr === 'error') {
                              colorClass = 'bg-[#fff0f0] text-[#b23b3b] border-[#f5cccc]';
                            }
                            return (
                              <td key={col.key} className="px-6 py-4 whitespace-nowrap">
                                <span className={`px-2 py-0.5 rounded-sm text-[10px] font-black uppercase border ${colorClass}`}>
                                  {displayVal}
                                </span>
                              </td>
                            );
                          }

                          const isMainCell = col.key === config.columns[0].key;

                          return (
                            <td key={col.key} className="px-6 py-4 whitespace-nowrap text-slate-700">
                              {isMainCell ? (
                                <button
                                  type="button"
                                  onClick={() => openEditDrawer(row)}
                                  className="font-black text-[#264755] hover:underline uppercase text-left outline-none"
                                >
                                  {displayVal || id}
                                </button>
                              ) : (
                                <span className="font-semibold">{displayVal || '—'}</span>
                              )}
                            </td>
                          );
                        })}
                        <td className="px-6 py-4 whitespace-nowrap text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => openEditDrawer(row)}
                              className="p-1.5 rounded-sm border border-[#d5dee5] text-[#264755] hover:bg-[#eef3f6] transition-all"
                              title="Edit Record"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(row)}
                              className="p-1.5 rounded-sm border border-[#f5cccc] text-[#b23b3b] hover:bg-[#fff5f5] transition-all"
                              title="Delete Record"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* Footer Controls */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#d5dee5] bg-[#fafcfd] px-6 py-4 mt-auto">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Rows per page</span>
              {PAGE_LIMITS.map(option => (
                <button
                  key={option}
                  type="button"
                  onClick={() => handleLimitChange(option)}
                  className={`px-2.5 py-1 rounded-sm text-[10px] font-black transition-all ${
                    limit === option
                      ? 'bg-[#264755] text-white'
                      : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage(current => Math.max(1, current - 1))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-[#d5dee5] bg-white text-slate-500 hover:bg-slate-50 transition disabled:opacity-40 disabled:cursor-not-allowed"
              >
                ◀
              </button>

              {visiblePages.map(visiblePage => (
                <button
                  key={visiblePage}
                  type="button"
                  onClick={() => setPage(visiblePage)}
                  className={`h-8 min-w-[32px] px-2 rounded-sm text-[11px] font-bold transition-all ${
                    visiblePage === page
                      ? 'bg-[#264755] text-white'
                      : 'border border-[#d5dee5] bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {visiblePage}
                </button>
              ))}

              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage(current => Math.min(totalPages, current + 1))}
                className="inline-flex h-8 w-8 items-center justify-center rounded-sm border border-[#d5dee5] bg-white text-slate-500 hover:bg-slate-50 transition disabled:opacity-40 disabled:cursor-not-allowed"
              >
                ▶
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
