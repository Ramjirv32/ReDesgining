import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import { colors, fonts, radius, shadow } from '../../theme';
import { T } from './Text';

export function Divider({ style }: { style?: ViewStyle }) {
  return <View style={[styles.divider, style]} />;
}

export function SectionTitle({
  children,
  size = 20,
  style,
}: {
  children: React.ReactNode;
  size?: number;
  style?: any;
}) {
  return (
    <T w="medium" size={size} center upper style={[{ letterSpacing: 0.4 }, style]}>
      {children}
    </T>
  );
}

export function Chip({
  label,
  active,
  onPress,
  icon,
  style,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  icon?: React.ReactNode;
  style?: ViewStyle;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        active ? styles.chipActive : null,
        pressed ? { opacity: 0.75 } : null,
        style,
      ]}
    >
      {icon}
      <T
        w="medium"
        size={15}
        color={active ? colors.white : colors.black}
        style={icon ? { marginLeft: 6 } : undefined}
      >
        {label}
      </T>
    </Pressable>
  );
}

export function PrimaryButton({
  label,
  onPress,
  disabled,
  style,
  height = 44,
  radiusValue = 14,
  fontSize = 15,
}: {
  label: string;
  onPress?: () => void;
  disabled?: boolean;
  style?: ViewStyle;
  height?: number;
  radiusValue?: number;
  fontSize?: number;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        {
          height,
          borderRadius: radiusValue,
          backgroundColor: colors.black,
          alignItems: 'center',
          justifyContent: 'center',
        },
        disabled ? { opacity: 0.4 } : null,
        pressed && !disabled ? { transform: [{ scale: 0.97 }] } : null,
        style,
      ]}
    >
      <T w="semibold" size={fontSize} color={colors.white}>
        {label}
      </T>
    </Pressable>
  );
}

export function EmptyState({
  title,
  body,
  actionLabel,
  onAction,
  icon,
}: {
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: React.ReactNode;
}) {
  return (
    <View style={styles.empty}>
      {icon ? <View style={styles.emptyIcon}>{icon}</View> : null}
      <T w="bold" size={18} center>
        {title}
      </T>
      <T w="regular" size={14} color={colors.muted} center style={{ marginTop: 8, lineHeight: 20 }}>
        {body}
      </T>
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} style={styles.emptyAction}>
          <T w="semibold" size={14} color={colors.white}>
            {actionLabel}
          </T>
        </Pressable>
      ) : null}
    </View>
  );
}

export function GradientBorder({
  children,
  colors: gradientColors = [colors.purpleSoft, colors.purpleMid],
  radiusValue = radius.pill,
  style,
}: {
  children: React.ReactNode;
  colors?: readonly [string, string, ...string[]];
  radiusValue?: number;
  style?: ViewStyle;
}) {
  return (
    <LinearGradient
      colors={gradientColors}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 0 }}
      style={[{ borderRadius: radiusValue, padding: 1 }, style]}
    >
      <View style={{ borderRadius: radiusValue - 1, backgroundColor: colors.white }}>
        {children}
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    width: '100%',
  },
  chip: {
    height: 31,
    paddingHorizontal: 14,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: colors.black,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipActive: {
    backgroundColor: colors.black,
  },
  empty: {
    paddingVertical: 64,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.bgGray,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  emptyAction: {
    marginTop: 24,
    backgroundColor: colors.black,
    paddingHorizontal: 28,
    paddingVertical: 12,
    borderRadius: 999,
    ...shadow.soft,
  },
});

export const textBase = { fontFamily: fonts.regular };
