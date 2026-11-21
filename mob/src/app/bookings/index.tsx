import { useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronLeft, PlayCircle, RefreshCw, Ticket } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EmptyState } from '../../components/ui/Bits';
import { useRequireAuth } from '../../components/auth/AuthGuard';
import { T } from '../../components/ui/Text';
import { formatDateWithDay } from '../../lib/format';
import { useApp } from '../../store/AppContext';
import { colors } from '../../theme';

const TITLES: Record<string, string> = {
  play: 'Play booking',
  events: 'Event tickets',
};

export default function BookingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { type } = useLocalSearchParams<{ type?: string }>();
  const activeTab = type && ['events', 'play'].includes(String(type)) ? String(type) : 'events';
  const redirectTarget = `/bookings?type=${encodeURIComponent(activeTab)}`;
  const { isAuthorized } = useRequireAuth(redirectTarget);
  const { bookings, bookingsLoading, bookingsError, refreshBookings } = useApp();
  const [refreshing, setRefreshing] = useState(false);

  const filtered = useMemo(
    () =>
      bookings
        .filter((b) => b.category === activeTab)
        .sort((a, b) => new Date(b.bookedAt ?? 0).getTime() - new Date(a.bookedAt ?? 0).getTime()),
    [bookings, activeTab],
  );

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshBookings();
    } finally {
      setRefreshing(false);
    }
  };

  if (!isAuthorized) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.black} />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/profile'))}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <ChevronLeft size={22} color={colors.black} />
        </Pressable>
        <T w="medium" size={18} style={{ marginLeft: 8 }}>
          {TITLES[activeTab]}
        </T>
      </View>

      <View style={styles.tabsRow}>
        {(['events', 'play'] as const).map((tab) => (
          <Pressable key={tab} onPress={() => router.setParams({ type: tab })} style={styles.tab}>
            <T w="semibold" size={14} color={activeTab === tab ? colors.black : '#A1A1AA'}>
              {tab.charAt(0).toUpperCase() + tab.slice(1)}
            </T>
            {activeTab === tab ? <View style={styles.tabIndicator} /> : null}
          </Pressable>
        ))}
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 20, paddingBottom: 40, gap: 24 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor={colors.black} />
        }
      >
        {bookingsLoading && filtered.length === 0 ? (
          <View style={{ paddingVertical: 70, alignItems: 'center' }}>
            <ActivityIndicator color={colors.black} />
            <T w="medium" size={13} color={colors.muted} style={{ marginTop: 12 }}>
              Loading your bookings…
            </T>
          </View>
        ) : bookingsError && filtered.length === 0 ? (
          <View style={{ paddingVertical: 60, alignItems: 'center' }}>
            <T w="medium" size={14} color={colors.muted} center>
              {bookingsError}
            </T>
            <Pressable onPress={() => void onRefresh()} style={styles.retryBtn}>
              <T w="semibold" size={13} color={colors.white}>
                Try again
              </T>
            </Pressable>
          </View>
        ) : filtered.length > 0 ? (
          filtered.map((booking) => {
            const isCancelled = booking.status === 'cancelled' || booking.status === 'refunded';
            const statusLabel =
              booking.status === 'refunded' ? 'Refunded' :
              booking.status === 'cancelled' ? 'Cancelled' :
              booking.status === 'pending_refund' ? 'Refund pending' :
              booking.status === 'refund_failed' ? 'Refund issue' :
              booking.status === 'pending' ? 'Pending' :
              booking.status === 'failed' ? 'Payment failed' : 'Booked';
            const statusColor = isCancelled || booking.status === 'failed' || booking.status === 'refund_failed'
              ? colors.red
              : booking.status === 'booked' ? colors.greenDark : '#D97706';
            const statusBg = isCancelled || booking.status === 'failed' || booking.status === 'refund_failed'
              ? colors.redSoft
              : booking.status === 'booked' ? colors.greenSoft : '#FFE4CC';

            const summary =
              booking.category === 'play'
                ? `${booking.duration ? booking.duration * 30 : 60} mins`
                : booking.tickets?.[0]
                  ? `${booking.tickets[0].name} - ${booking.tickets[0].quantity}`
                  : '1 Ticket';

            return (
              <Pressable
                key={booking.id}
                onPress={() => router.push(`/bookings/${booking.id}`)}
                style={({ pressed }) => [styles.card, pressed ? { opacity: 0.94 } : null]}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <T w="medium" size={18} numberOfLines={1} style={{ lineHeight: 20 }}>
                      {booking.title}
                    </T>
                    <T w="medium" size={12} color={colors.muted} style={{ marginTop: 6 }}>
                      {formatDateWithDay(booking.date)} | {booking.time}
                    </T>
                    <T w="medium" size={12} color={colors.muted} style={{ marginTop: 6 }}>
                      {summary}
                    </T>
                  </View>

                  <View style={styles.thumb}>
                    {booking.image ? (
                      <Image source={{ uri: booking.image }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                    ) : (
                      <Ticket size={24} color="#A1A1AA" />
                    )}
                  </View>
                </View>

                <View style={{ marginTop: 'auto', gap: 8 }}>
                  <View>
                    <T w="medium" size={12} color={colors.muted}>
                      Location
                    </T>
                    <T
                      w="medium"
                      size={(booking.venue ?? 'Venue').length > 25 ? 13 : 18}
                      numberOfLines={2}
                      style={{
                        marginTop: 2,
                        lineHeight: (booking.venue ?? 'Venue').length > 25 ? 16 : 20,
                      }}
                    >
                      {booking.venue ?? 'Venue'}
                    </T>
                  </View>

                  <View style={styles.divider} />

                  <View style={styles.actionsRow}>
                    <View style={[styles.statusPill, { backgroundColor: statusBg }]}>
                      <T w="semibold" size={12} color={statusColor}>
                        {statusLabel}
                      </T>
                    </View>

                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <T w="medium" size={15}>
                        View details
                      </T>
                      <ChevronLeft
                        size={14}
                        color={colors.black}
                        style={{ transform: [{ rotate: '180deg' }] }}
                      />
                    </View>
                  </View>

                  <View style={styles.divider} />
                </View>
              </Pressable>
            );
          })
        ) : (
          <EmptyState
            title="No bookings found"
            body="Start exploring and book your next experience!"
            actionLabel="Go to Home"
            onAction={() => router.replace('/')}
            icon={
              activeTab === 'play' ? (
                <PlayCircle size={26} color="#A1A1AA" />
              ) : (
                <Ticket size={26} color="#A1A1AA" />
              )
            }
          />
        )}

        {filtered.length > 0 ? (
          <View style={{ alignItems: 'center', gap: 6 }}>
            <RefreshCw size={14} color="#A1A1AA" />
            <T w="medium" size={11} color="#A1A1AA">
              Pull down to refresh your bookings
            </T>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.white },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingBottom: 12,
  },
  tabsRow: {
    flexDirection: 'row',
    gap: 26,
    paddingHorizontal: 24,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F0F0F0',
  },
  tab: { paddingBottom: 10, alignItems: 'center' },
  tabIndicator: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.black,
  },
  card: {
    backgroundColor: colors.bgGray,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.03)',
    paddingTop: 16,
    paddingBottom: 12,
    paddingHorizontal: 20,
    minHeight: 261,
  },
  thumb: {
    width: 93,
    height: 124,
    borderRadius: 15,
    backgroundColor: 'rgba(189,177,243,0.3)',
    borderWidth: 1,
    borderColor: '#E4E4E7',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  actionsRow: {
    height: 25,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusPill: {
    height: 25,
    paddingHorizontal: 12,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryBtn: {
    marginTop: 16,
    backgroundColor: colors.black,
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 999,
  },
});
