import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { AtSign, Camera, Globe, PlayCircle } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EventPosterCard } from '../components/cards/EventCards';
import { PlayNearYouCard } from '../components/cards/VenueCards';
import { LocationSheet } from '../components/modals/LocationSheet';
import { ProfileSheet } from '../components/modals/ProfileSheet';
import { AppHeader } from '../components/ui/AppHeader';
import { Carousel } from '../components/ui/Carousel';
import { SearchBar } from '../components/ui/SearchBar';
import { T } from '../components/ui/Text';
import { IMAGES } from '../data/images';
import { fetchHome } from '../lib/api/endpoints';
import { imgSource } from '../lib/images';
import { useQuery } from '../lib/useQuery';
import { colors } from '../theme';

const CATEGORY_TILES = [
  { label: 'EVENTS', image: IMAGES.catEvents, gradientFrom: '#FFFFFF', gradientTo: '#866BFF', path: '/events', radius: 30 },
  { label: 'PLAY', image: IMAGES.catPickleball, gradientFrom: '#FFFFFF', gradientTo: '#E7C200', path: '/play', radius: 30 },
];

export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [locationOpen, setLocationOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const { data, loading, error, retry } = useQuery((signal) => fetchHome(signal), []);

  const events = useMemo(() => data?.events ?? [], [data]);
  const plays = useMemo(() => data?.plays ?? [], [data]);

  // `/api/mobile/home` has no artist list, so the strip is derived from the
  // artists credited on the events it returns — not a ranked artist directory.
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
        contentContainerStyle={{ paddingTop: insets.top + 24, paddingBottom: 0 }}
      >
        <View style={styles.header}>
          <AppHeader
            onOpenLocation={() => setLocationOpen(true)}
            onOpenProfile={() => setProfileOpen(true)}
            style={{ marginBottom: 38 }}
          />

          <SearchBar style={{ marginBottom: 30 } as never} events={events} plays={plays} />

          <View style={styles.divider} />

          <View style={styles.categoryRow}>
            {CATEGORY_TILES.map((tile) => (
              <Pressable
                key={tile.label}
                onPress={() => router.push(tile.path as never)}
                style={({ pressed }) => [
                  styles.categoryPressable,
                  pressed ? { transform: [{ scale: 0.96 }] } : null,
                ]}
              >
                <LinearGradient
                  colors={[tile.gradientFrom, tile.gradientFrom, tile.gradientTo]}
                  locations={[0, 0.49, 1]}
                  style={[styles.categoryTile, { borderRadius: tile.radius }]}
                >
                  <Image source={tile.image} style={styles.categoryImage} resizeMode="contain" />
                  <T w="medium" size={15} upper style={{ letterSpacing: -0.2 }}>
                    {tile.label}
                  </T>
                </LinearGradient>
              </Pressable>
            ))}
          </View>
        </View>

        {loading ? (
          <View style={styles.stateBox}>
            <ActivityIndicator color={colors.black} />
            <T w="medium" size={13} color={colors.muted} style={{ marginTop: 12 }}>
              Loading what&apos;s on…
            </T>
          </View>
        ) : error ? (
          <View style={styles.stateBox}>
            <T w="medium" size={14} color={colors.muted} center>
              {error}
            </T>
            <Pressable onPress={retry} style={styles.retryBtn}>
              <T w="semibold" size={13} color={colors.white}>
                Try again
              </T>
            </Pressable>
          </View>
        ) : (
          <View style={styles.main}>
            <View style={styles.section}>
              <T w="medium" size={20} center upper style={styles.sectionTitle}>
                Hot right now
              </T>
              {events.length === 0 ? (
                <T w="medium" size={13} color={colors.muted} center style={{ paddingVertical: 24 }}>
                  No events are live right now.
                </T>
              ) : events.length === 1 ? (
                <View style={{ alignItems: 'center', paddingVertical: 24 }}>
                  <EventPosterCard event={events[0]} width={280} />
                </View>
              ) : (
                <Carousel
                  data={events.slice(0, 8)}
                  cardWidth={280}
                  gap={24}
                  padding={24}
                  maxScale={1.1}
                  minScale={1.0}
                  verticalPadding={16}
                  renderItem={(event) => <EventPosterCard event={event} />}
                />
              )}
            </View>

            {artists.length > 0 ? (
              <View style={styles.section}>
                <T w="medium" size={20} center upper style={styles.sectionTitle}>
                  Artists at these events
                </T>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ paddingHorizontal: 24, gap: 20 }}
                >
                  {artists.map((artist) => {
                    const photo = imgSource(artist.image);
                    return (
                      <Pressable
                        key={artist.name}
                        onPress={() => router.push(`/artists/${encodeURIComponent(artist.name)}` as never)}
                        style={({ pressed }) => [
                          { width: 138 },
                          pressed ? { transform: [{ scale: 0.96 }] } : null,
                        ]}
                      >
                        <View style={styles.artistImageWrap}>
                          {photo ? (
                            <Image source={photo} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
                          ) : (
                            <View style={styles.artistFallback}>
                              <T w="bold" size={36} color={colors.white} upper>
                                {artist.name.charAt(0)}
                              </T>
                            </View>
                          )}
                        </View>
                        <T
                          w="medium"
                          size={15}
                          center
                          upper
                          numberOfLines={1}
                          style={{ marginTop: 12, letterSpacing: -0.2 }}
                        >
                          {artist.name}
                        </T>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}

            <View style={styles.section}>
              <T w="medium" size={20} center upper style={styles.sectionTitle}>
                Play near you
              </T>
              {plays.length === 0 ? (
                <T w="medium" size={13} color={colors.muted} center style={{ paddingVertical: 24 }}>
                  No venues are available right now.
                </T>
              ) : plays.length === 1 ? (
                <View style={{ alignItems: 'center', paddingVertical: 8 }}>
                  <PlayNearYouCard venue={plays[0]} />
                </View>
              ) : (
                <Carousel
                  data={plays.slice(0, 8)}
                  cardWidth={326}
                  gap={24}
                  padding={24}
                  maxScale={1.05}
                  minScale={1.0}
                  minOpacity={0.8}
                  verticalPadding={8}
                  renderItem={(venue) => <PlayNearYouCard venue={venue} />}
                />
              )}
            </View>

            <Pressable
              onPress={() => router.push('/ticpass' as never)}
              style={({ pressed }) => [styles.passBanner, pressed ? { opacity: 0.92 } : null]}
            >
              <Image source={IMAGES.ticpinBanner} style={styles.passImage} resizeMode="cover" />
            </Pressable>
          </View>
        )}

        <View style={styles.footer}>
          <Image source={IMAGES.logo} style={styles.footerLogo} resizeMode="contain" />

          <View style={styles.footerLinks}>
            <Pressable onPress={() => router.push('/terms' as never)}>
              <T w="medium" size={15} color={colors.white}>
                Terms &amp; Conditions
              </T>
            </Pressable>
            <Pressable onPress={() => router.push('/privacy' as never)}>
              <T w="medium" size={15} color={colors.white}>
                Privacy Policy
              </T>
            </Pressable>
            <Pressable onPress={() => router.push('/contact' as never)}>
              <T w="medium" size={15} color={colors.white}>
                Contact Us
              </T>
            </Pressable>
          </View>

          <View style={styles.footerDivider} />

          <T w="medium" size={11} color={colors.muted} center style={{ lineHeight: 17, marginBottom: 28 }}>
            By accessing this page, you confirm that you have read, understood, and agreed to our
            Terms of Service, Cookie Policy, Privacy Policy, and Content Guidelines. All rights
            reserved.
          </T>

          <View style={styles.socialRow}>
            <Globe size={24} color={colors.white} />
            <Camera size={24} color={colors.white} />
            <AtSign size={24} color={colors.white} />
            <PlayCircle size={24} color={colors.white} />
          </View>
        </View>
      </ScrollView>

      <LocationSheet visible={locationOpen} onClose={() => setLocationOpen(false)} />
      <ProfileSheet visible={profileOpen} onClose={() => setProfileOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.white },
  header: { paddingHorizontal: 24, paddingBottom: 16 },
  divider: { height: 1, backgroundColor: colors.border, marginTop: -20, marginBottom: 24 },
  categoryRow: { flexDirection: 'row', gap: 16, paddingHorizontal: 4 },
  categoryPressable: { flex: 1 },
  categoryTile: {
    width: '100%',
    aspectRatio: 106 / 125,
    borderWidth: 1,
    borderColor: colors.borderFaint,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
  },
  categoryImage: { width: '60%', height: '60%' },
  stateBox: { paddingVertical: 64, paddingHorizontal: 32, alignItems: 'center' },
  retryBtn: {
    marginTop: 16,
    backgroundColor: colors.black,
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 999,
  },
  main: { marginTop: 44, paddingBottom: 44, gap: 56 },
  section: { width: '100%' },
  sectionTitle: { letterSpacing: 0.6, marginBottom: 26 },
  artistImageWrap: {
    width: 138,
    height: 146,
    borderRadius: 13,
    backgroundColor: '#F4F4F5',
    overflow: 'hidden',
  },
  artistFallback: { flex: 1, backgroundColor: colors.purplePale, alignItems: 'center', justifyContent: 'center' },
  offersBannerWrap: { paddingHorizontal: 24 },
  offersBanner: {
    height: 109,
    borderRadius: 15,
    padding: 20,
    justifyContent: 'center',
  },
  passBanner: { marginHorizontal: 24, height: 120, borderRadius: 15, overflow: 'hidden' },
  passImage: { width: '100%', height: '100%' },
  footer: {
    backgroundColor: '#212121',
    paddingHorizontal: 32,
    paddingVertical: 40,
    alignItems: 'center',
  },
  footerLogo: { height: 32, width: 120, marginBottom: 24, tintColor: colors.white },
  footerLinks: { alignItems: 'center', gap: 16, marginBottom: 30 },
  footerDivider: { width: '100%', height: 0.5, backgroundColor: colors.muted, marginBottom: 28 },
  socialRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
});
