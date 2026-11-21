import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { setAuthToken, setUnauthorizedHandler, ApiError, NetworkError } from '../lib/api/client';
import {
  checkInTicket,
  fetchActiveEvent,
  fetchGates,
  fetchScannerEvents,
  logoutScanner,
} from '../lib/api/endpoints';
import type {
  ActiveEventResponse,
  Gate,
  LoginResponse,
  ScanHistoryEntry,
  ScannerEventEntry,
  ScannerStats,
  TicketDetail,
} from '../lib/api/models';
import { tapFeedback } from '../lib/feedback';
import {
  loadHistory,
  loadPending,
  loadPreferences,
  loadSession,
  loadToken,
  saveHistory,
  savePending,
  savePreferences,
  saveSession,
  saveToken,
  type PendingCheckIn,
  type ScannerPreferences,
  type ScannerSession,
} from '../lib/storage';

const EMPTY_STATS: ScannerStats = {
  totalBooked: 0,
  totalCheckedIn: 0,
  totalCheckedOut: 0,
  totalAttendees: 0,
  cancelledTickets: 0,
};

interface Toast {
  id: number;
  message: string;
  tone: 'success' | 'error' | 'info';
}

interface ScannerContextValue {
  ready: boolean;
  session: ScannerSession | null;
  events: ScannerEventEntry[];
  activeEventId: string | null;
  activeEvent: ActiveEventResponse | null;
  stats: ScannerStats;
  gates: Gate[];
  gate: string;
  loadingEvents: boolean;
  refreshing: boolean;
  online: boolean;
  history: ScanHistoryEntry[];
  pending: PendingCheckIn[];
  preferences: ScannerPreferences;
  toast: Toast | null;
  isAdmin: boolean;

  login: (response: LoginResponse) => Promise<void>;
  logout: () => Promise<void>;
  refreshEvents: () => Promise<void>;
  refreshStats: () => Promise<void>;
  selectEvent: (eventId: string) => Promise<void>;
  setGate: (gate: string) => void;
  recordScan: (entry: ScanHistoryEntry) => void;
  updateScan: (id: string, patch: Partial<ScanHistoryEntry>) => void;
  clearHistory: () => Promise<void>;
  queueCheckIn: (ticket: TicketDetail) => Promise<void>;
  syncPending: () => Promise<void>;
  setAutoCheckIn: (value: boolean) => Promise<void>;
  setRememberMe: (value: boolean) => Promise<void>;
  showToast: (message: string, tone?: Toast['tone']) => void;
  dismissToast: () => void;
}

const ScannerContext = createContext<ScannerContextValue | null>(null);

function describeError(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof NetworkError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}

