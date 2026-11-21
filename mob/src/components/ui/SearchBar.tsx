import { useRouter } from 'expo-router';
import { Calendar, MapPin, PlayCircle, Search } from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import { Animated, Image, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import type { EventModel, PlayModel } from '../../lib/api/models';
import { imgSource } from '../../lib/images';
import { colors, fonts } from '../../theme';
import { T } from './Text';

type ResultType = 'event' | 'play';

interface SearchResult {
  id: string;
  name: string;
  type: ResultType;
  category?: string;
  location?: string;
  image?: string;
  route: string;
}

// Search runs over the items the screen already loaded, so the copy names that
// scope instead of implying the whole catalogue is searched.
const PLACEHOLDERS_BY_SCOPE = {
  all: ['these events', 'these venues'],
  events: ['these events'],
  plays: ['these venues'],
} as const;

type SearchScope = keyof typeof PLACEHOLDERS_BY_SCOPE;

const SCOPE_LABEL: Record<SearchScope, string> = {
  all: 'events and venues',
  events: 'events',
  plays: 'venues',
};

export function SearchBar({
  style,
  events = [],
  plays = [],
  onQueryChange,
}: {
  style?: never;
  events?: EventModel[];
  plays?: PlayModel[];
  onQueryChange?: (query: string) => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [placeholderIndex, setPlaceholderIndex] = useState(0);
  const [fade] = useState(() => new Animated.Value(1));

  const scope: SearchScope =
    events.length > 0 && plays.length === 0
      ? 'events'
      : plays.length > 0 && events.length === 0
        ? 'plays'
        : 'all';
  const placeholders = PLACEHOLDERS_BY_SCOPE[scope];

  const updateQuery = (value: string) => {
    setQuery(value);
    onQueryChange?.(value);
  };

  useEffect(() => {
    const interval = setInterval(() => {
      Animated.timing(fade, { toValue: 0, duration: 220, useNativeDriver: true }).start(() => {
        setPlaceholderIndex((prev) => (prev + 1) % placeholders.length);
        Animated.timing(fade, { toValue: 1, duration: 260, useNativeDriver: true }).start();
      });
    }, 3000);
    return () => clearInterval(interval);
  }, [fade, placeholders.length]);

  const catalogue = useMemo<SearchResult[]>(
    () => [
      ...events.map((event) => ({
        id: event.id,
        name: event.name,
        type: 'event' as const,
        category: event.category,
        location: event.venue_name ?? event.city,
        image: event.landscape_image_url,
        route: `/events/${encodeURIComponent(event.slug || event.id)}`,
      })),
      ...plays.map((play) => ({
        id: play.id,
        name: play.name,
        type: 'play' as const,
        category: play.category,
        location: play.city,
        image: play.landscape_image_url,
        route: `/play/${encodeURIComponent(play.name)}`,
      })),
    ],
    [events, plays],
  );

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return catalogue.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.category?.toLowerCase().includes(q) ||
        item.location?.toLowerCase().includes(q),
    );
  }, [query, catalogue]);

  const results = useMemo(() => matches.slice(0, 8), [matches]);

  const showResults = query.trim().length > 0;

  return (
    <View style={[styles.wrap, style]}>
      <View style={styles.bar}>
        <Search size={22} color={colors.mutedLight} />
        <TextInput
          value={query}
          onChangeText={updateQuery}
          style={styles.input}
          placeholder=""
          placeholderTextColor={colors.mutedLight}
          returnKeyType="search"
          autoCorrect={false}
        />
        {!query ? (
          <View style={styles.placeholder} pointerEvents="none">
            <T w="medium" size={15} color={colors.mutedLight}>
              Search for
            </T>
            <Animated.View style={{ opacity: fade, marginLeft: 4 }}>
              <T w="medium" size={15} color={colors.mutedLight}>
                {placeholders[placeholderIndex % placeholders.length]}
              </T>
            </Animated.View>
          </View>
        ) : null}
      </View>

      {showResults ? (
        <ScrollView style={styles.dropdown} nestedScrollEnabled keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {results.length > 0 ? (
            <>
              {results.map((result) => {
                const thumb = imgSource(result.image);
                return (
                  <Pressable
                    key={`${result.type}-${result.id}`}
                    onPress={() => {
                      updateQuery('');
                      router.push(result.route as never);
                    }}
                    style={({ pressed }) => [
                      styles.resultRow,
                      pressed ? { backgroundColor: colors.bgGray } : null,
                    ]}
                  >
                    <View style={styles.resultThumb}>
                      {thumb ? (
                        <Image source={thumb} style={styles.resultImage} resizeMode="cover" />
                      ) : (
                        <View style={styles.resultIcon}>
                          {result.type === 'event' ? (
                            <Calendar size={20} color={colors.muted} />
                          ) : (
                            <PlayCircle size={20} color={colors.muted} />
                          )}
                        </View>
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <T w="semibold" size={14} upper numberOfLines={1} style={{ letterSpacing: -0.2 }}>
                        {result.name}
                      </T>
                      <View style={styles.resultMeta}>
                        <T w="medium" size={11} color={colors.muted} upper style={{ letterSpacing: 0.6 }}>
                          {result.type}
                        </T>
                        {result.location ? (
                          <>
                            <View style={styles.metaDot} />
                            <MapPin size={10} color={colors.muted} />
                            <T
                              w="medium"
                              size={11}
                              color={colors.muted}
                              upper
                              numberOfLines={1}
                              style={{ marginLeft: 2, letterSpacing: 0.6, flex: 1 }}
                            >
                              {result.location}
                            </T>
                          </>
                        ) : null}
                      </View>
                    </View>
                  </Pressable>
                );
              })}
              <View style={styles.scopeNote}>
                <T w="medium" size={11} color={colors.mutedLight} center>
                  Showing {results.length} of {matches.length} matches in the {SCOPE_LABEL[scope]} on this
                  screen
                </T>
              </View>
            </>
          ) : (
            <View style={{ paddingVertical: 30, paddingHorizontal: 16 }}>
              <T w="semibold" size={14} center>
                No matches
              </T>
              <T w="medium" size={12} color={colors.muted} center style={{ marginTop: 6 }}>
                Nothing in the {SCOPE_LABEL[scope]} loaded on this screen matches &quot;{query.trim()}&quot;
              </T>
            </View>
          )}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'relative', zIndex: 50 },
  bar: {
    height: 48,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  input: {
    flex: 1,
    marginLeft: 12,
    fontFamily: fonts.medium,
    fontSize: 15,
    color: colors.black,
    padding: 0,
  },
  placeholder: { position: 'absolute', left: 54, flexDirection: 'row', alignItems: 'center' },
  dropdown: {
    position: 'absolute',
    top: 52,
    left: 0,
    right: 0,
    maxHeight: 340,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 20,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 4 },
    elevation: 10,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderHair,
    gap: 12,
  },
  resultThumb: {
    width: 48,
    height: 48,
    borderRadius: 8,
    backgroundColor: '#FAF6F6',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(174,174,174,0.2)',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultImage: { width: '100%', height: '100%' },
  resultIcon: { alignItems: 'center', justifyContent: 'center' },
  scopeNote: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderHair,
  },
  resultMeta: { flexDirection: 'row', alignItems: 'center', marginTop: 2, gap: 4 },
  metaDot: { width: 3, height: 3, borderRadius: 2, backgroundColor: '#D4D4D4' },
});
