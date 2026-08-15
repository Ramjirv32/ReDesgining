'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import {
  LayoutDashboard, Activity, Building, ShieldCheck, FileText, ShieldAlert,
  Users, Ticket, Heart, Calendar, Play, Coffee, Shield, Grid, DollarSign,
  FileCheck, HeartHandshake, Tag, Percent, Bell, Send, MessageSquare, ShieldAlert as Guard,
  Image as ImageIcon, Database, Cpu, UserCheck, BarChart3, Lock, LogOut, Search, Menu, ChevronDown, AlertCircle
} from 'lucide-react';

import { clearAdminSession } from '@/lib/auth/admin';

import dynamic from 'next/dynamic';

// Import all sub panels dynamically to split bundle (SSR enabled — all panels are 'use client' and hydrate cleanly)
const OverviewPanel = dynamic(() => import('./panels/Overview'));
const StatusPanel = dynamic(() => import('./panels/Status'));
const OrganizerDirectoryPanel = dynamic(() => import('./panels/OrganizerDirectory'));
const KYCApprovalsPanel = dynamic(() => import('./panels/KYCApprovals'));
const AgreementsPanel = dynamic(() => import('./panels/Agreements'));
const CredentialLogsPanel = dynamic(() => import('./panels/CredentialLogs'));
const UserDirectoryPanel = dynamic(() => import('./panels/UserDirectory'));
const TicpassManagementPanel = dynamic(() => import('./panels/TicpassManagement'));
const UserPreferencesPanel = dynamic(() => import('./panels/UserPreferences'));
const EventsPanel = dynamic(() => import('./panels/Events'));
const PlayPanel = dynamic(() => import('./panels/Play'));
const DiningPanel = dynamic(() => import('./panels/Dining'));
const GateScannersPanel = dynamic(() => import('./panels/GateScanners'));
const ManualBookingPanel = dynamic(() => import('./panels/ManualBooking'));
const BookingsMasterPanel = dynamic(() => import('./panels/BookingsMaster'));
const PayoutSettlementsPanel = dynamic(() => import('./panels/PayoutSettlements'));
const OfflineReceiptsPanel = dynamic(() => import('./panels/OfflineReceipts'));
const ReceiptVerificationPanel = dynamic(() => import('./panels/ReceiptVerification'));
const DonationsRefundsPanel = dynamic(() => import('./panels/DonationsRefunds'));
const DiscountCouponsPanel = dynamic(() => import('./panels/DiscountCoupons'));
const DynamicOffersPanel = dynamic(() => import('./panels/DynamicOffers'));
const PushNotificationsPanel = dynamic(() => import('./panels/PushNotifications'));
const PushBookingRemindersPanel = dynamic(() => import('./panels/PushBookingReminders'));
const SupportTicketsPanel = dynamic(() => import('./panels/SupportTickets'));
const SecurityLogsPanel = dynamic(() => import('./panels/SecurityLogs'));
const AssetManagerPanel = dynamic(() => import('./panels/AssetManager'));
const DatabaseEditorPanel = dynamic(() => import('./panels/DatabaseEditor'));
const CacheManagementPanel = dynamic(() => import('./panels/CacheManagement'));
const AdminDirectoryPanel = dynamic(() => import('./panels/AdminDirectory'));
const SalesVelocityPanel = dynamic(() => import('./panels/SalesVelocity'));
const RateLimitsPanel = dynamic(() => import('./panels/RateLimits'));

type PanelMode = 'live' | 'legacy' | 'mock' | 'coming_soon';

type TabDefinition = {
  id: string;
  name: string;
  icon: React.ComponentType<{ className?: string }>;
  category: string;
  mode: PanelMode;
  render: () => React.JSX.Element;
};

const modeBadgeLabel: Record<Exclude<PanelMode, 'live'>, string> = {
  legacy: 'Legacy',
  mock: 'Mock',
  coming_soon: 'Soon',
};

const modeBadgeClassName: Record<Exclude<PanelMode, 'live'>, string> = {
  legacy: 'bg-[#fff7d6] text-[#8b6508] border border-[#f5ebc3]',
  mock: 'bg-[#eef3f6] text-[#607986] border border-[#d5dee5]',
  coming_soon: 'bg-[#f6f1ff] text-[#69509e] border border-[#ddcffc]',
};

