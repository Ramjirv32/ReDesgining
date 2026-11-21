import { Building2, MapPin, X } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { ALL_CITIES, POPULAR_CITIES } from '../../data/misc';
import { useApp } from '../../store/AppContext';
import { colors, fonts } from '../../theme';
import { T } from '../ui/Text';

interface Props {
  visible: boolean;
  onClose: () => void;
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

export function LocationSheet({ visible, onClose }: Props) {
  const { location, setLocation, showToast } = useApp();
  const [search, setSearch] = useState('');
  const [activeLetter, setActiveLetter] = useState('A');

  const filtered = useMemo(() => {
    if (search.trim()) {
      return ALL_CITIES.filter((c) => c.toLowerCase().includes(search.trim().toLowerCase()));
    }
    return ALL_CITIES.filter((c) => c.startsWith(activeLetter));
  }, [search, activeLetter]);

  if (!visible) return null;

  const pick = (city: string) => {
    setLocation(city);
    setSearch('');
    showToast(`Location set to ${city}`);
    onClose();
  };

  return (
    <View style={styles.root}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

      <View style={styles.card}>
        <View style={styles.headerRow}>
          <T w="semibold" size={15} color="#3F3F46" style={{ flex: 1 }}>
            Select Location
          </T>
          <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close location picker">
            <X size={20} color={colors.mutedLight} />
          </Pressable>
        </View>

        <View style={styles.searchWrap}>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search city, area or locality"
            placeholderTextColor={colors.mutedLight}
            style={styles.searchInput}
          />
        </View>

        <View style={styles.actionsRow}>
          {/* Device location is not wired up yet (no geolocation module in the
              app), so this row is shown as unavailable instead of pretending
              to detect a city. */}
          <View
            style={styles.actionBtn}
            accessibilityRole="button"
            accessibilityState={{ disabled: true }}
            accessibilityLabel="Use current location, coming soon"
          >
            <MapPin size={18} color={colors.mutedLight} />
            <T w="semibold" size={13} color={colors.mutedLight} style={{ marginLeft: 8 }}>
              Use Current Location
            </T>
            <View style={styles.soonPill}>
              <T w="semibold" size={9} color={colors.muted} upper style={{ letterSpacing: 0.6 }}>
                Coming soon
              </T>
            </View>
          </View>

          {location ? (
            <Pressable
              onPress={() => {
                setLocation(null);
                onClose();
              }}
              style={styles.removeBtn}
            >
              <X size={14} color="#E11D48" />
              <T w="semibold" size={13} color="#E11D48" style={{ marginLeft: 6 }}>
                Remove Location
              </T>
            </Pressable>
          ) : null}
        </View>

        <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 380 }}>
          {!search.trim() ? (
            <>
              <T w="semibold" size={14} color="#3F3F46" style={{ marginTop: 8, marginBottom: 10 }}>
                Popular Cities
              </T>
              <View style={styles.popularGrid}>
                {POPULAR_CITIES.map((city) => (
                  <Pressable key={city} onPress={() => pick(city)} style={styles.popularItem}>
                    <Building2 size={26} color="#71717A" />
                    <T w="semibold" size={10} color="#3F3F46" center style={{ marginTop: 6 }}>
                      {city}
                    </T>
                  </Pressable>
                ))}
              </View>

              <T w="semibold" size={14} color="#3F3F46" style={{ marginTop: 22, marginBottom: 8 }}>
                All Cities
              </T>
              <View style={styles.lettersRow}>
                {LETTERS.map((l) => (
                  <Pressable key={l} onPress={() => setActiveLetter(l)} hitSlop={4}>
                    <T
                      w="semibold"
                      size={12}
                      color={activeLetter === l ? '#9D7FCE' : '#D4D4D8'}
                    >
                      {l}
                    </T>
                  </Pressable>
                ))}
              </View>
              <View style={styles.cityGrid}>
                {filtered.map((city) => (
                  <Pressable key={city} onPress={() => pick(city)} style={styles.cityItem}>
                    <T w="medium" size={13} color="#52525B" numberOfLines={1}>
                      {city}
                    </T>
                  </Pressable>
                ))}
              </View>
            </>
          ) : (
            <>
              <T w="semibold" size={14} color="#3F3F46" style={{ marginTop: 8, marginBottom: 10 }}>
                Search Results
              </T>
              <View style={styles.cityGrid}>
                {filtered.length > 0 ? (
                  filtered.map((city) => (
                    <Pressable key={city} onPress={() => pick(city)} style={styles.cityItem}>
                      <T w="medium" size={13} color="#52525B" numberOfLines={1}>
                        {city}
                      </T>
                    </Pressable>
                  ))
                ) : (
                  <T w="regular" size={13} color={colors.mutedLight} style={{ paddingVertical: 18 }}>
                    No cities found for &quot;{search}&quot;
                  </T>
                )}
              </View>
            </>
          )}
          <View style={{ height: 16 }} />
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    zIndex: 1000,
  },
  card: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '85%',
    backgroundColor: colors.white,
    borderRadius: 20,
    padding: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  searchWrap: {
    height: 44,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    borderRadius: 10,
    justifyContent: 'center',
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  searchInput: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.black,
    padding: 0,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 14,
    marginBottom: 8,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  soonPill: {
    marginLeft: 8,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: colors.bgGray,
    borderWidth: 1,
    borderColor: '#E4E4E7',
  },
  removeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    borderLeftWidth: 1,
    borderLeftColor: '#E4E4E7',
    paddingLeft: 14,
  },
  popularGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  popularItem: {
    width: '31%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    backgroundColor: '#FAFAFA',
    borderRadius: 12,
  },
  lettersRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  cityGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  cityItem: {
    width: '50%',
    paddingVertical: 5,
    paddingRight: 8,
  },
});
