'use client';

import React, { useState, useEffect } from 'react';
import {
  TrendingUp, Users, DollarSign, Ticket, Activity, ShieldAlert, CheckCircle,
  ArrowUpRight, AlertTriangle, ShieldCheck, Mail, Calendar, MapPin, Tag, Percent,
  Terminal, Sparkles, RefreshCw, Layers, CheckSquare, PlusSquare
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, AreaChart, Area } from 'recharts';
import { newAdminApi } from '@/lib/api/admin';

const salesData = [
  { name: 'Jan', music: 4000, comedy: 2400, sports: 1800 },
  { name: 'Feb', music: 5000, comedy: 3000, sports: 2200 },
  { name: 'Mar', music: 6000, comedy: 3500, sports: 2500 },
  { name: 'Apr', music: 5500, comedy: 3100, sports: 2900 },
  { name: 'May', music: 7000, comedy: 4000, sports: 3400 },
  { name: 'Jun', music: 9000, comedy: 5200, sports: 4100 },
  { name: 'Jul', music: 12000, comedy: 6800, sports: 5600 },
];

interface PlatformStats {
  totalOrganizers: number;
  pendingKYC: number;
  totalEvents: number;
  totalUsers: number;
  checkedInToday: number;
  activeVerifiers: number;
}

export default function OverviewPanel() {
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'music' | 'comedy' | 'sports'>('music');

  useEffect(() => {
    newAdminApi.getPlatformStats()
      .then(s => setStats(s))
      .catch(() => {/* non-critical: keep cards at placeholder */})
      .finally(() => setStatsLoading(false));
  }, []);

  const [tasks, setTasks] = useState([
    { id: 1, text: 'Review 4 pending KYC verification requests', completed: false, badge: 'High' },
    { id: 2, text: 'Audit payout settlements for Coimbatore Food Fest', completed: true, badge: 'Normal' },
    { id: 3, text: 'Sync Redis Cache cluster for dynamic discount codes', completed: false, badge: 'Normal' },
    { id: 4, text: 'Database backup and migration check', completed: false, badge: 'Critical' },
  ]);

  const toggleTask = (id: number) => {
    setTasks((tasks || []).map(t => t && t.id === id ? { ...t, completed: !t.completed } : t).filter(Boolean) as any);
  };

  return (
    <div className="space-y-6 animate-fade-in font-sans">
      
      {/* 4 live stat cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white border border-[#e2e8f0] rounded-xl p-5 shadow-sm relative overflow-hidden flex items-center justify-between">
          <div className="space-y-2">
            <span className="text-[11px] font-bold text-sky-700 uppercase tracking-wider">KYC &amp; Approvals</span>
            <div className="flex items-baseline gap-2">
              <h3 className="text-3xl font-extrabold text-slate-800">
                {statsLoading ? '—' : (stats?.pendingKYC ?? 0).toLocaleString()}
              </h3>
              <span className="text-xs text-amber-600 font-semibold">Pending</span>
            </div>
            <p className="text-[10px] text-zinc-400">
              {statsLoading ? 'Loading…' : `${(stats?.totalOrganizers ?? 0).toLocaleString()} total organizers`}
            </p>
          </div>
          <div className="w-12 h-12 rounded-full bg-sky-50 flex items-center justify-center text-sky-600">
            <ShieldCheck className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white border border-[#e2e8f0] rounded-xl p-5 shadow-sm relative overflow-hidden flex items-center justify-between">
          <div className="space-y-2">
            <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">Scanner Accounts</span>
            <div className="flex items-baseline gap-2">
              <h3 className="text-3xl font-extrabold text-slate-800">
                {statsLoading ? '—' : (stats?.activeVerifiers ?? 0).toLocaleString()}
              </h3>
              <span className="text-xs text-emerald-600 font-semibold">Active Verifiers</span>
            </div>
            <p className="text-[10px] text-zinc-400">Gate scanner accounts across all events</p>
          </div>
          <div className="w-12 h-12 rounded-full bg-emerald-50 flex items-center justify-center text-emerald-600">
            <Activity className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white border border-[#e2e8f0] rounded-xl p-5 shadow-sm relative overflow-hidden flex items-center justify-between">
          <div className="space-y-2">
            <span className="text-[11px] font-bold text-amber-700 uppercase tracking-wider">Total Events</span>
            <div className="flex items-baseline gap-2">
              <h3 className="text-3xl font-extrabold text-slate-800">
                {statsLoading ? '—' : (stats?.totalEvents ?? 0).toLocaleString()}
              </h3>
              <span className="text-xs text-amber-600 font-semibold">Listed</span>
            </div>
            <p className="text-[10px] text-zinc-400">
              {statsLoading ? '' : `${(stats?.totalUsers ?? 0).toLocaleString()} registered users`}
            </p>
          </div>
          <div className="w-12 h-12 rounded-full bg-amber-50 flex items-center justify-center text-amber-600">
            <Ticket className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white border border-[#e2e8f0] rounded-xl p-5 shadow-sm relative overflow-hidden flex items-center justify-between">
          <div className="space-y-2">
            <span className="text-[11px] font-bold text-purple-700 uppercase tracking-wider">Active Attendees</span>
            <div className="flex items-baseline gap-2">
              <h3 className="text-3xl font-extrabold text-slate-800">
                {statsLoading ? '—' : (stats?.checkedInToday ?? 0).toLocaleString()}
              </h3>
              <span className="text-xs text-purple-600 font-semibold">Checked In Today</span>
            </div>
            <p className="text-[10px] text-zinc-400">Live gate check-in count</p>
          </div>
          <div className="w-12 h-12 rounded-full bg-purple-50 flex items-center justify-center text-purple-600">
            <Users className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Row 2: Grid containing Pending Evaluations, Exam Vouchers table and Student Performance Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left Column: Pending Evaluations / Listings */}
        <div className="bg-white border border-[#e2e8f0] rounded-xl p-5 shadow-sm flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 border-b border-[#f1f5f9] pb-3 mb-4">
              Pending Organizer Approvals
            </h3>
            <div className="space-y-4">
              <div className="flex items-center gap-3 p-3 bg-zinc-50 rounded-xl hover:bg-zinc-100/80 transition-colors">
                <div className="w-9 h-9 rounded-lg bg-orange-100 flex items-center justify-center text-orange-600 shrink-0 font-bold text-sm">
                  C
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-slate-850 truncate">Chennai Music Fest 2026</div>
                  <div className="text-[10px] text-zinc-400 truncate">Pending verification • Awaiting layout approval</div>
                </div>
              </div>

              <div className="flex items-center gap-3 p-3 bg-zinc-50 rounded-xl hover:bg-zinc-100/80 transition-colors">
                <div className="w-9 h-9 rounded-lg bg-blue-100 flex items-center justify-center text-blue-600 shrink-0 font-bold text-sm">
                  G
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-slate-850 truncate">Goa Standup Comedy Jam</div>
                  <div className="text-[10px] text-zinc-400 truncate">Awaiting Host KYC validation</div>
                </div>
              </div>

              <div className="flex items-center gap-3 p-3 bg-zinc-50 rounded-xl hover:bg-zinc-100/80 transition-colors">
                <div className="w-9 h-9 rounded-lg bg-emerald-100 flex items-center justify-center text-emerald-600 shrink-0 font-bold text-sm">
                  H
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-slate-850 truncate">Hyderabad Arena Cricket Open</div>
                  <div className="text-[10px] text-zinc-400 truncate">Price checklist mismatch • Needs review</div>
                </div>
              </div>
            </div>
          </div>
          <div className="pt-4 mt-4 border-t border-[#f1f5f9] text-center">
            <span className="text-[11px] font-bold text-sky-600 hover:text-sky-700 cursor-pointer transition-colors">
              View All Pending Reviews ({3})
            </span>
          </div>
        </div>

        {/* Middle Column: Exam Vouchers style - ticket categories pricing and capacity */}
        <div className="bg-white border border-[#e2e8f0] rounded-xl p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 border-b border-[#f1f5f9] pb-3 mb-4">
            Recent Event Vouchers / Tickets
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left text-zinc-500">
              <thead>
                <tr className="text-[10px] text-zinc-400 uppercase tracking-wider border-b border-zinc-100">
                  <th className="pb-2">Ticket Category</th>
                  <th className="pb-2 text-right">Pricing (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-50">
                <tr>
                  <td className="py-2.5 font-medium text-slate-850">VIP Premium Pass {`[Access all zones]`}</td>
                  <td className="py-2.5 text-right font-semibold text-slate-900">4,950</td>
                </tr>
                <tr>
                  <td className="py-2.5 font-medium text-slate-850">Early Bird Special {`[Limited capacity]`}</td>
                  <td className="py-2.5 text-right font-semibold text-slate-900">1,250</td>
                </tr>
                <tr>
                  <td className="py-2.5 font-medium text-slate-850">General Admission {`[Normal entry]`}</td>
                  <td className="py-2.5 text-right font-semibold text-slate-900">890</td>
                </tr>
                <tr>
                  <td className="py-2.5 font-medium text-slate-850">Elite Suite Lounge {`[Includes Dining]`}</td>
                  <td className="py-2.5 text-right font-semibold text-slate-900">15,899</td>
                </tr>
                <tr>
                  <td className="py-2.5 font-medium text-slate-850">Corporate Team Pass {`[Min 10 Pax]`}</td>
                  <td className="py-2.5 text-right font-semibold text-slate-900">14,400</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Column: Performance Summary style */}
        <div className="bg-white border border-[#e2e8f0] rounded-xl p-5 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex justify-between items-center border-b border-[#f1f5f9] pb-3 mb-4">
              <h3 className="text-sm font-bold text-slate-900">Performance Summary</h3>
              <div className="flex gap-1.5 bg-zinc-100 p-0.5 rounded-lg text-[10px] font-bold">
                <button 
                  onClick={() => setActiveTab('music')}
                  className={`px-2 py-1 rounded-md transition-all ${activeTab === 'music' ? 'bg-white text-zinc-950 shadow-sm' : 'text-zinc-500'}`}
                >
                  MUSIC
                </button>
                <button 
                  onClick={() => setActiveTab('comedy')}
                  className={`px-2 py-1 rounded-md transition-all ${activeTab === 'comedy' ? 'bg-white text-zinc-950 shadow-sm' : 'text-zinc-500'}`}
                >
                  COMEDY
                </button>
              </div>
            </div>

            {/* Performance Indicators */}
            <div className="space-y-4">
              <div>
                <div className="flex justify-between text-xs font-semibold text-slate-800 mb-1">
                  <span>Gross Sales volume</span>
                  <span className="text-sky-600">₹3,42,000.00</span>
                </div>
                <div className="w-full bg-zinc-150 h-2 rounded-full overflow-hidden">
                  <div className="bg-sky-500 h-full rounded-full transition-all duration-500" style={{ width: activeTab === 'music' ? '82%' : '58%' }} />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold text-slate-800 mb-1">
                  <span>Checked In attendees ratio</span>
                  <span className="text-emerald-650">92.4%</span>
                </div>
                <div className="w-full bg-zinc-150 h-2 rounded-full overflow-hidden">
                  <div className="bg-emerald-500 h-full rounded-full transition-all duration-500" style={{ width: activeTab === 'music' ? '92%' : '75%' }} />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold text-slate-800 mb-1">
                  <span>Ticket lock retention</span>
                  <span className="text-amber-600">88.5%</span>
                </div>
                <div className="w-full bg-zinc-150 h-2 rounded-full overflow-hidden">
                  <div className="bg-amber-505 h-full rounded-full transition-all duration-500" style={{ width: activeTab === 'music' ? '88%' : '67%' }} />
                </div>
              </div>
            </div>
          </div>
          <div className="pt-4 border-t border-[#f1f5f9] text-[10px] text-zinc-400">
            * Stats sync dynamically with live database entries every 15 minutes.
          </div>
        </div>
      </div>

      {/* Row 3: Quick Links & Tasks and Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Quick Links & Today's Tasks */}
        <div className="bg-white border border-[#e2e8f0] rounded-xl p-5 shadow-sm space-y-6 lg:col-span-1">
          {/* Quick Links */}
          <div>
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider text-zinc-400 mb-3">
              Quick Admin Actions
            </h3>
            <div className="flex gap-2">
              <button className="flex-1 py-2 bg-sky-50 hover:bg-sky-100 text-sky-700 text-xs font-bold rounded-lg border border-sky-200 flex items-center justify-center gap-1.5 transition-colors">
                <RefreshCw className="w-3.5 h-3.5" /> Force Cache Sync
              </button>
              <button className="flex-1 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold rounded-lg border border-emerald-200 flex items-center justify-center gap-1.5 transition-colors">
                <ShieldCheck className="w-3.5 h-3.5" /> Verify SSL status
              </button>
            </div>
          </div>

          {/* Today's Tasks */}
          <div>
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider text-zinc-400 mb-3">
              Today's Administrative Tasks
            </h3>
            <div className="space-y-3">
              {(tasks || []).map((t, idx) => t ? (
                <div key={t.id || idx} className="flex items-start gap-2.5">
                  <input 
                    type="checkbox" 
                    checked={!!t.completed} 
                    onChange={() => toggleTask(t.id)}
                    className="w-4 h-4 rounded text-sky-600 mt-0.5 cursor-pointer focus:ring-sky-500 border-zinc-300"
                  />
                  <div className="flex-1 min-w-0">
                    <span className={`text-xs block leading-snug font-medium cursor-pointer ${t.completed ? 'line-through text-zinc-400' : 'text-slate-800'}`}>
                      {t.text || ''}
                    </span>
                    <span className={`inline-block px-1.5 py-0.2 mt-1 rounded text-[8px] font-bold uppercase ${
                      t.badge === 'Critical' ? 'bg-red-100 text-red-700' : t.badge === 'High' ? 'bg-amber-100 text-amber-700' : 'bg-zinc-100 text-zinc-650'
                    }`}>
                      {t.badge || 'Normal'}
                    </span>
                  </div>
                </div>
              ) : null)}
            </div>
          </div>
        </div>

        {/* Right Column: Statistics Charts */}
        <div className="bg-white border border-[#e2e8f0] rounded-xl p-5 shadow-sm lg:col-span-2 space-y-6">
          <div className="flex justify-between items-center border-b border-[#f1f5f9] pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Statistics (Current Month)</h3>
              <p className="text-zinc-400 text-[10px]">Comparative analytics across major categories</p>
            </div>
            <select className="px-2.5 py-1 border border-[#e2e8f0] bg-white rounded-lg text-xs text-zinc-650 shadow-sm focus:outline-none">
              <option>July 2026</option>
              <option>June 2026</option>
              <option>Yearly Summary</option>
            </select>
          </div>

          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={salesData}>
                <defs>
                  <linearGradient id="colorMusic" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.2}/>
                    <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0}/>
                  </linearGradient>
                  <linearGradient id="colorComedy" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.2}/>
                    <stop offset="95%" stopColor="#f59e0b" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} tickLine={false} />
                <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} />
                <Tooltip />
                <Area type="monotone" dataKey="music" name="Music Events" stroke="#0ea5e9" strokeWidth={2} fillOpacity={1} fill="url(#colorMusic)" />
                <Area type="monotone" dataKey="comedy" name="Comedy Events" stroke="#f59e0b" strokeWidth={2} fillOpacity={1} fill="url(#colorComedy)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

    </div>
  );
}
