import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Percent,
  Ticket,
  TriangleAlert,
  X,
} from 'lucide-react-native';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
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

import { useRequireAuth } from '../../../components/auth/AuthGuard';
import { BookingCountdown } from '../../../components/booking/BookingCountdown';
import { SuccessView } from '../../../components/booking/SuccessView';
import { Sheet } from '../../../components/ui/Sheet';
import { T } from '../../../components/ui/Text';
import { STATES } from '../../../data/misc';
import { IMAGES } from '../../../data/images';
import { localIndianPhone } from '../../../lib/auth/phone';
import {
  createPaymentOrder,
  createPlayBooking,
  fetchPlayBookedSlots,
  fetchPlayDetail,
  unlockAllSlots,
  validateCoupon,
} from '../../../lib/api/endpoints';
import type { OfferModel, PlayModel } from '../../../lib/api/models';
import { imgSource } from '../../../lib/images';
import { useQuery } from '../../../lib/useQuery';
import { bookingFeeFor, capDiscount, PLAY_BOOKING_FEE_RATE } from '../../../lib/pricing';
import { formatDateWithDay, formatPrice } from '../../../lib/format';
import { openCheckout, PaymentCancelledError } from '../../../lib/razorpay';
import { markPaymentPending, savePendingPayment } from '../../../lib/storage';
import { useApp } from '../../../store/AppContext';
import { colors, fonts } from '../../../theme';

/**
 * Parses a Go RFC3339 timestamp. Go may emit more than three fractional digits
 * (`2026-01-05T10:00:00.123456789+05:30`), which is not portable across JS
 * engines, so the fraction is clamped to milliseconds first.
 */
function serverTimeMs(value?: string): number {
  if (!value) return Number.NaN;
  return Date.parse(value.replace(/(\.\d{3})\d+/, '$1'));
}

/** A server slot lock carried over from the booking screen. */
interface CartLock {
  id?: string;
  courtName: string;
  /** The 30-minute backend label the lock was taken on. */
  slot: string;
  /** RFC3339 timestamp — the server's authoritative expiry. */
  expiresAt?: string;
}

interface Cart {
  venueId: string;
  venueName: string;
  city: string;
  date: string;
  /** 30-minute backend label; the booking conversion matches lock rows on it. */
  slot: string | null;
  /** Duration-length label shown to the user. */
  displaySlot?: string;
  duration: number;
  courts: { name: string; price: number; quantity?: number }[];
  totalPrice: number;
  usePass?: boolean;
  /** The key that owns the holds; the backend re-derives it from the session. */
  lockKey?: string;
  locks?: CartLock[];
}

