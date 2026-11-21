import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Percent,
  Tag,
  TriangleAlert,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useRequireAuth } from '../../../../components/auth/AuthGuard';
import { BookingCountdown } from '../../../../components/booking/BookingCountdown';
import { SuccessView } from '../../../../components/booking/SuccessView';
import { T } from '../../../../components/ui/Text';
import { STATES } from '../../../../data/misc';
import { IMAGES } from '../../../../data/images';
import { localIndianPhone } from '../../../../lib/auth/phone';
import { ApiError } from '../../../../lib/api/client';
import {
  createEventBooking,
  createPaymentOrder,
  failPayment,
  fetchActiveReservation,
  fetchEventDetail,
  fetchEventQuote,
  reserveTickets,
  startPayment,
  unlockReservation,
  validateCoupon,
  verifyReservation,
} from '../../../../lib/api/endpoints';
import type { ActiveReservation } from '../../../../lib/api/endpoints';
import type { OfferModel, QuoteModel } from '../../../../lib/api/models';
import { imgSource } from '../../../../lib/images';
import { useQuery } from '../../../../lib/useQuery';
import {
  bookingFeeFor,
  EVENT_BOOKING_FEE_RATE,
  gstInsideFee,
  grandTotalFor,
  platformFeeBeforeGst,
} from '../../../../lib/pricing';
import { formatDateWithDay, formatPrice, formatTime12h } from '../../../../lib/format';
import { openCheckout, PaymentCancelledError } from '../../../../lib/razorpay';
import {
  loadEventReservation,
  markPaymentPending,
  saveEventReservation,
  savePendingPayment,
} from '../../../../lib/storage';
import { useApp } from '../../../../store/AppContext';
import { colors, fonts } from '../../../../theme';

interface Cart {
  eventId: string;
  eventName: string;
  city: string;
  venue: string;
  venueAddress: string;
  date: string;
  time: string;
  image?: string;
  tickets: { name: string; price: number; quantity: number }[];
  totalPrice: number;
}

/** The server-owned ticket hold for this cart. */
interface ReservationHold {
  reservationId: string;
  /** ISO-8601 timestamp straight from the backend. */
  expiresAt?: string;
}

/** Compares the hold the backend reports with the selection on screen. */
function sameSelection(
  holdTickets: { category: string; quantity: number }[],
  cartTickets: { category: string; quantity: number }[],
): boolean {
  if (holdTickets.length !== cartTickets.length) return false;
  const wanted = new Map(cartTickets.map((ticket) => [ticket.category, ticket.quantity]));
  return holdTickets.every((ticket) => wanted.get(ticket.category) === ticket.quantity);
}

/**
 * A 4xx (other than auth) is the server refusing this selection — sold out,
 * locked by others, hold expired, sales closed — not a transient blip.
 */
function isServerRejection(error: unknown): error is ApiError {
  return (
    error instanceof ApiError &&
    error.status >= 400 &&
    error.status < 500 &&
    error.status !== 401 &&
    error.status !== 403
  );
}

