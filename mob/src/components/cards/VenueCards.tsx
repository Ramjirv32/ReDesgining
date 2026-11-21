import { useRouter } from 'expo-router';
import React from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import type { PlayModel } from '../../lib/api/models';
import { imgSource } from '../../lib/images';
import { useApp } from '../../store/AppContext';
import { colors } from '../../theme';
import { T } from '../ui/Text';

export function playRoute(play: PlayModel): string {
  return `/play/${encodeURIComponent(play.name)}`;
}

function coverFor(play: PlayModel) {
  return imgSource(play.landscape_image_url || play.portrait_image_url || play.gallery_urls?.[0]);
}

export function PlayNearYouCard({ venue, width = 326 }: { venue: PlayModel; width?: number }) {
  const router = useRouter();
  const { session } = useApp();
  const cover = coverFor(venue);

  return (
    <Pressable
      onPress={() => router.push(playRoute(venue) as never)}
      style={({ pressed }) => [styles.playCard, { width }, pressed ? { opacity: 0.95 } : null]}
    >
      <View style={styles.playImageWrap}>
        {cover ? (
          <Image source={cover} style={styles.fill} resizeMode="cover" />
        ) : (
          <View style={styles.imageFallback}>
            <T w="bold" size={12} color={colors.muted} upper style={{ letterSpacing: 2 }}>
              Turf image
            </T>
          </View>
        )}
      </View>

      <View style={styles.playBody}>
        <View style={{ flex: 1 }}>
          <T w="medium" size={17} numberOfLines={1}>
            {venue.name}
          </T>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 3 }}>
            <T w="medium" size={10} color={colors.black}>
              {venue.city ?? 'Location'}
            </T>
          </View>
        </View>

        <Pressable
          onPress={() => {
            const target = `/play/${encodeURIComponent(venue.name)}/book`;
            if (!session) {
              router.push({ pathname: '/login', params: { redirect: target } });
              return;
            }
            router.push(target as never);
          }}
          style={({ pressed }) => [
            styles.bookSlotsBtn,
            pressed ? { transform: [{ scale: 0.96 }] } : null,
          ]}
        >
          <T w="condensedMedium" size={18} color={colors.white} upper>
            BOOK SLOTS
          </T>
        </Pressable>
      </View>
    </Pressable>
  );
}

export function PlayVenueCard({
  venue,
  variant = 'small',
}: {
  venue: PlayModel;
  variant?: 'small' | 'large';
}) {
  const router = useRouter();
  const isLarge = variant === 'large';
  const cover = coverFor(venue);

  return (
    <Pressable
      onPress={() => router.push(playRoute(venue) as never)}
      style={({ pressed }) => [
        isLarge ? styles.largeCard : styles.smallCard,
        pressed ? { opacity: 0.96 } : null,
      ]}
    >
      <View style={isLarge ? styles.largeImageWrap : styles.smallImageWrap}>
        {cover ? (
          <Image source={cover} style={styles.fill} resizeMode="cover" />
        ) : (
          <View style={styles.imageFallback}>
            <T w="bold" size={11} color={colors.muted} upper style={{ letterSpacing: 2 }}>
              Turf image
            </T>
          </View>
        )}
      </View>

      <View style={isLarge ? styles.largeBody : styles.smallBody}>
        <View style={{ flex: 1 }}>
          <T
            w="medium"
            size={24}
            numberOfLines={1}
            style={{ lineHeight: 28 }}
          >
            {venue.name}
          </T>
          <T
            w="medium"
            size={16}
            color={colors.muted}
            style={{ marginTop: 3 }}
            numberOfLines={1}
          >
            {venue.city ?? 'Location'}
          </T>
        </View>

        <View style={styles.cardFooterRow}>
          <View
            style={[
              styles.playOptionsPill,
              isLarge ? { paddingHorizontal: 14, height: 28 } : { paddingHorizontal: 12, height: 24 },
            ]}
          >
            <T w="medium" size={isLarge ? 14 : 10} color={colors.black}>
              Play options
            </T>
          </View>

          {venue.price_starts_from > 0 ? (
            <T w="bold" size={14} color={colors.black}>
              ₹{venue.price_starts_from}
            </T>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%' },
  imageFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F4F4F5',
  },
  playCard: {
    backgroundColor: colors.white,
    borderRadius: 15,
    borderWidth: 0.5,
    borderColor: colors.border,
    overflow: 'hidden',
    padding: 1,
  },
  playImageWrap: {
    width: '100%',
    aspectRatio: 326 / 182,
    borderTopLeftRadius: 19,
    borderTopRightRadius: 19,
    overflow: 'hidden',
    backgroundColor: '#F4F4F5',
  },
  hairline: { width: '100%', height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  playBody: {
    padding: 20,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderBottomLeftRadius: 19,
    borderBottomRightRadius: 19,
  },
  bookSlotsBtn: {
    height: 37,
    width: 83,
    backgroundColor: colors.black,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  inlineDot: {
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.muted,
    marginHorizontal: 5,
  },
  smallCard: {
    width: 262,
    height: 241,
    backgroundColor: colors.white,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: '#686868',
    overflow: 'hidden',
  },
  smallImageWrap: { height: 147, width: '100%', overflow: 'hidden' },
  smallBody: {
    padding: 14,
    backgroundColor: colors.white,
    flex: 1,
    justifyContent: 'space-between',
  },
  largeCard: {
    width: '100%',
    maxWidth: 366,
    height: 336,
    backgroundColor: colors.white,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: '#686868',
    overflow: 'hidden',
  },
  largeImageWrap: { height: 205, width: '100%', overflow: 'hidden' },
  largeBody: {
    padding: 18,
    flex: 1,
    backgroundColor: colors.white,
    justifyContent: 'space-between',
  },
  cardFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  playOptionsPill: {
    backgroundColor: '#D9D9D9',
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
