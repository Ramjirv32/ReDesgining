import { cookies } from 'next/headers';
import AnalyticsClient from '@/components/organizer/AnalyticsClient';
import { redirect } from 'next/navigation';

async function fetchAnalytics(filter: string, cookieHeader: string) {
    const backendUrl = process.env.BACKEND_URL || process.env.NEXT_PUBLIC_BACKEND_URL || '';
    try {
        const res = await fetch(`${backendUrl}/api/organizer/analytics?filter=${filter}`, {
            headers: { Cookie: cookieHeader },
            cache: 'no-store',
        });
        if (res.status === 401) return null;
        if (!res.ok) return null;
        return res.json();
    } catch {
        return null;
    }
}

const emptyData = {
    totalCollectedAmount: 0,
    totalRefundedAmount: 0,
    totalNetRevenue: 0,
    totalBookings: 0,
    chartData: [],
    totalPayoutAmount: 0,
    pendingPayoutAmount: 0,
    approvedPayoutAmount: 0,
    rejected_payout_amount: 0,
};

export default async function AnalyticsPage() {
    const cookieStore = await cookies();
    const cookieHeader = cookieStore.getAll().map(c => `${c.name}=${c.value}`).join('; ');
    const filter = 'all';

    const data = await fetchAnalytics(filter, cookieHeader);
    if (data === null) redirect('/list-your-events/Login');

    return (
        <AnalyticsClient initialData={data ?? emptyData} initialFilter={filter} organizerId="" />
    );
}
