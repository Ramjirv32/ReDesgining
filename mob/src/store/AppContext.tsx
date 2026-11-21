/* eslint-disable react-hooks/set-state-in-effect -- provider hydrates and refreshes server state from async effects */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ApiError,
  getAuthToken,
  NetworkError,
  setAuthToken,
  setUnauthorizedHandler,
} from '../lib/api/client';
import {
  cancelBooking as cancelBookingRequest,
  fetchBookings,
  fetchPaymentOrderStatus,
  fetchLikes,
  fetchProfile,
  logoutUser as logoutUserRequest,
  sendOtp as sendOtpRequest,
  toggleLike as toggleLikeRequest,
  verifyOtp as verifyOtpRequest,
} from '../lib/api/endpoints';
import type { BookingModel } from '../lib/api/models';
import { mergeValidProfile, profileIdentityMismatch } from '../lib/auth/profile';
import { validateVerifiedIdentity } from '../lib/auth/phone';
import {
  clearEventReservations,
  loadEventDraftTickets,
  loadPendingPayment,
  loadPreferences,
  loadSession,
  loadToken,
  saveEventDraftTickets,
  savePendingPayment,
  savePreferences,
  saveSession,
  saveToken,
} from '../lib/storage';
import { colors, fonts } from '../theme';

export interface Session {
  id: string;
  name: string;
  phone: string;
  email?: string;
}

type LikeKey = 'events' | 'play';
type LikeArg = 'event' | 'events' | 'play';
type ToastKind = 'success' | 'error' | 'warning';

interface ToastState {
  id: number;
  message: string;
  kind: ToastKind;
}