export default function EventReviewScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ name: string; cart?: string }>();
  const redirectTarget = params.cart
    ? `/events/${encodeURIComponent(String(params.name))}/book/review?cart=${encodeURIComponent(String(params.cart))}`
    : `/events/${encodeURIComponent(String(params.name))}/book/tickets/all`;
  const { isAuthorized } = useRequireAuth(redirectTarget);
  const {
    session,
    showToast,
    refreshBookings,
    email: savedEmail,
    setEmail: rememberEmail,
    setEventTickets,
  } = useApp();

  const cart: Cart | null = useMemo(() => {
    if (!params.cart) return null;
    try {
      return JSON.parse(String(params.cart));
    } catch {
      return null;
    }
  }, [params.cart]);

  const { data: detail } = useQuery<{ event: unknown; offers: OfferModel[] }>(
    (signal) =>
      cart
        ? fetchEventDetail(cart.eventId, signal)
        : Promise.resolve({ event: null, offers: [] as OfferModel[] }),
    [cart?.eventId, session?.id],
    { enabled: Boolean(cart?.eventId && isAuthorized && session) },
  );
  const offers = detail?.offers ?? [];

  const [step, setStep] = useState<'review' | 'success'>('review');
  const [expanded, setExpanded] = useState<'none' | 'offers' | 'coupons'>('none');
  const [showGst, setShowGst] = useState(false);
  const [couponInput, setCouponInput] = useState('');
  const [couponError, setCouponError] = useState('');
  const [couponSuccess, setCouponSuccess] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; amount: number } | null>(null);
  const [appliedOffer, setAppliedOffer] = useState<OfferModel | null>(null);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [bookingLoading, setBookingLoading] = useState(false);
  const [error, setError] = useState('');
  const [bookingId, setBookingId] = useState('');
  const [editingBilling, setEditingBilling] = useState(true);
  const [removed, setRemoved] = useState<number[]>([]);
  const [quote, setQuote] = useState<QuoteModel | null>(null);

  const [billing, setBilling] = useState({
    name: session?.name ?? '',
    phone: localIndianPhone(session?.phone),
    nationality: 'Indian resident',
    state: '',
  });
  const [email, setEmail] = useState(savedEmail ?? session?.email ?? '');

  const activeTickets = cart ? cart.tickets.filter((_, i) => !removed.includes(i)) : [];
  const ticketKey = activeTickets.map((t) => `${t.name}x${t.quantity}`).join('|');
  const eventId = cart?.eventId ?? '';

  // Server-authoritative quote, refreshed whenever the cart, coupon, offer or
  // billing state changes. The local estimate below is only a placeholder.
  useEffect(() => {
    if (!isAuthorized || !eventId || activeTickets.length === 0 || !session) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- clear the stale quote for an empty cart
      setQuote(null);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetchEventQuote(
        {
          eventId,
          tickets: activeTickets.map((t) => ({ category: t.name, quantity: t.quantity })),
          couponCode: appliedCoupon?.code,
          offerId: appliedOffer?.id,
          billingState: billing.state,
        },
        controller.signal,
      )
        .then((result) => {
          if (!controller.signal.aborted) setQuote(result);
        })
        .catch(() => {
          if (!controller.signal.aborted) setQuote(null);
        });
    }, 250);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthorized, eventId, ticketKey, appliedCoupon?.code, appliedOffer?.id, billing.state]);

  /* ------------------------------------------------ reservation (the hold) */

  // The hold is owned by the backend: review no longer invents a 10-minute
  // deadline locally, it adopts whatever `expires_at` the server returns.
  const [hold, setHold] = useState<ReservationHold | null>(null);
  // Set once `startPayment` opens the 5-minute payment window; the server
  // enforces that deadline, so it becomes the countdown source when present.
  const [paymentExpiresAt, setPaymentExpiresAt] = useState<string | undefined>(undefined);
  const holdRef = useRef<ReservationHold | null>(null);
  /** Guards against a slow, older sync overwriting a newer one. */
  const holdSeqRef = useRef(0);
  const firstSyncRef = useRef(true);
  /** True while Razorpay owns the flow — expiry must not navigate away then. */
  const checkoutInFlightRef = useRef(false);

  const applyHold = useCallback(
    (next: ReservationHold | null) => {
      holdRef.current = next;
      setHold(next);
      if (!eventId) return;
      // Persisted so an app restart resumes the SAME window, never a fresh one.
      void saveEventReservation(eventId, next);
    },
    [eventId],
  );

  /**
   * Drops the current hold, refreshes server pricing/availability and returns
   * the user to ticket selection with `message`. Used when the countdown runs
   * out and when the server refuses the selection.
   */
  const abandonSelection = useCallback(
    (message: string) => {
      const staleId = holdRef.current?.reservationId;
      applyHold(null);
      setPaymentExpiresAt(undefined);
      setError('');
      // Refresh server pricing/availability so ticket selection is accurate again.
      if (cart && activeTickets.length > 0) {
        void fetchEventQuote({
          eventId: cart.eventId,
          tickets: activeTickets.map((ticket) => ({ category: ticket.name, quantity: ticket.quantity })),
          couponCode: appliedCoupon?.code,
          offerId: appliedOffer?.id,
          billingState: billing.state,
        })
          .then((fresh) => setQuote(fresh))
          .catch(() => undefined);
      }
      // The server may still list the hold as live if our clock is ahead of its
      // own; releasing is best effort and a no-op once it has expired.
      if (staleId) void unlockReservation(staleId);
      if (cart?.eventId) setEventTickets(cart.eventId, {});
      showToast(message, 'warning');
      if (router.canGoBack()) router.back();
      else
        router.replace({
          pathname: '/events/[name]/book/tickets/[category]',
          params: { name: String(params.name), category: 'all' },
        });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ticketKey stands in for activeTickets
    [
      applyHold,
      ticketKey,
      appliedCoupon?.code,
      appliedOffer?.id,
      billing.state,
      cart,
      params.name,
      router,
      showToast,
    ],
  );

  const handleHoldExpired = useCallback(() => {
    // A Razorpay sheet in flight owns the outcome; its result sets the state.
    if (checkoutInFlightRef.current) return;
    abandonSelection('Booking session expired. Please choose tickets again.');
  }, [abandonSelection]);

  /**
   * Adopts the hold the backend reports, or creates one when nothing is held.
   *
   * `mount`     — first sync when review opens; reserve if nothing is held.
   * `cart`      — the selection changed; replace the hold atomically.
   * `foreground`— app resumed; only re-read the server, never open a new hold
   *               behind the user's back.
   */
  const syncHold = useCallback(
    async (mode: 'mount' | 'cart' | 'foreground') => {
      if (!isAuthorized || !session || !cart || activeTickets.length === 0) return;
      const seq = ++holdSeqRef.current;
      const isCurrent = () => seq === holdSeqRef.current;
      const tickets = activeTickets.map((ticket) => ({
        category: ticket.name,
        quantity: ticket.quantity,
      }));

      const reserveNow = async (previousReservationId?: string) => {
        try {
          const created = await reserveTickets({
            eventId: cart.eventId,
            userId: session.id,
            tickets,
            previousReservationId,
          });
          if (!isCurrent()) return;
          setPaymentExpiresAt(undefined);
          applyHold({ reservationId: created.reservationId, expiresAt: created.expiresAt });
        } catch (err) {
          if (!isCurrent()) return;
          const message =
            err instanceof Error
              ? err.message
              : 'Could not hold your tickets. Please try again.';
          // A refused selection (sold out, locked by others, sales closed) must
          // not stay on screen as if it were still purchasable.
          if (isServerRejection(err) && !checkoutInFlightRef.current) {
            abandonSelection(message);
            return;
          }
          setError(message);
        }
      };

      // 1. A persisted record is only a hint: it keeps the ORIGINAL window on
      //    screen while the backend answer is in flight (or when offline).
      if (!holdRef.current && mode !== 'foreground') {
        const stored = await loadEventReservation(cart.eventId);
        if (!isCurrent()) return;
        const storedDeadline = stored?.expiresAt ? Date.parse(stored.expiresAt) : Number.NaN;
        if (stored && (!Number.isFinite(storedDeadline) || storedDeadline > Date.now())) {
          holdRef.current = { reservationId: stored.reservationId, expiresAt: stored.expiresAt };
          setHold(holdRef.current);
        }
      }

      // 2. The backend is the only authority on whether the hold still exists.
      let active: ActiveReservation | null = null;
      try {
        // No `reservationId` filter: whatever the backend reports as this
        // user's live hold for the event is the truth, including a hold created
        // on another device.
        active = await fetchActiveReservation({
          eventId: cart.eventId,
          userId: session.id,
        });
      } catch {
        // Offline / transient failure: keep what we have rather than opening a
        // second hold we cannot verify.
        return;
      }
      if (!isCurrent()) return;

      if (active) {
        const reported = active.tickets ?? [];
        // A hold for a different selection must be replaced, never reused.
        // `previousReservationId` makes the backend swap it atomically
        // (`CreateReservation` deletes the prior active row) so two holds can
        // never exist at once.
        const wrongSelection = reported.length > 0 && !sameSelection(reported, tickets);
        const unconfirmed = reported.length === 0;
        if (wrongSelection || (mode === 'cart' && unconfirmed)) {
          await reserveNow(active.reservationId);
          return;
        }
        applyHold({ reservationId: active.reservationId, expiresAt: active.expiresAt });
        return;
      }

      if (mode === 'foreground') {
        // Nothing held any more: only react once our own window has run out.
        const deadline = holdRef.current?.expiresAt
          ? Date.parse(holdRef.current.expiresAt)
          : Number.NaN;
        if (Number.isFinite(deadline) && deadline <= Date.now()) handleHoldExpired();
        return;
      }

      // Nothing held: this is the reservation that makes the timer real.
      await reserveNow(holdRef.current?.reservationId);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ticketKey stands in for activeTickets
    [isAuthorized, session, cart, ticketKey, applyHold, handleHoldExpired, abandonSelection],
  );

  // Hold tickets as soon as review opens, and re-hold when the cart changes.
  useEffect(() => {
    if (!isAuthorized || !session || !cart || activeTickets.length === 0) return;
    const mode = firstSyncRef.current ? 'mount' : 'cart';
    firstSyncRef.current = false;
    void syncHold(mode);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the ticket selection
  }, [isAuthorized, session?.id, cart?.eventId, ticketKey]);

  // Recover the hold after the app is backgrounded (UPI app, browser redirect).
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState !== 'active') return;
      if (checkoutInFlightRef.current) return;
      void syncHold('foreground');
    });
    return () => subscription.remove();
  }, [syncHold]);

  if (!isAuthorized) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white }}>
        <ActivityIndicator color={colors.black} />
      </View>
    );
  }

  if (!cart) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <T w="semibold" size={18} center>
          Your cart is empty
        </T>
        <Pressable onPress={() => router.replace('/events')} style={{ marginTop: 16 }}>
          <T w="semibold" size={15} color={colors.purple}>
            Browse events
          </T>
        </Pressable>
      </View>
    );
  }

  const totalTickets = activeTickets.reduce((sum, t) => sum + t.quantity, 0);

  // Local estimate so the screen renders immediately; the server quote replaces it.
  const localSubtotal = activeTickets.reduce((sum, t) => sum + t.price * t.quantity, 0);
  const localOfferDiscount = appliedOffer
    ? appliedOffer.discount_type === 'percent'
      ? Math.round((localSubtotal * appliedOffer.discount_value) / 100)
      : appliedOffer.discount_value
    : 0;
  const localFee = bookingFeeFor(localSubtotal, EVENT_BOOKING_FEE_RATE);
  const localGrandTotal = grandTotalFor(
    localSubtotal,
    localOfferDiscount + (appliedCoupon?.amount ?? 0),
    localFee,
  );

  // Server is the source of truth for every amount shown.
  const orderAmount = quote?.ticketSubtotal ?? localSubtotal;
  const bookingFee = quote?.bookingFee ?? localFee;
  const totalDiscount = quote?.totalDiscount ?? localOfferDiscount + (appliedCoupon?.amount ?? 0);
  const grandTotal = quote?.grandTotal ?? localGrandTotal;
  const platformFee = quote?.platformFeeBeforeGST ?? platformFeeBeforeGst(bookingFee);
  const gstAmount = quote?.totalGST ?? gstInsideFee(bookingFee);

  // The countdown only ever shows a deadline the backend handed us: the
  // reservation window, or the shorter payment window once checkout has begun
  // (the server enforces whichever closes first).
  const countdownDeadlines = [paymentExpiresAt, hold?.expiresAt]
    .map((value) => (value ? Date.parse(value) : Number.NaN))
    .filter((value) => Number.isFinite(value));
  const countdownDeadline =
    countdownDeadlines.length > 0
      ? new Date(Math.min(...countdownDeadlines)).toISOString()
      : undefined;

  const applyCoupon = async () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      setCouponError('Enter a coupon code');
      setCouponSuccess('');
      return;
    }
    try {
      const result = await validateCoupon({
        code,
        category: 'events',
        orderAmount,
        entityId: cart?.eventId,
      });
      if (!result.valid) {
        setCouponError('This coupon is not valid for this booking');
        setCouponSuccess('');
        return;
      }
      setAppliedCoupon({ code: result.code ?? code, amount: result.discountAmount });
      setCouponError('');
      setCouponSuccess(
        `${result.code ?? code} applied — ₹${formatPrice(result.discountAmount)} off`,
      );
      showToast('Coupon applied');
    } catch (err) {
      setCouponError(err instanceof Error ? err.message : 'Could not validate this coupon');
      setCouponSuccess('');
    }
  };

  const checkout = async () => {
    setError('');
    if (activeTickets.length === 0) {
      setError('Select at least one ticket to continue.');
      return;
    }
    if (!acceptedTerms) {
      setError('Please accept the terms and conditions to continue.');
      return;
    }
    const cleanPhone = localIndianPhone(billing.phone || session?.phone);
    if (!billing.name.trim() || cleanPhone.length !== 10 || !email.trim() || !billing.state) {
      setError('Please complete your billing details with a valid 10-digit mobile number.');
      setEditingBilling(true);
      return;
    }
    setBookingLoading(true);
    checkoutInFlightRef.current = true;
    let reservationId: string | null = null;
    let stagedOrderId: string | null = null;
    const billingName = billing.name.trim();
    const billingEmail = email.trim();
    const billingPhone = cleanPhone;

    const bookingFields = {
      eventId: cart.eventId,
      userId: session?.id ?? '',
      userName: billingName,
      userEmail: billingEmail,
      userPhone: billingPhone,
      nationality: billing.nationality,
      state: billing.state,
      couponCode: appliedCoupon?.code,
      offerId: appliedOffer?.id,
    };

    try {
      if (!session) {
        router.push({ pathname: '/login', params: { redirect: redirectTarget } });
        return;
      }

      // Server is the source of truth for pricing and availability.
      const freshQuote = await fetchEventQuote({
        eventId: cart.eventId,
        tickets: activeTickets.map((ticket) => ({ category: ticket.name, quantity: ticket.quantity })),
        couponCode: appliedCoupon?.code,
        offerId: appliedOffer?.id,
        billingState: billing.state,
      });
      setQuote(freshQuote);

      // Reuse the hold taken when review opened instead of stacking a second
      // one. `verifyReservation` is the backend's own answer on whether it is
      // still live (unexpired and not already attached to a booking).
      const existing = holdRef.current;
      const existingDeadline = existing?.expiresAt ? Date.parse(existing.expiresAt) : Number.NaN;
      const existingLooksLive =
        Boolean(existing?.reservationId) &&
        (!Number.isFinite(existingDeadline) || existingDeadline > Date.now());
      const reuseExisting =
        existingLooksLive && existing
          ? // A network blip must not silently open a second hold, so a failed
            // verification keeps the existing reservation.
            await verifyReservation(cart.eventId, existing.reservationId).catch(() => true)
          : false;

      let activeHoldId: string;
      if (reuseExisting && existing) {
        activeHoldId = existing.reservationId;
      } else {
        const created = await reserveTickets({
          eventId: cart.eventId,
          userId: session.id,
          tickets: activeTickets.map((ticket) => ({ category: ticket.name, quantity: ticket.quantity })),
          previousReservationId: existing?.reservationId,
        });
        activeHoldId = created.reservationId;
        setPaymentExpiresAt(undefined);
        applyHold({ reservationId: created.reservationId, expiresAt: created.expiresAt });
      }
      reservationId = activeHoldId;

      // Opens the 5-minute payment window; the returned deadline is the server's
      // own and is what the countdown shows from here on.
      const paymentWindow = await startPayment(activeHoldId);
      setPaymentExpiresAt(paymentWindow.paymentExpiresAt);

      // `amount` is in rupees; the backend converts to paise and re-prices from
      // `notes` (event_id / reservation_id / coupon / offer / billing_state).
      const order = await createPaymentOrder({
        amount: freshQuote.grandTotal,
        receipt: activeHoldId,
        customerId: session.id,
        customerEmail: billingEmail || session.email || '',
        customerPhone: billingPhone,
        type: 'event',
        notes: {
          event_id: cart.eventId,
          reservation_id: activeHoldId,
          coupon_code: appliedCoupon?.code ?? '',
          offer_id: appliedOffer?.id ?? '',
          billing_state: billing.state,
        },
      });

      if (!order.keyId) {
        throw new Error(
          'Payments are not configured on the server yet (missing Razorpay key). Please try later.',
        );
      }

      // Stage the booking first so both the webhook and our confirmation call
      // find the same pending row.
      await createEventBooking({
        ...bookingFields,
        reservationId: activeHoldId,
        orderId: order.orderId,
        status: 'pending',
      });
      stagedOrderId = order.orderId;
      await markPaymentPending(order.orderId, 'event');

      const payment = await openCheckout({
        key: order.keyId,
        amount: Math.round(freshQuote.grandTotal * 100),
        orderId: order.orderId,
        description: cart.eventName,
        prefill: { name: billingName, email: billingEmail, contact: billingPhone },
        notes: { event_id: cart.eventId, reservation_id: activeHoldId },
      });

      // The backend re-verifies the payment with Razorpay before confirming.
      const confirmed = await createEventBooking({
        ...bookingFields,
        reservationId: activeHoldId,
        orderId: order.orderId,
        status: 'booked',
        paymentId: payment.razorpay_payment_id,
        paymentGateway: 'razorpay',
      });
      reservationId = null; // consumed by the confirmed booking
      applyHold(null); // the hold is spent — never resume it after a restart
      setPaymentExpiresAt(undefined);
      await savePendingPayment(null);
      if (cart?.eventId) setEventTickets(cart.eventId, {});

      rememberEmail(billingEmail);
      setBookingId(confirmed.bookingId || confirmed.id);
      await refreshBookings();
      setStep('success');
    } catch (err) {
      // Mark the staged booking failed (best effort) and release the lock.
      if (stagedOrderId) {
        await createEventBooking({
          ...bookingFields,
          reservationId: '',
          orderId: stagedOrderId,
          status: 'failed',
        }).catch(() => {});
      }
      // Staging the pending booking sets `booking_id` on the reservation, and
      // `UnlockReservation` only touches rows where `booking_id IS NULL`, so it
      // is a silent no-op from that point on. `failPayment` is the call that
      // actually releases: it reverts PENDING_PAYMENT -> PENDING or deletes the
      // reservation once its window is gone.
      if (reservationId) {
        if (stagedOrderId) await failPayment(reservationId);
        else await unlockReservation(reservationId);
      }
      // A failed attempt must not be resumed as if it were still live.
      if (eventId) void saveEventReservation(eventId, null);
      setPaymentExpiresAt(undefined);
      await savePendingPayment(null);

      // Both release calls swallow their own errors, so this copy never claims
      // the hold was actually released.
      if (err instanceof PaymentCancelledError) {
        setError('Payment cancelled. You can try again.');
      } else if (isServerRejection(err)) {
        abandonSelection(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Could not complete the payment. Please try again.');
      }
    } finally {
      checkoutInFlightRef.current = false;
      setBookingLoading(false);
    }
  };

  if (step === 'success') {
    return (
      <SuccessView
        bookingId={bookingId}
        title={cart.eventName}
        date={formatDateWithDay(cart.date)}
        time={formatTime12h(cart.time)}
        location={`${cart.venue}, ${cart.city}`}
        tickets={activeTickets.map((t) => `${t.quantity}x ${t.name}`).join(', ') || '1x Ticket'}
        total={grandTotal}
        name={billing.name}
        email={email}
      />
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/events'))}
          hitSlop={8}
        >
          <ChevronLeft size={22} color={colors.black} />
        </Pressable>
        <T w="semibold" size={18} style={{ marginLeft: 10 }}>
          Review your booking
        </T>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 140, paddingTop: 8 }}
        keyboardShouldPersistTaps="handled"
      >
        {countdownDeadline ? (
          <BookingCountdown expiresAt={countdownDeadline} onExpire={handleHoldExpired} />
        ) : (
          // No server deadline yet (the hold is still being created, or it
          // failed) — keep the bar so the layout does not jump, but never show
          // an invented time.
          <View style={styles.timer} />
        )}

        <View style={styles.summaryRow}>
          <View style={styles.summaryImage}>
            <Image
              source={imgSource(cart.image) ?? IMAGES.eventMusic}
              style={{ width: '100%', height: '100%' }}
              resizeMode="cover"
            />
          </View>
          <View style={{ flex: 1 }}>
            <T w="medium" size={15} upper numberOfLines={2} style={{ lineHeight: 18 }}>
              {cart.eventName}
            </T>
            <T w="regular" size={13} color={colors.muted} upper style={{ marginTop: 6 }}>
              {cart.venue}
              {'\n'}
              {cart.city}
            </T>
          </View>
        </View>

        <View style={styles.detailsCard}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <T w="medium" size={15}>
              {formatDateWithDay(cart.date)}
            </T>
            <T w="medium" size={15}>
              {formatTime12h(cart.time)}
            </T>
          </View>
          <View style={styles.divider} />

          <View style={{ gap: 16 }}>
            {cart.tickets.map((ticket, index) =>
              removed.includes(index) ? null : (
                <View key={`${ticket.name}-${index}`} style={styles.ticketRow}>
                  <View>
                    <T w="medium" size={18}>
                      {ticket.quantity} x {ticket.name}
                    </T>
                    <T w="regular" size={15} style={{ marginTop: 4 }}>
                      ₹{formatPrice(ticket.price)} cover
                    </T>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <T w="medium" size={18}>
                      ₹{formatPrice(ticket.price * ticket.quantity)}
                    </T>
                    <Pressable
                      onPress={() => {
                        setRemoved((prev) => [...prev, index]);
                        // The coupon was priced against the old subtotal.
                        setAppliedCoupon(null);
                        setCouponSuccess('');
                      }}
                      hitSlop={6}
                    >
                      <T w="semibold" size={12} color={colors.muted} style={{ marginTop: 4 }}>
                        Remove
                      </T>
                    </Pressable>
                  </View>
                </View>
              ),
            )}
          </View>
        </View>

        <View style={{ marginTop: 16 }}>
          <View style={styles.sectionHeadingRow}>
            <T w="medium" size={13} color="#3B3B3B" upper style={{ letterSpacing: 1.2 }}>
              Offers
            </T>
            <View style={styles.sectionLine} />
          </View>

          <View style={styles.offersCard}>
            <Pressable
              onPress={() => setExpanded(expanded === 'offers' ? 'none' : 'offers')}
              style={styles.accordionRow}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Percent size={19} color={colors.black} />
                <T w="medium" size={17}>
                  {appliedOffer
                    ? `Offer applied: ${appliedOffer.title}`
                    : quote?.automaticOffer
                    ? `Auto-applied: ${quote.automaticOffer.title ?? 'Event offer'}`
                    : 'View all event offers'}
                </T>
              </View>
              <ChevronRight
                size={20}
                color="#A1A1AA"
                style={{ transform: [{ rotate: expanded === 'offers' ? '90deg' : '0deg' }] }}
              />
            </Pressable>

            {expanded === 'offers' ? (
              <View style={styles.accordionBody}>
                {offers.map((offer) => {
                  const isApplied = appliedOffer?.id === offer.id;
                  return (
                    <View key={offer.id} style={styles.offerRow}>
                      <View style={{ flex: 1 }}>
                        <T w="bold" size={13}>
                          {offer.title}
                        </T>
                        <T w="regular" size={11} color={colors.muted}>
                          {offer.description}
                        </T>
                      </View>
                      <Pressable
                        onPress={() => {
                          setAppliedOffer(isApplied ? null : offer);
                          showToast(isApplied ? 'Offer removed' : 'Offer applied');
                        }}
                        style={[styles.applyMini, isApplied ? { backgroundColor: colors.greenText } : null]}
                      >
                        <T w="bold" size={11} color={colors.white}>
                          {isApplied ? 'Applied' : 'Apply'}
                        </T>
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            ) : null}

            <View style={{ alignItems: 'center' }}>
              <View style={styles.innerDivider} />
            </View>

            <Pressable
              onPress={() => setExpanded(expanded === 'coupons' ? 'none' : 'coupons')}
              style={styles.accordionRow}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <Tag size={19} color={colors.black} />
                <T w="medium" size={17}>
                  {appliedCoupon ? `Coupon applied: ${appliedCoupon.code}` : 'View all coupon codes'}
                </T>
              </View>
              <ChevronRight
                size={20}
                color="#A1A1AA"
                style={{ transform: [{ rotate: expanded === 'coupons' ? '90deg' : '0deg' }] }}
              />
            </Pressable>

            {expanded === 'coupons' ? (
              <View style={styles.accordionBody}>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput
                    value={couponInput}
                    onChangeText={(v) => {
                      setCouponInput(v.toUpperCase());
                      setCouponError('');
                    }}
                    placeholder="Enter coupon code"
                    placeholderTextColor="#A1A1AA"
                    autoCapitalize="characters"
                    style={styles.couponInput}
                  />
                  <Pressable onPress={applyCoupon} style={styles.applyBtn}>
                    <T w="bold" size={13} color={colors.white}>
                      Apply
                    </T>
                  </Pressable>
                </View>
                {couponError ? (
                  <T w="regular" size={12} color={colors.redText} style={{ marginTop: 6 }}>
                    {couponError}
                  </T>
                ) : null}
                {couponSuccess ? (
                  <T w="regular" size={12} color={colors.greenText} style={{ marginTop: 6 }}>
                    {couponSuccess}
                  </T>
                ) : null}
                <T w="regular" size={11} color={colors.muted} style={{ marginTop: 10 }}>
                  Try TICPIN10 or FIRST100
                </T>
              </View>
            ) : null}
          </View>
        </View>

        {error ? (
          <View style={styles.errorBox}>
            <TriangleAlert size={14} color={colors.redText} />
            <T w="regular" size={12} color={colors.redText} style={{ flex: 1, marginLeft: 8 }}>
              {error}
            </T>
          </View>
        ) : null}

        <View style={{ marginTop: 16 }}>
          <View style={styles.sectionHeadingRow}>
            <T w="medium" size={13} color="#3B3B3B" upper style={{ letterSpacing: 1.2 }}>
              Payment details
            </T>
            <View style={styles.sectionLine} />
          </View>

          <View style={styles.paymentCard}>
            <View style={styles.paymentRow}>
              <T w="semibold" size={17}>
                Order amount
              </T>
              <T w="semibold" size={17}>
                ₹{formatPrice(orderAmount)}
              </T>
            </View>

            <Pressable onPress={() => setShowGst(!showGst)} style={styles.paymentRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <T w="regular" size={12}>
                  Fees and charges (inc. of GST)
                </T>
                <ChevronRight
                  size={14}
                  color={colors.black}
                  style={{ marginLeft: 2, transform: [{ rotate: showGst ? '90deg' : '0deg' }] }}
                />
              </View>
              <T w="regular" size={12}>
                ₹{formatPrice(bookingFee)}
              </T>
            </Pressable>

            {showGst ? (
              <View style={{ paddingLeft: 14, marginBottom: 8, gap: 6 }}>
                <View style={styles.paymentRow}>
                  <T w="medium" size={11} color={colors.muted}>
                    Base platform fee
                  </T>
                  <T w="medium" size={11} color={colors.muted}>
                    ₹{formatPrice(platformFee)}
                  </T>
                </View>
                <View style={styles.paymentRow}>
                  <T w="medium" size={11} color={colors.muted}>
                    {quote && quote.igst > 0 ? 'IGST (18%)' : 'CGST + SGST (18%)'}
                  </T>
                  <T w="medium" size={11} color={colors.muted}>
                    ₹{formatPrice(gstAmount)}
                  </T>
                </View>
              </View>
            ) : null}

            {totalDiscount > 0 ? (
              <View style={styles.paymentRow}>
                <T w="regular" size={12} color={colors.greenText}>
                  Discount
                </T>
                <T w="bold" size={12} color={colors.greenText}>
                  -₹{formatPrice(totalDiscount)}
                </T>
              </View>
            ) : null}

            <View style={styles.divider} />
            <View style={styles.paymentRow}>
              <T w="semibold" size={15}>
                Grand Total
              </T>
              <T w="semibold" size={17}>
                ₹{formatPrice(grandTotal)}
              </T>
            </View>
          </View>
        </View>

        <View style={{ marginTop: 16 }}>
          <View style={styles.sectionHeadingRow}>
            <T w="medium" size={13} color="#3B3B3B" upper style={{ letterSpacing: 1.2 }}>
              Billing details
            </T>
            <View style={styles.sectionLine} />
          </View>

          {editingBilling ? (
            <View style={styles.billingCard}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <T w="medium" size={15}>
                  Edit Billing Details
                </T>
                <Pressable
                  onPress={() => setEditingBilling(false)}
                  style={styles.saveBtn}
                >
                  <T w="semibold" size={12}>
                    Save
                  </T>
                </Pressable>
              </View>

              <Field label="Name">
                <TextInput
                  value={billing.name}
                  onChangeText={(v) => {
                    setBilling((b) => ({ ...b, name: v }));
                    setError('');
                  }}
                  placeholder="Enter Name"
                  placeholderTextColor="#A1A1AA"
                  style={styles.input}
                />
              </Field>

              <Field label="Phone">
                <View style={styles.phoneRow}>
                  <T w="semibold" size={14} color={colors.muted} style={{ marginRight: 8 }}>
                    +91
                  </T>
                  <TextInput
                    value={localIndianPhone(billing.phone)}
                    onChangeText={(v) => {
                      setBilling((b) => ({ ...b, phone: localIndianPhone(v) }));
                      setError('');
                    }}
                    keyboardType="number-pad"
                    maxLength={10}
                    placeholder="Enter Phone Number"
                    placeholderTextColor="#A1A1AA"
                    style={[styles.input, { flex: 1 }]}
                  />
                </View>
              </Field>

              <Field label="Email">
                <TextInput
                  value={email}
                  onChangeText={(v) => {
                    setEmail(v);
                    setError('');
                  }}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  placeholder="Enter Email"
                  placeholderTextColor="#A1A1AA"
                  style={styles.input}
                />
              </Field>

              <Field label="Nationality">
                <View style={styles.selectRow}>
                  {['Indian resident', 'International resident'].map((option) => (
                    <Pressable
                      key={option}
                      onPress={() => setBilling((b) => ({ ...b, nationality: option }))}
                      style={[
                        styles.selectOption,
                        billing.nationality === option ? styles.selectOptionActive : null,
                      ]}
                    >
                      <T w="medium" size={12} color={billing.nationality === option ? colors.white : colors.black}>
                        {option}
                      </T>
                    </Pressable>
                  ))}
                </View>
              </Field>

              <Field label="State">
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {STATES.map((state) => (
                    <Pressable
                      key={state}
                      onPress={() => {
                        setBilling((b) => ({ ...b, state }));
                        setError('');
                      }}
                      style={[
                        styles.stateChip,
                        billing.state === state ? styles.selectOptionActive : null,
                      ]}
                    >
                      <T w="medium" size={12} color={billing.state === state ? colors.white : colors.black}>
                        {state}
                      </T>
                    </Pressable>
                  ))}
                </ScrollView>
              </Field>
            </View>
          ) : (
            <View style={styles.billingCard}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <T w="medium" size={15}>
                  {billing.name}
                </T>
                <Pressable onPress={() => setEditingBilling(true)} style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <T w="regular" size={12}>
                    Edit
                  </T>
                  <ChevronRight size={12} color={colors.black} />
                </Pressable>
              </View>
              <View style={{ gap: 6, marginLeft: 0 }}>
                <T w="regular" size={13}>
                  +91 {localIndianPhone(billing.phone)}
                </T>
                <T w="regular" size={13}>
                  {email}
                </T>
                <T w="regular" size={13}>
                  {billing.state}
                </T>
                <T w="regular" size={13}>
                  {billing.nationality}
                </T>
              </View>
              <View style={[styles.divider, { marginVertical: 14 }]} />
              <T w="regular" size={12} color={colors.muted} style={{ lineHeight: 17 }}>
                Information mentioned above will be used for generating the invoice and sending out
                the tickets.
              </T>
            </View>
          )}
        </View>

        <Pressable
          onPress={() => {
            setAcceptedTerms(!acceptedTerms);
            setError('');
          }}
          style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 22 }}
        >
          <View style={[styles.checkbox, acceptedTerms ? styles.checkboxActive : null]}>
            {acceptedTerms ? <Check size={12} color={colors.white} /> : null}
          </View>
          <T w="regular" size={12} color={colors.muted} style={{ flex: 1, lineHeight: 17 }}>
            I agree to the Terms and Conditions and Privacy Policy.
          </T>
        </Pressable>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        <View>
          <T w="regular" size={12}>
            {totalTickets} {totalTickets === 1 ? 'ticket' : 'tickets'}
          </T>
          <T w="medium" size={20} style={{ lineHeight: 24 }}>
            ₹{formatPrice(grandTotal)}
          </T>
        </View>
        <Pressable
          onPress={() => void checkout()}
          disabled={bookingLoading}
          style={({ pressed }) => [
            styles.payBtn,
            pressed ? { transform: [{ scale: 0.97 }] } : null,
            bookingLoading ? { opacity: 0.5 } : null,
          ]}
        >
          <T w="semibold" size={15} color={colors.white}>
            {bookingLoading ? 'Processing…' : 'Checkout'}
          </T>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 4 }}>
      <T w="semibold" size={12} color="#71717A">
        {label}
      </T>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.white },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderHair,
  },
  // Placeholder for the same bar `BookingCountdown` renders, used while no
  // server deadline exists yet (identical geometry, so nothing jumps).
  timer: {
    height: 29,
    borderRadius: 8,
    backgroundColor: '#E4E4E7',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 8,
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 16,
    marginTop: 22,
  },
  summaryImage: {
    width: 87,
    height: 98,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: colors.bgPurple,
  },
  detailsCard: {
    borderWidth: 1,
    borderColor: colors.borderFaint,
    borderRadius: 9,
    padding: 16,
    marginTop: 22,
    backgroundColor: colors.white,
  },
  divider: {
    height: 0.7,
    backgroundColor: colors.borderFaint,
    marginBottom: 14,
  },
  ticketRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  sectionHeadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  sectionLine: {
    flex: 1,
    height: 0.7,
    backgroundColor: colors.borderFaint,
  },
  offersCard: {
    borderWidth: 1,
    borderColor: colors.borderFaint,
    borderRadius: 9,
    overflow: 'hidden',
    backgroundColor: colors.white,
  },
  accordionRow: {
    height: 55,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  accordionBody: {
    padding: 16,
    backgroundColor: '#FAFAFA',
    borderTopWidth: 1,
    borderTopColor: colors.borderFaint,
    gap: 10,
  },
  offerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderFaint,
    borderRadius: 6,
  },
  applyMini: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 4,
    backgroundColor: colors.black,
  },
  innerDivider: {
    width: '85%',
    height: 0.7,
    backgroundColor: colors.borderFaint,
  },
  couponInput: {
    flex: 1,
    height: 40,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.black,
    backgroundColor: colors.white,
  },
  applyBtn: {
    paddingHorizontal: 16,
    justifyContent: 'center',
    backgroundColor: colors.black,
    borderRadius: 8,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    backgroundColor: '#FEF2F2',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FEE2E2',
    marginTop: 16,
  },
  paymentCard: {
    borderWidth: 1,
    borderColor: colors.borderFaint,
    borderRadius: 9,
    padding: 16,
    backgroundColor: colors.white,
    gap: 6,
  },
  paymentRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  billingCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 9,
    padding: 16,
    backgroundColor: colors.white,
    gap: 12,
  },
  saveBtn: {
    borderWidth: 1,
    borderColor: colors.black,
    borderRadius: 5,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  input: {
    height: 40,
    borderWidth: 1,
    borderColor: colors.borderFaint,
    borderRadius: 8,
    paddingHorizontal: 12,
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.black,
    backgroundColor: colors.white,
  },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderFaint,
    borderRadius: 8,
    paddingLeft: 12,
    height: 40,
    backgroundColor: colors.white,
  },
  selectRow: {
    flexDirection: 'row',
    gap: 8,
  },
  selectOption: {
    flex: 1,
    height: 36,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.borderFaint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectOptionActive: {
    backgroundColor: colors.black,
    borderColor: colors.black,
  },
  stateChip: {
    paddingHorizontal: 12,
    height: 32,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.borderFaint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#D4D4D8',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkboxActive: {
    backgroundColor: colors.greenText,
    borderColor: colors.greenText,
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    minHeight: 88,
    backgroundColor: colors.bgCard,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 25,
    paddingTop: 12,
  },
  payBtn: {
    width: 148,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.black,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
