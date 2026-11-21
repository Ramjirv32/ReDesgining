import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Check, ChevronLeft } from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useRequireAuth } from '../../../components/auth/AuthGuard';
import { T } from '../../../components/ui/Text';
import {
  fetchActiveLocks,
  fetchPlayBookedSlots,
  fetchPlayDetail,
  isSlotConflict,
  lockSlot,
  resolvePlayByName,
  unlockAllSlots,
  unlockSlot,
  type SlotLock,
} from '../../../lib/api/endpoints';
import { imgSource } from '../../../lib/images';
import { buildDateStrip, formatPrice, slugify, toISODate } from '../../../lib/format';
import { resolveHourlyPriceForSlot, slotStartMinutes } from '../../../lib/pricing';
import { formatSlotTime, generateSlotLabels, slotIndexFor, slotLabelAt, venueHoursForDate } from '../../../lib/playSlots';
import { useQuery } from '../../../lib/useQuery';
import { useApp } from '../../../store/AppContext';
import { colors, shadow } from '../../../theme';

/** Backend caps a user at 2 concurrent play locks (`services/booking/lock.go:33-40`). */
const PLAY_LOCK_CAP = 2;
/** Backend rejects `duration > 16` half-hour units (`services/booking/play.go:501-504`). */
const MAX_DURATION_UNITS = 16;
const DURATION_STEP = 2;

/**
 * A lock this screen is currently holding on the server. `slot` is always the
 * 30-minute backend label (`"HH:MM AM - HH:MM AM"`) because that is what the
 * lock table and the booking conversion are keyed on.
 */
interface HeldLock {
  id: string;
  lockKey: string;
  venueId: string;
  date: string;
  slot: string;
  courtName: string;
  expiresAt?: string;
}

interface BlockSlot {
  /** Duration-length label shown to the user, e.g. "06:00 AM - 08:00 AM". */
  label: string;
  startMin: number;
  endMin: number;
  /** 30-minute labels covered by this block (backend occupancy keys). */
  segments: string[];
}

