import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, Check, Clock3, FileText, MessageCircle, Ticket, X } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Sheet } from '../../components/ui/Sheet';
import { useRequireAuth } from '../../components/auth/AuthGuard';
import { QrCode } from '../../components/ui/QrCode';
import { T } from '../../components/ui/Text';
import { fetchBookingDetails } from '../../lib/api/endpoints';
import { asOptionalString, type BookingModel } from '../../lib/api/models';
import { formatDateWithDay, formatPrice } from '../../lib/format';
import { useApp } from '../../store/AppContext';
import { colors } from '../../theme';

export default function BookingDetailScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const redirectTarget = `/bookings/${encodeURIComponent(String(id ?? ''))}`;
  const { isAuthorized } = useRequireAuth(redirectTarget);
  const { bookings, session, cancelBooking } = useApp();
  const [billOpen, setBillOpen] = useState(false);
  const [detail, setDetail] = useState<BookingModel | null>(null);
  const [detailOwnerKey, setDetailOwnerKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const bookingId = String(id ?? '');
  const currentOwnerKey = `${session?.id ?? ''}:${bookingId}`;
  const listBooking = bookings.find((b) => b.id === bookingId);
  const listBookingForCurrentUser =
    session && listBooking && (asOptionalString(listBooking.raw?.user_id) === session.id || !listBooking.raw?.user_id) ? listBooking : null;

  // The list payload omits the QR token, so fetch the authoritative details.
  useEffect(() => {
    let cancelled = false;
    if (!isAuthorized || !bookingId || !session) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- nothing to fetch, settle the loading state
      setDetail(null);
      setDetailOwnerKey(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setDetail(null);
    setDetailOwnerKey(null);
    fetchBookingDetails(bookingId)
      .then((result) => {
        if (!cancelled) {
          setDetail(result);
          setDetailOwnerKey(`${session.id}:${bookingId}`);
        }
      })
      .catch(() => {
        if (!cancelled) setDetail(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [bookingId, isAuthorized, session]);

  if (!isAuthorized) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.black} />
      </View>
    );
  }

  const booking = (detailOwnerKey === currentOwnerKey ? detail : null) ?? listBookingForCurrentUser;

  if (!booking) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        {loading ? (
          <ActivityIndicator color={colors.black} />
        ) : (
          <>
            <T w="bold" size={20} center>
              Ticket not found
            </T>
            <Pressable onPress={() => router.replace('/bookings')} style={{ marginTop: 16 }}>
              <T w="semibold" size={14} color={colors.purple}>
                Go back to bookings
              </T>
            </Pressable>
          </>
        )}
      </View>
    );
  }

  const isCancelled = booking.status === 'cancelled' || booking.status === 'refunded';
  const isConfirmed = booking.status === 'booked';
  const isIssue = booking.status === 'failed' || booking.status === 'refund_failed';
  const bookingDate = new Date(booking.date ?? 0);
  const isExpired = bookingDate.getTime() < new Date().setHours(0, 0, 0, 0);

  const gradient = isCancelled ? '#FFD6D6' : isExpired ? '#FFE4CC' : colors.greenSoft;
  const heading =
    booking.status === 'refunded'
      ? 'Booking refunded'
      : isCancelled
        ? 'Booking cancelled'
        : booking.status === 'pending_refund'
          ? 'Refund pending'
          : booking.status === 'refund_failed'
            ? 'Refund needs support'
            : booking.status === 'pending'
              ? 'Booking pending'
              : booking.status === 'failed'
                ? 'Payment failed'
                : isExpired
                  ? 'Booking expired'
                  : 'Booking confirmed!';
  const iconBg = isCancelled || isIssue ? colors.red : isExpired ? '#D97706' : colors.greenBright;

  const quantity =
    booking.category === 'play'
      ? `${booking.duration ? booking.duration * 30 : 60} mins`
      : booking.tickets?.map((t) => `${t.name} - ${t.quantity}`).join(', ') || 'Ticket - 1';

  const qrValue = asOptionalString(booking.raw?.qr_payload);

  // Amounts come straight from the booking: orderAmount is the ticket subtotal,
  // bookingFee is the gross platform fee and total is the grand total.
  const orderAmount = booking.orderAmount || booking.total;
  const bookingFee = booking.bookingFee;
  const grandTotal = booking.total;

  const confirmCancel = () => {
    Alert.alert(
      'Cancel this booking?',
      'Cancellations are subject to the event terms. This cannot be undone.',
      [
        { text: 'Keep booking', style: 'cancel' },
        {
          text: 'Cancel booking',
          style: 'destructive',
          onPress: () => {
            void cancelBooking(booking.id, booking.category).then((cancelled) => {
              if (cancelled) {
                router.replace('/bookings');
                return;
              }
              void fetchBookingDetails(booking.id)
                .then((updated) => {
                  setDetail(updated);
                  setDetailOwnerKey(`${session?.id ?? ''}:${booking.id}`);
                })
                .catch(() => undefined);
            });
          },
        },
      ],
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: gradient }]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: insets.top + 8,
          paddingBottom: 48,
          paddingHorizontal: 20,
          alignItems: 'center',
        }}
      >
        <View style={styles.header}>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/bookings'))}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={styles.backBtn}
          >
            <ArrowLeft size={16} color={colors.black} />
          </Pressable>
          <T w="bold" size={15} upper style={{ letterSpacing: 1.5 }}>
            Ticket details
          </T>
          <View style={{ width: 31 }} />
        </View>

        <View style={{ alignItems: 'center', marginTop: 16, marginBottom: 24 }}>
          <View style={[styles.statusIcon, { backgroundColor: iconBg }]}>
            {isCancelled || isIssue ? (
              <X size={30} color={colors.white} strokeWidth={3} />
            ) : isConfirmed ? (
              <Check size={30} color={colors.white} strokeWidth={4} />
            ) : (
              <Clock3 size={28} color={colors.white} strokeWidth={3} />
            )}
          </View>
          <T w="semibold" size={22} style={{ marginTop: 10 }}>
            {heading}
          </T>
        </View>

        <View style={styles.infoRow}>
          <View style={styles.imageBox}>
            {booking.image ? (
              <Image source={{ uri: booking.image }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
            ) : (
              <Ticket size={24} color="rgba(255,255,255,0.4)" />
            )}
          </View>
          <View style={{ flex: 1 }}>
            <T w="medium" size={18} numberOfLines={1}>
              {booking.title}
            </T>
            <T w="medium" size={12} color={colors.muted} style={{ marginTop: 6 }}>
              {booking.venue}, {booking.city}
            </T>
          </View>
        </View>

        <View style={styles.dateBox}>
          <T w="medium" size={15} numberOfLines={1}>
            {formatDateWithDay(booking.date)} | {booking.time}
          </T>
          <View style={styles.divider} />
          <T w="medium" size={15} numberOfLines={1}>
            {quantity}
          </T>
        </View>

        {isConfirmed && !isExpired && qrValue ? (
          <View style={styles.qrCard}>
            <T w="medium" size={18} upper style={{ letterSpacing: 1.5 }}>
              Tickets
            </T>
            <View style={styles.qrWrap}>
              <QrCode value={qrValue} size={128} />
            </View>
            <T w="medium" size={11} color={colors.muted} center style={{ marginTop: 12 }}>
              Show this code at the venue entrance
            </T>
          </View>
        ) : null}

        <View style={{ width: '100%', gap: 10, marginTop: 22 }}>
          <T w="medium" size={18} upper center style={{ letterSpacing: 1.5 }}>
            Order details
          </T>

          <View style={styles.orderCard}>
            <Pressable onPress={() => setBillOpen(true)} style={{ flexDirection: 'row', gap: 12 }}>
              <View style={styles.rupeeBox}>
                <T w="semibold" size={14}>
                  ₹
                </T>
              </View>
              <View style={{ flex: 1 }}>
                <T w="medium" size={15}>
                  Total bill: {grandTotal === 0 ? 'FREE' : `₹${formatPrice(grandTotal)}`}
                </T>
                <T w="regular" size={12} color={colors.muted} style={{ marginTop: 2 }}>
                  Incl. taxes &amp; fees
                </T>
              </View>
            </Pressable>

            <View style={styles.divider} />

            <View>
              <T w="regular" size={15} numberOfLines={1}>
                Invoice sent to {session?.name ?? 'User'}
              </T>
              <T w="regular" size={12} color={colors.muted} style={{ marginTop: 2 }}>
                {session?.phone ?? 'N/A'}
                {session?.email ? ` · ${session.email}` : ''}
              </T>
            </View>
          </View>

          <View style={{ gap: 4, marginTop: 4 }}>
            <T w="medium" size={12} color={colors.muted} center upper>
              Booking ID: {booking.id}
            </T>
            <T w="medium" size={12} color={colors.muted} center upper>
              Booking Date:{' '}
              {new Date(booking.bookedAt ?? 0).toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              })}
            </T>
          </View>
        </View>

        <View style={{ width: '100%', gap: 10, marginTop: 26 }}>
          <T w="medium" size={18} upper center style={{ letterSpacing: 1.5 }}>
            Need help with booking
          </T>

          <View style={styles.helpCard}>
            <Pressable onPress={() => router.push('/chat-support')} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <MessageCircle size={20} color={colors.black} />
              <T w="medium" size={15}>
                Chat with support
              </T>
            </Pressable>
            <View style={styles.divider} />
            <Pressable onPress={() => router.push('/terms')} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <FileText size={20} color={colors.black} />
              <T w="medium" size={15}>
                Terms and conditions
              </T>
            </Pressable>
          </View>
        </View>

        {!isCancelled && !isExpired && booking.status !== 'failed' &&
        booking.status !== 'pending_refund' && booking.status !== 'refund_failed' ? (
          <Pressable onPress={confirmCancel} style={styles.cancelBtn}>
            <T w="semibold" size={14} color={colors.redText}>
              Cancel this booking
            </T>
          </Pressable>
        ) : null}
      </ScrollView>

      <Sheet visible={billOpen} onClose={() => setBillOpen(false)} title="Bill details" maxHeightRatio={0.6}>
        <View style={{ gap: 12 }}>
          <View style={styles.billRow}>
            <T w="semibold" size={13} color={colors.muted} upper>
              Ticket value
            </T>
            <T w="semibold" size={13} color={colors.muted} upper>
              ₹{formatPrice(orderAmount)}
            </T>
          </View>
          <View style={styles.billRow}>
            <T w="semibold" size={13} upper>
              Convenience fee
            </T>
            <T w="semibold" size={13} upper>
              ₹{formatPrice(bookingFee)}
            </T>
          </View>
          {bookingFee > 0 ? (
            <>
              <View style={styles.billRow}>
                <T w="medium" size={12} color="#A1A1AA" upper>
                  Base fee
                </T>
                <T w="medium" size={12} color="#A1A1AA" upper>
                  ₹{formatPrice(Math.round((bookingFee / 1.18) * 100) / 100)}
                </T>
              </View>
              <View style={styles.billRow}>
                <T w="medium" size={12} color="#A1A1AA" upper>
                  GST (18%)
                </T>
                <T w="medium" size={12} color="#A1A1AA" upper>
                  ₹{formatPrice(Math.round((bookingFee - bookingFee / 1.18) * 100) / 100)}
                </T>
              </View>
            </>
          ) : null}
          <View style={styles.divider} />
          <View style={styles.billRow}>
            <T w="bold" size={16}>
              Total paid
            </T>
            <T w="bold" size={16}>
              ₹{formatPrice(grandTotal)}
            </T>
          </View>
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    width: '100%',
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
  },
  backBtn: {
    width: 31,
    height: 31,
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusIcon: {
    width: 61,
    height: 61,
    borderRadius: 31,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  imageBox: {
    width: 89,
    height: 119,
    borderRadius: 15,
    backgroundColor: '#BDB1F3',
    borderWidth: 1,
    borderColor: '#E4E4E7',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateBox: {
    width: '100%',
    height: 88,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderFaint,
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
    justifyContent: 'space-between',
    marginTop: 20,
  },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  qrCard: {
    width: '100%',
    height: 230,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderFaint,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
    paddingVertical: 18,
  },
  qrWrap: {
    width: 146,
    height: 146,
    borderRadius: 10,
    backgroundColor: colors.borderFaint,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
    padding: 8,
  },
  orderCard: {
    width: '100%',
    height: 148,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderFaint,
    borderRadius: 10,
    paddingHorizontal: 20,
    paddingVertical: 16,
    justifyContent: 'space-between',
  },
  rupeeBox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    backgroundColor: colors.bgGray,
    alignItems: 'center',
    justifyContent: 'center',
  },
  helpCard: {
    width: '100%',
    height: 114,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderFaint,
    borderRadius: 10,
    paddingHorizontal: 20,
    paddingVertical: 16,
    justifyContent: 'space-between',
  },
  billRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cancelBtn: {
    width: '100%',
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.redSoft,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
});
