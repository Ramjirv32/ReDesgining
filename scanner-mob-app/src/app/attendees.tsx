import { useRouter } from 'expo-router';
import { ArrowLeft, Search, Users, X } from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Badge, EmptyState } from '../components/ui/Kit';
import { T } from '../components/ui/Text';
import { ApiError } from '../lib/api/client';
import { fetchAttendees } from '../lib/api/endpoints';
import type { AttendeesData } from '../lib/api/models';
import { useScanner } from '../store/ScannerContext';
import { colors, fonts, radius, shadow } from '../theme';

type Filter = 'all' | 'checked_in' | 'unverified';

interface UnifiedAttendee {
  bookingId: string;
  userName: string;
  userEmail: string;
  category: string;
  ticketCount: number;
  isCheckedIn: boolean;
  status: string;
  gate?: string;
  checkInTime?: string;
}

export default function AttendeesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { activeEventId, activeEvent, showToast } = useScanner();

  const [data, setData] = useState<AttendeesData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const load = useCallback(
    async (silent = false) => {
      if (!activeEventId) {
        setLoading(false);
        return;
      }
      if (!silent) setLoading(true);
      try {
        const response = await fetchAttendees({ eventId: activeEventId });
        if (response.success && response.data) {
          setData(response.data);
        }
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : 'Could not load attendees', 'error');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [activeEventId, showToast],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load(true);
  };

  const allAttendees = useMemo<UnifiedAttendee[]>(() => {
    if (!data) return [];
    const checked: UnifiedAttendee[] = (data.checkedIn || []).map((item) => ({
      bookingId: item.booking_id,
      userName: item.user_name || 'Guest',
      userEmail: item.user_email || '',
      category: item.booking_category || 'General',
      ticketCount: item.ticket_count || 1,
      isCheckedIn: true,
      status: item.status || 'Checked-in',
      gate: item.gate_entered,
      checkInTime: item.check_in_time_str,
    }));

    const unverified: UnifiedAttendee[] = (data.unverified || []).map((item) => ({
      bookingId: item.booking_id,
      userName: item.user_name || 'Guest',
      userEmail: item.user_email || '',
      category: item.booking_category || 'General',
      ticketCount: item.ticket_count || 1,
      isCheckedIn: false,
      status: item.status || 'Booked',
    }));

    return [...checked, ...unverified];
  }, [data]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return allAttendees.filter((item) => {
      if (filter === 'checked_in' && !item.isCheckedIn) return false;
      if (filter === 'unverified' && item.isCheckedIn) return false;
      if (!needle) return true;
      return (
        item.userName.toLowerCase().includes(needle) ||
        item.bookingId.toLowerCase().includes(needle) ||
        item.userEmail.toLowerCase().includes(needle) ||
        item.category.toLowerCase().includes(needle)
      );
    });
  }, [allAttendees, filter, query]);

  const eventName = activeEvent?.event?.name || 'Active Event';
  const checkedCount = data?.totalCheckedIn ?? allAttendees.filter((a) => a.isCheckedIn).length;
  const totalCount = allAttendees.length;

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
          style={styles.backBtn}
          hitSlop={8}
        >
          <ArrowLeft size={18} color={colors.ink} />
        </Pressable>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <T w="bold" size={17} numberOfLines={1}>
            Attendee List
          </T>
          <T w="medium" size={11} color={colors.muted} numberOfLines={1} style={{ marginTop: 1 }}>
            {eventName}
          </T>
        </View>
        <Badge
          label={`${checkedCount} / ${totalCount}`}
          tone="purple"
          style={{ paddingHorizontal: 10, paddingVertical: 4 }}
        />
      </View>

      <View style={styles.searchBarWrap}>
        <View style={styles.searchBox}>
          <Search size={15} color={colors.mutedSoft} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search by name, booking ID, or tier…"
            placeholderTextColor={colors.grayPlaceholder}
            style={styles.searchInput}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <X size={15} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <View style={styles.filterRow}>
        {(
          [
            { key: 'all', label: `All (${totalCount})` },
            { key: 'checked_in', label: `Checked In (${checkedCount})` },
            { key: 'unverified', label: `Pending (${totalCount - checkedCount})` },
          ] as const
        ).map((tab) => {
          const active = filter === tab.key;
          return (
            <Pressable
              key={tab.key}
              onPress={() => setFilter(tab.key)}
              style={[styles.filterTab, active ? styles.filterTabActive : null]}
            >
              <T
                w={active ? 'bold' : 'medium'}
                size={12}
                color={active ? colors.purple : colors.gray500}
              >
                {tab.label}
              </T>
            </Pressable>
          );
        })}
      </View>

      {loading && !refreshing ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.purple} />
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item, index) => `${item.bookingId}-${index}`}
          contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + 24 }]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.purple}
            />
          }
          ListEmptyComponent={
            <EmptyState
              icon={<Users size={28} color={colors.muted} />}
              title={query ? 'No matching attendees' : 'No attendees found'}
              body={
                query
                  ? 'Try a different search term or clear the filter.'
                  : 'Attendee entries will appear once tickets are booked.'
              }
            />
          }
          renderItem={({ item }) => (
            <View style={styles.attendeeCard}>
              <View style={styles.cardHeader}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T w="bold" size={15} numberOfLines={1}>
                    {item.userName}
                  </T>
                  <T w="medium" size={11} color={colors.gray400} numberOfLines={1} style={{ marginTop: 2 }}>
                    #{item.bookingId} {item.userEmail ? `· ${item.userEmail}` : ''}
                  </T>
                </View>
                <Badge
                  label={item.isCheckedIn ? 'Checked In' : 'Booked'}
                  tone={item.isCheckedIn ? 'green' : 'gray'}
                />
              </View>

              <View style={styles.cardMeta}>
                <View style={styles.metaCol}>
                  <T w="bold" size={10} color={colors.gray400} upper>
                    Ticket Tier
                  </T>
                  <T w="semibold" size={12} color={colors.ink} style={{ marginTop: 2 }}>
                    {item.category} × {item.ticketCount}
                  </T>
                </View>

                {item.isCheckedIn ? (
                  <View style={[styles.metaCol, { alignItems: 'flex-end' }]}>
                    <T w="bold" size={10} color={colors.greenDark} upper>
                      {item.gate ? `Gate: ${item.gate}` : 'Verified'}
                    </T>
                    {item.checkInTime ? (
                      <T w="medium" size={11} color={colors.muted} style={{ marginTop: 2 }}>
                        {item.checkInTime}
                      </T>
                    ) : null}
                  </View>
                ) : null}
              </View>
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bgGray },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.muted,
    backgroundColor: colors.white,
  },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.bgGray,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBarWrap: {
    paddingHorizontal: 20,
    paddingTop: 12,
    backgroundColor: colors.white,
  },
  searchBox: {
    height: 40,
    borderRadius: radius.lg,
    backgroundColor: colors.bgSoft,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    marginLeft: 8,
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.text,
    paddingVertical: 0,
  },
  filterRow: {
    flexDirection: 'row',
    backgroundColor: colors.white,
    paddingHorizontal: 20,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderFaint,
    gap: 8,
  },
  filterTab: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.bgTrack,
  },
  filterTabActive: {
    backgroundColor: colors.purpleTint,
  },
  listContent: {
    padding: 16,
    paddingTop: 12,
  },
  attendeeCard: {
    backgroundColor: colors.white,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.borderFaint,
    padding: 14,
    marginBottom: 10,
    ...shadow.soft,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderHair,
  },
  metaCol: {
    minWidth: 80,
  },
});
