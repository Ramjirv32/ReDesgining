'use client';

import React from 'react';
import OrganizerHeader from '@/components/organizer/OrganizerHeader';
import { TrendingUp, IndianRupee, Users, Activity, Clock, CheckCircle, Calendar } from 'lucide-react';

import MetricCard from './MetricCard';
import GradientMetricCard from './GradientMetricCard';
import ConversionFunnel from './ConversionFunnel';
import RevenueTimeline from './RevenueTimeline';
import RevenueDistribution from './RevenueDistribution';
import PerformanceSummary from './PerformanceSummary';

interface ChartDataItem {
    date: string;
    collected: number;
    refunded: number;
    payout?: number;
}

interface AnalyticsData {
    total_collected_amount?: number;
    totalCollectedAmount?: number;
    total_refunded_amount?: number;
    totalRefundedAmount?: number;
    total_net_revenue?: number;
    totalNetRevenue?: number;
    total_payout_amount?: number;
    totalPayoutAmount?: number;
    total_bookings?: number;
    totalBookings?: number;
    chart_data?: ChartDataItem[];
    chartData?: ChartDataItem[];
    total_views?: number;
    totalViews?: number;
    total_reservations?: number;
    totalReservations?: number;
    conversion_rate?: number;
    conversionRate?: number;
    
    // UI placeholder fields
    pendingPayoutAmount?: number;
    approvedPayoutAmount?: number;
}

