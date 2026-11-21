import { useRouter } from 'expo-router';
import { Flame, Heart } from 'lucide-react-native';
import React from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import type { EventModel } from '../../lib/api/models';
import { imgSource } from '../../lib/images';
import { formatShortDate, formatTime12h } from '../../lib/format';
import { useApp } from '../../store/AppContext';
import { colors } from '../../theme';
import { FestivalPoster } from '../ui/FestivalPoster';
import { T } from '../ui/Text';

export function eventRoute(event: EventModel): string {
  return `/events/${encodeURIComponent(event.slug || event.id)}`;
}

function useEventLike(event: EventModel) {
  const router = useRouter();
  const { session, isLiked, toggleLike } = useApp();
  const liked = isLiked('event', event.id);

  const onPress = () => {
    if (!session) {
      router.push({
        pathname: '/login',
        params: { redirect: eventRoute(event) },
      });
      return;
    }
    void toggleLike('event', event.id);
  };

  return { liked, onPress };
}

function PriceLine({ event, size = 12 }: { event: EventModel; size?: number }) {
  const soldOut = event.is_sold_out;
  return (
    <T
      w={soldOut ? 'bold' : 'regular'}
      size={size}
      color={soldOut ? '#DC2626' : colors.muted}
      style={{ marginTop: 3 }}
    >
      {soldOut ? 'Sold out' : event.price_starts_from > 0 ? `Starts from ₹${event.price_starts_from}` : 'Free entry'}
    </T>
  );
}

/** Tall poster card used by the home carousel. */
export function EventPosterCard({ event, width = 280 }: { event: EventModel; width?: number }) {
  const router = useRouter();
  const { liked, onPress } = useEventLike(event);
  const poster = imgSource(event.portrait_image_url || event.landscape_image_url);

  return (
    <Pressable
      onPress={() => router.push(eventRoute(event) as never)}
      style={({ pressed }) => [
        styles.posterCard,
        { width },
        pressed ? { opacity: 0.94, transform: [{ scale: 0.985 }] } : null,
      ]}
    >
      <View style={styles.posterImageWrap}>
        {poster ? (
          <Image source={poster} style={styles.fill} resizeMode="cover" />
        ) : (
          <FestivalPoster compact />
        )}
      </View>

      <View style={styles.posterBody}>
        <T w="medium" size={12} color={colors.purple} style={{ marginBottom: 2 }}>
          {formatShortDate(event.date)}
          {event.time ? ` | ${formatTime12h(event.time)}` : ''}
        </T>
        <T w="medium" size={18} style={{ lineHeight: 22, paddingRight: 40 }} numberOfLines={2}>
          {event.name}
        </T>
        <T
          w="regular"
          size={12}
          color={colors.muted}
          numberOfLines={1}
          style={{ marginTop: 3 }}
        >
          {event.venue_name || event.city || 'Venue TBA'}
        </T>
        <PriceLine event={event} />

        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={liked ? 'Remove from Ticlists' : 'Save to Ticlists'}
          style={({ pressed }) => [
            styles.likeBadge,
            { backgroundColor: liked ? colors.red : colors.bgImage },
            pressed ? { transform: [{ scale: 0.9 }] } : null,
          ]}
          hitSlop={6}
        >
          <Flame
            size={16}
            color={liked ? colors.white : '#1A1A1A'}
            fill={liked ? colors.white : 'transparent'}
          />
        </Pressable>
      </View>
    </Pressable>
  );
}

/** Two-column grid card used on the events listing screen. */
export function EventGridCard({ event, style }: { event: EventModel; style?: never }) {
  const router = useRouter();
  const { liked, onPress } = useEventLike(event);
  const poster = imgSource(event.portrait_image_url || event.landscape_image_url);
  const soldOut = event.is_sold_out;

  return (
    <Pressable
      onPress={() => router.push(eventRoute(event) as never)}
      style={({ pressed }) => [styles.gridCard, style, pressed ? { opacity: 0.95 } : null]}
    >
      <View style={styles.gridImageWrap}>
        {poster ? (
          <Image source={poster} style={styles.fill} resizeMode="cover" />
        ) : (
          <FestivalPoster compact />
        )}

        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={liked ? 'Remove from Ticlists' : 'Save to Ticlists'}
          style={({ pressed }) => [
            styles.gridLike,
            pressed ? { transform: [{ scale: 0.9 }] } : null,
          ]}
          hitSlop={6}
        >
          <Heart
            size={16}
            color={liked ? '#E11D48' : '#1A1A1A'}
            fill={liked ? '#E11D48' : 'transparent'}
          />
        </Pressable>
      </View>

      <View style={styles.gridBody}>
        <View>
          <T w="bold" size={13} style={{ lineHeight: 16 }} numberOfLines={2}>
            {event.name}
          </T>
          <T w="semibold" size={12} color={colors.purple} style={{ marginTop: 4 }}>
            {formatShortDate(event.date)}
            {event.time ? ` | ${formatTime12h(event.time)}` : ''}
          </T>
        </View>

        <View style={styles.gridFooter}>
          <T w="semibold" size={11} color={colors.muted} numberOfLines={1} style={{ maxWidth: 80 }}>
            {event.city ?? ''}
          </T>
          <T w="bold" size={12} color={soldOut ? '#DC2626' : colors.black} style={{ flexShrink: 0 }}>
            {soldOut ? 'SOLD OUT' : event.price_starts_from > 0 ? `₹${event.price_starts_from}` : 'FREE'}
          </T>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%' },
  posterCard: {
    backgroundColor: colors.white,
    borderRadius: 15,
    borderWidth: 0.5,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  posterImageWrap: {
    width: '100%',
    aspectRatio: 3 / 4,
    backgroundColor: colors.bgPurple,
    overflow: 'hidden',
  },
  posterBody: { padding: 14, backgroundColor: colors.white, position: 'relative' },
  likeBadge: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridCard: {
    backgroundColor: colors.white,
    borderRadius: 15,
    borderWidth: 0.5,
    borderColor: colors.black,
    overflow: 'hidden',
    flex: 1,
  },
  gridImageWrap: {
    width: '100%',
    aspectRatio: 175 / 200,
    backgroundColor: colors.bgImage,
    overflow: 'hidden',
  },
  gridLike: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: 'rgba(228,228,228,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridBody: { padding: 12, flex: 1, justifyContent: 'space-between' },
  gridFooter: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#F3F4F6',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
