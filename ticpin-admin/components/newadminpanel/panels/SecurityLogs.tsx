'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { Shield, AlertCircle, CheckCircle, RefreshCw, Search } from 'lucide-react';
import { newAdminApi } from '@/lib/api/admin';

interface AuditLog {
  id: string;
  event_type: string;
  email?: string;
  ip: string;
  method: string;
  path: string;
  status: number;
  timestamp: string;
  error?: string;
}

function statusBadge(status: number, eventType: string) {
  const isBlocked = eventType.includes('RATE_LIMIT') || eventType.includes('BLOCK') || eventType.includes('SPAM');
  const isFailure = status >= 400;
  if (isBlocked) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold bg-amber-50 text-amber-700">
        <AlertCircle className="w-3.5 h-3.5" /> Blocked
      </span>
    );
  }
  if (isFailure) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold bg-red-50 text-red-700">
        <AlertCircle className="w-3.5 h-3.5" /> {status >= 500 ? 'Server Error' : 'Auth Fail'}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold bg-emerald-50 text-emerald-700">
      <CheckCircle className="w-3.5 h-3.5" /> Normal
    </span>
  );
}

export default function SecurityLogsPanel() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const limit = 50;

  const fetchLogs = useCallback(async (p: number, q: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await newAdminApi.getSecurityLogs(p, limit, q);
      setLogs(res.data ?? []);
      setTotal(res.total ?? 0);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load security logs.');
      setLogs([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchLogs(page, search);
  }, [page, search, fetchLogs]);

  const totalPages = Math.max(1, Math.ceil(total / limit));

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-zinc-900">Security Audit Logs</h1>
          <p className="text-zinc-500 text-sm">
            Immutable audit trails — admin logins, blocked IPs, webhook rejections, and auth events.
          </p>
        </div>
        <button
          onClick={() => fetchLogs(page, search)}
          disabled={loading}
          className="flex items-center gap-1.5 px-3 py-2 bg-zinc-950 hover:bg-zinc-800 text-white text-xs font-bold rounded-xl transition-colors disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* Filter bar */}
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-2.5 w-4 h-4 text-zinc-400" />
        <input
          type="text"
          placeholder="Filter by event type..."
          value={search}
          onChange={e => { setSearch(e.target.value); setPage(1); }}
          className="w-full pl-9 pr-4 py-2 border border-zinc-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-zinc-400"
        />
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl">{error}</div>
      )}

      <div className="bg-white border border-zinc-200 rounded-2xl overflow-hidden shadow-sm">
        <table className="w-full text-sm text-left text-zinc-500">
          <thead className="text-xs text-zinc-700 uppercase bg-zinc-50 border-b border-zinc-100">
            <tr>
              <th className="px-6 py-4">Event Type</th>
              <th className="px-6 py-4">Actor / IP</th>
              <th className="px-6 py-4">Path</th>
              <th className="px-6 py-4">Security Level</th>
              <th className="px-6 py-4">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {loading && (
              <tr>
                <td colSpan={5} className="px-6 py-8 text-center text-zinc-400 text-sm">Loading…</td>
              </tr>
            )}
            {!loading && logs.length === 0 && (
              <tr>
                <td colSpan={5} className="px-6 py-8 text-center text-zinc-400 text-sm">No audit logs found.</td>
              </tr>
            )}
            {!loading && logs.map(l => (
              <tr key={l.id} className="hover:bg-zinc-50 transition-colors">
                <td className="px-6 py-4 font-mono font-bold text-zinc-950 text-xs">{l.event_type}</td>
                <td className="px-6 py-4">
                  <div className="text-xs font-medium text-zinc-700">{l.email || '—'}</div>
                  <div className="text-[10px] text-zinc-400 font-mono">{l.ip}</div>
                </td>
                <td className="px-6 py-4 font-mono text-xs text-zinc-500">{l.method} {l.path}</td>
                <td className="px-6 py-4">{statusBadge(l.status, l.event_type)}</td>
                <td className="px-6 py-4 text-zinc-400 font-mono text-xs">
                  {new Date(l.timestamp).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'medium' })}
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
