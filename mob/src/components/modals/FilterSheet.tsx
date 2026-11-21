import { X } from 'lucide-react-native';
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EVENT_CATEGORIES, SPORTS_CATEGORIES } from '../../data/eventCategories';
import { colors, fonts } from '../../theme';
import { T } from '../ui/Text';

export type FilterType = 'play' | 'events';

export interface FilterState {
  [key: string]: string[];
}

const CATEGORY_CONFIG: Record<FilterType, { id: string; name: string }[]> = {
  play: [
    { id: 'play_sort', name: 'Sort By' },
    { id: 'sports', name: 'Sports' },
  ],
  events: [
    { id: 'event_sort', name: 'Sort By' },
    { id: 'event_category', name: 'Category' },
  ],
};

const OPTIONS: Record<string, string[]> = {
  play_sort: ['Price : Low to High', 'Price : High to Low'],
  event_sort: ['Price : Low to High', 'Price : High to Low', 'Name : A to Z'],
  sports: SPORTS_CATEGORIES.map((s) => s.name),
  event_category: EVENT_CATEGORIES.map((c) => c.name),
};

export function emptyFilters(): FilterState {
  const result: FilterState = {};
  Object.keys(OPTIONS).forEach((key) => {
    result[key] = key.includes('sort') ? [OPTIONS[key][0]] : [];
  });
  return result;
}

interface Props {
  visible: boolean;
  onClose: () => void;
  type?: FilterType;
  onApply: (filters: FilterState) => void;
}

export function FilterSheet({ visible, onClose, type = 'play', onApply }: Props) {
  const insets = useSafeAreaInsets();
  const categories = CATEGORY_CONFIG[type];
  const [activeCategory, setActiveCategory] = useState(categories[0].id);
  const [selected, setSelected] = useState<FilterState>(emptyFilters);

  const toggleOption = (option: string) => {
    setSelected((prev) => {
      const current = prev[activeCategory] ?? [];
      if (activeCategory.includes('sort')) {
        return { ...prev, [activeCategory]: [option] };
      }
      return {
        ...prev,
        [activeCategory]: current.includes(option)
          ? current.filter((o) => o !== option)
          : [...current, option],
      };
    });
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]}>
          <View style={styles.headerRow}>
            <T w="bold" size={18} style={{ flex: 1 }}>
              Filter by
            </T>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close filters">
              <X size={18} color="#9CA3AF" />
            </Pressable>
          </View>

          <View style={styles.tabsRow}>
            {categories.map((cat) => (
              <Pressable
                key={cat.id}
                onPress={() => setActiveCategory(cat.id)}
                style={[
                  styles.tab,
                  activeCategory === cat.id ? styles.tabActive : styles.tabIdle,
                ]}
              >
                <T w="bold" size={13}>
                  {cat.name}
                </T>
              </Pressable>
            ))}
          </View>

          <ScrollView
            style={styles.panel}
            contentContainerStyle={{ paddingVertical: 4 }}
            showsVerticalScrollIndicator={false}
          >
            {(OPTIONS[activeCategory] ?? []).map((option) => {
              const isCircle = activeCategory.includes('sort');
              const isSelected = (selected[activeCategory] ?? []).includes(option);
              return (
                <Pressable
                  key={option}
                  onPress={() => toggleOption(option)}
                  style={styles.optionRow}
                >
                  <View
                    style={[
                      styles.checkbox,
                      { borderRadius: isCircle ? 10 : 4 },
                      isSelected ? { borderColor: colors.black } : null,
                    ]}
                  >
                    {isSelected ? (
                      <View
                        style={{
                          width: 8,
                          height: 8,
                          backgroundColor: colors.black,
                          borderRadius: isCircle ? 4 : 2,
                        }}
                      />
                    ) : null}
                  </View>
                  <T w="bold" size={12} style={{ flex: 1 }}>
                    {option}
                  </T>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={styles.footerRow}>
            <Pressable
              onPress={() => {
                const reset = emptyFilters();
                setSelected(reset);
                onApply(reset);
              }}
            >
              <T w="bold" size={13}>
                Clear filters
              </T>
            </Pressable>
            <Pressable
              onPress={() => {
                onApply(selected);
                onClose();
              }}
              style={styles.applyBtn}
            >
              <T w="bold" size={13} color={colors.white}>
                Apply Filters
              </T>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.overlayLight,
  },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    padding: 16,
    height: '78%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  tabsRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 12,
  },
  tab: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  tabActive: {
    backgroundColor: colors.borderFaint,
  },
  tabIdle: {
    borderWidth: 1,
    borderColor: '#E4E4E7',
  },
  panel: {
    flex: 1,
    backgroundColor: colors.borderFaint,
    borderRadius: 16,
    paddingHorizontal: 16,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    gap: 10,
  },
  checkbox: {
    width: 16,
    height: 16,
    borderWidth: 1.5,
    borderColor: colors.black,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 16,
    paddingHorizontal: 4,
  },
  applyBtn: {
    backgroundColor: colors.black,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 999,
  },
});

export const filterFont = fonts.bold;
