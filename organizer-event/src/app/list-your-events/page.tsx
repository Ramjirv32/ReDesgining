'use client';
import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import CreatorSteps from '@/app/list-your-events/list-your-Setups/CreatorSteps';
import { ChevronRight } from 'lucide-react';
import { getOrganizerSession } from '@/lib/auth/organizer';

export default function ListYourEventsPage() {
    const router = useRouter();
    const [hasCheckedSession, setHasCheckedSession] = useState(false);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        // CRITICAL FIX: Add delay to allow cookies to persist from redirect
        // Browser needs time to process Set-Cookie headers before checking
        const timer = setTimeout(() => {
            setHasCheckedSession(true);
            setIsLoading(false);
        }, 300); // 300ms for cookie persistence
        
        return () => clearTimeout(timer);
    }, []);

    useEffect(() => {
        if (!hasCheckedSession) return;

        const session = getOrganizerSession();
        console.log('[ListYourEvents] Session check:', { session, hasCheckedSession });
        
        if (session) {
            const status = session.categoryStatus?.events;
            console.log('[ListYourEvents] Redirecting based on status:', status);
            
            if (status === 'approved' || status === 'pending' || status === 'rejected') {
                console.log('[ListYourEvents] Redirecting to home');
                router.replace('/');
            } else {
                console.log('[ListYourEvents] Redirecting to setup');
                router.replace('/list-your-events/setup');
            }
        } else {
            console.log('[ListYourEvents] No session found, staying on page');
        }
        // If no session, stay on page and let user click "Start journey" button
        // This prevents redirect loops
    }, [hasCheckedSession, router]);

    const handleStart = () => {
        const session = getOrganizerSession();
        if (session) {
            const status = session.categoryStatus?.events;
            if (status === 'approved' || status === 'pending' || status === 'rejected') {
                router.push('/');
            } else {
                router.push('/list-your-events/setup');
            }
        } else {
            // User not logged in, go to login page
            router.push('/list-your-events/Login');
        }
    };

    if (isLoading) {
        return (
            <div className="overflow-hidden flex flex-col font-[family-name:var(--font-anek-latin)] h-[calc(100vh-80px)] bg-gradient-to-b from-[#F3EFFF] via-white to-white items-center justify-center">
                <div className="text-center">
                    <div className="h-12 w-12 border-4 border-gray-200 border-t-black rounded-full animate-spin mx-auto mb-4"></div>
                    <p className="text-gray-600">Loading...</p>
                </div>
            </div>
        );
    }

    return (
        <div
            className="overflow-hidden flex flex-col font-[family-name:var(--font-anek-latin)] h-[calc(100vh-80px)] bg-gradient-to-b from-[#F3EFFF] via-white to-white"
        >
            <main className="flex-1 flex flex-col items-center justify-center px-4 md:px-14 py-5 overflow-hidden">
                <div className="w-full max-w-[1200px] grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-24 items-center">
                    <div className="w-full">
                        <h1 className="text-[36px] md:text-[40px] font-medium text-black leading-[44px]" style={{ fontFamily: 'var(--font-anek-latin)' }}>
                            Earn more as you grow with <br />
                            the right audience
                        </h1>
                    </div>
                    <div>
                        <CreatorSteps type="events" />
                    </div>
                </div>
                <div className="mt-10 md:mt-12">
                    <button
                        onClick={handleStart}
                        className="bg-black text-white px-8 h-[56px] rounded-[15px] flex items-center justify-center gap-2 text-[20px] font-medium transition-all group active:scale-95"
                        style={{ fontFamily: 'var(--font-anek-latin)' }}
                    >
                        Start your journey <div className="w-5 h-5 bg-white rounded-full flex items-center justify-center ml-2 border border-black"><ChevronRight size={14} className="text-black transition-transform" /></div>
                    </button>
                </div>
            </main>
        </div>
    );
}
