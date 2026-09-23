'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { Plus, RefreshCw, WifiOff } from 'lucide-react';
import { useRouter } from 'next/navigation';
import ListingCard, { type Listing } from './ListingCard';
import { eventsApi } from '@/lib/api/events';

interface ListingsGridProps {
    vertical: 'events';
    createPath: string;
    createLabel: string;
    accentColor: string;
    Icon: React.ElementType;
    searchQuery?: string;
    onDataCountChange?: (count: number) => void;
}

const VERTICAL_APIS = {
    events: eventsApi,
};

export default function ListingsGrid({ vertical, createPath, createLabel, accentColor, Icon, searchQuery = '', onDataCountChange }: ListingsGridProps) {
    const router = useRouter();
    const [listings, setListings] = useState<Listing[]>([]);
    const [loadingListings, setLoadingListings] = useState(true);
    const [errorMsg, setErrorMsg] = useState('');

    useEffect(() => {
        if (onDataCountChange && !loadingListings) {
            onDataCountChange(listings.length);
        }
    }, [listings.length, loadingListings, onDataCountChange]);

    const fetchListings = useCallback(async () => {
        setLoadingListings(true);
        setErrorMsg('');
        try {
            const api = VERTICAL_APIS[vertical];
            const data = await api.list() as Listing[];
            setListings(Array.isArray(data) ? data : []);
        } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : 'Failed to load listings');
        } finally {
            setLoadingListings(false);
        }
    }, [vertical]);

    useEffect(() => {
        fetchListings();
    }, [fetchListings]);

    const handleDelete = async (id: string) => {
        const api = VERTICAL_APIS[vertical];
        await api.delete(id);
        setListings(prev => prev.filter(l => l.id !== id));
    };

    if (loadingListings) {
        return (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 animate-pulse">
                {[1, 2, 3].map(i => (
                    <div key={i} className="bg-black/5 rounded-[20px] h-[280px]" />
                ))}
            </div>
        );
    }

    if (errorMsg) {
        const isServerDown =
            errorMsg.toLowerCase().includes('internal server error') ||
            errorMsg.toLowerCase().includes('failed to fetch') ||
            errorMsg.toLowerCase().includes('network') ||
            errorMsg.toLowerCase().includes('500');

        return (
            <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
                <div className="bg-white rounded-3xl p-8 max-w-md w-full border border-slate-200 shadow-md space-y-5 animate-fadeIn">
                    <div className="w-16 h-16 bg-amber-50 border border-amber-200 rounded-2xl flex items-center justify-center mx-auto text-amber-600 shadow-xs">
                        <WifiOff className="w-8 h-8" />
                    </div>

                    <div className="space-y-2">
                        <h3 className="text-lg font-black text-slate-900">
                            {isServerDown ? 'Server Temporarily Unavailable' : 'Unable to Load Events'}
                        </h3>
                        <p className="text-xs text-slate-500 font-bold leading-relaxed">
                            {isServerDown
                                ? 'We are currently unable to reach the Tickpin server. Please ensure the server is running and click retry below.'
                                : errorMsg}
                        </p>
                    </div>

                    <div className="pt-2">
                        <button
                            onClick={fetchListings}
                            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#0070e0] hover:bg-[#0060c0] text-white text-xs font-black transition-all cursor-pointer shadow-sm"
                        >
                            <RefreshCw size={15} /> Try Again
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    const filteredListings = listings.filter(l => 
        l.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (l.city && l.city.toLowerCase().includes(searchQuery.toLowerCase()))
    );

    if (filteredListings.length === 0) {
        return (
            <div className="text-center py-20 border-2 border-dashed border-black/10 rounded-[24px] w-full">
                <Icon size={40} className="mx-auto mb-4 text-black/20" />
                <p className="text-[18px] text-zinc-500">
                    {searchQuery ? `No matches for "${searchQuery}"` : 'No listings found.'}
                </p>
                {!searchQuery && (
                    <>
                        <p className="text-[14px] text-zinc-400 mt-1">
                            Click <strong>+</strong> above to create your first {vertical} listing.
                        </p>
                        <button
                            onClick={() => router.push(createPath)}
                            className="mt-6 bg-black text-white px-8 h-[44px] rounded-[12px] text-[15px] font-medium flex items-center gap-2 mx-auto"
                        >
                            <Plus size={16} /> {createLabel}
                        </button>
                    </>
                )}
            </div>
        );
    }

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between">
                <p className="text-[14px] text-zinc-500">{listings.length} listing{listings.length !== 1 ? 's' : ''}</p>
                <button
                    onClick={fetchListings}
                    className="flex items-center gap-1.5 text-[13px] text-zinc-400 hover:text-black"
                >
                    <RefreshCw size={13} /> Refresh
                </button>
            </div>
            <div className="flex flex-col gap-6">
                {filteredListings.map(listing => (
                    <ListingCard
                        key={listing.id}
                        listing={listing}
                        vertical={vertical}
                        onDelete={handleDelete}
                        accentColor={accentColor}
                    />
                ))}
            </div>
        </div>
    );
}
