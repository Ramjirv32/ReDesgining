'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Search, Plus, Trash2, Shield, Users, RefreshCw, Key, ChevronDown } from 'lucide-react';
import { newAdminApi } from '@/lib/api/admin';

interface Event {
  id: string;
  name: string;
  date: string;
  status: string;
  city?: string;
  venue_name?: string;
}

interface Gate {
  id: string;
  name: string;
  organizerId: string;
  createdAt: string;
}

interface Verifier {
  phone: string;
  name: string;
  gate: string;
  organizerId: string;
  createdAt: string;
}

export default function GateScannersPanel() {
  // Event selection
  const [events, setEvents] = useState<Event[]>([]);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [eventsLoading, setEventsLoading] = useState(false);
  const [eventSearch, setEventSearch] = useState('');

  // Gates
  const [gates, setGates] = useState<Gate[]>([]);
  const [gatesLoading, setGatesLoading] = useState(false);
  const [newGateName, setNewGateName] = useState('');
  const [gateError, setGateError] = useState('');

  // Verifiers
  const [verifiers, setVerifiers] = useState<Verifier[]>([]);
  const [verifiersLoading, setVerifiersLoading] = useState(false);
  const [newVerifier, setNewVerifier] = useState({ name: '', phone: '+91 ', gate: '' });
  const [verifierError, setVerifierError] = useState('');
  const [tempKey, setTempKey] = useState<string | null>(null);

  const [error, setError] = useState('');

  // Load events for selection
  const fetchEvents = useCallback(async (q: string) => {
    setEventsLoading(true);
    try {
      const res = await newAdminApi.listEvents(1, 30, q);
      setEvents(res.data ?? []);
    } catch {
      setEvents([]);
    } finally {
      setEventsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchEvents(eventSearch);
  }, [eventSearch, fetchEvents]);

  // Load gates & verifiers when event selected
  const fetchGates = useCallback(async (eventId: string) => {
    if (!eventId) return;
    setGatesLoading(true);
    setGateError('');
    try {
      const data = await newAdminApi.listEventGates(eventId);
      setGates(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setGateError(err?.message ?? 'Failed to load gates.');
    } finally {
      setGatesLoading(false);
    }
  }, []);

  const fetchVerifiers = useCallback(async (eventId: string) => {
    if (!eventId) return;
    setVerifiersLoading(true);
    setVerifierError('');
    try {
      const data = await newAdminApi.listEventVerifiers(eventId);
      setVerifiers(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setVerifierError(err?.message ?? 'Failed to load verifiers.');
    } finally {
      setVerifiersLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedEventId) { setGates([]); setVerifiers([]); return; }
    void fetchGates(selectedEventId);
    void fetchVerifiers(selectedEventId);
  }, [selectedEventId, fetchGates, fetchVerifiers]);

  const handleCreateGate = async () => {
    if (!newGateName.trim() || !selectedEventId) return;
    setGateError('');
    try {
      await newAdminApi.createEventGate(selectedEventId, newGateName.trim());
      setNewGateName('');
      await fetchGates(selectedEventId);
    } catch (err: any) {
      setGateError(err?.message ?? 'Failed to create gate.');
    }
  };

  const handleDeleteGate = async (gateId: string) => {
    if (!confirm('Delete this gate?')) return;
    try {
      await newAdminApi.deleteEventGate(selectedEventId, gateId);
      await fetchGates(selectedEventId);
    } catch (err: any) {
      setGateError(err?.message ?? 'Failed to delete gate.');
    }
  };

  const handleCreateVerifier = async () => {
    let { name, phone, gate } = newVerifier;
    name = name.trim();
    phone = phone.trim();
    if (!phone.startsWith('+91')) {
      const digits = phone.replace(/\D/g, '');
      phone = '+91 ' + digits;
    }
    if (!name || !phone || phone === '+91' || !selectedEventId) {
      setVerifierError('Name and valid phone number are required.');
      return;
    }
    const normalizedTarget = phone.replace(/\D/g, '');
    if (verifiers.some(v => (v.phone || '').replace(/\D/g, '') === normalizedTarget)) {
      setVerifierError(`A verifier with phone number ${phone} is already added.`);
      return;
    }
    setVerifierError('');
    try {
      const res = await newAdminApi.createEventVerifier(selectedEventId, { name, phone, gate });
      if (res.temp_key) setTempKey(res.temp_key);
      setNewVerifier({ name: '', phone: '+91 ', gate: '' });
      await fetchVerifiers(selectedEventId);
    } catch (err: any) {
      setVerifierError(err?.message ?? 'Failed to create verifier.');
    }
  };

  const handleDeleteVerifier = async (phone: string) => {
    if (!confirm('Remove this verifier? They will no longer be able to scan tickets.')) return;
    try {
      await newAdminApi.deleteEventVerifier(selectedEventId, phone.trim());
      await fetchVerifiers(selectedEventId);
    } catch (err: any) {
      setVerifierError(err?.message ?? 'Failed to delete verifier.');
    }
  };

  const selectedEvent = events.find(e => e.id === selectedEventId);

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-zinc-900">Gate Scanners</h1>
        <p className="text-zinc-500 text-sm">
          Manage physical entry gates and scanner (verifier) accounts for each event.
        </p>
      </div>

      {error && <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl">{error}</div>}

      {/* Temp key banner */}
      {tempKey && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-3">
          <Key className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-bold text-emerald-800">Verifier access key (show once)</p>
            <p className="text-xs text-emerald-700 mt-0.5">
              Share this key securely with the verifier. It cannot be recovered after closing.
            </p>
            <code className="block mt-2 px-3 py-1.5 bg-white border border-emerald-200 rounded-lg text-emerald-900 font-mono font-bold tracking-widest text-sm">
              {tempKey}
            </code>
            <button onClick={() => setTempKey(null)} className="mt-2 text-[10px] font-semibold text-emerald-600 underline">
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Event selector */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-sm space-y-3">
        <h2 className="text-sm font-bold text-zinc-900">Select Event</h2>
        <div className="relative">
          <Search className="absolute left-3 top-2.5 w-4 h-4 text-zinc-400" />
          <input
            type="text"
            placeholder="Search events..."
            value={eventSearch}
            onChange={e => setEventSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 border border-zinc-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-zinc-400"
          />
        </div>
        <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
          {eventsLoading && <p className="text-xs text-zinc-400 py-2 text-center">Loading events…</p>}
          {!eventsLoading && events.length === 0 && (
            <p className="text-xs text-zinc-400 py-2 text-center">No events found.</p>
          )}
          {events.map((ev, index) => (
            <button
              key={ev?.id || index}
              onClick={() => ev?.id && setSelectedEventId(ev.id === selectedEventId ? '' : ev.id)}
              className={`w-full text-left flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-colors ${
                ev?.id === selectedEventId
                  ? 'bg-zinc-950 text-white'
                  : 'hover:bg-zinc-50 text-zinc-700'
              }`}
            >
              <div className="flex-1 min-w-0">
                <div className="font-medium truncate">{ev?.name || 'Unnamed Event'}</div>
                <div className={`text-[10px] truncate ${ev?.id === selectedEventId ? 'text-zinc-300' : 'text-zinc-400'}`}>
                  {ev?.date || '—'} · {ev?.city || '—'} · {ev?.venue_name || '—'}
                </div>
              </div>
              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                ev?.status === 'approved' ? 'bg-emerald-100 text-emerald-700' :
                ev?.status === 'pending' ? 'bg-amber-100 text-amber-700' : 'bg-zinc-100 text-zinc-600'
              }`}>
                {ev?.status || 'unknown'}
              </span>
            </button>
          ))}
        </div>
      </div>

      {selectedEventId && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Gates panel */}
          <div className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
                <Shield className="w-4 h-4 text-sky-600" />
                Gates
                <span className="text-xs text-zinc-400 font-normal">({selectedEvent?.name})</span>
              </h2>
              <button
                onClick={() => fetchGates(selectedEventId)}
                className="p-1.5 text-zinc-400 hover:text-zinc-700 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${gatesLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {gateError && <p className="text-xs text-red-600">{gateError}</p>}

            {/* Create gate */}
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Gate name (e.g. Gate A)"
                value={newGateName}
                onChange={e => setNewGateName(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleCreateGate()}
                className="flex-1 px-3 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-zinc-400"
              />
              <button
                onClick={handleCreateGate}
                disabled={!newGateName.trim()}
                className="flex items-center gap-1.5 px-3 py-2 bg-zinc-950 hover:bg-zinc-800 text-white text-xs font-bold rounded-xl transition-colors disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </div>

            {/* Gate list */}
            <div className="space-y-1.5">
              {gatesLoading && <p className="text-xs text-zinc-400 text-center py-2">Loading…</p>}
              {!gatesLoading && gates.length === 0 && (
                <p className="text-xs text-zinc-400 text-center py-2">No gates yet.</p>
              )}
              {gates.map((g, index) => (
                <div key={g?.id || index} className="flex items-center justify-between px-3 py-2.5 bg-zinc-50 rounded-xl">
                  <div>
                    <div className="text-sm font-medium text-zinc-900">{g?.name || 'Unnamed Gate'}</div>
                    <div className="text-[10px] text-zinc-400 font-mono">{(g?.id || '').slice(0, 8)}…</div>
                  </div>
                  <button
                    onClick={() => g?.id && handleDeleteGate(g.id)}
                    className="p-1.5 text-red-400 hover:text-red-700 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Verifiers panel */}
          <div className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-600" />
                Verifiers / Scanners
              </h2>
              <button
                onClick={() => fetchVerifiers(selectedEventId)}
                className="p-1.5 text-zinc-400 hover:text-zinc-700 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${verifiersLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {verifierError && <p className="text-xs text-red-600">{verifierError}</p>}

            {/* Create verifier */}
            <div className="space-y-2">
              <input
                type="text"
                placeholder="Verifier name"
                value={newVerifier.name}
                onChange={e => setNewVerifier(v => ({ ...v, name: e.target.value }))}
                className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-zinc-400"
              />
              <input
                type="text"
                placeholder="Phone (+91...)"
                value={newVerifier.phone}
                onChange={e => setNewVerifier(v => ({ ...v, phone: e.target.value }))}
                className="w-full px-3 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-zinc-400"
              />
              <div className="flex gap-2">
                <select
                  value={newVerifier.gate}
                  onChange={e => setNewVerifier(v => ({ ...v, gate: e.target.value }))}
                  className="flex-1 px-3 py-2 border border-zinc-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-zinc-400"
                >
                  <option value="">— No gate assigned —</option>
                  {gates.map(g => (
                    <option key={g.id} value={g.name}>{g.name}</option>
                  ))}
                </select>
                <button
                  onClick={handleCreateVerifier}
                  disabled={!newVerifier.name.trim() || !newVerifier.phone.trim()}
                  className="flex items-center gap-1.5 px-3 py-2 bg-zinc-950 hover:bg-zinc-800 text-white text-xs font-bold rounded-xl transition-colors disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" /> Add
                </button>
              </div>
            </div>

            {/* Verifier list */}
            <div className="space-y-1.5">
              {verifiersLoading && <p className="text-xs text-zinc-400 text-center py-2">Loading…</p>}
              {!verifiersLoading && verifiers.length === 0 && (
                <p className="text-xs text-zinc-400 text-center py-2">No verifiers yet.</p>
              )}
              {verifiers.map((v, index) => (
                <div key={v?.phone || index} className="flex items-center justify-between px-3 py-2.5 bg-zinc-50 rounded-xl">
                  <div>
                    <div className="text-sm font-medium text-zinc-900">{v?.name || 'Unnamed Verifier'}</div>
                    <div className="text-[10px] text-zinc-400">
                      {v?.phone || ''}
                      {v?.gate ? ` · ${v.gate}` : ''}
                    </div>
                  </div>
                  <button
                    onClick={() => v?.phone && handleDeleteVerifier(v.phone)}
                    className="p-1.5 text-red-400 hover:text-red-700 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
