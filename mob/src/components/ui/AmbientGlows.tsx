import React from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

/** Soft ambient radial glows used by the "coming soon" screens. */
export function AmbientGlows() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width={SCREEN_WIDTH} height={SCREEN_HEIGHT}>
        <Defs>
          <RadialGradient id="glowA" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor="#FDDAD2" stopOpacity="0.75" />
            <Stop offset="70%" stopColor="#FDDAD2" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="glowB" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor="#FEFBDF" stopOpacity="0.9" />
            <Stop offset="70%" stopColor="#FEFBDF" stopOpacity="0" />
          </RadialGradient>
          <RadialGradient id="glowC" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor="#DCEDFD" stopOpacity="0.8" />
            <Stop offset="70%" stopColor="#DCEDFD" stopOpacity="0" />
          </RadialGradient>
        </Defs>

        <Rect x={-140} y={-180} width={520} height={520} fill="url(#glowA)" />
        <Rect x={20} y={-140} width={520} height={520} fill="url(#glowB)" />
        <Rect x={SCREEN_WIDTH - 300} y={-180} width={520} height={520} fill="url(#glowC)" />
      </Svg>
    </View>
  );
}
