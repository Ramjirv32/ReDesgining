import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { SlidersHorizontal } from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EventGridCard } from '../../components/cards/EventCards';
import { FilterSheet, type FilterState } from '../../components/modals/FilterSheet';
import { LocationSheet } from '../../components/modals/LocationSheet';
import { ProfileSheet } from '../../components/modals/ProfileSheet';
import { AppHeader } from '../../components/ui/AppHeader';
import { Chip } from '../../components/ui/Bits';
import { SearchBar } from '../../components/ui/SearchBar';
import { T } from '../../components/ui/Text';
import { EVENT_CATEGORIES } from '../../data/eventCategories';
import { IMAGES } from '../../data/images';
import { fetchEvents } from '../../lib/api/endpoints';
import type { EventModel } from '../../lib/api/models';
import { dayOffset } from '../../lib/dates';
import { imgSource } from '../../lib/images';
import { messageFor } from '../../lib/useQuery';
import { useApp } from '../../store/AppContext';
import { colors } from '../../theme';

const CHIPS = ['All', 'Today', 'Tomorrow', 'Music', 'Comedy', 'Shows', 'Sports', 'Food & Drinks'];

// Search, category and sort are client-side, so they need every page before the
// result is truthful. Bigger pages keep that sweep to a handful of requests and
// the cap keeps it bounded.
const BULK_PAGE_SIZE = 100;
const BULK_MAX_PAGES = 20;

