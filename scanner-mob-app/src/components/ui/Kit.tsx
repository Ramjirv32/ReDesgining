import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import { colors, radius, shadow } from '../../theme';
import { T } from './Text';

/**
 * Buttons mirror `Scanner/src/app/page.tsx`: solid #5331EA with a 12px radius,
 * #4323CB on press, and 48px height for primary actions.
 */
export function PillButton({
  label,
  onPress,
  disabled,
  loading,
  variant = 'primary',
  icon,
  height = 48,
  radius: buttonRadius = radius.lg,
  textSize = 15,
  textWeight = 'bold',
  style,
}: {
  label: string;
  onPress?: () => void;
  disabled?: boolean;
  loading?: boolean;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'success' | 'lavender' | 'muted';
  icon?: React.ReactNode;
  height?: number;
  radius?: number;
  textSize?: number;
  textWeight?: React.ComponentProps<typeof T>['w'];
  style?: ViewStyle;
}) {
  const palette = {
    primary: { bg: colors.purple, pressed: colors.purpleDark, fg: colors.white, border: colors.purple },
    secondary: { bg: colors.white, pressed: colors.bgSoft, fg: colors.ink, border: colors.borderSoft },
    ghost: { bg: 'transparent', pressed: colors.purpleTint, fg: colors.purple, border: colors.purple },
    danger: { bg: colors.red, pressed: colors.redDark, fg: colors.white, border: colors.red },
    success: { bg: colors.green, pressed: colors.greenHover, fg: colors.white, border: colors.green },
    lavender: { bg: colors.purpleSoft, pressed: colors.lavenderHover, fg: colors.white, border: colors.purpleSoft },
    muted: { bg: colors.mutedLight, pressed: colors.mutedHover, fg: colors.orange, border: colors.mutedLight },
  }[variant];

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      style={({ pressed }) => [
        {
          height,
          borderRadius: buttonRadius,
          backgroundColor: pressed && !disabled ? palette.pressed : palette.bg,
          borderWidth: variant === 'secondary' || variant === 'ghost' ? 1 : 0,
          borderColor: palette.border,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
        },
        disabled || loading ? { opacity: 0.5 } : null,
        pressed && !disabled ? { transform: [{ scale: 0.98 }] } : null,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={palette.fg} />
      ) : (
        <>
          {icon ? <View style={{ marginRight: 8 }}>{icon}</View> : null}
          <T w={textWeight} size={textSize} color={palette.fg}>
            {label}
          </T>
        </>
      )}
    </Pressable>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Badge({
  label,
  tone = 'purple',
  style,
}: {
  label: string;
  tone?: 'purple' | 'green' | 'amber' | 'red' | 'gray';
  style?: ViewStyle;
}) {
  const palette = {
    purple: { bg: colors.indigo50, fg: colors.purple, border: colors.indigo100 },
    green: { bg: colors.greenSoft, fg: colors.greenDark, border: undefined },
    amber: { bg: 'rgba(237,77,27,0.10)', fg: colors.orange, border: undefined },
    red: { bg: colors.redSoft, fg: colors.red, border: undefined },
    gray: { bg: colors.bgSoft, fg: colors.muted, border: undefined },
  }[tone];

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: palette.bg,
          borderWidth: palette.border ? 1 : 0,
          borderColor: palette.border,
        },
        style,
      ]}
    >
      <T w="bold" size={10} color={palette.fg} upper style={{ letterSpacing: 0.5 }}>
        {label}
      </T>
    </View>
  );
}

/** Stat tile matching the scanner dashboard grid (white, #EBEBEB border). */
export function StatTile({
  label,
  value,
  accent = colors.ink,
  labelColor = colors.gray400,
}: {
  label: string;
  value: string | number;
  accent?: string;
  labelColor?: string;
}) {
  return (
    <View style={styles.statTile}>
      <T w="bold" size={10} color={labelColor} upper style={{ letterSpacing: 0.5 }}>
        {label}
      </T>
      <T w="black" size={20} color={accent} style={{ marginTop: 4 }}>
        {value}
      </T>
    </View>
  );
}

/** Segmented control styled like the scanner login toggle (#F2F2F7 track, white active). */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <View style={styles.segmented}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            style={[styles.segment, active ? styles.segmentActive : null]}
          >
            <T w="bold" size={12} color={active ? colors.black : colors.gray500}>
              {option.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Divider({ style }: { style?: ViewStyle }) {
  return <View style={[styles.divider, style]} />;
}

export function EmptyState({
  title,
  body,
  icon,
  actionLabel,
  onAction,
  dashed,
}: {
  title: string;
  body: string;
  icon?: React.ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  dashed?: boolean;
}) {
  return (
    <View style={[styles.empty, dashed ? styles.emptyDashed : null]}>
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

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.white,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.borderFaint,
    padding: 16,
    ...shadow.card,
  },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  statTile: {
    flex: 1,
    backgroundColor: colors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.borderFaint,
    padding: 16,
    minHeight: 82,
    justifyContent: 'space-between',
    ...shadow.soft,
  },
  segmented: {
    flexDirection: 'row',
    backgroundColor: colors.bgTrack,
    borderRadius: radius.lg,
    padding: 4,
  },
  segment: {
    flex: 1,
    height: 32,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentActive: {
    backgroundColor: colors.white,
    ...shadow.soft,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.divider,
    width: '100%',
  },
  empty: {
    paddingVertical: 56,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  emptyDashed: {
    paddingVertical: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.gray300,
    backgroundColor: colors.white,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.bgSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  emptyAction: {
    marginTop: 24,
    backgroundColor: colors.purple,
    paddingHorizontal: 28,
    paddingVertical: 12,
    borderRadius: radius.lg,
  },
});
