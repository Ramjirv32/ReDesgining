import { useRouter } from 'expo-router';
import React from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IMAGES } from '../../data/images';
import { AmbientGlows } from './AmbientGlows';
import { colors } from '../../theme';
import { T } from '../ui/Text';

interface Props {
  body: string;
  footerNote: string;
}

export function ComingSoon({ body, footerNote }: Props) {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.root}>
      <AmbientGlows />

      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          paddingHorizontal: 24,
          paddingTop: insets.top + 20,
          paddingBottom: insets.bottom + 32,
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
        showsVerticalScrollIndicator={false}
      >
        <Image source={IMAGES.logo} style={styles.logo} resizeMode="contain" />

        <View style={{ alignItems: 'center', paddingVertical: 48 }}>
          <T w="semibold" size={38} center style={{ lineHeight: 44, letterSpacing: -0.8 }}>
            Great things coming soon.
          </T>
          <T w="regular" size={15} color="#555555" center style={{ marginTop: 18, lineHeight: 22, maxWidth: 460 }}>
            {body}
          </T>

          <Pressable
            onPress={() => router.replace('/')}
            style={({ pressed }) => [styles.learnBtn, pressed ? { opacity: 0.8 } : null]}
          >
            <T w="bold" size={11} upper style={{ letterSpacing: 1.4 }}>
              Learn more →
            </T>
          </Pressable>
        </View>

        <View style={{ width: '100%', maxWidth: 800 }}>
          <View style={styles.footerDivider} />
          <View style={styles.footerRow}>
            <View style={styles.footerLinks}>
              <Pressable onPress={() => router.push('/events')}>
                <T w="medium" size={11} color="#71717A">
                  EVENTS
                </T>
              </Pressable>
              <Pressable onPress={() => router.push('/play')}>
                <T w="medium" size={11} color="#71717A">
                  PLAY &amp; SPORTS
                </T>
              </Pressable>
              <T w="medium" size={11} color="#D4D4D8">
                |
              </T>
              <T w="medium" size={11} color="#A1A1AA">
                {footerNote}
              </T>
            </View>
            <T w="medium" size={11} color="#A1A1AA" center>
              © 2026 Ticpin. All rights reserved.
            </T>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.white,
    overflow: 'hidden',
  },
  logo: {
    height: 40,
    width: 140,
    marginTop: 8,
    tintColor: colors.black,
  },
  learnBtn: {
    marginTop: 26,
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.25)',
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.4)',
  },
  footerDivider: {
    height: 1,
    backgroundColor: 'rgba(0,0,0,0.05)',
    marginBottom: 24,
  },
  footerRow: {
    gap: 14,
  },
  footerLinks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
    alignItems: 'center',
  },
});