export default function AnalyticsClient({ initialData, initialFilter, organizerId }: { 
    initialData: AnalyticsData, 
    initialFilter: string,
    organizerId: string 
}) {
    const [filter, setFilter] = React.useState(initialFilter);
    const [data, setData] = React.useState<AnalyticsData>(initialData);
    const [loading, setLoading] = React.useState(false);

    const handleFilterChange = async (newFilter: string) => {
        setFilter(newFilter);
        setLoading(true);
        try {
            const res = await fetch(`/backend/api/organizer/analytics?filter=${newFilter}`, {
                headers: { 'Authorization': `Bearer ${organizerId}` }
            });
            if (res.ok) {
                const result = await res.json();
                setData(result);
            }
        } catch (err) {
            console.error("Failed to fetch analytics:", err);
        } finally {
            setLoading(false);
        }
    };

    // Safe field extraction supporting both camelCase and snake_case API payloads
    const totalNetRevenue = data.total_net_revenue ?? data.totalNetRevenue ?? 0;
    const totalCollectedAmount = data.total_collected_amount ?? data.totalCollectedAmount ?? 0;
    const totalRefundedAmount = data.total_refunded_amount ?? data.totalRefundedAmount ?? 0;
    const totalPayoutAmount = data.total_payout_amount ?? data.totalPayoutAmount ?? 0;
    const totalBookings = data.total_bookings ?? data.totalBookings ?? 0;
    
    const rawChartData = data.chart_data ?? data.chartData ?? [];
    const chartData = rawChartData.map(item => ({
        date: item.date,
        collected: item.collected,
        refunded: item.refunded,
        payout: item.payout ?? 0
    }));

    const totalViews = data.total_views ?? data.totalViews ?? 0;
    const totalReservations = data.total_reservations ?? data.totalReservations ?? 0;
    const conversionRate = data.conversion_rate ?? data.conversionRate ?? 0;

    // Derived payout status counts for clean UI display
    const pendingPayoutAmount = data.pendingPayoutAmount ?? (totalNetRevenue - totalPayoutAmount);
    const approvedPayoutAmount = data.approvedPayoutAmount ?? totalPayoutAmount;

    return (
        <div className="flex flex-col min-h-screen font-[family-name:var(--font-anek-latin)] bg-[#F8F9FA]">
            <OrganizerHeader />

            <main className="flex-1 px-8 md:px-14 lg:px-20 py-16 animate-in fade-in duration-700">
                <div className="max-w-[1228px] mx-auto w-full space-y-12">
                    {/* Header Section */}
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                        <div>
                            <h1 className="text-[40px] font-bold text-black leading-none">
                                Performance Analytics
                            </h1>
                            <p className="text-[20px] font-medium text-[#686868] mt-2">
                                Track your revenue, bookings, and refunds
                            </p>
                        </div>
                        
                        <div className="flex flex-wrap items-center gap-4">
                            {/* Filter Buttons */}
                            <div className="bg-white border border-[#E9E9E9] rounded-xl p-1 flex shadow-sm">
                                {['all', 'month', 'week'].map((f) => (
                                    <button
                                        key={f}
                                        onClick={() => handleFilterChange(f)}
                                        disabled={loading}
                                        className={`px-6 py-2.5 rounded-lg text-sm font-semibold capitalize transition-all ${
                                            filter === f ? 'bg-black text-white shadow-md' : 'text-[#686868] hover:bg-zinc-50'
                                        } ${loading ? 'opacity-50 cursor-not-allowed' : ''}`}
                                    >
                                        {f === 'all' ? 'All Time' : `Last ${f}`}
                                    </button>
                                ))}
                            </div>

                            {/* Today Sync Badge */}
                            <div className="bg-gradient-to-br from-blue-50 to-indigo-100 border border-blue-200 rounded-xl px-4 py-2 flex items-center gap-2 select-none shadow-sm">
                                <Calendar className="text-blue-600" size={16} />
                                <span className="text-sm font-semibold text-blue-700">Updated today</span>
                            </div>
                        </div>
                    </div>

                    <div className="w-full h-[1px] bg-[#AEAEAE] opacity-35" />

                    {loading ? (
                        <div className="animate-pulse space-y-8">
                            <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                                {[1, 2, 3, 4].map(i => <div key={i} className="h-32 bg-zinc-200 rounded-3xl" />)}
                            </div>
                            <div className="h-[400px] bg-zinc-200 rounded-3xl" />
                        </div>
                    ) : (
                        <>
                            {/* KPI Metrics */}
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                                <GradientMetricCard
                                    title="Net Revenue"
                                    value={`₹${totalNetRevenue?.toLocaleString('en-IN')}`}
                                    change="+12.5%"
                                    positive={true}
                                    gradient="from-[#5331EA] to-[#866BFF]"
                                    icon={<TrendingUp size={24} className="text-white" />}
                                />
                                <GradientMetricCard
                                    title="Total Collected"
                                    value={`₹${totalCollectedAmount?.toLocaleString('en-IN')}`}
                                    change="+8.2%"
                                    positive={true}
                                    gradient="from-[#5331EA] to-[#866BFF]"
                                    icon={<IndianRupee size={24} className="text-white" />}
                                />
                                <GradientMetricCard
                                    title="Total Refunded"
                                    value={`₹${totalRefundedAmount?.toLocaleString('en-IN')}`}
                                    change="-2.1%"
                                    positive={false}
                                    gradient="from-[#5331EA] to-[#866BFF]"
                                    icon={<Activity size={24} className="text-white" />}
                                />
                                <GradientMetricCard
                                    title="Total Bookings"
                                    value={`${totalBookings}`}
                                    change="+15.3%"
                                    positive={true}
                                    gradient="from-[#5331EA] to-[#866BFF]"
                                    icon={<Users size={24} className="text-white" />}
                                />
                            </div>

                            {/* Payout Metrics */}
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                <MetricCard
                                    title="Total Payouts"
                                    value={`₹${totalPayoutAmount?.toLocaleString('en-IN')}`}
                                    icon={<IndianRupee size={24} className="text-[#5331EA]" />}
                                    bgColor="bg-[#EEEDFC]"
                                    borderColor="border-[#5331EA]/30"
                                />
                                <MetricCard
                                    title="Pending Payouts"
                                    value={`₹${pendingPayoutAmount?.toLocaleString('en-IN')}`}
                                    icon={<Clock size={24} className="text-[#E7C200]" />}
                                    bgColor="bg-[#FFFCED]"
                                    borderColor="border-[#E7C200]/30"
                                />
                                <MetricCard
                                    title="Approved Payouts"
                                    value={`₹${approvedPayoutAmount?.toLocaleString('en-IN')}`}
                                    icon={<CheckCircle size={24} className="text-[#5331EA]" />}
                                    bgColor="bg-[#EEEDFC]"
                                    borderColor="border-[#5331EA]/30"
                                />
                            </div>

                            {/* Funnel Metrics & Conversion Performance */}
                            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                                <div className="lg:col-span-2">
                                    <ConversionFunnel 
                                        totalViews={totalViews}
                                        totalReservations={totalReservations}
                                        totalBookings={totalBookings}
                                    />
                                </div>

                                <div className="bg-black text-white p-8 rounded-[32px] shadow-lg flex flex-col justify-between relative overflow-hidden transition-transform duration-300 hover:scale-[1.01]">
                                    <div className="absolute right-0 top-0 translate-x-8 -translate-y-8 w-48 h-48 bg-white/5 rounded-full blur-xl pointer-events-none"></div>
                                    <div className="space-y-2">
                                        <h4 className="text-zinc-400 text-xs font-bold uppercase tracking-wider font-[family-name:var(--font-anek-latin)]">
                                            Conversion Rate
                                        </h4>
                                        <div className="flex items-baseline gap-2 font-[family-name:var(--font-anek-latin)]">
                                            <span className="text-6xl font-black tracking-tight">
                                                {conversionRate?.toFixed(2) || '0.00'}
                                            </span>
                                            <span className="text-2xl font-bold text-emerald-400">%</span>
                                        </div>
                                        <p className="text-zinc-400 text-sm font-medium pt-2 font-[family-name:var(--font-anek-latin)]">
                                            Your event conversion rate tracks audience interest dynamically to optimize checkout speed.
                                        </p>
                                    </div>
                                    <div className="border-t border-white/10 pt-4 mt-6 flex justify-between items-center text-xs font-semibold text-zinc-300 font-[family-name:var(--font-anek-latin)]">
                                        <span>Industry Benchmark: 2.5%</span>
                                        <span className="text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-md">Healthy</span>
                                    </div>
                                </div>
                            </div>

                            {/* Revenue Timeline Graph */}
                            <RevenueTimeline chartData={chartData} />

                            {/* Pie Chart & Performance Summary Card */}
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                                <RevenueDistribution 
                                    totalNetRevenue={totalNetRevenue}
                                    totalRefundedAmount={totalRefundedAmount}
                                    totalPayoutAmount={totalPayoutAmount}
                                />
                                <PerformanceSummary 
                                    totalNetRevenue={totalNetRevenue}
                                    totalBookings={totalBookings}
                                    conversionRate={conversionRate}
                                />
                            </div>
                        </>
                    )}
                </div>
            </main>
        </div>
    );
}
