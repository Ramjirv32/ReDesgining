import { X } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  Animated,
  Dimensions,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts, shadow } from '../../theme';
import { T } from './Text';

interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  maxHeightRatio?: number;
  scroll?: boolean;
  footer?: React.ReactNode;
}

export function Sheet({
  visible,
  onClose,
  title,
  children,
  maxHeightRatio = 0.85,
  scroll = true,
  footer,
}: SheetProps) {
  const insets = useSafeAreaInsets();
  const [translate] = useState(() => new Animated.Value(500));
  const [opacity] = useState(() => new Animated.Value(0));
  const maxHeight = Dimensions.get('window').height * maxHeightRatio;

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }),
        Animated.spring(translate, {
          toValue: 0,
          damping: 22,
          stiffness: 220,
          mass: 0.9,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      translate.setValue(500);
      opacity.setValue(0);
    }
  }, [visible, opacity, translate]);

  const Body = scroll ? ScrollView : View;

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <View style={styles.root}>
        <Animated.View style={[styles.backdrop, { opacity }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        </Animated.View>

        <Animated.View
          style={[
            styles.sheet,
            {
              maxHeight,
              paddingBottom: Math.max(insets.bottom, 16),
              transform: [{ translateY: translate }],
            },
          ]}
        >
          <View style={styles.handle} />
          {title ? (
            <View style={styles.header}>
              <T w="semibold" size={20} style={{ flex: 1 }}>
                {title}
              </T>
              <Pressable
                onPress={onClose}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Close"
                style={styles.closeBtn}
              >
                <X size={16} color={colors.black} />
              </Pressable>
            </View>
          ) : null}

          <Body
            {...(scroll
              ? {
                  contentContainerStyle: { paddingBottom: 8 },
                  showsVerticalScrollIndicator: false,
                  keyboardShouldPersistTaps: 'handled' as const,
                }
              : { style: { flexShrink: 1 } })}
          >
            {children}
          </Body>

          {footer ? <View style={{ marginTop: 12 }}>{footer}</View> : null}
        </Animated.View>
      </View>
    </Modal>
  );
}

export function SheetRow({
  icon,
  label,
  value,
  onPress,
  right,
}: {
  icon?: React.ReactNode;
  label: string;
  value?: string;
  onPress?: () => void;
  right?: React.ReactNode;
}) {
  const Container: any = onPress ? Pressable : View;
  return (
    <Container onPress={onPress} style={styles.row}>
      {icon ? <View style={{ width: 24, alignItems: 'center' }}>{icon}</View> : null}
      <T w="medium" size={15} style={{ flex: 1, marginLeft: icon ? 14 : 0 }}>
        {label}
      </T>
      {value ? (
        <T w="semibold" size={15} color={colors.muted}>
          {value}
        </T>
      ) : null}
      {right}
    </Container>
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
    backgroundColor: colors.overlay,
  },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    paddingHorizontal: 20,
    paddingTop: 10,
    ...shadow.sheet,
  },
  handle: {
    alignSelf: 'center',
    width: 48,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#E4E4E7',
    marginBottom: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F0F0F0',
  },
});

export const sheetFont = fonts.medium;