const tabRegistry: TabDefinition[] = [
  { id: 'overview', name: 'Dashboard Overview', icon: LayoutDashboard, category: 'OVERVIEW & METRICS', mode: 'mock', render: () => <OverviewPanel /> },
  { id: 'status', name: 'Live Platform Status', icon: Activity, category: 'OVERVIEW & METRICS', mode: 'mock', render: () => <StatusPanel /> },
  { id: 'sales', name: 'Sales Velocity', icon: BarChart3, category: 'OVERVIEW & METRICS', mode: 'mock', render: () => <SalesVelocityPanel /> },
  { id: 'orgs', name: 'Organizer Directory', icon: Building, category: 'ORGANIZERS & VENDORS', mode: 'live', render: () => <OrganizerDirectoryPanel /> },
  { id: 'kyc', name: 'KYC & Approvals', icon: ShieldCheck, category: 'ORGANIZERS & VENDORS', mode: 'live', render: () => <KYCApprovalsPanel /> },
  { id: 'agreements', name: 'Agreements & Contracts', icon: FileText, category: 'ORGANIZERS & VENDORS', mode: 'live', render: () => <AgreementsPanel /> },
  { id: 'credlogs', name: 'Credential Logs', icon: ShieldAlert, category: 'ORGANIZERS & VENDORS', mode: 'mock', render: () => <CredentialLogsPanel /> },
  { id: 'users', name: 'User Directory', icon: Users, category: 'USERS & CUSTOMERS', mode: 'live', render: () => <UserDirectoryPanel /> },
  { id: 'ticpass', name: 'Ticpass Management', icon: Ticket, category: 'USERS & CUSTOMERS', mode: 'legacy', render: () => <TicpassManagementPanel /> },
  { id: 'preferences', name: 'User Preferences', icon: Heart, category: 'USERS & CUSTOMERS', mode: 'legacy', render: () => <UserPreferencesPanel /> },
  { id: 'events', name: 'Events Inventory', icon: Calendar, category: 'INVENTORY & LISTINGS', mode: 'live', render: () => <EventsPanel /> },
  { id: 'play', name: 'Play (Turfs)', icon: Play, category: 'INVENTORY & LISTINGS', mode: 'live', render: () => <PlayPanel /> },
  { id: 'dining', name: 'Dining Partners', icon: Coffee, category: 'INVENTORY & LISTINGS', mode: 'live', render: () => <DiningPanel /> },
  { id: 'scanners', name: 'Gate Scanners', icon: Shield, category: 'INVENTORY & LISTINGS', mode: 'coming_soon', render: () => <GateScannersPanel /> },
  { id: 'manual-booking', name: 'Manual Booking', icon: Ticket, category: 'INVENTORY & LISTINGS', mode: 'live', render: () => <ManualBookingPanel /> },
  { id: 'bookings', name: 'All Bookings Master', icon: Grid, category: 'FINANCIALS & PAYOUTS', mode: 'live', render: () => <BookingsMasterPanel /> },
  { id: 'payouts', name: 'Payout Settlements', icon: DollarSign, category: 'FINANCIALS & PAYOUTS', mode: 'legacy', render: () => <PayoutSettlementsPanel /> },
  { id: 'receipts', name: 'Offline Receipts', icon: FileCheck, category: 'FINANCIALS & PAYOUTS', mode: 'mock', render: () => <OfflineReceiptsPanel /> },
  { id: 'receipt-verification', name: 'Receipt Verification', icon: FileCheck, category: 'FINANCIALS & PAYOUTS', mode: 'legacy', render: () => <ReceiptVerificationPanel /> },
  { id: 'refunds', name: 'Donations & Refunds', icon: HeartHandshake, category: 'FINANCIALS & PAYOUTS', mode: 'mock', render: () => <DonationsRefundsPanel /> },
  { id: 'coupons', name: 'Discount Coupons', icon: Tag, category: 'MARKETING & ENGAGEMENT', mode: 'live', render: () => <DiscountCouponsPanel /> },
  { id: 'offers', name: 'Dynamic Offers', icon: Percent, category: 'MARKETING & ENGAGEMENT', mode: 'live', render: () => <DynamicOffersPanel /> },
  { id: 'notifications', name: 'Push Notifications', icon: Bell, category: 'MARKETING & ENGAGEMENT', mode: 'live', render: () => <PushNotificationsPanel /> },
  { id: 'push-booking-reminders', name: 'Push Booking Reminders', icon: Send, category: 'MARKETING & ENGAGEMENT', mode: 'live', render: () => <PushBookingRemindersPanel /> },
  { id: 'support', name: 'Support Tickets', icon: MessageSquare, category: 'SUPPORT & SECURITY', mode: 'live', render: () => <SupportTicketsPanel /> },
  { id: 'seclogs', name: 'Security Audit Logs', icon: Guard, category: 'SUPPORT & SECURITY', mode: 'mock', render: () => <SecurityLogsPanel /> },
  { id: 'assets', name: 'Asset Manager', icon: ImageIcon, category: 'SUPPORT & SECURITY', mode: 'mock', render: () => <AssetManagerPanel /> },
  { id: 'ratelimits', name: 'API Rate Limits', icon: Lock, category: 'SUPPORT & SECURITY', mode: 'mock', render: () => <RateLimitsPanel /> },
  { id: 'database', name: 'Database Editor (CRUD)', icon: Database, category: 'SYSTEM (SUPER ADMIN)', mode: 'mock', render: () => <DatabaseEditorPanel /> },
  { id: 'cache', name: 'Cache Management', icon: Cpu, category: 'SYSTEM (SUPER ADMIN)', mode: 'mock', render: () => <CacheManagementPanel /> },
  { id: 'admins', name: 'Admin Directory', icon: UserCheck, category: 'SYSTEM (SUPER ADMIN)', mode: 'mock', render: () => <AdminDirectoryPanel /> },
];