interface AppContextValue {
  ready: boolean;
  session: Session | null;
  sendOtp: (phone: string) => Promise<{ alreadySent: boolean; remainingCooldown: number }>;
  verifyOtp: (phone: string, code: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;

  location: string | null;
  setLocation: (city: string | null) => void;

  /** Billing email remembered across sessions (profile email when signed in). */
  email: string | null;
  setEmail: (email: string | null) => void;

  likes: Record<LikeKey, string[]>;
  likesReady: boolean;
  isLiked: (type: LikeArg, id: string) => boolean;
  toggleLike: (type: LikeArg, id: string) => Promise<boolean>;
  refreshLikes: () => Promise<void>;

  bookings: BookingModel[];
  bookingsLoading: boolean;
  bookingsError: string | null;
  refreshBookings: () => Promise<void>;
  cancelBooking: (id: string, category: BookingModel['category']) => Promise<boolean>;

  savedEventTickets: Record<string, Record<string, number>>;
  setEventTickets: (eventId: string, tickets: Record<string, number>) => void;

  savedPlayDraft: Record<string, { date?: string; duration?: number; slot?: string | null; courts?: string[] }>;
  setPlayDraft: (venueId: string, draft: { date?: string; duration?: number; slot?: string | null; courts?: string[] }) => void;

  showToast: (message: string, kind?: ToastKind) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [location, setLocationState] = useState<string | null>(null);
  const [email, setEmailState] = useState<string | null>(null);
  const [likes, setLikes] = useState<Record<LikeKey, string[]>>({ events: [], play: [] });
  const [likesReady, setLikesReady] = useState(false);
  const [bookings, setBookings] = useState<BookingModel[]>([]);
  const [bookingsLoading, setBookingsLoading] = useState(false);
  const [bookingsError, setBookingsError] = useState<string | null>(null);

  const [savedEventTickets, setSavedEventTickets] = useState<Record<string, Record<string, number>>>({});
  const [savedPlayDraft, setSavedPlayDraft] = useState<
    Record<string, { date?: string; duration?: number; slot?: string | null; courts?: string[] }>
  >({});

  const setEventTickets = useCallback((eventId: string, tickets: Record<string, number>) => {
    setSavedEventTickets((prev) => {
      const next = { ...prev, [eventId]: tickets };
      void saveEventDraftTickets(next);
      return next;
    });
  }, []);

  const setPlayDraft = useCallback(
    (
      venueId: string,
      draft: { date?: string; duration?: number; slot?: string | null; courts?: string[] },
    ) => {
      setSavedPlayDraft((prev) => ({ ...prev, [venueId]: { ...prev[venueId], ...draft } }));
    },
    [],
  );

  const [toast, setToast] = useState<ToastState | null>(null);
  const [toastOpacity] = useState(() => new Animated.Value(0));
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeUserId = useRef<string | null>(null);
  const insets = useSafeAreaInsets();

  const showToast = useCallback(
    (message: string, kind: ToastKind = 'success') => {
      setToast({ id: Date.now(), message, kind });
      if (toastTimer.current) clearTimeout(toastTimer.current);
      Animated.timing(toastOpacity, { toValue: 1, duration: 180, useNativeDriver: true }).start();
      toastTimer.current = setTimeout(() => {
        Animated.timing(toastOpacity, { toValue: 0, duration: 220, useNativeDriver: true }).start(
          () => setToast(null),
        );
      }, 2400);
    },
    [toastOpacity],
  );

  const clearSession = useCallback(async () => {
    activeUserId.current = null;
    setAuthToken(null);
    setSession(null);
    setEmailState(null);
    setLikes({ events: [], play: [] });
    setLikesReady(false);
    setBookings([]);
    setBookingsLoading(false);
    setBookingsError(null);
    await Promise.all([
      saveToken(null),
      saveSession(null),
      savePendingPayment(null),
      savePreferences({ email: null }),
      // A remembered ticket hold belongs to the account that created it.
      clearEventReservations(),
    ]);
  }, []);

  useEffect(
    () =>
      setUnauthorizedHandler((failedToken) => {
        // Hydration handles its own token validation. For later calls, ignore
        // stale 401s if the active account has already changed.
        if (!ready || getAuthToken() !== failedToken) return;
        void clearSession().catch(() => undefined);
        showToast('Your session expired. Please sign in again.', 'warning');
      }),
    [ready, clearSession, showToast],
  );

  /* ------------------------------------------------------------- hydration */

  useEffect(() => {
    let mounted = true;
    (async () => {
      const [token, cachedSession, prefs, drafts] = await Promise.all([
        loadToken(),
        loadSession(),
        loadPreferences(),
        loadEventDraftTickets(),
      ]);
      if (!mounted) return;
      if (drafts && Object.keys(drafts).length > 0) setSavedEventTickets(drafts);
      if (prefs.location) setLocationState(prefs.location);
      // Billing email remembered on this device; the profile email below wins.
      if (prefs.email) setEmailState(prefs.email);

      let canResumePendingPayment = false;
      if (token && cachedSession) {
        setAuthToken(token);
        setSession(cachedSession);
        activeUserId.current = cachedSession.id;
        if (cachedSession.email) setEmailState(cachedSession.email);
        // Re-validate the restored token; clear local state if it is no longer accepted.
        try {
          const profile = await fetchProfile(cachedSession.id);
          if (mounted) {
            if (profileIdentityMismatch(cachedSession, profile)) {
              throw new ApiError('Session user mismatch', 403);
            }
            const merged = mergeValidProfile(cachedSession, profile);
            if (merged) {
              setSession(merged);
              await saveSession(merged);
              if (merged.email) setEmailState(merged.email);
              canResumePendingPayment = true;
            }
          }
        } catch (error) {
          if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
            await clearSession();
          }
        }
      } else if (token || cachedSession) {
        // Do not keep a token that has no matching cached identity.
        await clearSession();
      }
      setReady(true);

      // Resume a checkout that completed while the app was backgrounded (UPI app,
      // browser redirect, or the user swiping away during payment).
      const pending = await loadPendingPayment();
      if (pending) {
        if (!canResumePendingPayment || !activeUserId.current) {
          await savePendingPayment(null);
          return;
        }
        const age = Date.now() - pending.createdAt;
        if (age > 30 * 60 * 1000) {
          await savePendingPayment(null);
        } else {
          try {
            const status = await fetchPaymentOrderStatus(pending.orderId);
            if (status.paid) {
              await savePendingPayment(null);
              showToast('Payment confirmed');
            }
          } catch {
            /* keep it so the next launch can retry */
          }
        }
      }
    })();
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hydrate once on mount
  }, []);

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  /* ------------------------------------------------------------------ auth */

  const sendOtp = useCallback(async (phone: string) => {
    return sendOtpRequest(phone);
  }, []);

