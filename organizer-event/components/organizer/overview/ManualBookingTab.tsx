'use client';

import React, { useEffect, useState } from 'react';
import { Ticket, CheckCircle2, XCircle, Clock, Loader2, RefreshCw } from 'lucide-react';

interface ManualBookingItem {
  id: string;
  booking_id: string;
  customer_name: string;
  customer_phone: string;
  order_amount: number;
  booking_fee: number;
  grand_total: number;
  status: string;
  event_name: string;
  verified_status: string;
  check_in_time_str: string;
  check_out_time_str: string;
  verified_gate: string;
  verified_day: string;
  verified_by: string;
  created_at: string;
}

export default function ManualBookingTab({ eventId }: { eventId: string }) {
  const [bookings, setBookings] = useState<ManualBookingItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const fetchBookings = async () => {
    if (!eventId) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/backend/api/organizer/manual-booking/?eventId=${encodeURIComponent(eventId)}`, {
        credentials: 'include',
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to fetch manual bookings');
      }
      const data = await res.json();
      setBookings(data.data ?? []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBookings();
  }, [eventId]);

  const totalBookings = bookings.length;
  const checkedIn = bookings.filter((b) => b.verified_status === 'checked_in').length;
  const checkedOut = bookings.filter((b) => b.verified_status === 'checked_out').length;
  const pendingPayment = bookings.filter((b) => b.status === 'pending').length;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-[#213844]">Manual Bookings</h2>
          <p className="text-xs text-[#607986]">Bookings created through the manual booking portal with check-in/checkout status.</p>
        </div>
        <button
          onClick={fetchBookings}
          disabled={loading}
          className="flex items-center gap-1.5 rounded-md border border-[#d5dee5] bg-white px-3 py-1.5 text-xs font-medium text-[#213844] hover:bg-[#f6f5fb] disabled:opacity-60"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          Refresh
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-lg border border-[#edeef4] bg-white p-3">
          <div className="text-xs text-[#607986]">Total</div>
          <div className="mt-1 text-xl font-bold text-[#213844]">{totalBookings}</div>
        </div>
        <div className="rounded-lg border border-[#edeef4] bg-white p-3">
          <div className="text-xs text-[#607986]">Checked In</div>
          <div className="mt-1 text-xl font-bold text-green-600">{checkedIn}</div>
        </div>
        <div className="rounded-lg border border-[#edeef4] bg-white p-3">
          <div className="text-xs text-[#607986]">Checked Out</div>
          <div className="mt-1 text-xl font-bold text-blue-600">{checkedOut}</div>
        </div>
        <div className="rounded-lg border border-[#edeef4] bg-white p-3">
          <div className="text-xs text-[#607986]">Pending Payment</div>
          <div className="mt-1 text-xl font-bold text-yellow-600">{pendingPayment}</div>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">{error}</div>
      )}

      {/* Table */}
      <div className="rounded-lg border border-[#edeef4] bg-white overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center p-10 text-[#607986]">
            <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading bookings...
          </div>
        ) : bookings.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-10 text-[#607986]">
            <Ticket className="mb-2 h-8 w-8 text-[#d5dee5]" />
            <p className="text-sm">No manual bookings for this event yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#f6f5fb] text-left text-[#607986]">
                <tr>
                  <th className="px-4 py-3 font-medium">Booking ID</th>
                  <th className="px-4 py-3 font-medium">Customer</th>
                  <th className="px-4 py-3 font-medium">Amount</th>
                  <th className="px-4 py-3 font-medium">Payment</th>
                  <th className="px-4 py-3 font-medium">Check-in</th>
                  <th className="px-4 py-3 font-medium">Gate</th>
                  <th className="px-4 py-3 font-medium">Created</th>
                </tr>
              </thead>
              <tbody>
                {bookings.map((b) => (
                  <tr key={b.id} className="border-t border-[#edeef4] hover:bg-[#fbfcfd]">
                    <td className="px-4 py-3 font-mono text-xs text-[#213844]">{b.booking_id}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[#213844]">{b.customer_name}</div>
                      <div className="text-xs text-[#607986]">{b.customer_phone}</div>
                    </td>
                    <td className="px-4 py-3 text-[#213844]">₹{b.grand_total.toFixed(0)}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${b.status === 'booked' ? 'bg-green-100 text-green-700' : b.status === 'pending' ? 'bg-yellow-100 text-yellow-700' : 'bg-gray-100 text-gray-600'}`}>
                        {b.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {b.verified_status === 'checked_in' ? (
                        <span className="flex items-center gap-1 text-xs text-green-700">
                          <CheckCircle2 className="h-3 w-3" /> {b.check_in_time_str || 'Checked in'}
                        </span>
                      ) : b.verified_status === 'checked_out' ? (
                        <span className="flex items-center gap-1 text-xs text-blue-700">
                          <Clock className="h-3 w-3" /> Out: {b.check_out_time_str || '-'}
                        </span>
                      ) : b.verified_status ? (
                        <span className="flex items-center gap-1 text-xs text-[#607986]">
                          <XCircle className="h-3 w-3" /> {b.verified_status}
                        </span>
                      ) : (
                        <span className="text-xs text-[#607986]">Not scanned</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#607986]">{b.verified_gate || '-'}</td>
                    <td className="px-4 py-3 text-xs text-[#607986]">
                      {new Date(b.created_at).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
