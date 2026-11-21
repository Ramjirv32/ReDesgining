import { useRouter } from 'expo-router';
import React from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IMAGES } from '../../data/images';
import { colors } from '../../theme';
import { T } from '../ui/Text';

interface Props {
  title: string;
  updated?: string;
  sections: { heading: string; body: string[] }[];
}

export function LegalScreen({ title, updated, sections }: Props) {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          style={styles.back}
          hitSlop={8}
        >
          <T w="medium" size={14} color={colors.muted}>
            Back
          </T>
        </Pressable>
        <Image source={IMAGES.logo} style={styles.logo} resizeMode="contain" />
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 32, paddingBottom: insets.bottom + 60 }}
      >
        <T w="semibold" size={30} center style={{ marginBottom: 12 }}>
          {title}
        </T>
        {updated ? (
          <T w="medium" size={13} color={colors.muted} center style={{ marginBottom: 30 }}>
            Last updated: {updated}
          </T>
        ) : null}

        <View style={{ gap: 26 }}>
          {sections.map((section) => (
            <View key={section.heading} style={{ gap: 10 }}>
              <T w="bold" size={19}>
                {section.heading}
              </T>
              {section.body.map((paragraph, i) => (
                <T key={i} w="medium" size={14} color={colors.muted} style={{ lineHeight: 23 }}>
                  {paragraph}
                </T>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.white },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderFaint,
  },
  back: { width: 40 },
  logo: { height: 28, width: 110, tintColor: colors.black },
});
