import { CheckCircle2, Info, XCircle } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, radius, shadow } from '../../theme';
import { useScanner } from '../../store/ScannerContext';
import { T } from './Text';

export function ToastHost() {
  const { toast, dismissToast } = useScanner();
  const insets = useSafeAreaInsets();
  const [opacity] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.timing(opacity, {
      toValue: toast ? 1 : 0,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [toast, opacity]);

  if (!toast) return null;

  const palette = {
    success: { bg: colors.greenDark, icon: colors.white },
    error: { bg: colors.redDark, icon: colors.white },
    info: { bg: colors.ink, icon: colors.white },
  }[toast.tone];

  const Icon = toast.tone === 'success' ? CheckCircle2 : toast.tone === 'error' ? XCircle : Info;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[styles.root, { top: insets.top + 8, opacity }]}
    >
      <Pressable
        onPress={dismissToast}
        style={[styles.toast, { backgroundColor: palette.bg }]}
        accessibilityRole="alert"
      >
        <Icon size={16} color={palette.icon} />
        <T w="semibold" size={13} color={colors.white} style={{ marginLeft: 8, flex: 1 }}>
          {toast.message}
        </T>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 1000,
    alignItems: 'center',
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 12,
    maxWidth: '100%',
    ...shadow.soft,
  },
});
