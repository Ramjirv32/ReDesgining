import { useRouter } from 'expo-router';
import { ArrowLeft, Check, Sparkles, Ticket, Utensils } from 'lucide-react-native';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { QrCode } from '../components/ui/QrCode';
import { T } from '../components/ui/Text';
import { createPaymentOrder, fetchPass, fetchPassPlan, verifyPassPayment } from '../lib/api/endpoints';
import { formatDateWithDay, formatPrice } from '../lib/format';
import { openCheckout, PaymentCancelledError } from '../lib/razorpay';
import { markPaymentPending, savePendingPayment } from '../lib/storage';
import { useQuery } from '../lib/useQuery';
import { useApp } from '../store/AppContext';
import { colors, shadow } from '../theme';

export default function PassScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { ready, session, email, showToast } = useApp();
  const [buying, setBuying] = useState(false);
  const [message, setMessage] = useState('');

  const { data: plan } = useQuery((signal) => fetchPassPlan(signal), []);

  const userId = session?.id ?? '';
  const {
    data: passResult,
    loading: passLoading,
    error: passError,
    retry: retryPass,
  } = useQuery(
    async (signal) => ({ userId, pass: await fetchPass(userId, signal) }),
    [userId],
    { enabled: Boolean(ready && userId) },
  );
  // useQuery retains its last result while dependencies change. Never render a
  // previous account's pass or QR while the newly signed-in account loads.
  const pass = passResult?.userId === userId ? passResult.pass : null;

  const buy = async () => {
    if (!ready) {
      showToast('Checking your sign-in…', 'warning');
      return;
    }
    if (!session) {
      router.push({ pathname: '/login', params: { redirect: '/pass' } });
      return;
    }
    setMessage('');
    setBuying(true);
    try {
      const order = await createPaymentOrder({
        amount: plan?.price ?? 1,
        customerId: session.id,
        customerEmail: email ?? '',
        customerPhone: session.phone,
        type: 'pass',
        notes: { user_id: session.id, customer_phone: session.phone },
      });

      if (!order.keyId) {
        throw new Error(
          'Payments are not configured on the server yet (missing Razorpay key). Please try later.',
        );
      }

      await markPaymentPending(order.orderId, 'pass');

      const payment = await openCheckout({
        key: order.keyId,
        amount: Math.round((plan?.price ?? 1) * 100),
        orderId: order.orderId,
        description: `Ticpin Pass · ${plan?.durationMonths ?? 3} months`,
        prefill: { name: session.name, email: email ?? '', contact: session.phone },
        notes: { user_id: session.id },
      });

      // The backend verifies the signature and activates the pass.
      await verifyPassPayment({
        razorpayPaymentId: payment.razorpay_payment_id,
        razorpayOrderId: payment.razorpay_order_id ?? order.orderId,
        razorpaySignature: payment.razorpay_signature ?? '',
        userId: session.id,
        email: email ?? '',
        phone: session.phone,
      });

      await savePendingPayment(null);
      showToast('Ticpin Pass activated');
      retryPass();
    } catch (err) {
      await savePendingPayment(null);
      if (err instanceof PaymentCancelledError) {
        setMessage('Payment cancelled. You can try again any time.');
      } else {
        setMessage(err instanceof Error ? err.message : 'Could not complete the pass purchase.');
      }
    } finally {
      setBuying(false);
    }
  };

  const benefits = plan ?? {
    price: 1,
    durationMonths: 3,
    turfBookings: 2,
    diningVouchers: 2,
    diningValueEach: 250,
    eventsDiscountPercent: 10,
  };

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <ArrowLeft size={20} color={colors.black} />
        </Pressable>
        <T w="semibold" size={18} style={{ marginLeft: 10 }}>
          Ticpin Pass
        </T>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 40, gap: 14 }}
      >
        {userId && passLoading ? (
          <View style={{ paddingVertical: 60, alignItems: 'center' }}>
            <ActivityIndicator color={colors.black} />
            <T w="medium" size={13} color={colors.muted} style={{ marginTop: 12 }}>
              Checking your pass…
            </T>
          </View>
        ) : userId && passError ? (
          <View style={{ paddingVertical: 40, alignItems: 'center' }}>
            <T w="medium" size={14} color={colors.muted} center>
              {passError}
            </T>
            <Pressable onPress={retryPass} style={styles.retryBtn}>
              <T w="semibold" size={13} color={colors.white}>
                Try again
              </T>
            </Pressable>
          </View>
        ) : pass ? (
          <View style={styles.activeCard}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Sparkles size={18} color={colors.purpleSoft} />
              <T w="bold" size={18} color={colors.purpleSoft}>
                Pass active
              </T>
            </View>

            {pass.qrToken ? (
              <View style={styles.qrWrap}>
                <QrCode value={pass.qrToken} size={148} />
              </View>
            ) : null}

            <T w="medium" size={12} color={colors.muted} center>
              Show this code at partner venues
            </T>

            {pass.endDate ? (
              <T w="semibold" size={14} center style={{ marginTop: 6 }}>
                Valid till {formatDateWithDay(pass.endDate.slice(0, 10), true)}
              </T>
            ) : null}
          </View>
        ) : null}

        {pass ? (
          <View style={styles.benefitsCard}>
            <T w="semibold" size={16} style={{ marginBottom: 14 }}>
              Your benefits
            </T>
            <BenefitRow
              icon={<Ticket size={18} color={colors.black} />}
              label="Free turf bookings"
              value={`${pass.turfBookings.remaining} of ${pass.turfBookings.total} left`}
            />
            <BenefitRow
              icon={<Utensils size={18} color={colors.black} />}
              label="Dining vouchers"
              value={`${pass.diningVouchers.remaining} of ${pass.diningVouchers.total} left`}
            />
            <BenefitRow
              icon={<Sparkles size={18} color={colors.black} />}
              label="Event discount"
              value={pass.eventsDiscountActive ? `${benefits.eventsDiscountPercent}% off` : 'Not active'}
            />
          </View>
        ) : (
          <View style={styles.planCard}>
            <T w="bold" size={20} center>
              Free turf. Cheaper events.
            </T>
            <T w="medium" size={13} color={colors.muted} center style={{ marginTop: 8 }}>
              One pass, {benefits.durationMonths} months of benefits.
            </T>

            <View style={styles.priceRow}>
              <T w="bold" size={30}>
                ₹{formatPrice(benefits.price)}
              </T>
              <T w="medium" size={13} color={colors.muted} style={{ marginLeft: 6 }}>
                / {benefits.durationMonths} months
              </T>
            </View>

            <View style={{ gap: 10, marginTop: 18 }}>
              <Bullet text={`${benefits.turfBookings} free turf bookings`} />
              <Bullet
                text={`${benefits.diningVouchers} dining vouchers worth ₹${formatPrice(benefits.diningValueEach)} each`}
              />
              <Bullet text={`${benefits.eventsDiscountPercent}% off event tickets`} />
            </View>

            {message ? (
              <T w="medium" size={12} color={colors.purple} center style={{ marginTop: 16, lineHeight: 18 }}>
                {message}
              </T>
            ) : null}

            <Pressable
              onPress={() => void buy()}
              disabled={buying || !ready}
              style={({ pressed }) => [
                styles.buyBtn,
                buying ? { opacity: 0.5 } : null,
                pressed ? { transform: [{ scale: 0.98 }] } : null,
              ]}
            >
              <T w="semibold" size={15} color={colors.white}>
                {buying ? 'Starting…' : session ? 'Get Ticpin Pass' : 'Sign in to get the pass'}
              </T>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

function BenefitRow({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.benefitRow}>
      <View style={styles.benefitIcon}>{icon}</View>
      <T w="medium" size={14} style={{ flex: 1 }}>
        {label}
      </T>
      <T w="semibold" size={13} color={colors.muted}>
        {value}
      </T>
    </View>
  );
}

function Bullet({ text }: { text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={styles.bulletIcon}>
        <Check size={12} color={colors.white} />
      </View>
      <T w="medium" size={14} style={{ flex: 1 }}>
        {text}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.white },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderHair,
  },
  activeCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.purpleBorder,
    backgroundColor: colors.purpleTintSoft,
    padding: 16,
    alignItems: 'center',
    gap: 10,
  },
  qrWrap: {
    padding: 12,
    borderRadius: 14,
    backgroundColor: colors.white,
    marginTop: 6,
    ...shadow.soft,
  },
  benefitsCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    padding: 14,
  },
  benefitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  benefitIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.bgGray,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    padding: 18,
    backgroundColor: colors.white,
    ...shadow.soft,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    marginTop: 14,
  },
  bulletIcon: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.greenText,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buyBtn: {
    height: 50,
    borderRadius: 14,
    backgroundColor: colors.black,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
  retryBtn: {
    marginTop: 16,
    backgroundColor: colors.black,
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 999,
  },
});
