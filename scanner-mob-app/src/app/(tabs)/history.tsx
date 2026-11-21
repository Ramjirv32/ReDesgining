import { CloudOff, RefreshCw, Search, Trash2, X } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Badge, EmptyState } from '../../components/ui/Kit';
import { T } from '../../components/ui/Text';
import type { ScanHistoryEntry, ScanOutcome } from '../../lib/api/models';
import { formatClock } from '../../lib/format';
import { outcomeMeta } from '../../lib/scan';
import { useScanner } from '../../store/ScannerContext';
import { colors, fonts, radius, shadow } from '../../theme';

type Filter = 'all' | 'checked_in' | 'failed';

export default function HistoryScreen() {
  const insets = useSafeAreaInsets();
  const { history, pending, clearHistory, syncPending, online } = useScanner();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [refreshing, setRefreshing] = useState(false);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return history.filter((entry) => {
      if (filter === 'checked_in' && entry.outcome !== 'valid') return false;
      if (filter === 'failed' && entry.outcome !== 'failed' && entry.outcome !== 'cancelled' && entry.outcome !== 'event_ended') {
        return false;
      }
      if (!needle) return true;
      return (
        entry.userName.toLowerCase().includes(needle) ||
        entry.bookingId.toLowerCase().includes(needle) ||
        entry.phone.toLowerCase().includes(needle)
      );
    });
  }, [history, filter, query]);

  const onRefresh = async () => {
    setRefreshing(true);
    await syncPending();
    setRefreshing(false);
  };

  const confirmClear = () => {
    Alert.alert('Clear scan history', 'This removes the local session history on this device.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear', style: 'destructive', onPress: () => void clearHistory() },
    ]);
  };

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <View style={{ flex: 1 }}>
          <T w="bold" size={22} style={{ letterSpacing: -0.4 }}>
            Scan history
          </T>
          <T w="medium" size={11} color={colors.muted} style={{ marginTop: 2 }}>
            {history.length} scans this session
            {pending.length > 0 ? ` · ${pending.length} pending sync` : ''}
          </T>
        </View>
        {history.length > 0 ? (
          <Pressable onPress={confirmClear} style={styles.iconBtn} hitSlop={8}>
            <Trash2 size={16} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>

      {pending.length > 0 ? (
        <View style={styles.pendingBanner}>
          <CloudOff size={14} color={colors.purple} />
          <View style={{ flex: 1, marginLeft: 8 }}>
            <T w="semibold" size={12} color={colors.purple}>
              {pending.length} check-in{pending.length === 1 ? '' : 's'} waiting to sync
            </T>
            <T w="medium" size={10} color={colors.muted} style={{ marginTop: 1 }}>
              {online ? 'Connection restored — tap sync to upload.' : 'Queued locally until the connection returns.'}
            </T>
          </View>
          <Pressable onPress={() => void syncPending()} style={styles.syncBtn}>
            <RefreshCw size={13} color={colors.white} />
            <T w="bold" size={10} color={colors.white} style={{ marginLeft: 4 }}>
              SYNC
            </T>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.searchWrap}>
        <Search size={15} color={colors.mutedSoft} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search attendee or booking ID"
          placeholderTextColor={colors.grayPlaceholder}
          style={styles.searchInput}
          autoCapitalize="none"
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} hitSlop={8}>
            <X size={15} color={colors.mutedSoft} />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.filterRow}>
        {(
          [
            { value: 'all', label: 'All' },
            { value: 'checked_in', label: 'Checked in' },
            { value: 'failed', label: 'Failed / Blocked' },
          ] as { value: Filter; label: string }[]
        ).map((option) => {
          const active = filter === option.value;
          return (
            <Pressable
              key={option.value}
              onPress={() => setFilter(option.value)}
              style={[styles.filterChip, active ? styles.filterChipActive : null]}
            >
              <T w="semibold" size={12} color={active ? colors.white : colors.muted}>
                {option.label}
              </T>
            </Pressable>
          );
        })}
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24, flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.purple} />
        }
        ListEmptyComponent={
          <EmptyState
            icon={<Search size={24} color={colors.muted} />}
            title={history.length === 0 ? 'No scans yet' : 'Nothing matches'}
            body={
              history.length === 0
                ? 'Every ticket you scan at the gate will appear here with its verification result.'
                : 'Try a different search term or filter.'
            }
          />
        }
        renderItem={({ item }) => <HistoryRow entry={item} />}
      />
    </View>
  );
}

function HistoryRow({ entry }: { entry: ScanHistoryEntry }) {
  const meta = outcomeMeta(entry.outcome as ScanOutcome, null);
  const isFailed = entry.outcome === 'failed';
  const tone = isFailed ? 'red' : meta.tone;

  return (
    <View style={styles.row}>
      <View style={[styles.rowAccent, { backgroundColor: isFailed ? colors.red : meta.color }]} />
      <View style={{ flex: 1, marginLeft: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <T w="bold" size={15} numberOfLines={1} style={{ flex: 1 }}>
            {entry.userName}
          </T>
          <Badge label={isFailed ? 'FAILED' : meta.label} tone={tone} />
        </View>
        <T w="medium" size={11} color={colors.muted} style={{ marginTop: 2 }} numberOfLines={1}>
          {entry.category}
          {entry.quantity > 0 ? ` · x${entry.quantity}` : ''} · {entry.gate}
        </T>
        <View style={styles.rowFooter}>
          <T w="medium" size={10} color={colors.mutedSoft} numberOfLines={1} style={{ flex: 1 }}>
            {entry.bookingId}
          </T>
          <T w="semibold" size={10} color={colors.mutedSoft}>
            {formatClock(entry.scannedAt)}
          </T>
        </View>
        {entry.message ? (
          <T w="medium" size={10} color={isFailed ? colors.redText : colors.mutedSoft} style={{ marginTop: 3 }}>
            {entry.message}
          </T>
        ) : null}
        {!entry.synced ? (
          <T w="semibold" size={10} color={colors.purple} style={{ marginTop: 3 }}>
            Pending sync
          </T>
        ) : null}
      </View>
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
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.bgGray,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pendingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.purpleTintSoft,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.purpleBorder,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  syncBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.purple,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 46,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    backgroundColor: colors.bgGray,
    paddingHorizontal: 12,
    marginHorizontal: 20,
    marginTop: 6,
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
    paddingHorizontal: 20,
    marginTop: 12,
    marginBottom: 10,
  },
  filterChip: {
    paddingHorizontal: 12,
    height: 32,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  filterChipActive: { backgroundColor: colors.purple, borderColor: colors.purple },
  row: {
    flexDirection: 'row',
    backgroundColor: colors.white,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderHair,
    padding: 12,
    marginBottom: 8,
    overflow: 'hidden',
    ...shadow.soft,
  },
  rowAccent: {
    width: 4,
    borderRadius: 2,
    marginLeft: -4,
    marginRight: 4,
    marginVertical: -12,
  },
  rowFooter: { flexDirection: 'row', alignItems: 'center', marginTop: 6 },
});