export default function PlayBookingScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ name: string }>();
  const redirectTarget = `/play/${encodeURIComponent(String(params.name))}/book`;
  const { isAuthorized } = useRequireAuth(redirectTarget);
  const { session, showToast, savedPlayDraft, setPlayDraft } = useApp();

  const { data, loading, error, retry } = useQuery(
    async (signal) => {
      const resolved = await resolvePlayByName(String(params.name), signal);
      if (!resolved) throw new Error('Venue not found');
      return fetchPlayDetail(resolved.id, signal);
    },
    [params.name, session?.id],
    { enabled: Boolean(isAuthorized && session) },
  );

  const dates = useMemo(() => buildDateStrip(7), []);
  const [selectedDate, setSelectedDate] = useState(dates[0].key);
  const [duration, setDuration] = useState(2);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [selectedCourts, setSelectedCourts] = useState<string[]>([]);
  const [bookedSlots, setBookedSlots] = useState<string[]>([]);
  const [heldLocks, setHeldLocks] = useState<Record<string, HeldLock>>({});
  const [lockingCourts, setLockingCourts] = useState<string[]>([]);

  const venue = data?.play ?? null;
  const playId = venue?.id;

  // Mirrors the in-flight state so unmount / back can release without a re-render.
  const heldLocksRef = useRef<Record<string, HeldLock>>({});
  // False once this screen is gone: a lock request that resolves after unmount
  // must release itself, otherwise the unmount sweep runs before the lock exists
  // and the hold survives for its full TTL.
  const mountedRef = useRef(true);
  // Set right before pushing to review: those locks must survive this screen.
  const handedOffRef = useRef(false);
  // Guards stale availability responses.
  const availabilityToken = useRef(0);

  const applyLocks = useCallback((next: Record<string, HeldLock>) => {
    heldLocksRef.current = next;
    setHeldLocks(next);
  }, []);

  const releaseLock = useCallback(
    (lock: HeldLock) =>
      unlockSlot({
        type: 'play',
        referenceId: lock.venueId,
        date: lock.date,
        slot: lock.slot,
        courtName: lock.courtName,
      }),
    [],
  );

  /** Releases everything this screen holds. `everything` also clears the category. */
  const releaseAllLocks = useCallback(
    async (everything = false) => {
      const locks = Object.values(heldLocksRef.current);
      applyLocks({});
      await Promise.all(locks.map((lock) => releaseLock(lock)));
      if (everything) await unlockAllSlots('play');
    },
    [applyLocks, releaseLock],
  );

  // Restore saved draft when venue data is loaded. Courts are intentionally not
  // restored: a court selection is only valid while its server lock is held, and
  // that is re-adopted from the lock API below.
  const [restoredDraftFor, setRestoredDraftFor] = useState<string | null>(null);
  if (playId && restoredDraftFor !== playId) {
    setRestoredDraftFor(playId);
    const draft = savedPlayDraft[playId];
    if (draft) {
      if (draft.date) setSelectedDate(draft.date);
      if (draft.duration) setDuration(draft.duration);
      if (draft.slot !== undefined) setSelectedSlot(draft.slot);
    }
  }

  const updateDraft = (updates: { date?: string; duration?: number; slot?: string | null; courts?: string[] }) => {
    if (!playId) return;
    setPlayDraft(playId, updates);
  };

  /* --------------------------------------------------------- venue hours */

  const hours = useMemo(
    () => (venue ? venueHoursForDate(venue, selectedDate) : { open: 6 * 60, close: 22 * 60 }),
    [venue, selectedDate],
  );

  const maxDurationUnits = useMemo(() => {
    const unitsInWindow = Math.floor((hours.close - hours.open) / 30);
    return Math.max(DURATION_STEP, Math.min(MAX_DURATION_UNITS, unitsInWindow));
  }, [hours]);

  // A shorter opening window (another weekday) can invalidate the current duration.
  if (duration > maxDurationUnits) setDuration(maxDurationUnits);

  /* ----------------------------------------------------------- occupancy */

  const refreshAvailability = useCallback(async () => {
    if (!playId) return;
    const token = availabilityToken.current + 1;
    availabilityToken.current = token;
    try {
      const result = await fetchPlayBookedSlots(playId, selectedDate);
      if (token !== availabilityToken.current) return;
      const raw = (result as { booked_slots?: unknown } | null)?.booked_slots;
      setBookedSlots(Array.isArray(raw) ? raw.filter((s): s is string => typeof s === 'string') : []);
    } catch {
      if (token !== availabilityToken.current) return;
      setBookedSlots([]);
    }
  }, [playId, selectedDate]);

  // Availability is (re)loaded by the focus effect below, which also fires on
  // mount and whenever the selected date changes.

  /** The backend's 30-minute grid for the selected date (`generateSlots`). */
  const gridLabels = useMemo(() => generateSlotLabels(hours.open, hours.close), [hours]);

  /**
   * Duration-length blocks on top of that grid. A block is only offered while it
   * fits inside the venue's real closing time, and blocks that already started
   * are hidden for today (same rule as the web's `generateBlockSlots`).
   */
  const slots = useMemo<BlockSlot[]>(() => {
    const units = Math.min(duration, maxDurationUnits);
    if (units <= 0 || gridLabels.length < units) return [];

    const now = new Date();
    const isToday = selectedDate === toISODate(now);
    const nowMinutes = now.getHours() * 60 + now.getMinutes();

    const result: BlockSlot[] = [];
    for (let index = 0; index + units <= gridLabels.length; index += 1) {
      const startMin = hours.open + index * 30;
      if (isToday && startMin < nowMinutes) continue;
      const endMin = startMin + units * 30;
      result.push({
        label: `${formatSlotTime(startMin)} - ${formatSlotTime(endMin)}`,
        startMin,
        endMin,
        segments: gridLabels.slice(index, index + units),
      });
    }
    return result;
  }, [duration, gridLabels, hours.open, maxDurationUnits, selectedDate]);

  const slotsByLabel = useMemo(() => {
    const map = new Map<string, BlockSlot>();
    slots.forEach((slot) => map.set(slot.label, slot));
    return map;
  }, [slots]);

  // The backend reports occupancy as "<30-min slot label>|<court name>".
  const isCourtBooked = (slotLabel: string, courtName: string) => {
    const block = slotsByLabel.get(slotLabel);
    const segments = block ? block.segments : [slotLabel];
    // `/api/play/:id/booked-slots` is unauthenticated, so the backend cannot
    // exclude this user's own holds and reports them as occupied. A court we
    // already hold for one of these segments is ours, not someone else's.
    const own = heldLocks[courtName];
    if (own && segments.includes(own.slot)) return false;
    return segments.some((segment) => bookedSlots.includes(`${segment}|${courtName}`));
  };
  const isSlotFull = (slotLabel: string) =>
    venue !== null && venue.courts.length > 0 && venue.courts.every((court) => isCourtBooked(slotLabel, court.name));

  /* --------------------------------------------------------------- locks */

  /**
   * Adopts locks the user already holds for this venue + date (returning from
   * review, reopening the app) instead of locking a second time, and drops
   * selections whose lock is gone.
   */
  const syncLocks = useCallback(async () => {
    if (!isAuthorized || !session || !venue) return;
    let active: SlotLock[] = [];
    try {
      active = await fetchActiveLocks('play');
    } catch {
      return;
    }
    const venueId = venue.id;
    const mine = active.filter(
      (lock) =>
        lock.referenceId === venueId &&
        (lock.date ?? '').slice(0, 10) === selectedDate &&
        Boolean(lock.courtName),
    );

    const knownCourts = new Set(venue.courts.map((court) => court.name));
    const bySlot = new Map<string, HeldLock[]>();
    for (const lock of mine) {
      const courtName = lock.courtName ?? '';
      if (!knownCourts.has(courtName)) continue;
      const held: HeldLock = {
        id: lock.id,
        lockKey: lock.lockKey,
        venueId,
        date: selectedDate,
        slot: lock.slot,
        courtName,
        expiresAt: lock.expiresAt,
      };
      const bucket = bySlot.get(lock.slot) ?? [];
      bucket.push(held);
      bySlot.set(lock.slot, bucket);
    }

    // A booking is always for one slot, so only adopt the holds of a single
    // slot (the one covering the most courts) and only when that slot is a block
    // we can currently offer.
    let adoptable: HeldLock[] = [];
    for (const bucket of bySlot.values()) {
      if (bucket.length > adoptable.length) adoptable = bucket;
    }

    let adoptedSlot: string | null = null;
    if (adoptable.length > 0) {
      const startMin = slotStartMinutes(adoptable[0].slot);
      const index = startMin === null ? -1 : slotIndexFor(hours.open, startMin);
      const block = index >= 0 ? slots.find((slot) => slot.startMin === hours.open + index * 30) : undefined;
      if (block) adoptedSlot = block.label;
      else adoptable = [];
    }

    const adopted: Record<string, HeldLock> = {};
    adoptable.forEach((lock) => {
      adopted[lock.courtName] = lock;
    });

    applyLocks(adopted);
    setSelectedCourts(venue.courts.filter((court) => adopted[court.name]).map((court) => court.id));
    if (adoptedSlot) setSelectedSlot(adoptedSlot);
  }, [applyLocks, hours.open, isAuthorized, selectedDate, session, slots, venue]);

  // Recover held locks whenever the screen is focused (mount, back from review).
  // Coming back into focus also means the review screen no longer owns the locks,
  // so this screen is responsible for them again.
  useFocusEffect(
    useCallback(() => {
      handedOffRef.current = false;
      void refreshAvailability();
      void syncLocks();
    }, [refreshAvailability, syncLocks]),
  );

  // …and when the app comes back to the foreground.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void syncLocks();
    });
    return () => subscription.remove();
  }, [syncLocks]);

  // Safety net: never leave orphaned locks behind when leaving the screen —
  // unless we deliberately handed them to the review screen.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (handedOffRef.current) return;
      const locks = Object.values(heldLocksRef.current);
      heldLocksRef.current = {};
      locks.forEach((lock) => void releaseLock(lock));
      void unlockAllSlots('play');
    };
  }, [releaseLock]);

  if (!isAuthorized || loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white }}>
        <ActivityIndicator color={colors.black} />
      </View>
    );
  }

  if (error || !venue) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <T w="semibold" size={17} center>
          {error ?? 'Venue not found'}
        </T>
        <Pressable onPress={retry} style={{ marginTop: 14 }}>
          <T w="semibold" size={14} color={colors.purple}>
            Try again
          </T>
        </Pressable>
      </View>
    );
  }

  const activeDate = dates.find((d) => d.key === selectedDate) ?? dates[0];

  const selectedBlock = slots.find((s) => s.label === selectedSlot);
  const hourlyPrice = venue.courts[0]?.price ?? venue.price_starts_from;
  const durationLabel = `${duration * 0.5} hr`;
  const canIncreaseDuration = duration + DURATION_STEP <= maxDurationUnits;

  /* ---------------------------------------------------------- selection */

  const pickSlot = (slotLabel: string) => {
    if (isSlotFull(slotLabel)) {
      showToast('That slot is fully booked. Please pick another.', 'warning');
      return;
    }
    // Locks are per (date, slot, court): the previous slot's holds are obsolete.
    // `releaseAllLocks` clears local state synchronously and releases in the
    // background, so the grid still responds instantly.
    void releaseAllLocks();
    if (selectedSlot === slotLabel) {
      setSelectedSlot(null);
      setSelectedCourts([]);
      updateDraft({ slot: null, courts: [] });
      return;
    }
    setSelectedSlot(slotLabel);
    setSelectedCourts([]);
    updateDraft({ slot: slotLabel, courts: [] });
  };

  const pickDate = (dateKey: string) => {
    if (dateKey === selectedDate) return;
    void releaseAllLocks();
    setSelectedDate(dateKey);
    setSelectedSlot(null);
    setSelectedCourts([]);
    updateDraft({ date: dateKey, slot: null, courts: [] });
  };

  const changeDuration = (delta: number) => {
    const next = Math.max(DURATION_STEP, Math.min(maxDurationUnits, duration + delta));
    if (next === duration) return;
    void releaseAllLocks();
    setDuration(next);
    setSelectedSlot(null);
    setSelectedCourts([]);
    updateDraft({ duration: next, slot: null, courts: [] });
  };

  const toggleCourt = async (id: string) => {
    if (!selectedBlock) return;
    const court = venue.courts.find((c) => c.id === id);
    if (!court || lockingCourts.includes(id)) return;

    // The 30-minute label the backend keys the lock on — the web derives it the
    // same way from the selected block's start (`book/page.tsx:344-347`).
    const backendSlot = slotLabelAt(selectedBlock.startMin);

    if (selectedCourts.includes(id)) {
      const held = heldLocksRef.current[court.name];
      const nextCourts = selectedCourts.filter((c) => c !== id);
      setSelectedCourts(nextCourts);
      updateDraft({ courts: nextCourts });
      if (held) {
        const next = { ...heldLocksRef.current };
        delete next[court.name];
        applyLocks(next);
        await releaseLock(held);
      }
      return;
    }

    setLockingCourts((prev) => [...prev, id]);
    try {
      // The backend allows 2 concurrent play locks: release the oldest first.
      const held = { ...heldLocksRef.current };
      const ordered = Object.values(held);
      if (ordered.length >= PLAY_LOCK_CAP) {
        const oldest = ordered[0];
        delete held[oldest.courtName];
        applyLocks(held);
        const droppedCourt = venue.courts.find((c) => c.name === oldest.courtName);
        if (droppedCourt) {
          const nextCourts = selectedCourts.filter((c) => c !== droppedCourt.id);
          setSelectedCourts(nextCourts);
          updateDraft({ courts: nextCourts });
        }
        await releaseLock(oldest);
      }

      const lock = await lockSlot({
        type: 'play',
        referenceId: venue.id,
        date: selectedDate,
        slot: backendSlot,
        courtName: court.name,
      });

      // The screen may have gone away (back / unmount) while the request was in
      // flight; the unmount sweep already ran, so release this hold ourselves.
      if (!mountedRef.current) {
        void releaseLock({
          id: lock.id,
          lockKey: lock.lockKey,
          venueId: venue.id,
          date: selectedDate,
          slot: lock.slot || backendSlot,
          courtName: court.name,
        });
        return;
      }

      applyLocks({
        ...heldLocksRef.current,
        [court.name]: {
          id: lock.id,
          lockKey: lock.lockKey,
          venueId: venue.id,
          date: selectedDate,
          slot: lock.slot || backendSlot,
          courtName: court.name,
          expiresAt: lock.expiresAt,
        },
      });
      const nextCourts = selectedCourts.includes(id) ? selectedCourts : [...selectedCourts, id];
      setSelectedCourts(nextCourts);
      updateDraft({ courts: nextCourts });
    } catch (err) {
      if (isSlotConflict(err)) {
        // Someone else took it between our fetch and the lock request.
        await refreshAvailability();
        setSelectedCourts((prev) => prev.filter((c) => c !== id));
        showToast('That slot was just taken. Please pick another.', 'warning');
      } else {
        showToast(err instanceof Error ? err.message : 'Could not hold that court. Please try again.', 'error');
      }
    } finally {
      setLockingCourts((prev) => prev.filter((c) => c !== id));
    }
  };

  const goBack = () => {
    void releaseAllLocks(true);
    if (router.canGoBack()) router.back();
    else router.replace('/play');
  };

  // A fixed/custom schedule can override the court's base price, and the backend
  // validates the order amount against that override.
  const effectiveHourly = selectedSlot
    ? resolveHourlyPriceForSlot(venue, selectedDate, selectedSlot)
    : 0;
  const priceFor = (courtPrice: number) => (effectiveHourly > 0 ? effectiveHourly : courtPrice);

  // Keep the line price exact so the cart total matches the backend's math; the
  // display rounds to whole rupees.
  const linePrice = (courtPrice: number) => (priceFor(courtPrice) * duration) / 2;
  const total = selectedCourts.reduce((sum, id) => {
    const court = venue.courts.find((c) => c.id === id);
    return sum + (court ? linePrice(court.price) : 0);
  }, 0);

  const proceed = () => {
    if (!selectedSlot || !selectedBlock) {
      showToast('Select a time slot to continue', 'warning');
      return;
    }
    if (selectedCourts.length === 0) {
      showToast('Select at least one court to continue', 'warning');
      return;
    }
    const courts = venue.courts.filter((c) => selectedCourts.includes(c.id));
    const locks = courts
      .map((court) => heldLocksRef.current[court.name])
      .filter((lock): lock is HeldLock => Boolean(lock));
    // `slot` must stay the 30-minute backend label: the booking conversion
    // matches lock rows on it (`services/booking/play.go:583-599`).
    const backendSlot = slotLabelAt(selectedBlock.startMin);
    if (locks.length !== courts.length || locks.some((lock) => lock.slot !== backendSlot)) {
      // The hold expired or was never taken — the booking would be rejected.
      showToast('Your hold on this slot expired. Please select your courts again.', 'warning');
      void syncLocks();
      return;
    }

    // The review screen owns these locks from here on.
    handedOffRef.current = true;

    const cart = {
      venueId: venue.id,
      venueName: venue.name,
      city: venue.city,
      venue: venue.name,
      date: selectedDate,
      slot: backendSlot,
      displaySlot: selectedBlock.label,
      duration,
      courts: courts.map((c) => ({ name: c.name, price: priceFor(c.price), quantity: 1 })),
      totalPrice: Math.round(total * 100) / 100,
      type: 'play',
      lockKey: locks[0]?.lockKey || session?.id || '',
      locks: locks.map((lock) => ({
        id: lock.id,
        courtName: lock.courtName,
        slot: lock.slot,
        expiresAt: lock.expiresAt,
      })),
    };
    router.push({
      pathname: '/play/[name]/review',
      params: { name: slugify(venue.name), cart: JSON.stringify(cart) },
    });
  };

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable onPress={goBack} style={styles.backBtn} hitSlop={8}>
          <ChevronLeft size={20} color={colors.black} />
        </Pressable>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <T w="semibold" size={20} upper>
            {venue.sub_category}
          </T>
          <T w="medium" size={10} color={colors.muted} upper numberOfLines={1}>
            {venue.name}
          </T>
        </View>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: 140, gap: 22 }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={styles.monthBox}>
            <T w="semibold" size={13} upper style={{ transform: [{ rotate: '-90deg' }] }}>
              {activeDate.month}
            </T>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ alignItems: 'center' }}>
            {dates.map((date, index) => (
              <View key={date.key} style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Pressable
                  onPress={() => pickDate(date.key)}
                  style={[styles.dateBtn, selectedDate === date.key ? styles.dateBtnActive : null]}
                >
                  <T w="bold" size={20} color={selectedDate === date.key ? colors.white : colors.black}>
                    {date.label}
                  </T>
                  <T
                    w="semibold"
                    size={12}
                    color={selectedDate === date.key ? colors.white : colors.muted}
                    style={{ marginTop: 2 }}
                  >
                    {date.day}
                  </T>
                </Pressable>
                {index < dates.length - 1 ? <View style={styles.dateDivider} /> : null}
              </View>
            ))}
          </ScrollView>
        </View>

        <View style={styles.durationBox}>
          <T w="medium" size={18}>
            Duration
          </T>
          <View style={styles.stepper}>
            <Pressable onPress={() => changeDuration(-DURATION_STEP)} hitSlop={6}>
              <T w="bold" size={18} color={colors.white}>
                -
              </T>
            </Pressable>
            <T w="medium" size={15} color={colors.white}>
              {durationLabel}
            </T>
            <Pressable
              onPress={() => changeDuration(DURATION_STEP)}
              hitSlop={6}
              disabled={!canIncreaseDuration}
            >
              <T w="bold" size={18} color={colors.white} style={canIncreaseDuration ? undefined : { opacity: 0.35 }}>
                +
              </T>
            </Pressable>
          </View>
        </View>

        <View>
          <T w="semibold" size={18} style={{ marginBottom: 14 }}>
            Time slots available
          </T>
          {slots.length === 0 ? (
            <T w="medium" size={13} color={colors.muted}>
              No slots left for this day. Try another date or a shorter duration.
            </T>
          ) : (
            <ScrollView style={{ maxHeight: 250 }} showsVerticalScrollIndicator={false} nestedScrollEnabled>
              <View style={styles.slotsGrid}>
                {slots.map((slot) => {
                  const isSelected = selectedSlot === slot.label;
                  const isFull = isSlotFull(slot.label);
                  const heldHere = Object.values(heldLocks).some((lock) => slot.segments.includes(lock.slot));
                  return (
                    <Pressable
                      key={slot.label}
                      onPress={() => pickSlot(slot.label)}
                      disabled={isFull}
                      style={[
                        styles.slotBtn,
                        isSelected ? styles.slotBtnActive : null,
                        isFull ? styles.slotBtnBooked : null,
                      ]}
                    >
                      <T
                        w="semibold"
                        size={14}
                        color={isSelected ? colors.white : isFull ? colors.mutedLight : colors.black}
                      >
                        {slot.label}
                      </T>
                      <T
                        w="medium"
                        size={11}
                        color={isSelected ? '#D4D4D8' : isFull ? colors.redText : colors.muted}
                        style={{ marginTop: 2 }}
                      >
                        {isFull ? 'fully booked' : heldHere ? 'held for you' : '1 turf'}
                      </T>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          )}
        </View>

        {selectedSlot ? (
          <View>
            <T w="semibold" size={18} style={{ marginBottom: 14 }}>
              Available courts
            </T>
            <View style={{ gap: 12 }}>
              {venue.courts.map((court) => {
                const isSelected = selectedCourts.includes(court.id);
                const isBooked = isCourtBooked(selectedSlot, court.name);
                const isHolding = lockingCourts.includes(court.id);
                return (
                  <Pressable
                    key={court.id}
                    onPress={() => void toggleCourt(court.id)}
                    disabled={isBooked || isHolding}
                    style={[
                      styles.courtCard,
                      isSelected ? styles.courtCardActive : null,
                      isBooked ? styles.courtCardBooked : null,
                      isHolding ? { opacity: 0.6 } : null,
                    ]}
                  >
                    <View style={styles.courtImage}>
                      <Image
                        source={imgSource(court.image_url || venue.landscape_image_url)}
                        style={{ width: '100%', height: '100%' }}
                        resizeMode="cover"
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <T w="bold" size={15} upper numberOfLines={1}>
                        {court.name}
                      </T>
                      <T w="medium" size={12} color={colors.muted} numberOfLines={1}>
                        {court.type}
                      </T>
                      <T
                        w="bold"
                        size={12}
                        upper
                        color={isBooked ? colors.redText : colors.text}
                        style={{ marginTop: 6 }}
                      >
                        {isBooked
                          ? 'Booked for this slot'
                          : isHolding
                            ? 'Holding this slot…'
                            : `₹${formatPrice(Math.round(linePrice(court.price)))} for ${durationLabel}`}
                      </T>
                    </View>
                    <View
                      style={[
                        styles.checkbox,
                        isSelected ? styles.checkboxActive : null,
                        isBooked ? styles.checkboxBooked : null,
                      ]}
                    >
                      {isSelected ? <Check size={14} color={colors.white} /> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {selectedCourts.length > 0 ? (
          <View style={styles.summaryCard}>
            {selectedCourts.map((id) => {
              const court = venue.courts.find((c) => c.id === id);
              if (!court) return null;
              return (
                <View key={id} style={styles.summaryRow}>
                  <T w="medium" size={14} color={colors.muted} style={{ flex: 1 }}>
                    {court.name} ({durationLabel})
                  </T>
                  <T w="semibold" size={14}>
                    ₹{formatPrice(Math.round(linePrice(court.price)))}
                  </T>
                </View>
              );
            })}
            <View style={styles.summaryDivider} />
            <View style={styles.summaryRow}>
              <T w="bold" size={16}>
                Total Amount
              </T>
              <T w="bold" size={16}>
                ₹{formatPrice(Math.round(total))}
              </T>
            </View>
          </View>
        ) : null}

        {selectedBlock ? (
          <T w="medium" size={11} color={colors.muted}>
            Hourly rate applied: ₹{effectiveHourly > 0 ? effectiveHourly : hourlyPrice}/hr for{' '}
            {formatPrice(total)} total
          </T>
        ) : null}
      </ScrollView>

      <View style={[styles.footer, { bottom: Math.max(insets.bottom, 10) + 12 }]}>
        <View style={{ flex: 1 }}>
          <T w="bold" size={16} numberOfLines={1}>
            {selectedCourts.length} turf selected
          </T>
          <T w="medium" size={12} color={colors.muted} numberOfLines={1}>
            {selectedSlot ?? 'Select a slot'}
          </T>
        </View>
        <Pressable
          onPress={proceed}
          disabled={selectedCourts.length === 0 || !selectedSlot}
          style={({ pressed }) => [
            styles.proceedBtn,
            selectedCourts.length === 0 || !selectedSlot ? { opacity: 0.4 } : null,
            pressed ? { transform: [{ scale: 0.97 }] } : null,
          ]}
        >
          <T w="bold" size={16} color={colors.white}>
            Proceed
          </T>
        </Pressable>
      </View>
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
  backBtn: { width: 24 },
  monthBox: {
    width: 30,
    height: 55,
    borderRadius: 10,
    backgroundColor: colors.borderFaint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateBtn: {
    width: 49,
    height: 55,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateBtnActive: { backgroundColor: colors.black },
  dateDivider: {
    width: 1,
    height: 11,
    backgroundColor: colors.border,
    marginHorizontal: 2,
  },
  durationBox: {
    height: 93,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    borderRadius: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
  },
  stepper: {
    width: 129,
    height: 32,
    backgroundColor: colors.black,
    borderRadius: 3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
  },
  slotsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  slotBtn: {
    width: '47.5%',
    height: 61,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  slotBtnActive: {
    backgroundColor: colors.black,
    borderColor: colors.black,
  },
  slotBtnBooked: {
    backgroundColor: colors.bgGray,
    borderColor: colors.borderHair,
  },
  courtCard: {
    flexDirection: 'row',
    gap: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    borderRadius: 15,
    backgroundColor: colors.white,
    alignItems: 'center',
  },
  courtCardActive: {
    borderColor: colors.black,
    backgroundColor: 'rgba(0,0,0,0.03)',
  },
  courtCardBooked: {
    opacity: 0.55,
    backgroundColor: colors.bgGray,
  },
  courtImage: {
    width: 100,
    height: 60,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: colors.borderFaint,
  },
  checkbox: {
    width: 21,
    height: 21,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxActive: {
    backgroundColor: colors.black,
    borderColor: colors.black,
  },
  checkboxBooked: {
    backgroundColor: colors.borderSoft,
    borderColor: colors.borderSoft,
  },
  passCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 16,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: '#FDE68A',
    backgroundColor: '#FFFBEB',
  },
  passIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(245,158,11,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  passBtn: {
    paddingHorizontal: 16,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FCD34D',
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  passBtnActive: {
    backgroundColor: '#D97706',
    borderColor: '#D97706',
  },
  summaryCard: {
    backgroundColor: '#FAFAFA',
    borderWidth: 1,
    borderColor: '#E4E4E7',
    borderRadius: 15,
    padding: 16,
    gap: 8,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#E4E4E7',
    marginVertical: 4,
  },
  footer: {
    position: 'absolute',
    left: 20,
    right: 20,
    height: 83,
    borderRadius: 40,
    backgroundColor: colors.bgGray,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    ...shadow.soft,
  },
  proceedBtn: {
    width: 130,
    height: 51,
    borderRadius: 40,
    backgroundColor: colors.black,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
