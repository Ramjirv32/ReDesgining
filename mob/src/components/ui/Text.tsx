import React from 'react';
import { StyleSheet, Text, type TextProps, type TextStyle } from 'react-native';

import { colors, fonts } from '../../theme';

type Weight = keyof typeof fonts;

interface TProps extends TextProps {
  w?: Weight;
  size?: number;
  color?: string;
  center?: boolean;
  upper?: boolean;
  style?: TextStyle | TextStyle[];
}

/** Text primitive that maps design weights to the bundled Anek families. */
export function T({ w = 'regular', size, color, center, upper, style, children, ...rest }: TProps) {
  return (
    <Text
      {...rest}
      style={[
        { fontFamily: fonts[w], color: color ?? colors.text },
        size !== undefined ? { fontSize: size } : null,
        center ? { textAlign: 'center' } : null,
        upper ? { textTransform: 'uppercase' } : null,
        style,
      ]}
    >
      {children}
    </Text>
  );
}

export const hairline = StyleSheet.hairlineWidth;
