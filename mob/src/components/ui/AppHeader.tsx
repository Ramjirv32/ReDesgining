import { useRouter } from 'expo-router';
import { ChevronDown, MapPin, User } from 'lucide-react-native';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useApp } from '../../store/AppContext';
import { colors } from '../../theme';
import { T } from './Text';

interface Props {
  showChevron?: boolean;
  avatarSize?: number;
  onOpenLocation: () => void;
  onOpenProfile: () => void;
  style?: any;
}

export function AppHeader({
  showChevron = false,
  avatarSize = 35,
  onOpenLocation,
  onOpenProfile,
  style,
}: Props) {
  const router = useRouter();
  const { session, location } = useApp();

  return (
    <View style={[styles.row, style]}>
      <Pressable onPress={onOpenLocation} style={styles.locationBtn} hitSlop={6}>
        <MapPin size={16} color="#3F3F46" />
        <T
          w="medium"
          size={showChevron ? 14 : 15}
          numberOfLines={1}
          style={{ marginLeft: 7, maxWidth: 130 }}
        >
          {location || 'Location'}
        </T>
        {showChevron ? <ChevronDown size={14} color={colors.muted} style={{ marginLeft: 5 }} /> : null}
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={session ? 'Open profile menu' : 'Sign in'}
        onPress={() => {
          if (session) onOpenProfile();
          else router.push({ pathname: '/login', params: { redirect: '/profile' } });
        }}
        style={[
          styles.avatar,
          { width: avatarSize, height: avatarSize, borderRadius: avatarSize / 2 },
        ]}
      >
        {session ? (
          <T w="bold" size={14} color={colors.white}>
            {(session.name || 'U').charAt(0).toUpperCase()}
          </T>
        ) : (
          <User size={avatarSize * 0.45} color="#71717A" />
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  locationBtn: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    backgroundColor: colors.borderFaint,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
