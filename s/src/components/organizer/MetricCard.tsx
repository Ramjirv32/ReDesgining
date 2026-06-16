'use client';

import React from 'react';

interface MetricCardProps {
    title: string;
    value: string;
    icon: React.ReactNode;
    bgColor: string;
    borderColor?: string;
    isNegative?: boolean;
}

export default function MetricCard({
    title,
    value,
    icon,
    bgColor,
    borderColor,
    isNegative
}: MetricCardProps) {
    return (
        <div className={`bg-white p-6 border ${borderColor || 'border-zinc-200'} rounded-[24px] shadow-sm flex flex-col gap-4 transition-all duration-300 hover:-translate-y-1 hover:shadow-md animate-in fade-in slide-in-from-bottom-4 duration-500`}>
            <div className="flex items-center justify-between">
                <div className={`w-12 h-12 rounded-2xl ${bgColor} flex items-center justify-center`}>
                    {icon}
                </div>
            </div>
            <div>
                <p className="text-[14px] font-semibold text-[#686868] uppercase tracking-wider mb-1 font-[family-name:var(--font-anek-latin)]">
                    {title}
                </p>
                <h3 className={`text-[32px] font-bold leading-none font-[family-name:var(--font-anek-latin)] ${isNegative ? 'text-red-600' : 'text-black'}`}>
                    {value}
                </h3>
            </div>
        </div>
    );
}
