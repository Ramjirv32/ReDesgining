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

import { PlayVenueCard } from '../../components/cards/VenueCards';
import { FilterSheet, type FilterState } from '../../components/modals/FilterSheet';
import { LocationSheet } from '../../components/modals/LocationSheet';
import { ProfileSheet } from '../../components/modals/ProfileSheet';
import { AppHeader } from '../../components/ui/AppHeader';
import { Chip } from '../../components/ui/Bits';
import { SearchBar } from '../../components/ui/SearchBar';
import { T } from '../../components/ui/Text';
import { SPORTS_CATEGORIES } from '../../data/eventCategories';
import { IMAGES } from '../../data/images';
import { fetchPlays } from '../../lib/api/endpoints';
import type { PlayModel } from '../../lib/api/models';
import { messageFor } from '../../lib/useQuery';
import { colors } from '../../theme';

const CHIPS = [
  'All',
  'Cricket',
  'Pickleball',
  'Badminton',
  'Football',
  'Tennis',
  'Basketball',
];

export default function PlayScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [locationOpen, setLocationOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [filters, setFilters] = useState<FilterState>({});
  const [activeFilter, setActiveFilter] = useState('All');
  const [query, setQuery] = useState('');

  const [plays, setPlays] = useState<PlayModel[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const categoryParam = useMemo(() => {
    if (activeFilter === 'All') return '';
    return activeFilter;
  }, [activeFilter]);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const page = await fetchPlays({ category: categoryParam, limit: 20 }, signal);
        setPlays(page.items);
        setCursor(page.nextCursor);
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        setError(messageFor(err));
      } finally {
        setLoading(false);
      }
    },
    [categoryParam],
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
    try {
      const page = await fetchPlays({ category: categoryParam, limit: 20, after: cursor });
      setPlays((prev) => [...prev, ...page.items]);
      setCursor(page.nextCursor);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setLoadingMore(false);
    }
  };

  const filtered = useMemo(() => {
    let result = plays;

    if (query.trim()) {
      const q = query.toLowerCase();
      result = result.filter(
        (play) =>
          play.name.toLowerCase().includes(q) ||
          (play.city ?? '').toLowerCase().includes(q) ||
          (play.category ?? '').toLowerCase().includes(q),
      );
    }

    if (filters.sports?.length) {
      result = result.filter((play) =>
        filters.sports.map((sport) => sport.toLowerCase()).includes((play.category ?? '').toLowerCase()),
      );
    }
    if (filters.play_sort?.includes('Price : Low to High')) {
      result = [...result].sort((a, b) => a.price_starts_from - b.price_starts_from);
    } else if (filters.play_sort?.includes('Price : High to Low')) {
      result = [...result].sort((a, b) => b.price_starts_from - a.price_starts_from);
    }

    return result;
  }, [plays, query, filters]);

  const grouped = useMemo(() => {
    const groups: Record<string, PlayModel[]> = {};
    filtered.forEach((play) => {
      const key = (play.category ?? 'Other').toUpperCase();
      if (!groups[key]) groups[key] = [];
      groups[key].push(play);
    });
    return groups;
  }, [filtered]);

  return (
    <View style={styles.root}>
      <LinearGradient
        colors={['#FFF9E0', '#FFFFFF', '#FFFFFF']}
        locations={[0, 0.35, 1]}
        style={StyleSheet.absoluteFill}
      />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: insets.top + 24, paddingBottom: 40 }}
      >
        <View style={styles.header}>
          <AppHeader
            showChevron
            avatarSize={42}
            onOpenLocation={() => setLocationOpen(true)}
            onOpenProfile={() => setProfileOpen(true)}
            style={{ marginBottom: 36 }}
          />
          <SearchBar style={{ marginBottom: 30 } as never} plays={plays} onQueryChange={setQuery} />
          <View style={styles.divider} />
        </View>

        <View style={{ paddingHorizontal: 18 }}>
          <T w="medium" size={20} style={{ marginBottom: 22 }}>
            Explore Sports
          </T>

          <View style={styles.sportsGrid}>
            {SPORTS_CATEGORIES.map((sport) => {
              const isSelected = activeFilter.toLowerCase() === sport.name.toLowerCase();
              return (
                <Pressable
                  key={sport.name}
                  onPress={() => setActiveFilter(isSelected ? 'All' : sport.name)}
                  style={{ alignItems: 'center' }}
                >
                  <LinearGradient
                    colors={['#FFFFFF', '#FFFFFF', '#E7C200']}
                    locations={[0, 0.45, 1.4]}
                    style={[styles.sportTile, isSelected ? styles.sportTileActive : null]}
                  >
                    <T w="medium" size={10} style={{ letterSpacing: -0.2 }}>
                      {sport.name}
                    </T>
                    <View style={styles.sportShadow}>
                      <View style={styles.sportShadowInner} />
                    </View>
                    <View style={styles.sportIconWrap}>
                      <Image
                        source={sport.image}
                        style={[
                          {
                            width: sport.name === 'Football' ? 88 : 66,
                            height: sport.name === 'Football' ? 88 : 66,
                          },
                          sport.name === 'Badminton' ? { transform: [{ rotate: '12.48deg' }] } : null,
                        ]}
                        resizeMode="contain"
                      />
                    </View>
                  </LinearGradient>
                </Pressable>
              );
            })}
          </View>
        </View>

        {loading ? (
          <View style={{ paddingVertical: 60, alignItems: 'center' }}>
            <ActivityIndicator color={colors.black} />
            <T w="medium" size={13} color={colors.muted} style={{ marginTop: 12 }}>
              Loading venues…
            </T>
          </View>
        ) : error ? (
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
            <View style={{ marginTop: 36, gap: 40 }}>
              {Object.entries(grouped).map(([sport, venues]) =>
                venues.length === 0 ? null : (
                  <View key={sport}>
                    <T w="medium" size={15} center upper style={{ marginBottom: 18, letterSpacing: 0.3 }}>
                      {sport} court near you
                    </T>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={{ paddingHorizontal: 18, gap: 16 }}
                    >
                      {venues.map((venue) => (
                        <PlayVenueCard key={venue.id} venue={venue} variant="small" />
                      ))}
                    </ScrollView>
                  </View>
                ),
              )}
            </View>

            <View style={{ marginTop: 48, paddingHorizontal: 18 }}>
              <T w="medium" size={20} upper style={{ marginBottom: 20 }}>
                All Sports Venues
              </T>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8, paddingBottom: 14 }}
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

              {filtered.length > 0 ? (
                <View style={{ gap: 22, marginTop: 8, alignItems: 'center' }}>
                  {filtered.map((venue) => (
                    <PlayVenueCard key={venue.id} venue={venue} variant="large" />
                  ))}
                </View>
              ) : (
                <View style={{ paddingVertical: 60 }}>
                  <T w="medium" size={15} color={colors.muted} center>
                    No venues found matching the criteria.
                  </T>
                </View>
              )}

              {cursor ? (
                <Pressable onPress={() => void loadMore()} style={styles.loadMore}>
                  {loadingMore ? (
                    <ActivityIndicator color={colors.black} size="small" />
                  ) : (
                    <T w="semibold" size={13}>
                      Load more venues
                    </T>
                  )}
                </Pressable>
              ) : null}
            </View>
          </>
        )}

        <View style={{ marginTop: 32, paddingHorizontal: 18 }}>
          <Pressable
            onPress={() => router.push('/pass' as never)}
            style={({ pressed }) => [styles.passBanner, pressed ? { opacity: 0.9 } : null]}
          >
            <Image source={IMAGES.ticpinBanner} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
          </Pressable>
        </View>
      </ScrollView>

      <LocationSheet visible={locationOpen} onClose={() => setLocationOpen(false)} />
      <ProfileSheet visible={profileOpen} onClose={() => setProfileOpen(false)} />
      {filterOpen ? (
        <FilterSheet visible onClose={() => setFilterOpen(false)} type="play" onApply={setFilters} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.white },
  header: { paddingHorizontal: 24, paddingBottom: 12 },
  divider: { height: 1, backgroundColor: colors.border, marginTop: -20, marginBottom: 24 },
  sportsGrid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 25, rowGap: 16 },
  sportTile: {
    width: 89,
    height: 120,
    borderRadius: 25,
    borderWidth: 1,
    borderColor: 'rgba(225,225,225,0.6)',
    alignItems: 'center',
    paddingTop: 12,
    overflow: 'visible',
  },
  sportTileActive: { borderColor: colors.black, borderWidth: 1.5 },
  sportIconWrap: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  sportShadow: { position: 'absolute', left: 0, right: 0, bottom: 4, alignItems: 'center' },
  sportShadowInner: { width: 59, height: 11, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.1)' },
  retryBtn: {
    marginTop: 16,
    backgroundColor: colors.black,
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 999,
  },
  filterBtn: {
    height: 31,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.black,
    borderRadius: 9,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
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
});
