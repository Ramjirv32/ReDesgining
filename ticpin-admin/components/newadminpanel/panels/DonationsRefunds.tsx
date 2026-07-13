'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { Heart, RefreshCcw, RefreshCw } from 'lucide-react';
import { newAdminApi } from '@/lib/api/admin';

interface DonationRecord {
  id: string;
  userName: string;
  userEmail?: string;
  eventName?: string;
  bookingType: string;
  originalAmount: number;
  donationAmount: number;
  refundAmount: number;
  cancelReason?: string;
  createdAt: string;
}

function fmt(amount: number) {
  return `₹${amount.toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

export default function DonationsRefundsPanel() {
  const [donations, setDonations] = useState<DonationRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [totalDonated, setTotalDonated] = useState(0);
  const [totalRefunded, setTotalRefunded] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const limit = 50;

  const fetchDonations = useCallback(async (p: number) => {
    setLoading(true);
    setError('');
    try {
      const res = await newAdminApi.getDonations(p, limit);
      setDonations(res.data ?? []);
      setTotal(res.total ?? 0);
      setTotalDonated(res.totalDonated ?? 0);
      setTotalRefunded(res.totalRefunded ?? 0);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load donation data.');
      setDonations([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchDonations(page);
  }, [page, fetchDonations]);

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-zinc-900">Donations &amp; Refunds</h1>
          <p className="text-zinc-500 text-sm">
            Track cancellations, refund disbursements, and user-initiated charitable donations from refunded tickets.
          </p>
        </div>
        <button
          onClick={() => fetchDonations(page)}
          disabled={loading}
          className="flex items-center gap-1.5 px-3 py-2 bg-zinc-950 hover:bg-zinc-800 text-white text-xs font-bold rounded-xl transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl">{error}</div>
      )}

      {/* Aggregate Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="p-5 bg-white border border-zinc-200 rounded-2xl shadow-sm">
          <div className="flex justify-between items-start text-zinc-500 text-sm font-medium">
            <span>Total Refunds Disbursed</span>
            <RefreshCcw className="w-5 h-5 text-indigo-500" />
          </div>
          <h3 className="text-2xl font-bold text-zinc-900 mt-2">{fmt(totalRefunded)}</h3>
          <p className="text-xs text-zinc-400 mt-1">Processed within 3–5 bank business days</p>
        </div>

        <div className="p-5 bg-white border border-zinc-200 rounded-2xl shadow-sm">
          <div className="flex justify-between items-start text-zinc-500 text-sm font-medium">
            <span>Aggregated Donations</span>
            <Heart className="w-5 h-5 text-red-500 fill-current" />
          </div>
          <h3 className="text-2xl font-bold text-zinc-900 mt-2">{fmt(totalDonated)}</h3>
          <p className="text-xs text-emerald-600 font-semibold mt-1">
            {totalRefunded > 0
              ? `${((totalDonated / totalRefunded) * 100).toFixed(1)}% average donation rate`
              : 'No refunds yet'}
          </p>
        </div>

        <div className="p-5 bg-white border border-zinc-200 rounded-2xl shadow-sm">
          <div className="flex justify-between items-start text-zinc-500 text-sm font-medium">
            <span>Total Cancellations</span>
            <Heart className="w-5 h-5 text-zinc-400" />
          </div>
          <h3 className="text-2xl font-bold text-zinc-900 mt-2">{total.toLocaleString()}</h3>
          <p className="text-xs text-zinc-400 mt-1">Across all verticals</p>
        </div>
      </div>

      {/* Ledger Table */}
      <div className="bg-white border border-zinc-200 rounded-2xl overflow-hidden shadow-sm">
        <table className="w-full text-sm text-left text-zinc-500">
          <thead className="text-xs text-zinc-700 uppercase bg-zinc-50 border-b border-zinc-100">
            <tr>
              <th className="px-6 py-4">User</th>
              <th className="px-6 py-4">Vertical</th>
              <th className="px-6 py-4">Event / Venue</th>
              <th className="px-6 py-4">Gross Refund</th>
              <th className="px-6 py-4">Donation Share</th>
              <th className="px-6 py-4">Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {loading && (
              <tr>
                <td colSpan={6} className="px-6 py-8 text-center text-zinc-400 text-sm">Loading…</td>
              </tr>
            )}
            {!loading && donations.length === 0 && (
              <tr>
                <td colSpan={6} className="px-6 py-8 text-center text-zinc-400 text-sm">No donation records found.</td>
              </tr>
            )}
            {!loading && donations.map((d, index) => (
              <tr key={d?.id || index} className="hover:bg-zinc-50 transition-colors">
                <td className="px-6 py-4">
                  <div className="font-semibold text-zinc-900">{d?.userName || 'Anonymous'}</div>
                  {d?.userEmail && <div className="text-[10px] text-zinc-400">{d.userEmail}</div>}
                </td>
                <td className="px-6 py-4">
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                    d?.bookingType === 'event' ? 'bg-sky-50 text-sky-700' :
                    d?.bookingType === 'play' ? 'bg-emerald-50 text-emerald-700' :
                    'bg-amber-50 text-amber-700'
                  }`}>
                    {d?.bookingType || 'general'}
                  </span>
                </td>
                <td className="px-6 py-4 text-zinc-700 text-xs">{d?.eventName || '—'}</td>
                <td className="px-6 py-4 text-zinc-900 font-medium">{fmt(d?.refundAmount || 0)}</td>
                <td className="px-6 py-4 text-red-600 font-bold">{fmt(d?.donationAmount || 0)}</td>
                <td className="px-6 py-4 text-zinc-400 text-xs">
                  {d?.createdAt ? new Date(d.createdAt).toLocaleDateString('en-IN') : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center gap-2 justify-end text-xs">
          <button
            onClick={() => setPage(p => Math.max(1, p - 1))}
            disabled={page === 1}
            className="px-3 py-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 disabled:opacity-40"
          >
            Previous
          </button>
          <span className="text-zinc-500">Page {page} of {totalPages}</span>
          <button
            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
            disabled={page >= totalPages}
            className="px-3 py-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
