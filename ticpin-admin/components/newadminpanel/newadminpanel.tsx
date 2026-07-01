'use client';

import React, { useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { 
  LayoutDashboard, Activity, Building, ShieldCheck, FileText, ShieldAlert,
  Users, Ticket, Heart, Calendar, Play, Coffee, Shield, Grid, DollarSign,
  FileCheck, HeartHandshake, Tag, Percent, Bell, MessageSquare, ShieldAlert as Guard,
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
const BookingsMasterPanel = dynamic(() => import('./panels/BookingsMaster'));
const PayoutSettlementsPanel = dynamic(() => import('./panels/PayoutSettlements'));
const OfflineReceiptsPanel = dynamic(() => import('./panels/OfflineReceipts'));
const ReceiptVerificationPanel = dynamic(() => import('./panels/ReceiptVerification'));
const DonationsRefundsPanel = dynamic(() => import('./panels/DonationsRefunds'));
const DiscountCouponsPanel = dynamic(() => import('./panels/DiscountCoupons'));
const DynamicOffersPanel = dynamic(() => import('./panels/DynamicOffers'));
const PushNotificationsPanel = dynamic(() => import('./panels/PushNotifications'));
const SupportTicketsPanel = dynamic(() => import('./panels/SupportTickets'));
const SecurityLogsPanel = dynamic(() => import('./panels/SecurityLogs'));
const AssetManagerPanel = dynamic(() => import('./panels/AssetManager'));
const DatabaseEditorPanel = dynamic(() => import('./panels/DatabaseEditor'));
const CacheManagementPanel = dynamic(() => import('./panels/CacheManagement'));
const AdminDirectoryPanel = dynamic(() => import('./panels/AdminDirectory'));
const SalesVelocityPanel = dynamic(() => import('./panels/SalesVelocity'));
const RateLimitsPanel = dynamic(() => import('./panels/RateLimits'));

// List of all 28 navigation items divided by categories
const navCategories = [
  {
    title: 'OVERVIEW & METRICS',
    items: [
      { id: 'overview', name: 'Dashboard Overview', icon: LayoutDashboard },
      { id: 'status', name: 'Live Platform Status', icon: Activity },
      { id: 'sales', name: 'Sales Velocity', icon: BarChart3 }
    ]
  },
  {
    title: 'ORGANIZERS & VENDORS',
    items: [
      { id: 'orgs', name: 'Organizer Directory', icon: Building },
      { id: 'kyc', name: 'KYC & Approvals', icon: ShieldCheck },
      { id: 'agreements', name: 'Agreements & Contracts', icon: FileText },
      { id: 'credlogs', name: 'Credential Logs', icon: ShieldAlert }
    ]
  },
  {
    title: 'USERS & CUSTOMERS',
    items: [
      { id: 'users', name: 'User Directory', icon: Users },
      { id: 'ticpass', name: 'Ticpass Management', icon: Ticket },
      { id: 'preferences', name: 'User Preferences', icon: Heart }
    ]
  },
  {
    title: 'INVENTORY & LISTINGS',
    items: [
      { id: 'events', name: 'Events Inventory', icon: Calendar },
      { id: 'play', name: 'Play (Turfs)', icon: Play },
      { id: 'dining', name: 'Dining Partners', icon: Coffee },
      { id: 'scanners', name: 'Gate Scanners', icon: Shield }
    ]
  },
  {
    title: 'FINANCIALS & PAYOUTS',
    items: [
      { id: 'bookings', name: 'All Bookings Master', icon: Grid },
      { id: 'payouts', name: 'Payout Settlements', icon: DollarSign },
      { id: 'receipts', name: 'Offline Receipts', icon: FileCheck },
      { id: 'receipt-verification', name: 'Receipt Verification', icon: FileCheck },
      { id: 'refunds', name: 'Donations & Refunds', icon: HeartHandshake }
    ]
  },
  {
    title: 'MARKETING & ENGAGEMENT',
    items: [
      { id: 'coupons', name: 'Discount Coupons', icon: Tag },
      { id: 'offers', name: 'Dynamic Offers', icon: Percent },
      { id: 'notifications', name: 'Push Notifications', icon: Bell }
    ]
  },
  {
    title: 'SUPPORT & SECURITY',
    items: [
      { id: 'support', name: 'Support Tickets', icon: MessageSquare },
      { id: 'seclogs', name: 'Security Audit Logs', icon: Guard },
      { id: 'assets', name: 'Asset Manager', icon: ImageIcon },
      { id: 'ratelimits', name: 'API Rate Limits', icon: Lock }
    ]
  },
  {
    title: 'SYSTEM (SUPER ADMIN)',
    items: [
      { id: 'database', name: 'Database Editor (CRUD)', icon: Database },
      { id: 'cache', name: 'Cache Management', icon: Cpu },
      { id: 'admins', name: 'Admin Directory', icon: UserCheck }
    ]
  }
];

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

  const setActiveTab = (tabId: string) => {
    if (tabId === 'overview') {
      router.push('/');
    } else {
      router.push(`/${tabId}`);
    }
  };
  const [sidebarSearch, setSidebarSearch] = useState('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [adminProfile] = useState<AdminProfile>(getStoredAdminProfile);

  const renderContent = () => {
    switch (activeTab) {
      case 'overview': return <OverviewPanel />;
      case 'status': return <StatusPanel />;
      case 'sales': return <SalesVelocityPanel />;
      case 'orgs': return <OrganizerDirectoryPanel />;
      case 'kyc': return <KYCApprovalsPanel />;
      case 'agreements': return <AgreementsPanel />;
      case 'credlogs': return <CredentialLogsPanel />;
      case 'users': return <UserDirectoryPanel />;
      case 'ticpass': return <TicpassManagementPanel />;
      case 'preferences': return <UserPreferencesPanel />;
      case 'events': return <EventsPanel />;
      case 'play': return <PlayPanel />;
      case 'dining': return <DiningPanel />;
      case 'scanners': return <GateScannersPanel />;
      case 'bookings': return <BookingsMasterPanel />;
      case 'payouts': return <PayoutSettlementsPanel />;
      case 'receipts': return <OfflineReceiptsPanel />;
      case 'receipt-verification': return <ReceiptVerificationPanel />;
      case 'refunds': return <DonationsRefundsPanel />;
      case 'coupons': return <DiscountCouponsPanel />;
      case 'offers': return <DynamicOffersPanel />;
      case 'notifications': return <PushNotificationsPanel />;
      case 'support': return <SupportTicketsPanel />;
      case 'seclogs': return <SecurityLogsPanel />;
      case 'assets': return <AssetManagerPanel />;
      case 'ratelimits': return <RateLimitsPanel />;
      case 'database': return <DatabaseEditorPanel />;
      case 'cache': return <CacheManagementPanel />;
      case 'admins': return <AdminDirectoryPanel />;
      default: return <OverviewPanel />;
    }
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
  const filteredNavCategories = navCategories.map(cat => {
    const items = cat.items.filter(item => 
      item.name.toLowerCase().includes(sidebarSearch.toLowerCase())
    );
    return { ...cat, items };
  }).filter(cat => cat.items.length > 0);

  return (
    <div className="flex h-screen bg-[#f3f7fa] overflow-hidden font-sans">
      {/* Sidebar Navigation - matches the dark dashboard layout */}
      <aside className={`bg-[#1c2a38] flex flex-col h-full z-20 transition-all duration-300 ${sidebarCollapsed ? 'w-0 overflow-hidden' : 'w-64 border-r border-[#15202b]'}`}>
        <div className="p-5 border-b border-[#121c27] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-sky-500 flex items-center justify-center font-bold text-white text-base shadow-inner">T</div>
            <div>
              <h1 className="font-bold text-white text-sm leading-none">Ticpin Admin</h1>
              <span className="text-[10px] text-sky-400 font-semibold tracking-wider uppercase">GOD MODE PANEL</span>
            </div>
          </div>
        </div>

        {/* Sidebar Search Bar - Matches the screenshot's 'Search...' input */}
        <div className="p-3 border-b border-[#121c27]">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-zinc-400" />
            <input 
              type="text"
              placeholder="Search Menu..."
              value={sidebarSearch}
              onChange={e => setSidebarSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 bg-[#141f2a] border border-[#2b3a4a] text-xs rounded-lg text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
            />
          </div>
        </div>

        {/* Scrollable Navigation Categories */}
        <div className="flex-1 overflow-y-auto p-3 space-y-4 scrollbar-thin scrollbar-thumb-zinc-700">
          {filteredNavCategories.map((cat, idx) => (
            <div key={idx} className="space-y-1">
              <h3 className="text-[9px] font-bold text-zinc-450 tracking-wider px-2 uppercase text-zinc-400/80">{cat.title}</h3>
              <div className="space-y-0.5">
                {cat.items.map(item => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button 
                      key={item.id}
                      onClick={() => setActiveTab(item.id)}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[12px] font-medium transition-all ${
                        isActive 
                          ? 'bg-[#2a3c4f] text-white shadow-sm font-semibold border-l-2 border-sky-500 pl-2.5' 
                          : 'text-zinc-300 hover:bg-[#202e3d] hover:text-white'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-sky-400' : 'text-zinc-400'}`} />
                      <span className="truncate flex-1 text-left">{item.name}</span>
                      {item.id === 'kyc' && (
                        <span className="bg-[#d9383a] text-white text-[10px] font-bold px-2 py-0.5 rounded-full">4</span>
                      )}
                      {item.id === 'payouts' && (
                        <span className="bg-amber-500 text-zinc-900 text-[10px] font-bold px-2 py-0.5 rounded-full">2</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* User profile actions */}
        <div className="p-4 border-t border-[#121c27] bg-[#141f2a]">
          <button 
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-4 py-2 bg-[#202e3d] hover:bg-red-950/40 border border-[#2b3a4a] hover:border-red-900 rounded-xl text-xs font-bold text-zinc-300 hover:text-red-400 transition-all shadow-sm"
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
        <div className="bg-[#d9383a] text-white py-2.5 px-6 flex items-center justify-between text-xs font-semibold shadow-inner shrink-0">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-white shrink-0 animate-pulse" />
            <span>
              SYSTEM ALERT: 4 pending KYC approvals require evaluation. 2 withdrawal requests are pending settlement validation.
            </span>
          </div>
          <button 
            onClick={() => setActiveTab('kyc')}
            className="bg-white text-[#d9383a] hover:bg-zinc-100 px-3 py-1 rounded font-bold shadow-sm transition-all text-[10px] tracking-wide"
          >
            Review Now
          </button>
        </div>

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
