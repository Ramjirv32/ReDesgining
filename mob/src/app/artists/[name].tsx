import { useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EventGridCard } from '../../components/cards/EventCards';
import { EmptyState } from '../../components/ui/Bits';
import { T } from '../../components/ui/Text';
import { fetchEvents } from '../../lib/api/endpoints';
import type { EventModel } from '../../lib/api/models';
import { imgSource } from '../../lib/images';
import { messageFor } from '../../lib/useQuery';
import { colors } from '../../theme';

const PAGE_SIZE = 20;

/** Picks the artist row for the profile header out of the loaded events. */
function findArtist(events: EventModel[], artistName: string) {
  const target = artistName.trim().toLowerCase();
  const all = events.flatMap((event) => event.artists);
  return (
    all.find((artist) => artist.name.trim().toLowerCase() === target) ??
    all.find((artist) => artist.name.trim().toLowerCase().includes(target))
  );
}

export default function ArtistScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { name } = useLocalSearchParams<{ name: string }>();
  const artistName = decodeURIComponent(String(name ?? '')).trim();

  const [events, setEvents] = useState<EventModel[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      setMoreError(null);
      try {
        // The backend filters `artists.name ILIKE '%<artist>%'` server-side, so
        // this page pages through the artist's events instead of scanning a
        // capped slice of the whole catalogue.
        const page = await fetchEvents({ artist: artistName, limit: PAGE_SIZE }, signal);
        setEvents(page.items);
        setCursor(page.nextCursor);
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        setError(messageFor(err));
        setEvents([]);
        setCursor(null);
      } finally {
        setLoading(false);
      }
    },
    [artistName],
  );

  useEffect(() => {
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async fetch updates state after await
    void load(controller.signal);
    return () => controller.abort();
  }, [load, attempt]);

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const page = await fetchEvents({ artist: artistName, limit: PAGE_SIZE, after: cursor });
      setEvents((prev) => [...prev, ...page.items]);
      setCursor(page.nextCursor);
    } catch (err) {
      setMoreError(messageFor(err));
    } finally {
      setLoadingMore(false);
    }
  };

  const photo = imgSource(findArtist(events, artistName)?.image_url);

  // The endpoint returns no total, so the count is only exact once every page
  // has been loaded; until then it is labelled as a lower bound.
  const countLabel = cursor
    ? `${events.length}+ ${events.length === 1 ? 'event' : 'events'} on Ticpin`
    : `${events.length} ${events.length === 1 ? 'event' : 'events'} on Ticpin`;

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/events' as never))}
          hitSlop={8}
        >
          <ChevronLeft size={22} color={colors.black} />
        </Pressable>
        <T w="medium" size={17} style={{ marginLeft: 8 }} numberOfLines={1}>
          Artist
        </T>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 20, paddingBottom: 40 }}
      >
        <View style={{ alignItems: 'center', marginBottom: 28 }}>
          <View style={styles.avatar}>
            {photo ? (
              <Image source={photo} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
            ) : (
              <T w="bold" size={40} color={colors.white} upper>
                {artistName.charAt(0)}
              </T>
            )}
          </View>
          <T w="semibold" size={22} center upper style={{ marginTop: 14 }}>
            {artistName}
          </T>
          {!loading && !error && events.length > 0 ? (
            <T w="medium" size={13} color={colors.muted} center style={{ marginTop: 4 }}>
              {countLabel}
            </T>
          ) : null}
        </View>

        {loading ? (
          <View style={{ paddingVertical: 48, alignItems: 'center' }}>
            <ActivityIndicator color={colors.black} />
            <T w="medium" size={13} color={colors.muted} style={{ marginTop: 12 }}>
              Loading events…
            </T>
          </View>
        ) : error ? (
          <View style={{ paddingVertical: 40, alignItems: 'center' }}>
            <T w="medium" size={14} color={colors.muted} center>
              {error}
            </T>
            <Pressable onPress={() => setAttempt((value) => value + 1)} style={styles.retryBtn}>
              <T w="semibold" size={13} color={colors.white}>
                Try again
              </T>
            </Pressable>
          </View>
        ) : events.length > 0 ? (
          <>
            <View style={styles.grid}>
              {events.map((event) => (
                <View key={event.id} style={styles.gridCell}>
                  <EventGridCard event={event} />
                </View>
              ))}
            </View>

            {moreError ? (
              <View style={{ paddingVertical: 20, alignItems: 'center' }}>
                <T w="medium" size={13} color={colors.muted} center>
                  {moreError}
                </T>
                <Pressable onPress={() => void loadMore()} style={{ marginTop: 10 }}>
                  <T w="semibold" size={13} color={colors.purple}>
                    Try again
                  </T>
                </Pressable>
              </View>
            ) : cursor ? (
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
        ) : (
          <EmptyState
            title="No upcoming events"
            body={`${artistName} has no upcoming events on Ticpin right now. Check back soon!`}
            actionLabel="Explore events"
            onAction={() => router.replace('/events' as never)}
          />
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.white },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingBottom: 12 },
  avatar: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: '#27272A',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  gridCell: { width: '48%' },
  retryBtn: {
    marginTop: 16,
    backgroundColor: colors.black,
    paddingHorizontal: 22,
    paddingVertical: 10,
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
});