const UnavailablePanel = ({ tabId }: { tabId: string }) => (
  <div className="flex h-full items-center justify-center rounded-sm border border-[#d5dee5] bg-white p-10 text-center shadow-sm">
    <div className="max-w-md space-y-3">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#fff5f5] text-[#c84d4d]">
        <AlertCircle className="h-6 w-6" />
      </div>
      <h2 className="text-lg font-semibold text-[#213844]">Tab unavailable</h2>
      <p className="text-sm text-[#607986]">
        The route <span className="font-semibold text-[#213844]">/{tabId || 'unknown'}</span> is not mapped to an admin panel.
      </p>
    </div>
  </div>
);

const SIDEBAR_SCROLL_STORAGE_KEY = 'ticpin_newadmin_sidebar_scroll_top';

type AdminProfile = {
  id?: string;
  email?: string;
  name?: string;
  isAdmin?: boolean;
};

const getStoredAdminProfile = (): AdminProfile => {
  const fallback = { name: 'Super Admin', email: 'admin@ticpin.in' };
  if (typeof window === 'undefined') return fallback;

  const rawProfile = window.sessionStorage.getItem('ticpin_newadmin_profile');
  if (!rawProfile) return fallback;

  try {
    const profile = JSON.parse(rawProfile) as AdminProfile;
    return {
      ...profile,
      name: profile.name?.trim() || profile.email?.split('@')[0] || fallback.name,
      email: profile.email || fallback.email,
    };
  } catch {
    window.sessionStorage.removeItem('ticpin_newadmin_profile');
    return fallback;
  }
};

