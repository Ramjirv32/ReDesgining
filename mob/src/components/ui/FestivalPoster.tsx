import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { colors, fonts } from '../../theme';
import { T } from './Text';

/** Fallback artwork used when an event has no poster image. */
export function FestivalPoster({ compact }: { compact?: boolean }) {
  return (
    <View style={styles.root}>
      <View style={styles.glowWrap}>
        <View style={[styles.glow, styles.glowA]} />
        <View style={[styles.glow, styles.glowB]} />
      </View>

      <View style={styles.sparkleA} />
      <View style={styles.sparkleB} />
      <View style={styles.sparkleC} />

      <View style={styles.content}>
        <T
          w="condensed"
          size={compact ? 24 : 34}
          color={colors.lime}
          center
          style={{
            fontStyle: 'italic',
            lineHeight: compact ? 19 : 27,
            letterSpacing: -0.5,
            transform: [{ skewX: '-16deg' }, { scaleY: 1.25 }],
            textShadowColor: 'rgba(223,255,0,0.5)',
            textShadowRadius: 15,
          }}
        >
          THE TICPIN{'\n'}PLAY{'\n'}FESTIVAL
        </T>

        <View style={styles.dividerRow}>
          <LinearGradient
            colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.5)', 'rgba(255,255,255,1)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.dividerLine}
          />
          <View style={styles.diamond} />
          <LinearGradient
            colors={['rgba(255,255,255,1)', 'rgba(255,255,255,0.5)', 'rgba(255,255,255,0)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.dividerLine}
          />
        </View>

        <T
          size={compact ? 12 : 20}
          color="rgba(255,255,255,0.9)"
          center
          style={{ fontFamily: fonts.regular, fontStyle: 'italic', letterSpacing: -0.3 }}
        >
          GET UP TO
        </T>
        <T
          w="bold"
          size={compact ? 20 : 32}
          color={colors.white}
          center
          style={{ fontStyle: 'italic', lineHeight: compact ? 22 : 32 }}
        >
          50% off*
        </T>

        {!compact ? (
          <View style={{ marginTop: 26, alignItems: 'center' }}>
            <T w="semibold" size={9} color="rgba(255,255,255,0.7)" style={{ letterSpacing: 3 }}>
              ONLY ON
            </T>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
              <T w="black" size={24} color={colors.white} style={{ letterSpacing: -1 }}>
                TIC
              </T>
              <T w="black" size={24} color={colors.white} style={{ letterSpacing: -1 }}>
                P
              </T>
              <View style={styles.logoDot} />
              <T w="black" size={24} color={colors.white} style={{ letterSpacing: -1 }}>
                IN
              </T>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bgPurple,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  glowWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0.55,
  },
  glow: {
    position: 'absolute',
    width: '120%',
    height: '120%',
    borderRadius: 999,
  },
  glowA: {
    top: '-40%',
    left: '-30%',
    backgroundColor: '#2B1F63',
  },
  glowB: {
    bottom: '-40%',
    right: '-30%',
    backgroundColor: '#4C3A0F',
  },
  sparkleA: {
    position: 'absolute',
    top: '24%',
    left: '20%',
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.white,
  },
  sparkleB: {
    position: 'absolute',
    top: '18%',
    right: '24%',
    width: 2,
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.lime,
  },
  sparkleC: {
    position: 'absolute',
    bottom: '32%',
    right: '18%',
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.lime,
  },
  content: {
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: 150,
    marginVertical: 14,
  },
  dividerLine: {
    flex: 1,
    height: 0.8,
  },
  diamond: {
    width: 7,
    height: 7,
    backgroundColor: colors.white,
    transform: [{ rotate: '45deg' }],
    marginHorizontal: 9,
  },
  logoDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.white,
    marginHorizontal: 2,
    marginTop: 6,
  },
});