export function ScannerProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<ScannerSession | null>(null);
  const [events, setEvents] = useState<ScannerEventEntry[]>([]);
  const [activeEventId, setActiveEventId] = useState<string | null>(null);
  const [activeEvent, setActiveEvent] = useState<ActiveEventResponse | null>(null);
  const [gates, setGates] = useState<Gate[]>([]);
  const [gate, setGateState] = useState('Main Gate');
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [online, setOnline] = useState(true);
  const [history, setHistory] = useState<ScanHistoryEntry[]>([]);
  const [pending, setPending] = useState<PendingCheckIn[]>([]);
  const [preferences, setPreferences] = useState<ScannerPreferences>({ autoCheckIn: false, rememberMe: true });
  const [toast, setToast] = useState<Toast | null>(null);

  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statsTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const sessionRef = useRef<ScannerSession | null>(null);
  const activeEventIdRef = useRef<string | null>(null);

  useEffect(() => {
    sessionRef.current = session;
    activeEventIdRef.current = activeEventId;
  }, [session, activeEventId]);

  const showToast = useCallback((message: string, tone: Toast['tone'] = 'info') => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    const next = { id: Date.now(), message, tone };
    setToast(next);
    toastTimer.current = setTimeout(() => setToast(null), 3200);
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(null);
  }, []);

  const logoutLocal = useCallback(async () => {
    setAuthToken(null);
    setSession(null);
    setEvents([]);
    setActiveEvent(null);
    setActiveEventId(null);
    await Promise.all([saveToken(null), saveSession(null)]);
  }, []);

  const refreshActiveEvent = useCallback(
    async (eventId: string, silent = false) => {
      if (!silent) setRefreshing(true);
      try {
        const data = await fetchActiveEvent(eventId);
        setActiveEvent(data);
        setOnline(true);
        if (data.verifier_gate && sessionRef.current?.role === 'verifier') {
          setGateState(data.verifier_gate);
        }
      } catch (error) {
        if (error instanceof NetworkError) setOnline(false);
        if (error instanceof ApiError && error.status === 409) {
          setActiveEvent(null);
        }
        if (!silent) showToast(describeError(error), 'error');
      } finally {
        if (!silent) setRefreshing(false);
      }
    },
    [showToast],
  );

  const refreshEvents = useCallback(async () => {
    if (!sessionRef.current) return;
    setLoadingEvents(true);
    try {
      const [eventsResponse, gatesResponse] = await Promise.all([
        fetchScannerEvents(),
        fetchGates().catch(() => [] as Gate[]),
      ]);
      setEvents(eventsResponse.events ?? []);
      setGates(gatesResponse);
      setOnline(true);

      const current = activeEventIdRef.current;
      const stillAvailable = (eventsResponse.events ?? []).some((entry) => entry.event_id === current);
      const nextId = stillAvailable ? current : (eventsResponse.events?.[0]?.event_id ?? null);
      setActiveEventId(nextId);

      const nextEntry = (eventsResponse.events ?? []).find((entry) => entry.event_id === nextId);
      if (nextEntry?.gate) setGateState(nextEntry.gate);

      if (nextId) await refreshActiveEvent(nextId, true);
      else setActiveEvent(null);
    } catch (error) {
      if (error instanceof NetworkError) setOnline(false);
      showToast(describeError(error), 'error');
    } finally {
      setLoadingEvents(false);
    }
  }, [refreshActiveEvent, showToast]);

  const refreshStats = useCallback(async () => {
    if (activeEventIdRef.current) await refreshActiveEvent(activeEventIdRef.current, true);
  }, [refreshActiveEvent]);

  const login = useCallback(
    async (response: LoginResponse) => {
      setAuthToken(response.token);
      // "Remember me" controls whether the token survives an app restart.
      await saveToken(preferences.rememberMe ? response.token : null);
      const nextSession: ScannerSession = {
        role: response.role,
        identifier: response.role === 'admin' ? (response.email ?? '') : (response.phone ?? ''),
        name: response.name || (response.role === 'admin' ? 'Organizer' : 'Verifier'),
        gate: response.gate || 'Main Gate',
        eventId: null,
      };
      setSession(nextSession);
      sessionRef.current = nextSession;
      setGateState(nextSession.gate);
      await saveSession(nextSession);
      await refreshEvents();
    },
    [refreshEvents, preferences.rememberMe],
  );

  const logout = useCallback(async () => {
    try {
      await logoutScanner();
    } catch {
      /* logout is best-effort */
    }
    await logoutLocal();
    showToast('Signed out', 'info');
  }, [logoutLocal, showToast]);

  const selectEvent = useCallback(
    async (eventId: string) => {
      tapFeedback();
      setActiveEventId(eventId);
      const entry = events.find((item) => item.event_id === eventId);
      if (entry?.gate) setGateState(entry.gate);
      const nextSession = sessionRef.current ? { ...sessionRef.current, eventId } : null;
      if (nextSession) {
        setSession(nextSession);
        await saveSession(nextSession);
      }
      await refreshActiveEvent(eventId);
    },
    [events, refreshActiveEvent],
  );

  const setGate = useCallback(
    (nextGate: string) => {
      setGateState(nextGate);
      const nextSession = sessionRef.current ? { ...sessionRef.current, gate: nextGate } : null;
      if (nextSession) {
        setSession(nextSession);
        void saveSession(nextSession);
      }
    },
    [],
  );

  const recordScan = useCallback((entry: ScanHistoryEntry) => {
    setHistory((prev) => {
      const next = [entry, ...prev].slice(0, 250);
      void saveHistory(next);
      return next;
    });
  }, []);

  const updateScan = useCallback((id: string, patch: Partial<ScanHistoryEntry>) => {
    setHistory((prev) => {
      const next = prev.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry));
      void saveHistory(next);
      return next;
    });
  }, []);

  const clearHistory = useCallback(async () => {    setHistory([]);
    await saveHistory([]);
  }, []);

  const queueCheckIn = useCallback(
    async (ticket: TicketDetail) => {
      const item: PendingCheckIn = {
        id: `${ticket.id}-${Date.now()}`,
        bookingId: ticket.id,
        eventId: ticket.event_id,
        gate: sessionRef.current?.gate ?? 'Main Gate',
        createdAt: new Date().toISOString(),
        attempts: 0,
      };
      setPending((prev) => {
        const next = [...prev, item];
        void savePending(next);
        return next;
      });
      showToast('Offline — check-in queued for sync', 'info');
    },
    [showToast],
  );

  const syncPending = useCallback(async () => {
    if (pending.length === 0) return;
    const remaining: PendingCheckIn[] = [];
    let synced = 0;
    for (const item of pending) {
      try {
        await checkInTicket(item.bookingId, item.eventId);
        synced += 1;
      } catch (error) {
        if (error instanceof NetworkError) {
          remaining.push(item);
        } else if (error instanceof ApiError) {
          // A definitive server rejection (duplicate, cancelled, wrong event)
          // will never succeed on retry — drop it instead of looping forever.
          synced += 0;
        }
      }
    }
    setPending(remaining);
    await savePending(remaining);
    if (synced > 0) {
      showToast(`Synced ${synced} queued check-in${synced === 1 ? '' : 's'}`, 'success');
      if (activeEventIdRef.current) void refreshActiveEvent(activeEventIdRef.current, true);
    }
  }, [pending, refreshActiveEvent, showToast]);

  const setAutoCheckIn = useCallback(async (value: boolean) => {
    setPreferences((prev) => ({ ...prev, autoCheckIn: value }));
    await savePreferences({ autoCheckIn: value });
  }, []);

  const setRememberMe = useCallback(async (value: boolean) => {
    setPreferences((prev) => ({ ...prev, rememberMe: value }));
    await savePreferences({ rememberMe: value });
  }, []);

  // Restore session on boot.
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [token, savedSession, savedHistory, savedPending, savedPreferences] = await Promise.all([
        loadToken(),
        loadSession(),
        loadHistory(),
        loadPending(),
        loadPreferences(),
      ]);
      if (!mounted) return;
      setHistory(savedHistory);
      setPending(savedPending);
      setPreferences(savedPreferences);
      if (token && savedSession) {
        setAuthToken(token);
        setSession(savedSession);
        sessionRef.current = savedSession;
        setGateState(savedSession.gate);
      }
      setReady(true);
      if (token && savedSession) await refreshEvents();
    })();
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Expired token handling.
  useEffect(() => {
    const unsubscribe = setUnauthorizedHandler(() => {
      void logoutLocal();
      showToast('Your session has expired. Please sign in again.', 'error');
    });
    return unsubscribe;
  }, [logoutLocal, showToast]);

  // Poll live stats so the dashboard counters track the gate in near real time.
  useEffect(() => {
    if (statsTimer.current) clearInterval(statsTimer.current);
    if (!session || !activeEventId) return;
    statsTimer.current = setInterval(() => {
      void refreshActiveEvent(activeEventId, true);
    }, 20000);
    return () => {
      if (statsTimer.current) clearInterval(statsTimer.current);
    };
  }, [session, activeEventId, refreshActiveEvent]);

  // Try to flush the offline queue whenever the screen regains a session.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (pending.length > 0 && online) void syncPending();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);

  const stats = activeEvent?.stats ?? EMPTY_STATS;

  const value = useMemo<ScannerContextValue>(
    () => ({
      ready,
      session,
      events,
      activeEventId,
      activeEvent,
      stats,
      gates,
      gate,
      loadingEvents,
      refreshing,
      online,
      history,
      pending,
      preferences,
      toast,
      isAdmin: session?.role === 'admin',
      login,
      logout,
      refreshEvents,
      refreshStats,
      selectEvent,
      setGate,
      recordScan,
      updateScan,
      clearHistory,
      queueCheckIn,
      syncPending,
      setAutoCheckIn,
      setRememberMe,
      showToast,
      dismissToast,
    }),
    [
      ready,
      session,
      events,
      activeEventId,
      activeEvent,
      stats,
      gates,
      gate,
      loadingEvents,
      refreshing,
      online,
      history,
      pending,
      preferences,
      toast,
      login,
      logout,
      refreshEvents,
      refreshStats,
      selectEvent,
      setGate,
      recordScan,
      updateScan,
      clearHistory,
      queueCheckIn,
      syncPending,
      setAutoCheckIn,
      setRememberMe,
      showToast,
      dismissToast,
    ],
  );

  return <ScannerContext.Provider value={value}>{children}</ScannerContext.Provider>;
}

export function useScanner(): ScannerContextValue {
  const context = useContext(ScannerContext);
  if (!context) throw new Error('useScanner must be used inside ScannerProvider');
  return context;
}
