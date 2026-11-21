import { useLocalSearchParams, useRouter } from 'expo-router';
import { CheckCircle2, Clock, XCircle } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { T } from '../components/ui/Text';
import { useRequireAuth } from '../components/auth/AuthGuard';
import { fetchPaymentOrderStatus } from '../lib/api/endpoints';
import { loadPendingPayment, savePendingPayment } from '../lib/storage';
import { useApp } from '../store/AppContext';
import { colors } from '../theme';

/**
 * Deep-link target for `ticpin://payment-callback`.
 *
 * Razorpay (or a UPI app) returns here after the user pays outside the in-app
 * sheet. The backend reconciles the order, so the app only needs to ask for the
 * status and then continue into the bookings list.
 */
export default function PaymentCallbackScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ order_id?: string; razorpay_order_id?: string }>();
  const { refreshBookings } = useApp();

  const [state, setState] = useState<'checking' | 'paid' | 'pending' | 'error'>('checking');

  const orderId = String(params.order_id ?? params.razorpay_order_id ?? '');
  const redirectTarget = orderId
    ? `/payment-callback?order_id=${encodeURIComponent(orderId)}`
    : '/payment-callback';
  const { isAuthorized } = useRequireAuth(redirectTarget);

  useEffect(() => {
    if (!isAuthorized) return;
    let cancelled = false;

    const check = async (id: string) => {
      const status = await fetchPaymentOrderStatus(id);
      return status.paid;
    };

    (async () => {
      let id = orderId;
      if (!id) {
        const pending = await loadPendingPayment();
        id = pending?.orderId ?? '';
      }
      if (!id) {
        if (!cancelled) setState('error');
        return;
      }

      // The webhook/reconciliation can lag a couple of seconds behind the redirect.
      for (let attempt = 0; attempt < 6; attempt += 1) {
        try {
          if (await check(id)) {
            await savePendingPayment(null);
            await refreshBookings();
            if (!cancelled) setState('paid');
            return;
          }
        } catch {
          if (!cancelled) setState('error');
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 2500));
        if (cancelled) return;
      }
      if (!cancelled) setState('pending');
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthorized, orderId]);

  if (!isAuthorized) {
    return (
      <View style={[styles.root, { paddingTop: insets.top + 40, paddingBottom: insets.bottom + 24 }]}>
        <ActivityIndicator color={colors.black} />
      </View>
    );
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top + 40, paddingBottom: insets.bottom + 24 }]}>
      <View style={styles.card}>
        {state === 'checking' ? (
          <>
            <ActivityIndicator color={colors.black} />
            <T w="semibold" size={18} center style={{ marginTop: 16 }}>
              Confirming your payment…
            </T>
            <T w="medium" size={13} color={colors.muted} center style={{ marginTop: 8 }}>
              This usually takes a few seconds.
            </T>
          </>
        ) : state === 'paid' ? (
          <>
            <CheckCircle2 size={52} color={colors.greenBright} />
            <T w="bold" size={22} center style={{ marginTop: 14 }}>
              Payment confirmed
            </T>
            <T w="medium" size={13} color={colors.muted} center style={{ marginTop: 8 }}>
              Your booking is confirmed and the ticket is in your bookings.
            </T>
          </>
        ) : state === 'pending' ? (
          <>
            <Clock size={52} color={colors.amber} />
            <T w="bold" size={22} center style={{ marginTop: 14 }}>
              Payment is still processing
            </T>
            <T w="medium" size={13} color={colors.muted} center style={{ marginTop: 8 }}>
              We have not received the confirmation yet. Your booking will update automatically
              once the payment is confirmed.
            </T>
          </>
        ) : (
          <>
            <XCircle size={52} color={colors.redText} />
            <T w="bold" size={22} center style={{ marginTop: 14 }}>
              We could not find that payment
            </T>
            <T w="medium" size={13} color={colors.muted} center style={{ marginTop: 8 }}>
              Open your bookings to check the latest status.
            </T>
          </>
        )}
      </View>

      <Pressable onPress={() => router.replace('/bookings?type=events')} style={styles.primaryBtn}>
        <T w="semibold" size={15} color={colors.white}>
          View my bookings
        </T>
      </Pressable>
      <Pressable onPress={() => router.replace('/')} style={styles.secondaryBtn}>
        <T w="semibold" size={14} color={colors.muted}>
          Back to home
        </T>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.white,
    paddingHorizontal: 24,
    justifyContent: 'center',
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    padding: 28,
    alignItems: 'center',
    backgroundColor: colors.white,
  },
  primaryBtn: {
    height: 50,
    borderRadius: 14,
    backgroundColor: colors.black,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
  },
  secondaryBtn: {
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
});