  const verifyOtp = useCallback(
    async (phone: string, code: string) => {
      const result = await verifyOtpRequest(`${phone}:${code}`);
      const identity = validateVerifiedIdentity(result.userId, result.phone, phone);
      const sessionToken = result.sessionToken?.trim();
      if (!identity || !sessionToken) {
        throw new ApiError(
          'The sign-in response was invalid. Please try again.',
          502,
          'INVALID_AUTH_RESPONSE',
        );
      }

      // Replace the previous local account atomically so likes, bookings,
      // profile email, and pending checkout state cannot bleed into the next
      // account when a user signs in without explicitly logging out first.
      await clearSession();
      setAuthToken(sessionToken);
      await saveToken(sessionToken);
      const nextSession = {
        id: identity.userId,
        name: result.name,
        phone: identity.phone,
        email: result.email ?? undefined,
      };
      activeUserId.current = nextSession.id;
      setSession(nextSession);
      await saveSession(nextSession);
      if (nextSession.email) setEmailState(nextSession.email);
      setLikesReady(false);

      // Pull the stored profile so the account email/name show up immediately.
      try {
        const profile = await fetchProfile(identity.userId);
        if (activeUserId.current !== identity.userId) return;
        const merged = mergeValidProfile(nextSession, profile);
        if (merged) {
          setSession(merged);
          await saveSession(merged);
          if (merged.email) setEmailState(merged.email);
        }
      } catch {
        /* the session from the OTP response is enough to continue */
      }
    },
    [clearSession],
  );

  const refreshSession = useCallback(async () => {
    if (!session) return;
    const userId = session.id;
    try {
      const profile = await fetchProfile(userId);
      if (activeUserId.current !== userId) return;
      if (profileIdentityMismatch(session, profile)) {
        await clearSession();
        showToast('Your account session is no longer valid. Please sign in again.', 'warning');
        return;
      }
      const merged = mergeValidProfile(session, profile);
      if (!merged) return;
      if (merged.email) setEmailState(merged.email);
      setSession((prev) => {
        if (!prev) return prev;
        const next = mergeValidProfile(prev, profile);
        if (!next) return prev;
        void saveSession(next);
        return next;
      });
    } catch (error) {
      if (
        activeUserId.current === userId &&
        error instanceof ApiError &&
        (error.status === 401 || error.status === 403)
      ) {
        await clearSession();
        showToast('Your session expired. Please sign in again.', 'warning');
      }
    }
  }, [session, clearSession, showToast]);

  const logout = useCallback(async () => {
    await clearSession();
    // Local sign-out is already complete if the network is unavailable. The
    // backend request is best-effort and can never keep the old account active.
    await logoutUserRequest();
    showToast('Logged out');
  }, [clearSession, showToast]);

  /* ---------------------------------------------------------------- likes */

  const refreshLikes = useCallback(async () => {
    if (!ready) return;
    if (!session) {
      setLikes({ events: [], play: [] });
      setLikesReady(true);
      return;
    }
    const userId = session.id;
    try {
      const serverLikes = await fetchLikes();
      if (activeUserId.current !== userId) return;
      setLikes(serverLikes);
    } catch (error) {
      if (
        activeUserId.current === userId &&
        error instanceof ApiError &&
        (error.status === 401 || error.status === 403)
      ) {
        await clearSession();
      }
    } finally {
      if (activeUserId.current === userId) setLikesReady(true);
    }
  }, [ready, session, clearSession]);

  useEffect(() => {
    void refreshLikes();
  }, [refreshLikes]);

  const isLiked = useCallback(
    (type: LikeArg, id: string) => {
      const bucket = type === 'play' ? likes.play : likes.events;
      return bucket.includes(id);
    },
    [likes],
  );

