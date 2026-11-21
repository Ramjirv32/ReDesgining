import { useRouter } from 'expo-router';
import { Heart, PlayCircle } from 'lucide-react-native';
import React, { useState } from 'react';
import { ActivityIndicator, Dimensions, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EventPosterCard } from '../components/cards/EventCards';
import { EmptyState } from '../components/ui/Bits';
import { useRequireAuth } from '../components/auth/AuthGuard';
import { T } from '../components/ui/Text';
import { fetchAllEvents, fetchAllPlays } from '../lib/api/endpoints';
import { imgSource } from '../lib/images';
import { useQuery } from '../lib/useQuery';
import { useApp } from '../store/AppContext';
import { colors } from '../theme';

type Category = 'events' | 'play';

export default function TiclistsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isAuthorized } = useRequireAuth('/ticlists');
  const { session, likes, toggleLike } = useApp();
  const [tab, setTab] = useState<Category>('events');

  const { data: eventsData, loading: eventsLoading, error: eventsError, retry: retryEvents } =
    useQuery((signal) => fetchAllEvents({ limit: 100 }, signal), [session?.id], {
      enabled: Boolean(isAuthorized && session),
    });
  const { data: playsData, loading: playsLoading, error: playsError, retry: retryPlays } =
    useQuery((signal) => fetchAllPlays({ limit: 100 }, signal), [session?.id], {
      enabled: Boolean(isAuthorized && session),
    });

  if (!isAuthorized) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.black} />
      </View>
    );
  }


  const likedEvents = (eventsData ?? []).filter((event) => likes.events.includes(event.id));
  const likedPlay = (playsData ?? []).filter((play) => likes.play.includes(play.id));
  const isLoading = tab === 'events' ? eventsLoading : playsLoading;
  const loadError = tab === 'events' ? eventsError : playsError;
  const retryCurrent = tab === 'events' ? retryEvents : retryPlays;

  const remove = (type: Category, id: string) => {
    void toggleLike(type, id);
  };

  const empty = (
    <EmptyState
      title="Your list is empty"
      body="Items you like will appear here. Start exploring to build your Ticlist!"
      actionLabel="Explore Now"
      onAction={() => router.replace('/')}
      icon={<Heart size={32} color="#D4D4D8" />}
    />
  );

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <T w="semibold" size={18}>
          Ticlists
        </T>
      </View>

      <View style={styles.tabsRow}>
        {(['events', 'play'] as Category[]).map((item) => (
          <Pressable key={item} onPress={() => setTab(item)} style={styles.tab}>
            <T
              w="semibold"
              size={15}
              color={tab === item ? colors.black : '#A1A1AA'}
              style={{ textTransform: 'capitalize' }}
            >
              {item}
            </T>
            {tab === item ? <View style={styles.tabIndicator} /> : null}
          </Pressable>
        ))}
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 24, gap: 24, paddingBottom: 60 }}
      >
        {isLoading ? (
          <View style={{ paddingVertical: 60, alignItems: 'center' }}>
            <ActivityIndicator color={colors.black} />
            <T w="medium" size={13} color={colors.muted} style={{ marginTop: 12 }}>
              Loading your Ticlists…
            </T>
          </View>
        ) : loadError ? (
          <View style={{ paddingVertical: 56, paddingHorizontal: 24, alignItems: 'center' }}>
            <T w="medium" size={14} color={colors.muted} center>
              {loadError}
            </T>
            <Pressable
              onPress={retryCurrent}
              style={{
                marginTop: 16,
                backgroundColor: colors.black,
                paddingHorizontal: 22,
                paddingVertical: 10,
                borderRadius: 999,
              }}
            >
              <T w="semibold" size={13} color={colors.white}>
                Try again
              </T>
            </Pressable>
          </View>
        ) : tab === 'events' ? (
          likedEvents.length > 0 ? (
            likedEvents.map((event) => (
              <EventPosterCard key={event.id} event={event} width={Dimensions.get('window').width - 48} />
            ))
          ) : (
            empty
          )
        ) : null}

        {tab === 'play'
          ? likedPlay.length > 0
            ? likedPlay.map((venue) => (
                <Pressable
                  key={venue.id}
                  onPress={() => router.push(`/play/${encodeURIComponent(venue.name)}` as never)}
                  style={({ pressed }) => [styles.venueCard, pressed ? { opacity: 0.95 } : null]}
                >
                  <View style={styles.venueImageWrap}>
                    <Image
                      source={imgSource(venue.landscape_image_url || venue.portrait_image_url)}
                      style={{ width: '100%', height: '100%' }}
                      resizeMode="cover"
                    />
                    <Pressable onPress={() => remove('play', venue.id)} style={styles.heartBadge}>
                      <Heart size={20} color="#EF4444" fill="#EF4444" />
                    </Pressable>
                  </View>
                  <View style={{ padding: 20 }}>
                    <T w="bold" size={18} upper style={{ marginBottom: 4 }}>
                      {venue.name}
                    </T>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <PlayCircle size={14} color="#71717A" />
                      <T w="medium" size={13} color="#71717A" numberOfLines={1}>
                        {venue.category}
                      </T>
                      <View style={styles.metaDot} />
                      <T w="medium" size={13} color="#71717A" numberOfLines={1}>
                        {venue.city}
                      </T>
                    </View>
                  </View>
                </Pressable>
              ))
            : empty
          : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.white },
  header: {
    paddingHorizontal: 24,
    paddingBottom: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E5E5',
  },
  tabsRow: {
    flexDirection: 'row',
    gap: 32,
    paddingHorizontal: 24,
    paddingTop: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F4F4F5',
  },
  tab: { paddingBottom: 12, alignItems: 'center' },
  tabIndicator: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.black,
  },
  venueCard: {
    backgroundColor: colors.white,
    borderRadius: 25,
    borderWidth: 1,
    borderColor: '#F4F4F5',
    overflow: 'hidden',
  },
  venueImageWrap: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: colors.bgImage,
  },
  heartBadge: {
    position: 'absolute',
    top: 16,
    right: 16,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaDot: { width: 3, height: 3, borderRadius: 2, backgroundColor: '#D4D4D8', marginHorizontal: 2 },
});
