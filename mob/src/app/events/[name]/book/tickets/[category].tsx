import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronLeft, Minus, Plus } from 'lucide-react-native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useRequireAuth } from '../../../../../components/auth/AuthGuard';
import { messageFor } from '../../../../../lib/useQuery';
import { T } from '../../../../../components/ui/Text';
import { fetchChooseTickets, fetchEventDetail } from '../../../../../lib/api/endpoints';
import type { EventModel } from '../../../../../lib/api/models';
import { layoutSections } from '../../../../../lib/layout';
import { formatDateWithDay, formatPrice, formatTime12h } from '../../../../../lib/format';
import { useApp } from '../../../../../store/AppContext';
import { colors, shadow } from '../../../../../theme';

const BULLETS = ['Each ticket grants entry to one person in the selected section.'];

export default function ChooseTicketsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ name: string; category?: string }>();
  const redirectTarget = `/events/${encodeURIComponent(String(params.name))}/book/tickets/${encodeURIComponent(String(params.category ?? 'all'))}`;
  const { isAuthorized } = useRequireAuth(redirectTarget);
  const { session, showToast, savedEventTickets, setEventTickets } = useApp();

  const [counts, setCounts] = useState<Record<number, number>>({});
  const [event, setEvent] = useState<EventModel | null>(null);
  const [booked, setBooked] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Read through a ref so selecting a ticket (which writes `savedEventTickets`)
  // does not recreate `load` and re-run the fetch effect — that reloaded the
  // whole screen behind a spinner on every Add/Remove tap.
  const savedTicketsRef = useRef(savedEventTickets);
  useEffect(() => {
    savedTicketsRef.current = savedEventTickets;
  }, [savedEventTickets]);

  const load = useCallback(
    async (signal?: AbortSignal, options?: { silent?: boolean }) => {
      if (!isAuthorized || !session) return;
      // A silent reload keeps the current list on screen (used when the screen
      // regains focus after a hold expired).
      const silent = options?.silent === true;
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const detail = await fetchEventDetail(String(params.name), signal);
        const tickets = await fetchChooseTickets(detail.event.id, signal);
        setEvent(tickets.event);
        setBooked(tickets.booked);

        const rawCategories =
          tickets.event.ticket_categories.length > 0
            ? tickets.event.ticket_categories
            : layoutSections(tickets.event.layout_json);
        const isLayout = tickets.event.ticket_categories.length === 0;

        // Hydrate persisted ticket counts and clamp down if available stock decreased
        setCounts((prevCounts) => {
          const base = savedTicketsRef.current[tickets.event.id] ?? prevCounts;
          const clamped: Record<number, number> = {};
          for (const [key, qty] of Object.entries(base)) {
            const idx = Number(key);
            const cat = rawCategories[idx];
            if (!cat || qty <= 0) continue;
            let available = 0;
            if (isLayout) {
              available = Math.max(0, cat.available ?? cat.capacity);
            } else {
              const totalLimit = cat.capacity > 0 ? cat.capacity : cat.available ?? Infinity;
              available = Math.max(0, totalLimit - (tickets.booked[cat.name] ?? 0));
            }
            if (available > 0) {
              clamped[idx] = Math.min(qty, available);
            }
          }
          return clamped;
        });
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        if (!silent) setError(messageFor(err));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [isAuthorized, params.name, session],
  );

  useEffect(() => {
    if (!isAuthorized || !session) return;
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async fetch updates state after await
    void load(controller.signal);
    return () => controller.abort();
  }, [isAuthorized, load, session]);

  // Availability is server-owned: re-read it whenever this screen regains
  // focus (e.g. after a reservation expired on the review screen) so stale
  // "available" counts are never shown.
  const isFocused = useIsFocused();
  const wasFocusedRef = useRef(isFocused);
  useEffect(() => {
    const regainedFocus = isFocused && !wasFocusedRef.current;
    wasFocusedRef.current = isFocused;
    if (regainedFocus) void load(undefined, { silent: true });
  }, [isFocused, load]);

  if (!isAuthorized || loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: insets.top, backgroundColor: colors.white }}>
        <ActivityIndicator color={colors.black} />
      </View>
    );
  }

  if (error || !event) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: insets.top, paddingHorizontal: 24 }}>
        <T w="semibold" size={17} center>
          {error ?? 'Event not found'}
        </T>
        <Pressable onPress={() => void load()} style={{ marginTop: 14 }}>
          <T w="semibold" size={14} color={colors.purple}>
            Try again
          </T>
        </Pressable>
      </View>
    );
  }

  // Seat-map events carry their inventory in layout_json instead of ticket_categories.
  const categories =
    event.ticket_categories.length > 0 ? event.ticket_categories : layoutSections(event.layout_json);
  const facilities = event.guide.facilities ?? [];
  // `GET /api/mobile/event/:id/choose-tickets` returns the event from
  // `eventservice.GetByID`, which runs `UpdateLayoutAvailability` and writes NET
  // remaining stock into `layout_json.elements[].available`
  // (postgresbackend/services/event/event.go:414-419). `booked` is the gross
  // sold+locked count from `booking.GetAvailability`, so layout sections must use
  // `available` as-is — subtracting `booked` again double-counts and shows false
  // sold-outs. `models.TicketCategory` has no `available` column, so
  // ticket_categories are always gross `capacity` and need `booked` subtracted
  // (capacity-first, matching ticpin/src/app/events/[name]/book/tickets/[category]/page.tsx).
  const isLayoutBased = event.ticket_categories.length === 0;
  const availableFor = (index: number) => {
    const category = categories[index];
    if (isLayoutBased) {
      return Math.max(0, category.available ?? category.capacity);
    }
    const totalLimit = category.capacity > 0 ? category.capacity : category.available ?? Infinity;
    return Math.max(0, totalLimit - (booked[category.name] ?? 0));
  };

  const add = (index: number) => {
    const available = availableFor(index);
    const current = counts[index] ?? 0;
    if (current >= available) {
      showToast('No more tickets available for this category', 'warning');
      return;
    }
    const next = { ...counts, [index]: current + 1 };
    setCounts(next);
    if (event) setEventTickets(event.id, next);
  };

  const remove = (index: number) => {
    const current = counts[index] ?? 0;
    if (current === 0) return;
    const next = { ...counts, [index]: current - 1 };
    setCounts(next);
    if (event) setEventTickets(event.id, next);
  };

  const totalTickets = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const totalPrice = categories.reduce((sum, cat, i) => sum + (counts[i] ?? 0) * cat.price, 0);

  const goToReview = () => {
    if (!event) return;
    const cart = {
      eventId: event.id,
      eventName: event.name,
      city: event.city,
      venue: event.venue_name,
      venueAddress: event.venue_address,
      date: event.date,
      time: event.time,
      image: event.portrait_image_url ?? event.landscape_image_url,
      tickets: categories
        .map((cat, i) => ({ name: cat.name, price: cat.price, quantity: counts[i] ?? 0 }))
        .filter((t) => t.quantity > 0),
      totalPrice,
      type: 'event',
    };
    router.push({
      pathname: '/events/[name]/book/review',
      params: { name: encodeURIComponent(event.slug || event.id), cart: JSON.stringify(cart) },
    });
  };

  const checkout = () => {
    if (totalTickets === 0) {
      showToast('Please select at least one ticket', 'error');
      return;
    }
    if (!session) {
      router.push({ pathname: '/login', params: { redirect: redirectTarget } });
      return;
    }
    goToReview();
  };

  return (
    <View style={styles.root}>
      <View style={[styles.topBar, { paddingTop: insets.top + 12 }]}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/events'))}
          style={styles.backBtn}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <ChevronLeft size={18} color={colors.black} />
        </Pressable>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <T w="semibold" size={20} numberOfLines={1}>
            {event.name}
          </T>
          <T w="medium" size={11} color={colors.purple} style={{ marginTop: 2 }}>
            {formatDateWithDay(event.date)}, {formatTime12h(event.time)}
          </T>
        </View>
      </View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: 8, paddingBottom: 130 }}
      >
        <T w="medium" size={15} style={{ paddingHorizontal: 25, marginTop: 8, marginBottom: 14 }}>
          Choose tickets
        </T>

        <View style={{ paddingHorizontal: 16, gap: 16 }}>
          {categories.length === 0 ? (
            <View style={{ paddingVertical: 48, paddingHorizontal: 8 }}>
              <T w="semibold" size={16} center>
                Tickets for this event are not on sale yet
              </T>
              <T w="medium" size={13} color={colors.muted} center style={{ marginTop: 8 }}>
                Please check back later or book from the Ticpin website.
              </T>
            </View>
          ) : null}
          {categories.map((cat, index) => {
            const available = availableFor(index);
            const isSoldOut = available === 0;
            const current = counts[index] ?? 0;
            const showCounter = current > 0;

            return (
              <View key={cat.name} style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
                    <T w="medium" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>
                      {cat.name}
                    </T>
                  </View>

                  {isSoldOut ? (
                    <View style={styles.soldOutPill}>
                      <T w="medium" size={10} color="#DC2626">
                        Sold Out
                      </T>
                    </View>
                  ) : !showCounter ? (
                    <Pressable
                      onPress={() => add(index)}
                      style={({ pressed }) => [styles.addBtn, pressed ? { opacity: 0.8 } : null]}
                    >
                      <T w="medium" size={12}>
                        Add
                      </T>
                    </Pressable>
                  ) : (
                    <View style={styles.counter}>
                      <Pressable onPress={() => remove(index)} hitSlop={6}>
                        <Minus size={14} color={colors.black} />
                      </Pressable>
                      <T w="bold" size={12} center style={{ width: 26 }}>
                        {current}
                      </T>
                      <Pressable onPress={() => add(index)} hitSlop={6}>
                        <Plus size={14} color={colors.black} />
                      </Pressable>
                    </View>
                  )}
                </View>

                <T w="regular" size={12} style={{ marginBottom: 16 }}>
                  ₹{formatPrice(cat.price)}
                </T>

                <View style={styles.cardDivider} />

                <View style={{ gap: 8, marginBottom: 4 }}>
                  {BULLETS.map((b) => (
                    <T key={b} w="regular" size={10} color={colors.muted} style={{ lineHeight: 14 }}>
                      • {b}
                    </T>
                  ))}
                  {facilities.length > 0 ? (
                    <T w="regular" size={10} color={colors.muted} style={{ lineHeight: 14 }}>
                      • Venue facilities: {facilities.join(', ')}
                    </T>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>

      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <View>
          <T w="regular" size={12}>
            {totalTickets} {totalTickets === 1 ? 'ticket' : 'tickets'}
          </T>
          <T w="medium" size={20} style={{ lineHeight: 24 }}>
            ₹{formatPrice(totalPrice)}
          </T>
        </View>

        <Pressable
          onPress={checkout}
          style={({ pressed }) => [styles.checkoutBtn, pressed ? { transform: [{ scale: 0.97 }] } : null]}
        >
          <T w="semibold" size={15} color={colors.white}>
            Checkout
          </T>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.white },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderHair,
  },
  backBtn: {
    width: 31,
    height: 31,
    borderRadius: 16,
    backgroundColor: colors.bgGray,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    borderWidth: 1,
    borderColor: '#E1E1E1',
    borderRadius: 15,
    padding: 16,
    backgroundColor: colors.white,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
    gap: 8,
  },
  smallDivider: {
    width: 1,
    height: 15,
    backgroundColor: colors.black,
    marginHorizontal: 8,
  },
  soldOutPill: {
    width: 61,
    height: 23,
    borderRadius: 5,
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtn: {
    width: 61,
    height: 23,
    borderRadius: 5,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: '#AEAEAE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  counter: {
    height: 26,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#AEAEAE',
    backgroundColor: colors.white,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    gap: 4,
  },
  cardDivider: {
    height: 0.5,
    backgroundColor: '#E1E1E1',
    marginBottom: 14,
  },
  preview: {
    width: 180,
    height: 250,
    borderRadius: 15,
    overflow: 'hidden',
    backgroundColor: colors.bgPurple,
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
    ...shadow.soft,
  },
  checkoutBtn: {
    width: 148,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.black,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