  const toggleLike = useCallback(
    async (type: LikeArg, id: string): Promise<boolean> => {
      if (!ready) {
        showToast('Checking your sign-in…', 'warning');
        return false;
      }
      if (!session) {
        showToast('Sign in to save items to your Ticlists', 'warning');
        return false;
      }
      const userId = session.id;
      const key: LikeKey = type === 'play' ? 'play' : 'events';
      const bucket = likes[key];
      const wasLiked = bucket.includes(id);

      // Optimistic update, reverted if the server rejects it.
      setLikes((prev) => ({
        ...prev,
        [key]: wasLiked ? prev[key].filter((item) => item !== id) : [...prev[key], id],
      }));

      try {
        const liked = await toggleLikeRequest(type === 'play' ? 'play' : 'event', id);
        if (activeUserId.current !== userId) return false;
        setLikes((prev) => {
          const current = prev[key];
          const has = current.includes(id);
          if (liked && !has) return { ...prev, [key]: [...current, id] };
          if (!liked && has) return { ...prev, [key]: current.filter((item) => item !== id) };
          return prev;
        });
        showToast(liked ? 'Saved to Ticlists' : 'Removed from Ticlists');
        return liked;
      } catch (error) {
        if (activeUserId.current !== userId) return false;
        setLikes((prev) => ({
          ...prev,
          [key]: wasLiked ? [...prev[key], id] : prev[key].filter((item) => item !== id),
        }));
        if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
          await clearSession();
          showToast('Your session expired. Please sign in again.', 'warning');
        } else {
          showToast(
            error instanceof Error ? error.message : 'Could not update your Ticlists',
            'error',
          );
        }
        return wasLiked;
      }
    },
    [ready, session, likes, showToast, clearSession],
  );

  /* ------------------------------------------------------------- bookings */

  const refreshBookings = useCallback(async () => {
    if (!ready) return;
    if (!session) {
      setBookings([]);
      setBookingsError(null);
      return;
    }
    setBookingsLoading(true);
    setBookingsError(null);
    const userId = session.id;
    try {
      const list = await fetchBookings();
      if (activeUserId.current !== userId) return;
      setBookings(list);
    } catch (error) {
      if (activeUserId.current !== userId) return;
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        await clearSession();
        setBookingsError('Your session expired. Please sign in again.');
      } else if (error instanceof NetworkError) {
        setBookingsError(error.message);
      } else {
        setBookingsError(
          error instanceof Error ? error.message : 'Could not load your bookings.',
        );
      }
    } finally {
      if (activeUserId.current === userId) setBookingsLoading(false);
    }
  }, [ready, session, clearSession]);

  useEffect(() => {
    void refreshBookings();
  }, [refreshBookings]);

  const cancelBooking = useCallback(
    async (id: string, category: BookingModel['category']): Promise<boolean> => {
      if (!ready || !session) return false;
      const userId = session.id;
      try {
        await cancelBookingRequest(id, category);
        if (activeUserId.current !== userId) return false;
        setBookings((prev) =>
          prev.map((booking) =>
            booking.id === id ? { ...booking, status: 'cancelled' as const } : booking,
          ),
        );
        showToast('Booking cancelled');
        return true;
      } catch (error) {
        if (activeUserId.current !== userId) return false;
        void refreshBookings();
        showToast(
          error instanceof Error ? error.message : 'Could not cancel this booking.',
          'error',
        );
        return false;
      }
    },
    [ready, session, refreshBookings, showToast],
  );

  /* -------------------------------------------------------------- location */

  const setLocation = useCallback((city: string | null) => {
    setLocationState(city);
    void savePreferences({ location: city });
  }, []);

  const setEmail = useCallback((next: string | null) => {
    const trimmed = next?.trim() || null;
    setEmailState(trimmed);
    void savePreferences({ email: trimmed });
    setSession((prev) => {
      if (!prev || prev.email === (trimmed ?? undefined)) return prev;
      const updated = { ...prev, email: trimmed ?? undefined };
      void saveSession(updated);
      return updated;
    });
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      ready,
      session,
      sendOtp,
      verifyOtp,
      logout,
      refreshSession,
      location,
      setLocation,
      email,
      setEmail,
      likes,
      likesReady,
      isLiked,
      toggleLike,
      refreshLikes,
      bookings,
      bookingsLoading,
      bookingsError,
      refreshBookings,
      cancelBooking,
      savedEventTickets,
      setEventTickets,
      savedPlayDraft,
      setPlayDraft,
      showToast,
    }),
    [
      ready,
      session,
      sendOtp,
      verifyOtp,
      logout,
      refreshSession,
      location,
      setLocation,
      email,
      setEmail,
      likes,
      likesReady,
      isLiked,
      toggleLike,
      refreshLikes,
      bookings,
      bookingsLoading,
      bookingsError,
      refreshBookings,
      cancelBooking,
      savedEventTickets,
      setEventTickets,
      savedPlayDraft,
      setPlayDraft,
      showToast,
    ],
  );

  return (
    <AppContext.Provider value={value}>
      {children}
      {toast ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.toast,
            {
              opacity: toastOpacity,
              bottom: insets.bottom + 90,
              borderLeftColor:
                toast.kind === 'success'
                  ? colors.greenBright
                  : toast.kind === 'warning'
                    ? colors.amber
                    : colors.red,
            },
          ]}
        >
          <View style={styles.toastInner}>
            <Text style={styles.toastText}>{toast.message}</Text>
          </View>
        </Animated.View>
      ) : null}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: 20,
    right: 20,
    backgroundColor: colors.white,
    borderRadius: 12,
    borderLeftWidth: 4,
    paddingVertical: 12,
    paddingHorizontal: 14,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  toastInner: { flexDirection: 'row', alignItems: 'center' },
  toastText: { flex: 1, fontFamily: fonts.medium, fontSize: 14, color: colors.text },
});
