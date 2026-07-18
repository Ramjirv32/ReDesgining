import { Suspense } from 'react';
import TicketsOverviewClient from '@/components/organizer/analytics/TicketsOverviewClient';
import OrganizerHeader from '@/components/organizer/OrganizerHeader';

export default function TicketsOverviewPage() {
    return (
        <div className="flex flex-col min-h-screen font-[family-name:var(--font-anek-latin)] bg-[#F8F9FA]">
            <OrganizerHeader />
            <main className="flex-1 px-8 md:px-14 lg:px-20 py-16">
                <Suspense fallback={
                    <div className="flex-1 flex items-center justify-center min-h-[400px]">
                        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#5331EA]" />
                    </div>
                }>
                    <TicketsOverviewClient />
                </Suspense>
            </main>
        </div>
    );
}