export default function EventsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { location } = useApp();

  const [locationOpen, setLocationOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [filters, setFilters] = useState<FilterState>({});
  const [activeFilter, setActiveFilter] = useState('All');
  const [query, setQuery] = useState('');

  const [events, setEvents] = useState<EventModel[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [bulkPages, setBulkPages] = useState(0);

  // The backend matches `LOWER(TRIM(city))`, so only the city part is sent.
  const city = location ? location.split(',')[0].trim() : '';

  const searchActive = query.trim().length > 0;
  const categoryFilterActive = Boolean(filters.event_category?.length);
  const sortFilter = filters.event_sort?.[0] ?? '';
  const needsAllResults = searchActive || categoryFilterActive || Boolean(sortFilter);

  const categoryParam = useMemo(() => {
    if (activeFilter === 'All' || activeFilter === 'Today' || activeFilter === 'Tomorrow') return '';
    return activeFilter;
  }, [activeFilter]);

  // Today/Tomorrow map to the backend's `date` filter (IST), so the list stays
  // correct beyond the first page without client-side paging.
  const dateFilter = useMemo(() => {
    if (activeFilter === 'Today') return dayOffset(0);
    if (activeFilter === 'Tomorrow') return dayOffset(1);
    return '';
  }, [activeFilter]);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      setMoreError(null);
      setBulkPages(0);
      try {
        // `date` is filtered server-side, so Today/Tomorrow no longer need to
        // page through the whole catalogue to find matches.
        const page = await fetchEvents(
          { category: categoryParam, city, date: dateFilter, limit: 20 },
          signal,
        );
        setEvents(page.items);
        setCursor(page.nextCursor);
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        setError(messageFor(err));
      } finally {
        setLoading(false);
      }
    },
    [categoryParam, city, dateFilter],
  );

  useEffect(() => {
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async fetch updates state after await
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const page = await fetchEvents({
        category: categoryParam,
        city,
        date: dateFilter,
        limit: 20,
        after: cursor,
      });
      setEvents((prev) => [...prev, ...page.items]);
      setCursor(page.nextCursor);
    } catch (err) {
      setMoreError(messageFor(err));
    } finally {
      setLoadingMore(false);
    }
  };

  /**
   * Client-side filters can only see loaded pages, so while one is active this
   * keeps paging until the list is exhausted — or until the safety cap — rather
   * than quietly filtering a partial result set.
   *
   * The page counter is only committed once the sweep finishes, so the driving
   * effect is not restarted (and its request aborted) on every page.
   */
  const loadAllResults = useCallback(
    async (signal?: AbortSignal) => {
      setBulkLoading(true);
      setMoreError(null);
      let next = cursor;
      let pages = bulkPages;
      try {
        while (next && pages < BULK_MAX_PAGES) {
          const page = await fetchEvents(
            {
              category: categoryParam,
              city,
              date: dateFilter,
              limit: BULK_PAGE_SIZE,
              after: next,
            },
            signal,
          );
          if (signal?.aborted) return;
          setEvents((prev) => [...prev, ...page.items]);
          next = page.nextCursor;
          pages += 1;
        }
        if (signal?.aborted) return;
        setBulkPages(pages);
        setCursor(next);
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        setError(messageFor(err));
      } finally {
        setBulkLoading(false);
      }
    },
    [bulkPages, categoryParam, city, cursor, dateFilter],
  );

  useEffect(() => {
    if (!needsAllResults || loading || !cursor) return;
    if (bulkPages >= BULK_MAX_PAGES) return;
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async fetch updates state after await
    void loadAllResults(controller.signal);
    return () => controller.abort();
  }, [bulkPages, cursor, loadAllResults, loading, needsAllResults]);

  const resultsLimited = needsAllResults && Boolean(cursor) && bulkPages >= BULK_MAX_PAGES;

  const visibleEvents = useMemo(() => {
    let result = events;

    if (activeFilter === 'Today') {
      const today = dayOffset(0);
      result = result.filter((event) => (event.date ?? '').slice(0, 10) === today);
    } else if (activeFilter === 'Tomorrow') {
      const tomorrow = dayOffset(1);
      result = result.filter((event) => (event.date ?? '').slice(0, 10) === tomorrow);
    }

    if (query.trim()) {
      const q = query.toLowerCase();
      result = result.filter(
        (event) =>
          event.name.toLowerCase().includes(q) ||
          (event.city ?? '').toLowerCase().includes(q) ||
          (event.category ?? '').toLowerCase().includes(q),
      );
    }

    if (filters.event_category?.length) {
      result = result.filter((event) => filters.event_category.includes(event.category ?? ''));
    }
    if (filters.event_sort?.includes('Price : Low to High')) {
      result = [...result].sort((a, b) => a.price_starts_from - b.price_starts_from);
    } else if (filters.event_sort?.includes('Price : High to Low')) {
      result = [...result].sort((a, b) => b.price_starts_from - a.price_starts_from);
    } else if (filters.event_sort?.includes('Name : A to Z')) {
      result = [...result].sort((a, b) => a.name.localeCompare(b.name));
    }

    return result;
  }, [events, activeFilter, query, filters]);

  const categoryColumns = useMemo(() => {
    const columns: (typeof EVENT_CATEGORIES)[] = [];
    for (let i = 0; i < EVENT_CATEGORIES.length; i += 2) {
      columns.push(EVENT_CATEGORIES.slice(i, i + 2));
    }
    return columns;
  }, []);

  const artists = useMemo(() => {
    const seen = new Set<string>();
    const unique: { name: string; image?: string }[] = [];
    events.forEach((event) =>
      event.artists.forEach((artist) => {
        const key = artist.name.trim().toLowerCase();
        if (!key || seen.has(key)) return;
        seen.add(key);
        unique.push({ name: artist.name, image: artist.image_url });
      }),
    );
    return unique;
  }, [events]);

  return (
    <View style={styles.root}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: 40 }}
      >
        <View style={styles.header}>
          <AppHeader
            showChevron
            avatarSize={42}
            onOpenLocation={() => setLocationOpen(true)}
            onOpenProfile={() => setProfileOpen(true)}
            style={{ marginBottom: 20 }}
          />
          <SearchBar
            style={{ marginBottom: 24 } as never}
            events={events}
            onQueryChange={setQuery}
          />
          <View style={styles.divider} />
        </View>

        <View>
          <T w="medium" size={20} style={{ paddingHorizontal: 18, marginBottom: 12 }}>
            Explore events
          </T>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.categoryScroller}
          >
            {categoryColumns.map((column, columnIndex) => (
              <View key={columnIndex} style={{ gap: 15 }}>
                {column.map((cat) => {
                  const isSelected = activeFilter === cat.name;
                  return (
                    <Pressable
                      key={cat.name}
                      onPress={() => setActiveFilter(isSelected ? 'All' : cat.name)}
                      style={{ width: 89 }}
                    >
                      <LinearGradient
                        colors={cat.gradient as unknown as [string, string]}
                        style={[styles.categoryTile, isSelected ? styles.categoryTileActive : null]}
                      >
                        <View style={{ paddingHorizontal: 4, height: 26 }}>
                          <T w="semibold" size={10} upper center style={{ lineHeight: 12 }}>
                            {cat.name}
                          </T>
                        </View>
                        <View style={styles.tileShadow}>
                          <View style={styles.tileShadowInner} />
                        </View>
                        <View style={styles.tileIconWrap}>
                          <Image source={cat.icon} style={styles.tileIcon} resizeMode="contain" />
                        </View>
                      </LinearGradient>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </ScrollView>
        </View>

        {artists.length > 0 ? (
          <View style={{ marginTop: 24, paddingHorizontal: 18 }}>
            <T w="medium" size={20} style={{ marginBottom: 12 }}>
              Artists at these events
            </T>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 20 }}>
              {artists.map((artist) => {
                const photo = imgSource(artist.image);
                return (
                  <Pressable
                    key={artist.name}
                    onPress={() => router.push(`/artists/${encodeURIComponent(artist.name)}` as never)}
                    style={({ pressed }) => [
                      { alignItems: 'center', width: 113 },
                      pressed ? { transform: [{ scale: 0.96 }] } : null,
                    ]}
                  >
                    <View style={styles.artistCircle}>
                      {photo ? (
                        <Image source={photo} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                      ) : (
                        <T w="semibold" size={32} color={colors.muted}>
                          {artist.name.charAt(0).toUpperCase()}
                        </T>
                      )}
                    </View>
                    <T w="medium" size={15} numberOfLines={1} style={{ marginTop: 10 }}>
                      {artist.name}
                    </T>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filtersRow}
          style={{ marginTop: 20 }}
        >
          <Pressable onPress={() => setFilterOpen(true)} style={styles.filterBtn}>
            <SlidersHorizontal size={14} color={colors.black} />
            <T w="medium" size={15} style={{ marginLeft: 6 }}>
              Filters
            </T>
          </Pressable>
          {CHIPS.map((chip) => (
            <Chip
              key={chip}
              label={chip}
              active={activeFilter === chip}
              onPress={() => setActiveFilter(chip)}
            />
          ))}
        </ScrollView>

        {loading ? (
          <View style={{ paddingVertical: 70, alignItems: 'center' }}>
            <ActivityIndicator color={colors.black} />
            <T w="medium" size={13} color={colors.muted} style={{ marginTop: 12 }}>
              Loading events…
            </T>
          </View>
        ) : error && events.length === 0 ? (
          <View style={{ paddingVertical: 60, paddingHorizontal: 24, alignItems: 'center' }}>
            <T w="medium" size={14} color={colors.muted} center>
              {error}
            </T>
            <Pressable onPress={() => void load()} style={styles.retryBtn}>
              <T w="semibold" size={13} color={colors.white}>
                Try again
              </T>
            </Pressable>
          </View>
        ) : (
          <>
            {bulkLoading ? (
              <View style={styles.notice}>
                <ActivityIndicator color={colors.black} size="small" />
                <T w="medium" size={12} color={colors.muted} style={{ marginLeft: 8 }}>
                  Loading all results…
                </T>
              </View>
            ) : resultsLimited ? (
              <View style={styles.notice}>
                <T w="medium" size={12} color={colors.muted} center>
                  Search and filters are applied to the first {events.length} events. Narrow the
                  search to see the rest.
                </T>
              </View>
            ) : null}

            {error || moreError ? (
              <View style={styles.inlineError}>
                <T w="medium" size={12} color={colors.muted} center>
                  {error ?? moreError}
                </T>
                <Pressable
                  onPress={() => void (error ? load() : loadMore())}
                  style={styles.inlineRetry}
                >
                  <T w="semibold" size={12} color={colors.white}>
                    Try again
                  </T>
                </Pressable>
              </View>
            ) : null}

            {visibleEvents.length > 0 ? (
              <>
                <View style={styles.grid}>
                  {visibleEvents.map((event) => (
                    <View key={event.id} style={styles.gridCell}>
                      <EventGridCard event={event} />
                    </View>
                  ))}
                </View>
                {cursor && !bulkLoading ? (
                  <Pressable onPress={() => void loadMore()} style={styles.loadMore}>
                    {loadingMore ? (
                      <ActivityIndicator color={colors.black} size="small" />
                    ) : (
                      <T w="semibold" size={13}>
                        Load more events
                      </T>
                    )}
                  </Pressable>
                ) : null}
              </>
            ) : bulkLoading ? (
              <View style={{ paddingVertical: 70, alignItems: 'center' }}>
                <ActivityIndicator color={colors.black} />
                <T w="medium" size={13} color={colors.muted} style={{ marginTop: 12 }}>
                  Checking every event…
                </T>
              </View>
            ) : (
              <View style={{ paddingVertical: 70, paddingHorizontal: 24 }}>
                <T w="medium" size={15} color={colors.muted} center>
                  {searchActive || categoryFilterActive
                    ? `No events match ${
                        searchActive ? `“${query.trim()}”` : 'the selected filters'
                      }${city ? ` in ${city}` : ''}.`
                    : 'No events found matching current criteria.'}
                </T>
              </View>
            )}
          </>
        )}

        <View style={{ marginTop: 40, paddingHorizontal: 18 }}>
          <Pressable
            onPress={() => router.push('/pass' as never)}
            style={({ pressed }) => [styles.passBanner, pressed ? { opacity: 0.9 } : null]}
          >
            <Image source={IMAGES.ticpinBanner} style={styles.passImage} resizeMode="cover" />
          </Pressable>
        </View>
      </ScrollView>

      <LocationSheet visible={locationOpen} onClose={() => setLocationOpen(false)} />
      <ProfileSheet visible={profileOpen} onClose={() => setProfileOpen(false)} />
      {filterOpen ? (
        <FilterSheet
          visible
          onClose={() => setFilterOpen(false)}
          type="events"
          onApply={setFilters}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.white },
  header: { paddingHorizontal: 24, paddingBottom: 12 },
  divider: { height: 1, backgroundColor: colors.border },
  categoryScroller: { paddingHorizontal: 18, flexDirection: 'row', gap: 15, height: 2 * 120 + 15 },
  categoryTile: {
    width: 89,
    height: 120,
    borderRadius: 25,
    borderWidth: 1,
    borderColor: 'rgba(225,225,225,0.6)',
    alignItems: 'center',
    paddingTop: 15,
    overflow: 'visible',
  },
  categoryTileActive: { borderColor: colors.black, borderWidth: 1.5 },
  tileShadow: { position: 'absolute', left: 0, right: 0, bottom: 10, alignItems: 'center' },
  tileShadowInner: { width: 59, height: 11, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.1)' },
  tileIconWrap: { marginTop: 'auto', marginBottom: 20, width: '100%', alignItems: 'center' },
  tileIcon: { maxWidth: '70%', height: 50 },
  artistCircle: {
    width: 113,
    height: 113,
    borderRadius: 57,
    backgroundColor: colors.borderFaint,
    borderWidth: 1,
    borderColor: colors.borderFaint,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filtersRow: { paddingHorizontal: 18, gap: 10, alignItems: 'center' },
  filterBtn: {
    height: 31,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.black,
    borderRadius: 9,
    flexDirection: 'row',
    alignItems: 'center',
  },
  retryBtn: {
    marginTop: 16,
    backgroundColor: colors.black,
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 999,
  },
  grid: { marginTop: 18, paddingHorizontal: 8, flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  gridCell: { width: '48.5%' },
  notice: {
    marginTop: 16,
    marginHorizontal: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bgGray,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  inlineError: {
    marginTop: 16,
    marginHorizontal: 18,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderHair,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  inlineRetry: {
    marginTop: 10,
    backgroundColor: colors.black,
    paddingHorizontal: 18,
    paddingVertical: 7,
    borderRadius: 999,
  },
  loadMore: {
    marginTop: 22,
    alignSelf: 'center',
    borderWidth: 1,
    borderColor: colors.black,
    borderRadius: 999,
    paddingHorizontal: 24,
    paddingVertical: 10,
  },
  passBanner: {
    width: '100%',
    maxWidth: 340,
    aspectRatio: 3 / 1,
    borderRadius: 12,
    overflow: 'hidden',
    alignSelf: 'center',
  },
  passImage: { width: '100%', height: '100%' },
});