export default function PlayReviewScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ name: string; cart?: string }>();
  const redirectTarget = params.cart
    ? `/play/${encodeURIComponent(String(params.name))}/review?cart=${encodeURIComponent(String(params.cart))}`
    : `/play/${encodeURIComponent(String(params.name))}/book`;
  const { isAuthorized } = useRequireAuth(redirectTarget);
  const {
    session,
    showToast,
    refreshBookings,
    email: savedEmail,
    setEmail: rememberEmail,
    setPlayDraft,
  } = useApp();

  const cart: Cart | null = useMemo(() => {
    if (!params.cart) return null;
    try {
      return JSON.parse(String(params.cart));
    } catch {
      return null;
    }
  }, [params.cart]);

  const { data: playDetail } = useQuery<{ play: PlayModel | null; offers: OfferModel[] }>(
    (signal) =>
      cart
        ? fetchPlayDetail(cart.venueId, signal)
        : Promise.resolve({ play: null, offers: [] as OfferModel[] }),
    [cart?.venueId, session?.id],
    { enabled: Boolean(cart?.venueId && isAuthorized && session) },
  );
  const offers = playDetail?.offers ?? [];

  const [step, setStep] = useState<'review' | 'billing' | 'success'>('review');
  const [offerOpen, setOfferOpen] = useState(false);
  const [couponOpen, setCouponOpen] = useState(false);
  const [appliedOffer, setAppliedOffer] = useState<OfferModel | null>(null);
  const [couponInput, setCouponInput] = useState('');
  const [couponError, setCouponError] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; amount: number } | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [bookingId, setBookingId] = useState('');

  const [billing, setBilling] = useState({
    name: session?.name ?? '',
    phone: localIndianPhone(session?.phone),
    state: '',
    city: '',
  });
  const [email, setEmail] = useState(savedEmail ?? session?.email ?? '');

  /** Duration-length label for display; the cart's `slot` stays the backend label. */
  const displaySlot = cart?.displaySlot ?? cart?.slot ?? '';

  /**
   * The countdown must follow the server's lock expiry (`expires_at`), never a
   * client-side guess. When several courts are held we show the earliest one.
   */
  const lockExpiresAt = useMemo(() => {
    const stamps = (cart?.locks ?? [])
      .map((lock) => serverTimeMs(lock.expiresAt))
      .filter((value) => Number.isFinite(value));
    return stamps.length > 0 ? new Date(Math.min(...stamps)).toISOString() : null;
  }, [cart]);
  // Stable per-mount fallback when the payload carries no lock metadata; the
  // backend lock TTL is 10 minutes (`cache/redislock.go:11-15`). A lazy state
  // initializer keeps the deadline frozen without reading a clock or a ref
  // during render.
  const [fallbackExpiry] = useState(() => new Date(Date.now() + 10 * 60 * 1000).toISOString());
  const countdownExpiresAt = lockExpiresAt ?? fallbackExpiry;

  // Locks stay held while this screen is open; they are released on every exit
  // path except a confirmed booking (which consumes them server-side).
  const releaseOnExitRef = useRef(true);
  const expiryHandledRef = useRef(false);

  useEffect(
    () => () => {
      if (!releaseOnExitRef.current) return;
      void unlockAllSlots('play');
    },
    [],
  );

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
        <T w="semibold" size={18}>
          Booking expired
        </T>
      </View>
    );
  }

  const orderAmount = cart.totalPrice;
  // Matches the backend rule in controller/booking/play.go (13% gross fee).
  const bookingFee = bookingFeeFor(orderAmount, PLAY_BOOKING_FEE_RATE);
  const offerDiscount = appliedOffer
    ? appliedOffer.discount_type === 'percent'
      ? Math.round((orderAmount * appliedOffer.discount_value) / 100)
      : appliedOffer.discount_value
    : 0;
  const couponDiscount = appliedCoupon?.amount ?? 0;
  const totalDiscount = capDiscount(orderAmount, offerDiscount + couponDiscount);
  const grandTotal = Math.max(0, orderAmount + bookingFee - totalDiscount);
  const durationLabel = `${cart.duration * 0.5} hours`;

  /**
   * Releases every hold for this booking and returns the user to slot selection.
   * Used on expiry and on failure: once the holds are gone a retry would be
   * rejected by `CreatePlayTx`, so the user has to pick slots again.
   */
  const releaseAndReturn = async (message: string) => {
    releaseOnExitRef.current = false;
    setError(message);
    showToast(message, 'warning');
    if (cart?.venueId) setPlayDraft(cart.venueId, { slot: null, courts: [] });
    await unlockAllSlots('play');
    // Re-read availability so the slot grid is current when we land back on it.
    if (cart?.venueId && cart.date) {
      await fetchPlayBookedSlots(cart.venueId, cart.date).catch(() => undefined);
    }
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: '/play/[name]/book', params: { name: String(params.name) } });
  };

  const handleBack = () => {
    // Leaving the screen releases the holds (the booking screen re-acquires them).
    // Await unlock with a bounded timeout so book screen does not re-adopt holds being deleted.
    releaseOnExitRef.current = false;
    const navBack = () => {
      if (router.canGoBack()) router.back();
      else router.replace('/play');
    };
    const timeout = new Promise((resolve) => setTimeout(resolve, 1500));
    Promise.race([unlockAllSlots('play'), timeout])
      .catch(() => undefined)
      .finally(navBack);
  };

  const applyCoupon = async () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      setCouponError('Enter a coupon code');
      return;
    }
    try {
      const result = await validateCoupon({
        code,
        category: 'play',
        orderAmount,
        entityId: cart?.venueId,
      });
      if (!result.valid) {
        setCouponError('This coupon is not valid for this booking');
        return;
      }
      setAppliedCoupon({ code: result.code ?? code, amount: result.discountAmount });
      setCouponError('');
      setCouponOpen(false);
      showToast('Coupon applied');
    } catch (err) {
      setCouponError(err instanceof Error ? err.message : 'Could not validate this coupon');
    }
  };

  const pay = async () => {
    setError('');
    if (!cart.slot) {
      setError('This booking has no time slot. Please pick a slot again.');
      return;
    }
    if (!accepted) {
      setError('Please accept the terms and conditions to continue.');
      return;
    }
    const cleanPhone = localIndianPhone(billing.phone || session?.phone);
    if (!billing.name.trim() || cleanPhone.length !== 10 || !email.trim() || !billing.state) {
      setError('Please complete your billing details with a valid 10-digit mobile number.');
      return;
    }
    setLoading(true);
    setError('');

    const billingName = billing.name.trim();
    const billingEmail = email.trim();
    const billingPhone = cleanPhone;
    const bookingFields = {
      playId: cart.venueId,
      userId: session?.id ?? '',
      venueName: cart.venueName,
      userName: billingName,
      userEmail: billingEmail,
      userPhone: billingPhone,
      date: cart.date,
      slot: cart.slot ?? '',
      duration: cart.duration,
      courts: cart.courts.map((court) => ({
        name: court.name,
        price: court.price,
        quantity: court.quantity ?? 1,
      })),
      orderAmount,
      bookingFee,
      // The backend re-derives the real key from the authenticated user; sending
      // it is what lets `CreatePlayTx` convert our lock rows into the booking
      // (`services/booking/play.go:583-599`).
      lockKey: cart.lockKey || session?.id || '',
      couponCode: appliedCoupon?.code,
      offerId: appliedOffer?.id,
      state: billing.state,
      city: billing.city,
    };

    let stagedOrderId: string | null = null;
    try {
      if (!session) {
        router.push({ pathname: '/login', params: { redirect: redirectTarget } });
        return;
      }

      // Order first, then a pending booking carrying its id, then the checkout.
      const order = await createPaymentOrder({
        amount: grandTotal,
        receipt: cart.venueId,
        customerId: session.id,
        customerEmail: billingEmail || session.email || '',
        customerPhone: billingPhone,
        type: 'play',
        notes: {
          play_id: cart.venueId,
          date: cart.date,
          slot: cart.slot ?? '',
        },
      });

      if (!order.keyId) {
        throw new Error(
          'Payments are not configured on the server yet (missing Razorpay key). Please try later.',
        );
      }

      await createPlayBooking({
        ...bookingFields,
        orderId: order.orderId,
        status: 'pending',
      });
      stagedOrderId = order.orderId;
      await markPaymentPending(order.orderId, 'play');

      const payment = await openCheckout({
        key: order.keyId,
        amount: Math.round(grandTotal * 100),
        orderId: order.orderId,
        description: `${cart.venueName} · ${displaySlot}`,
        prefill: { name: billingName, email: billingEmail, contact: billingPhone },
        notes: { play_id: cart.venueId, date: cart.date },
      });

      // The backend re-verifies the payment with Razorpay before confirming.
      const confirmed = await createPlayBooking({
        ...bookingFields,
        orderId: order.orderId,
        status: 'booked',
        paymentId: payment.razorpay_payment_id,
        paymentGateway: 'razorpay',
      });

      await savePendingPayment(null);
      if (cart?.venueId) setPlayDraft(cart.venueId, { slot: null, courts: [] });
      rememberEmail(billingEmail);
      setBookingId(confirmed.bookingId || confirmed.id);
      // The locks were converted into the booking server-side: never release them.
      releaseOnExitRef.current = false;
      await refreshBookings();
      setStep('success');
    } catch (err) {
      if (stagedOrderId) {
        await createPlayBooking({
          ...bookingFields,
          orderId: stagedOrderId,
          status: 'failed',
        }).catch(() => {});
      }
      await savePendingPayment(null);
      if (err instanceof PaymentCancelledError) {
        setError('Payment cancelled. Your slot was released — you can try again.');
      } else {
        setError(err instanceof Error ? err.message : 'Could not complete the payment. Please try again.');
      }
      // The failed/cancelled booking releases its converted locks server-side
      // (`controller/booking/play.go:322-341`), so nothing is held any more.
      await releaseAndReturn(
        err instanceof PaymentCancelledError
          ? 'Payment cancelled. Your slot was released — please pick your slots again.'
          : err instanceof Error
            ? err.message
            : 'Could not complete the payment. Please pick your slots again.',
      );
    } finally {
      setLoading(false);
    }
  };

  if (step === 'success') {
    return (
      <SuccessView
        bookingId={bookingId}
        title={cart.venueName}
        date={formatDateWithDay(cart.date)}
        time={displaySlot}
        location={cart.city}
        tickets={`${cart.courts.map((c) => c.name).join(', ')} · ${durationLabel}`}
        total={grandTotal}
        name={billing.name}
        email={email}
        nameLabel="Venue name"
      />
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Pressable onPress={handleBack} hitSlop={8}>
          <ChevronLeft size={22} color={colors.black} />
        </Pressable>
        <T w="bold" size={18} style={{ marginLeft: 10 }}>
          {step === 'billing' ? 'Billing Details' : 'Review your booking'}
        </T>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 140, gap: 16 }}
        keyboardShouldPersistTaps="handled"
      >
        {step === 'review' ? (
          <>
            {/* Driven by the server's lock expiry, not a client-side guess. */}
            <BookingCountdown
              expiresAt={countdownExpiresAt}
              onExpire={() => {
                if (expiryHandledRef.current) return;
                expiryHandledRef.current = true;
                void releaseAndReturn('Your slot hold expired. Please pick your slots again.');
              }}
            />

            <View style={styles.venueRow}>
              <View style={styles.venueImage}>
                <Image
                  source={imgSource(playDetail?.play?.landscape_image_url || playDetail?.play?.portrait_image_url) ?? IMAGES.banner}
                  style={{ width: '100%', height: '100%' }}
                  resizeMode="cover"
                />
              </View>
              <View style={{ flex: 1 }}>
                <T w="bold" size={18} upper numberOfLines={1}>
                  {cart.venueName}
                </T>
                <T w="medium" size={12} color={colors.muted} style={{ marginTop: 2 }}>
                  {cart.city}
                </T>
              </View>
            </View>

            <View style={styles.bookingCard}>
              <View style={styles.bookingHeader}>
                <T w="semibold" size={14}>
                  {formatDateWithDay(cart.date)}
                </T>
                <View style={styles.verticalDivider} />
                <T w="semibold" size={14}>
                  {displaySlot}
                </T>
              </View>
              <View style={styles.bookingBody}>
                <View style={{ flex: 1 }}>
                  <T w="bold" size={16} numberOfLines={1}>
                    {cart.courts.map((c) => c.name).join(', ')}
                  </T>
                  <T w="medium" size={12} color={colors.muted} upper style={{ marginTop: 4 }}>
                    {durationLabel} duration
                  </T>
                </View>
                <T w="bold" size={16}>
                  ₹{formatPrice(orderAmount)}
                </T>
              </View>
            </View>

            <View>
              <View style={styles.sectionHeadingRow}>
                <T w="bold" size={11} color="#3B3B3B" upper style={{ letterSpacing: 1.2 }}>
                  Offers &amp; coupons
                </T>
                <View style={styles.sectionLine} />
              </View>

              <View style={styles.offersCard}>
                <Pressable onPress={() => setOfferOpen(true)} style={styles.offerRow}>
                  <Percent size={18} color={colors.black} />
                  <T w="semibold" size={15} style={{ flex: 1, marginLeft: 12 }}>
                    {appliedOffer ? `Offer applied: ${appliedOffer.title}` : 'View all play offers'}
                  </T>
                  <ChevronRight size={16} color="#A1A1AA" />
                </Pressable>
                <View style={styles.rowDivider} />
                <Pressable onPress={() => setCouponOpen(true)} style={styles.offerRow}>
                  <Ticket size={18} color={colors.black} />
                  <T w="semibold" size={15} style={{ flex: 1, marginLeft: 12 }}>
                    {appliedCoupon ? `Coupon applied: ${appliedCoupon.code}` : 'View all coupon codes'}
                  </T>
                  <ChevronRight size={16} color="#A1A1AA" />
                </Pressable>
              </View>
            </View>
          </>
        ) : (
          <View style={{ gap: 14 }}>
            <Field label="First Name *">
              <TextInput
                value={billing.name.split(' ')[0] ?? ''}
                onChangeText={(v) => {
                  const last = billing.name.split(' ').slice(1).join(' ');
                  setBilling((b) => ({ ...b, name: `${v} ${last}`.trim() }));
                  setError('');
                }}
                style={styles.input}
                placeholderTextColor="#A1A1AA"
              />
            </Field>

            <Field label="Email Address *">
              <TextInput
                value={email}
                onChangeText={(v) => {
                  setEmail(v);
                  setError('');
                }}
                keyboardType="email-address"
                autoCapitalize="none"
                style={styles.input}
              />
            </Field>

            <Field label="Mobile Number *">
              <View style={styles.phoneRow}>
                <T w="medium" size={14} color={colors.muted} style={{ marginRight: 8 }}>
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
                  placeholder="Enter 10-digit number"
                  placeholderTextColor="#A1A1AA"
                  style={[styles.input, { flex: 1, borderWidth: 0, paddingLeft: 0 }]}
                />
              </View>
            </Field>

            <Field label="City *">
              <TextInput
                value={billing.city}
                onChangeText={(v) => {
                  setBilling((b) => ({ ...b, city: v }));
                  setError('');
                }}
                style={styles.input}
              />
            </Field>

            <Field label="State *">
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {STATES.map((state) => (
                  <Pressable
                    key={state}
                    onPress={() => {
                      setBilling((b) => ({ ...b, state }));
                      setError('');
                    }}
                    style={[styles.stateChip, billing.state === state ? styles.stateChipActive : null]}
                  >
                    <T w="medium" size={12} color={billing.state === state ? colors.white : colors.black}>
                      {state}
                    </T>
                  </Pressable>
                ))}
              </ScrollView>
            </Field>
          </View>
        )}

        <Pressable
          onPress={() => {
            setAccepted(!accepted);
            setError('');
          }}
          style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}
        >
          <View style={[styles.checkbox, accepted ? styles.checkboxActive : null]}>
            {accepted ? <Check size={12} color={colors.white} /> : null}
          </View>
          <T w="medium" size={13} color="#3F3F46" style={{ flex: 1, lineHeight: 18 }}>
            I have read and accepted the terms and conditions
          </T>
        </Pressable>

        {error ? (
          <View style={styles.errorBox}>
            <TriangleAlert size={14} color={colors.redText} />
            <T w="regular" size={12} color={colors.redText} style={{ flex: 1, marginLeft: 8 }}>
              {error}
            </T>
          </View>
        ) : null}

        <View>
          <View style={styles.sectionHeadingRow}>
            <T w="bold" size={11} color="#3B3B3B" upper style={{ letterSpacing: 1.2 }}>
              Payment details
            </T>
            <View style={styles.sectionLine} />
          </View>
          <View style={styles.paymentCard}>
            <View style={styles.paymentRow}>
              <T w="medium" size={14} color={colors.muted}>
                Order amount
              </T>
              <T w="semibold" size={14}>
                ₹{formatPrice(orderAmount)}
              </T>
            </View>
            <View style={styles.paymentRow}>
              <T w="medium" size={14} color={colors.muted}>
                Booking fee
              </T>
              <T w="semibold" size={14}>
                ₹{formatPrice(bookingFee)}
              </T>
            </View>
            {totalDiscount > 0 ? (
              <View style={styles.paymentRow}>
                <T w="medium" size={14} color={colors.greenText}>
                  Total Discount
                </T>
                <T w="bold" size={14} color={colors.greenText}>
                  -₹{formatPrice(totalDiscount)}
                </T>
              </View>
            ) : null}
            <View style={styles.summaryDivider} />
            <View style={styles.paymentRow}>
              <T w="bold" size={16}>
                Grand Total
              </T>
              <T w="bold" size={16}>
                ₹{formatPrice(grandTotal)}
              </T>
            </View>
          </View>
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        <View>
          <T w="bold" size={20} style={{ lineHeight: 22 }}>
            ₹{formatPrice(grandTotal)}
          </T>
          <T w="semibold" size={11} color={colors.muted} upper style={{ letterSpacing: 1, marginTop: 2 }}>
            Total
          </T>
        </View>
        <Pressable
          onPress={() => {
            if (step === 'review') {
              if (!accepted) {
                setError('Please accept the terms and conditions to continue.');
                return;
              }
              setError('');
              setStep('billing');
            } else {
              void pay();
            }
          }}
          disabled={loading}
          style={({ pressed }) => [
            styles.payBtn,
            pressed ? { transform: [{ scale: 0.97 }] } : null,
            loading ? { opacity: 0.5 } : null,
          ]}
        >
          <T w="bold" size={15} color={colors.white}>
            {step === 'review' ? 'Continue' : loading ? 'Processing…' : 'Pay now'}
          </T>
        </Pressable>
      </View>

      <Sheet visible={offerOpen} onClose={() => setOfferOpen(false)} title="Available Offers">
        <View style={{ gap: 12 }}>
          {offers.map((offer) => {
            const isSelected = appliedOffer?.id === offer.id;
            return (
              <Pressable
                key={offer.id}
                onPress={() => {
                  setAppliedOffer(isSelected ? null : offer);
                  setOfferOpen(false);
                  showToast(isSelected ? 'Offer removed' : 'Offer applied');
                }}
                style={[styles.offerCard, isSelected ? { borderColor: colors.black, backgroundColor: '#F4F4F5' } : null]}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <T w="bold" size={15}>
                    {offer.title}
                  </T>
                  <View style={styles.discountPill}>
                    <T w="bold" size={11} color="#065F46">
                      {offer.discount_type === 'percent'
                        ? `${offer.discount_value}% OFF`
                        : `₹${offer.discount_value} OFF`}
                    </T>
                  </View>
                </View>
                <T w="regular" size={12} color={colors.muted} style={{ marginTop: 4 }}>
                  {offer.description}
                </T>
              </Pressable>
            );
          })}
        </View>
      </Sheet>

      <Sheet visible={couponOpen} onClose={() => setCouponOpen(false)} title="Apply Coupon">
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput
            value={couponInput}
            onChangeText={(v) => {
              setCouponInput(v.toUpperCase());
              setCouponError('');
            }}
            placeholder="Enter Coupon Code"
            placeholderTextColor="#A1A1AA"
            autoCapitalize="characters"
            style={styles.couponInput}
          />
          <Pressable onPress={applyCoupon} style={styles.applyBtn}>
            <T w="bold" size={14} color={colors.white}>
              Apply
            </T>
          </Pressable>
        </View>
        {couponError ? (
          <T w="medium" size={12} color={colors.redText} style={{ marginTop: 8 }}>
            {couponError}
          </T>
        ) : null}
        {appliedCoupon ? (
          <View style={styles.appliedCoupon}>
            <T w="bold" size={12} color="#065F46">
              {appliedCoupon.code} · ₹{formatPrice(appliedCoupon.amount)} off
            </T>
            <Pressable
              onPress={() => {
                setAppliedCoupon(null);
                setCouponInput('');
              }}
            >
              <X size={14} color={colors.redText} />
            </Pressable>
          </View>
        ) : null}
        <T w="medium" size={11} color={colors.muted} style={{ marginTop: 12 }}>
          Try PLAY200
        </T>
      </Sheet>
    </KeyboardAvoidingView>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 4 }}>
      <T w="semibold" size={13} color={colors.muted}>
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
  timer: {
    height: 29,
    borderRadius: 8,
    backgroundColor: '#E4E4E7',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  venueRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  venueImage: {
    width: 100,
    height: 60,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: colors.borderFaint,
  },
  bookingCard: {
    borderWidth: 1,
    borderColor: colors.borderFaint,
    borderRadius: 12,
    overflow: 'hidden',
  },
  bookingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FAFAFA',
    borderBottomWidth: 1,
    borderBottomColor: colors.borderFaint,
  },
  verticalDivider: { width: 1, height: 16, backgroundColor: '#D4D4D8' },
  bookingBody: {
    padding: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  sectionHeadingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  sectionLine: { flex: 1, height: 0.7, backgroundColor: colors.borderFaint },
  offersCard: {
    borderWidth: 1,
    borderColor: colors.borderFaint,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: colors.white,
  },
  offerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.borderFaint,
    marginHorizontal: 16,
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
  checkboxActive: { backgroundColor: colors.greenText, borderColor: colors.greenText },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    backgroundColor: '#FEF2F2',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FEE2E2',
  },
  paymentCard: {
    borderWidth: 1,
    borderColor: colors.borderFaint,
    borderRadius: 12,
    padding: 16,
    backgroundColor: '#FAFAFA',
    gap: 8,
  },
  paymentRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.borderFaint, marginVertical: 4 },
  input: {
    height: 44,
    borderWidth: 1,
    borderColor: colors.border,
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
    borderColor: colors.border,
    borderRadius: 8,
    paddingLeft: 12,
    height: 44,
    backgroundColor: colors.white,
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
  stateChipActive: { backgroundColor: colors.black, borderColor: colors.black },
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
    paddingHorizontal: 24,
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
  offerCard: {
    borderWidth: 1,
    borderColor: '#E4E4E7',
    borderRadius: 12,
    padding: 16,
    backgroundColor: colors.white,
  },
  discountPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: '#D1FAE5',
  },
  couponInput: {
    flex: 1,
    height: 44,
    borderWidth: 1,
    borderColor: '#D4D4D8',
    borderRadius: 8,
    paddingHorizontal: 12,
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.black,
  },
  applyBtn: {
    paddingHorizontal: 22,
    backgroundColor: colors.black,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  appliedCoupon: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    backgroundColor: '#ECFDF5',
  },
});