export default function NewAdminPanel() {
  const router = useRouter();
  const pathname = usePathname();
  const activeTab = pathname === '/' || !pathname ? 'overview' : pathname.replace(/^\//, '');
  const sidebarNavRef = useRef<HTMLDivElement | null>(null);
  const tabLookup = new Map(tabRegistry.map((tab) => [tab.id, tab]));

  const saveSidebarScroll = () => {
    if (typeof window === 'undefined') return;
    const scrollTop = sidebarNavRef.current?.scrollTop ?? 0;
    window.sessionStorage.setItem(SIDEBAR_SCROLL_STORAGE_KEY, String(scrollTop));
  };

  const setActiveTab = (tabId: string) => {
    saveSidebarScroll();
    if (tabId === 'overview') {
      router.push('/');
    } else {
      router.push(`/${tabId}`);
    }
  };
  const [sidebarSearch, setSidebarSearch] = useState('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [adminProfile] = useState<AdminProfile>(getStoredAdminProfile);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const savedScrollTop = Number(window.sessionStorage.getItem(SIDEBAR_SCROLL_STORAGE_KEY) || '0');
    if (!Number.isFinite(savedScrollTop)) return;

    requestAnimationFrame(() => {
      if (sidebarNavRef.current) {
        sidebarNavRef.current.scrollTop = savedScrollTop;
      }
    });
  }, [activeTab, sidebarCollapsed, sidebarSearch]);

  const renderContent = () => {
    const tab = tabLookup.get(activeTab);
    return tab ? tab.render() : <UnavailablePanel tabId={activeTab} />;
  };

  const handleLogout = async () => {
    await clearAdminSession();
    router.replace('/');
  };

  const adminName = adminProfile.name?.trim() || adminProfile.email?.split('@')[0] || 'Super Admin';
  const adminEmail = adminProfile.email || 'admin@ticpin.in';
  const adminInitials = adminName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(part => part[0])
    .join('')
    .toUpperCase() || 'SA';

  // Filter navigation items dynamically based on sidebar search
  const filteredNavCategories = Array.from(
    tabRegistry.reduce<Map<string, TabDefinition[]>>((acc, tab) => {
      if (!tab.name.toLowerCase().includes(sidebarSearch.toLowerCase())) return acc;
      const list = acc.get(tab.category) || [];
      list.push(tab);
      acc.set(tab.category, list);
      return acc;
    }, new Map()),
  ).map(([title, items]) => ({ title, items }));

  return (
    <div className="flex h-screen bg-[#eef3f6] overflow-hidden font-sans text-[#2a3e4b]">
      {/* Sidebar Navigation - aligned with the User Directory admin surface */}
      <aside
        className={`flex h-full flex-col bg-white font-sans z-20 transition-all duration-300 ${sidebarCollapsed ? 'w-0 overflow-hidden' : 'w-[276px] border-r border-[#d5dee5]'}`}
        style={{ fontFamily: 'var(--font-sans)' }}
      >
        <div className="flex items-center justify-between border-b border-[#d5dee5] bg-[#264755] px-5 py-4 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-sm bg-white/15 text-base font-bold text-white ring-1 ring-white/20">T</div>
            <div>
              <h1 className="text-sm font-semibold leading-none text-white">Ticpin Admin</h1>
              {/* <span className="mt-1 block text-[11px] font-bold uppercase tracking-[0.24em] text-[#c7d7de]">God Mode Panel</span> */}
            </div>
          </div>
        </div>

        {/* Sidebar Search Bar - Matches the screenshot's 'Search...' input */}
        <div className="border-b border-[#d5dee5] bg-[#fbfcfd] p-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7f96a2]" />
            <input
              type="text"
              placeholder="Search Menu..."
              value={sidebarSearch}
              onChange={e => setSidebarSearch(e.target.value)}
              className="h-11 w-full rounded-sm border border-[#d4dbe0] bg-white pl-10 pr-4 text-sm text-[#213844] outline-none transition placeholder:text-[#8fa1aa] focus:border-[#2b5263]"
            />
          </div>
        </div>

        {/* Scrollable Navigation Categories */}
        <div
          ref={sidebarNavRef}
          onScroll={saveSidebarScroll}
          className="flex-1 space-y-4 overflow-y-auto bg-[#eef3f6] p-4 scrollbar-thin scrollbar-thumb-[#b8c7d0]"
        >
          {filteredNavCategories.map((cat) => (
            <div key={cat.title} className="space-y-2">
              <h3 className="px-1 text-[11px] font-bold uppercase tracking-[0.2em] text-[#728994]">{cat.title}</h3>
              <div className="grid grid-cols-1 gap-1">
                {cat.items.map(item => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  const modeLabel = item.mode === 'live' ? null : modeBadgeLabel[item.mode];
                  return (
                    <button
                      key={item.id}
                      onClick={() => setActiveTab(item.id)}
                      className={`flex h-10 w-full items-center gap-2.5 rounded-sm border px-3 text-sm font-semibold transition ${isActive
                        ? 'border-[#264755] bg-[#264755] text-white shadow-sm'
                        : 'border-[#d5dee5] bg-white text-[#46606d] hover:border-[#b8c7d0] hover:bg-[#f6f9fb] hover:text-[#213844]'
                        }`}
                    >
                      <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-white' : 'text-[#7f96a2]'}`} />
                      <span className="min-w-0 flex-1 truncate text-left">{item.name}</span>
                      {modeLabel ? (
                        <span className={`rounded-sm px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${isActive ? 'bg-white/15 text-white border border-white/15' : modeBadgeClassName[item.mode as Exclude<PanelMode, 'live'>]}`}>
                          {modeLabel}
                        </span>
                      ) : null}
                      {item.id === 'kyc' && (
                        <span className="rounded-sm bg-[#d9383a] px-2 py-0.5 text-[10px] font-bold text-white">4</span>
                      )}
                      {item.id === 'payouts' && (
                        <span className="rounded-sm bg-[#f2b84b] px-2 py-0.5 text-[10px] font-bold text-[#213844]">2</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* User profile actions */}
        <div className="border-t border-[#d5dee5] bg-[#fbfcfd] p-4">
          <button
            onClick={handleLogout}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-sm border border-[#d4dce1] bg-white px-4 text-sm font-semibold text-[#46606d] shadow-sm transition hover:border-[#c84d4d] hover:bg-[#fff5f5] hover:text-[#b54141]"
          >
            <LogOut className="w-4 h-4" />
            Sign Out Account
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top Header - Slate Blue Style matching screenshot */}
        <header className="bg-[#0f2e4a] text-white h-16 flex items-center justify-between px-6 shadow-md border-b border-[#0b2136] shrink-0">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              className="p-1.5 hover:bg-[#153e63] rounded-lg transition-colors cursor-pointer"
            >
              <Menu className="w-5 h-5 text-zinc-100" />
            </button>
            <span className="font-semibold text-sm tracking-wide text-zinc-100">
              Welcome Ticpin Super Admin Console!
            </span>
          </div>

          <div className="flex items-center gap-6">
            {/* Balance Indicator Widget - inspired by "My Balance" in screenshot */}
            <div className="hidden md:flex items-center bg-[#153e63] border border-[#1e4e7a] rounded-lg px-4 py-1.5 text-xs shadow-inner">
              <span className="text-zinc-300 mr-2">Wallet Gross Revenue:</span>
              <span className="font-bold text-emerald-400">₹4,82,450.00/-</span>
            </div>

            <div className="flex items-center gap-3">
              <div className="relative p-1.5 hover:bg-[#153e63] rounded-full transition-colors cursor-pointer">
                <Bell className="w-4 h-4 text-zinc-200" />
                <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full" />
              </div>

              <div className="h-6 w-px bg-[#153e63]" />

              {/* User Dropdown */}
              <div className="flex items-center gap-2 cursor-pointer group">
                <div className="w-8 h-8 rounded-full bg-sky-500 text-white flex items-center justify-center font-bold text-xs uppercase border border-sky-400 shadow-md">
                  {adminInitials}
                </div>
                <div className="hidden sm:block text-left">
                  <div className="text-xs font-bold leading-tight">{adminName}</div>
                  <div className="text-[10px] text-sky-300 leading-none">{adminEmail}</div>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-zinc-300 group-hover:text-white transition-colors" />
              </div>
            </div>
          </div>
        </header>

        {/* Warning Banner - Red/Orange Style matching the warning banner in screenshot */}
       

        {/* Dynamic Inner Body Box */}
        <main className="flex-1 overflow-y-auto p-6 relative">
          <div className="max-w-[1440px] mx-auto h-full">
            {renderContent()}
          </div>
        </main>
      </div>
    </div>
  );
}
