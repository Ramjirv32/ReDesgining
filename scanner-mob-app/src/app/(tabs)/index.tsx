import { useRouter } from 'expo-router';
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Keyboard,
  MapPin,
  QrCode,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  WifiOff,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Badge, Card, EmptyState, PillButton, StatTile } from '../../components/ui/Kit';
import { Sheet } from '../../components/ui/Sheet';
import { T } from '../../components/ui/Text';
import { fetchAnalytics } from '../../lib/api/endpoints';
import type { ScannerAnalyticsResponse } from '../../lib/api/models';
import { formatEventDate, formatTime12Hr, initials } from '../../lib/format';
import { tapFeedback } from '../../lib/feedback';
import { useScanner } from '../../store/ScannerContext';
import { colors, radius, shadow } from '../../theme';

export default function DashboardScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    session,
    events,
    activeEventId,
    activeEvent,
    stats,
    gate,
    gates,
    isAdmin,
    online,
    loadingEvents,
    refreshEvents,
    selectEvent,
    setGate,
  } = useScanner();

  const [eventSheet, setEventSheet] = useState(false);
  const [gateSheet, setGateSheet] = useState(false);
  const [analytics, setAnalytics] = useState<ScannerAnalyticsResponse | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const activeEntry = useMemo(
    () => events.find((entry) => entry.event_id === activeEventId) ?? null,
    [events, activeEventId],
  );

  const eventName = activeEvent?.event?.name ?? activeEntry?.event?.name ?? 'No live event';
  const eventVenue =
    activeEvent?.event?.venue_name ?? activeEntry?.event?.venue_name ?? activeEntry?.event?.venueName ?? '';
  const eventDate = activeEvent?.event?.date ?? activeEntry?.event?.date;
  const eventTime = activeEvent?.event?.time ?? activeEntry?.event?.time;

  const eventGates = useMemo(() => {
    const set = new Set<string>();
    events.forEach((entry) => {
      if (entry.gate) set.add(entry.gate);
    });
    if (gates.length > 0) gates.forEach((item) => set.add(item.name));
    else set.add('Main Gate');
    return Array.from(set);
  }, [events, gates]);

  const loadAnalytics = useCallback(async (eventId: string | null) => {
    if (!eventId) {
      setAnalytics(null);
      return;
    }
    try {
      const data = await fetchAnalytics(eventId);
      setAnalytics(data);
    } catch {
      setAnalytics(null);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAnalytics(activeEventId);
  }, [activeEventId, loadAnalytics]);

  // A verifier assigned to more than one gate must confirm which gate they are
  // working before scanning, otherwise check-ins log against the wrong gate.
  const gatePrompted = React.useRef(false);
  useEffect(() => {
    if (gatePrompted.current) return;
    if (session?.role !== 'verifier' || events.length === 0) return;
    const distinct = new Set(events.map((entry) => entry.gate).filter(Boolean));
    if (distinct.size > 1) {
      gatePrompted.current = true;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setGateSheet(true);
    }
  }, [session, events]);

  const onRefresh = async () => {
    setRefreshing(true);
    await refreshEvents();
    if (activeEventId) await loadAnalytics(activeEventId);
    setRefreshing(false);
  };

  const checkedIn = stats.totalCheckedIn;
  const total = stats.totalBooked;
  const progress = total > 0 ? Math.min(1, checkedIn / total) : 0;

  const velocity = useMemo(() => {
    const rows = analytics?.hourlyVelocity ?? [];
    if (rows.length === 0) return '0.0';
    const latest = rows[rows.length - 1];
    return (latest.count / 60).toFixed(1);
  }, [analytics]);

  const tiers = analytics?.ticketTiers ?? [];
  const gateCount = new Set(events.map((entry) => entry.gate).filter(Boolean)).size;

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <T w="black" size={20} style={{ letterSpacing: -0.5 }}>
          TICPIN
        </T>
        <View style={{ flex: 1 }} />

        <Pressable
          onPress={() => {
            tapFeedback();
            setGateSheet(true);
          }}
          style={styles.gateBadge}
        >
          <ShieldCheck size={12} color={colors.purple} />
          <T w="bold" size={11} color={colors.purple} style={{ marginLeft: 4 }}>
            {gate}
          </T>
        </Pressable>

        <Pressable onPress={() => router.push('/profile')} style={styles.avatar}>
          <T w="bold" size={14} color={colors.white}>
            {initials(session?.name)}
          </T>
        </Pressable>
      </View>

      {!online ? (
        <View style={styles.offlineBanner}>
          <WifiOff size={13} color={colors.redText} />
          <T w="medium" size={11} color={colors.redText} style={{ marginLeft: 6 }}>
            Offline — scans are queued and will sync when the connection returns.
          </T>
        </View>
      ) : null}

      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: 32 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.purple} />
        }
      >
        <View style={styles.portalBlock}>
          <Pressable
            onPress={() => {
              tapFeedback();
              setEventSheet(true);
            }}
            style={styles.eventSwitch}
            hitSlop={6}
          >
            <T w="bold" size={18} numberOfLines={1} style={{ maxWidth: 240 }}>
              {eventName}
            </T>
            <ChevronDown size={16} color={colors.muted} style={{ marginLeft: 6 }} />
          </Pressable>
          <View style={styles.metaRow}>
            {eventVenue ? (
              <>
                <MapPin size={11} color={colors.mutedSoft} />
                <T w="medium" size={11} color={colors.mutedSoft} style={{ marginLeft: 4 }}>
                  {eventVenue}
                </T>
              </>
            ) : null}
          </View>
        </View>

        <T w="semibold" size={22} style={{ marginTop: 10, letterSpacing: -0.4 }}>
          Good {greeting()}, {session?.name?.split(' ')[0] || 'Scanner'}
        </T>
        <T w="medium" size={12} color={colors.purple} upper style={{ marginTop: 4, letterSpacing: 0.6 }}>
          Active Portal Session
        </T>
        <T w="regular" size={12} color={colors.muted} style={{ marginTop: 4 }}>
          {isAdmin ? 'Organizer console' : 'Gate verifier console'}
          {eventDate ? ` · ${formatEventDate(eventDate)}` : ''}
          {eventTime ? ` · ${formatTime12Hr(eventTime)} onwards` : ''}
        </T>

        <View style={styles.statGrid}>
          <View style={styles.statRow}>
            <StatTile label="Booked" value={total} labelColor={colors.gray400} />
            <View style={{ width: 12 }} />
            <StatTile label="Checked in" value={checkedIn} accent={colors.greenDark} labelColor={colors.greenDark} />
          </View>
          <View style={[styles.statRow, { marginTop: 12 }]}>
            <StatTile label="Checked out" value={stats.totalCheckedOut} accent={colors.orange} labelColor={colors.orange} />
            <View style={{ width: 12 }} />
            <StatTile label="Attendees" value={stats.totalAttendees} accent={colors.purple} labelColor={colors.purple} />
          </View>
        </View>

        <Card style={styles.progressCard}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <T w="bold" size={12} color={colors.muted} upper style={{ letterSpacing: 0.8 }}>
              Gate progress
            </T>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <TrendingUp size={13} color={colors.purple} />
              <T w="black" size={15} color={colors.purple} style={{ marginLeft: 5 }}>
                {velocity}
              </T>
              <T w="medium" size={10} color={colors.muted} style={{ marginLeft: 2 }}>
                /min
              </T>
            </View>
          </View>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${Math.max(progress * 100, 2)}%` }]} />
          </View>
          <T w="medium" size={11} color={colors.muted} style={{ marginTop: 8 }}>
            {checkedIn} of {total} tickets scanned
            {total > 0 ? ` · ${Math.round(progress * 100)}%` : ' · awaiting ticket sales'}
            {stats.cancelledTickets > 0 ? ` · ${stats.cancelledTickets} cancelled` : ''}
          </T>
        </Card>

        <View style={styles.quickActions}>
          <PillButton
            label="Open Camera Scanner"
            icon={<QrCode size={18} color={colors.white} />}
            onPress={() => router.push('/scanner')}
          />
          <PillButton
            label="Manual Code Entry"
            variant="secondary"
            icon={<Keyboard size={17} color={colors.ink} />}
            onPress={() => router.push('/scanner?manual=1')}
            style={{ marginTop: 10 }}
          />
        </View>

        <View style={styles.sectionHeader}>
          <T w="bold" size={15}>
            Ticket categories
          </T>
          <T w="medium" size={11} color={colors.mutedSoft}>
            {tiers.length > 0 ? `${tiers.length} tiers` : 'No tier data'}
          </T>
        </View>

        {tiers.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingRight: 8 }}
          >
            {tiers.map((tier) => (
              <View key={tier.name} style={styles.tierPill}>
                <T w="bold" size={12} numberOfLines={1}>
                  {tier.name}
                </T>
                <T w="black" size={16} color={colors.purple} style={{ marginTop: 2 }}>
                  {tier.checkedIn}
                  <T w="semibold" size={11} color={colors.mutedSoft}>
                    {' '}
                    / {tier.total}
                  </T>
                </T>
              </View>
            ))}
          </ScrollView>
        ) : (
          <Card style={{ paddingVertical: 18 }}>
            <T w="medium" size={12} color={colors.muted} center>
              Category breakdown appears once tickets are scanned.
            </T>
          </Card>
        )}

        <View style={styles.sectionHeader}>
          <T w="bold" size={15}>
            Live events
          </T>
          <Pressable onPress={onRefresh} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center' }}>
            <RefreshCw size={12} color={colors.purple} />
            <T w="semibold" size={11} color={colors.purple} style={{ marginLeft: 4 }}>
              Refresh
            </T>
          </Pressable>
        </View>

        {loadingEvents && events.length === 0 ? (
          <View style={{ paddingVertical: 32 }}>
            <ActivityIndicator color={colors.purple} />
          </View>
        ) : events.length === 0 ? (
          <EmptyState
            dashed
            icon={<CalendarDays size={26} color={colors.muted} />}
            title="No live event assigned"
            body="Your admin has not assigned a live event to this scanner yet. Pull to refresh once the event goes live."
          />
        ) : (
          events.map((entry) => {
            const isActive = entry.event_id === activeEventId;
            return (
              <Pressable
                key={entry.event_id}
                onPress={() => {
                  void selectEvent(entry.event_id);
                  setEventSheet(false);
                }}
                style={[styles.eventCard, isActive ? styles.eventCardActive : null]}
              >
                <View style={styles.eventImage} />
                <View style={styles.eventBody}>
                  {entry.is_live ? (
                    <View style={styles.liveBadge}>
                      <T w="bold" size={10} color={colors.greenDark} upper style={{ letterSpacing: 1 }}>
                        Live
                      </T>
                    </View>
                  ) : null}
                  <T w="bold" size={18} numberOfLines={1} style={{ marginTop: 4 }}>
                    {entry.event?.name ?? 'Ticpin Event'}
                  </T>
                  <T w="medium" size={12} color={colors.muted} numberOfLines={1}>
                    {formatEventDate(entry.event?.date)}
                    {entry.event?.time ? `  ${formatTime12Hr(entry.event.time)} onwards` : ''}
                  </T>
                  <View style={styles.eventDivider} />
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <T w="bold" size={12}>
                      {stats.totalAttendees}
                    </T>
                    <T w="medium" size={12} style={{ marginLeft: 3 }}>
                      attendees
                    </T>
                    <View style={{ flex: 1 }} />
                    {isActive ? (
                      <CheckCircle2 size={16} color={colors.purple} />
                    ) : (
                      <ArrowRight size={16} color={colors.mutedLight} />
                    )}
                  </View>
                </View>
              </Pressable>
            );
          })
        )}

        <View style={styles.footerStats}>
          <T w="medium" size={10} color={colors.mutedLight} center>
            {gateCount > 1 ? `${gateCount} gates configured · ` : ''}
            Stats refresh every 20s while the dashboard is open.
          </T>
        </View>
      </ScrollView>

      <Sheet visible={eventSheet} onClose={() => setEventSheet(false)} title="Switch event">
        {events.length === 0 ? (
          <T w="medium" size={13} color={colors.muted} style={{ paddingVertical: 16 }}>
            No live events assigned.
          </T>
        ) : (
          events.map((entry) => (
            <Pressable
              key={entry.event_id}
              onPress={() => {
                void selectEvent(entry.event_id);
                setEventSheet(false);
              }}
              style={styles.sheetRow}
            >
              <View style={{ flex: 1 }}>
                <T w="semibold" size={15}>
                  {entry.event?.name ?? 'Ticpin Event'}
                </T>
                <T w="medium" size={11} color={colors.muted} style={{ marginTop: 2 }}>
                  {formatEventDate(entry.event?.date)}
                  {entry.gate ? ` · ${entry.gate}` : ''}
                </T>
              </View>
              {entry.event_id === activeEventId ? (
                <Badge label="Selected" tone="purple" />
              ) : (
                <ArrowRight size={16} color={colors.mutedLight} />
              )}
            </Pressable>
          ))
        )}
      </Sheet>

      <Sheet visible={gateSheet} onClose={() => setGateSheet(false)} title="Select your gate">
        <T w="medium" size={12} color={colors.muted} style={{ marginBottom: 12 }}>
          Check-ins are logged against this gate. Ask your admin if you are unsure.
        </T>
        {eventGates.map((name) => (
          <Pressable
            key={name}
            onPress={() => {
              setGate(name);
              setGateSheet(false);
            }}
            style={styles.sheetRow}
          >
            <ShieldCheck size={16} color={name === gate ? colors.purple : colors.mutedSoft} />
            <T
              w="semibold"
              size={15}
              color={name === gate ? colors.purple : colors.text}
              style={{ flex: 1, marginLeft: 10 }}
            >
              {name}
            </T>
            {name === gate ? <Badge label="Active" tone="green" /> : null}
          </Pressable>
        ))}
      </Sheet>
    </View>
  );
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  return 'evening';
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.white },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 77,
    paddingHorizontal: 24,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.muted,
    backgroundColor: colors.white,
  },
  portalBlock: { marginTop: 4 },
  eventSwitch: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 3 },
  gateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.purpleTint,
    borderWidth: 1,
    borderColor: colors.purpleBorder,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: radius.pill,
    marginRight: 10,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.purple,
    alignItems: 'center',
    justifyContent: 'center',
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.redSoft,
    paddingHorizontal: 20,
    paddingVertical: 8,
  },
  body: { paddingHorizontal: 20, paddingTop: 12 },
  statGrid: { marginTop: 16 },
  statRow: { flexDirection: 'row' },
  progressCard: { marginTop: 12, paddingVertical: 14 },
  progressTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.bgTrack,
    marginTop: 12,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 4, backgroundColor: colors.purple },
  quickActions: { marginTop: 18 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 24,
    marginBottom: 12,
  },
  tierPill: {
    minWidth: 104,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderHair,
    borderRadius: radius.lg,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginRight: 10,
    ...shadow.soft,
  },
  eventCard: {
    flexDirection: 'row',
    alignItems: 'stretch',
    minHeight: 119,
    backgroundColor: colors.bgCard,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.gray100,
    overflow: 'hidden',
    marginBottom: 12,
  },
  eventCardActive: {
    backgroundColor: colors.lavenderTint,
    borderColor: colors.purple,
  },
  eventImage: {
    width: 89,
    backgroundColor: colors.purplePale,
  },
  eventBody: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 14,
    justifyContent: 'space-between',
    minWidth: 0,
  },
  liveBadge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.greenSoft,
    borderRadius: radius.xs,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  eventDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(104,104,104,0.3)',
    marginVertical: 2,
  },
  footerStats: { marginTop: 16 },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderHair,
  },
});
