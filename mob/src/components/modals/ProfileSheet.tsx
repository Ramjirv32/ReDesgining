import { useRouter } from 'expo-router';
import {
  ChevronLeft,
  ChevronRight,
  Heart,
  Info,
  LogOut,
  MessageCircle,
  PlayCircle,
  Ticket,
} from 'lucide-react-native';
import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { localIndianPhone } from '../../lib/auth/phone';
import { useApp } from '../../store/AppContext';
import { colors } from '../../theme';
import { T } from '../ui/Text';

interface Props {
  visible: boolean;
  onClose: () => void;
}

export function ProfileSheet({ visible, onClose }: Props) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session, logout } = useApp();

  if (!session) return null;

  const go = (path: string) => {
    onClose();
    router.push(path as any);
  };

  const bookingCards = [
    { label: 'Event tickets', icon: <Ticket size={26} color={colors.black} />, path: '/bookings?type=events' },
    { label: 'Play bookings', icon: <PlayCircle size={26} color={colors.black} />, path: '/bookings?type=play' },
  ];

  const groups = [
    [
      { label: 'Ticlists', icon: <Heart size={20} color={colors.muted} />, path: '/ticlists' },
      { label: 'Event reminders', icon: <Ticket size={20} color={colors.muted} />, path: '/bookings?type=events' },
      { label: 'Play reminders', icon: <PlayCircle size={20} color={colors.muted} />, path: '/bookings?type=play' },
    ],
    [{ label: 'Chat with us', icon: <MessageCircle size={20} color={colors.muted} />, path: '/chat-support' }],
    [{ label: 'About us', icon: <Info size={20} color={colors.muted} />, path: '/terms' }],
  ];

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} transparent={false}>
      <View style={[styles.root, { paddingTop: insets.top + 18 }]}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>
          <View style={styles.header}>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close profile" style={styles.backBtn}>
              <ChevronLeft size={20} color={colors.black} />
            </Pressable>
            <T w="medium" size={18}>
              Profile
            </T>
          </View>

          <View style={styles.userRow}>
            <View style={styles.avatar}>
              <T w="bold" size={24} color="#52525B">
                {(session.name || 'U').charAt(0).toUpperCase()}
              </T>
            </View>
            <View style={{ marginLeft: 14, flex: 1 }}>
              <T w="medium" size={18} style={{ marginBottom: 4 }}>
                {session.name || 'Ticpin User'}
              </T>
              <T w="regular" size={15}>
                +91 {localIndianPhone(session.phone)}
              </T>
            </View>
          </View>

          <T w="medium" size={18} style={{ marginBottom: 15 }}>
            Your bookings
          </T>
          <View style={styles.bookingsRow}>
            {bookingCards.map((card) => (
              <Pressable
                key={card.label}
                onPress={() => go(card.path)}
                style={({ pressed }) => [styles.bookingCard, pressed ? { opacity: 0.8 } : null]}
              >
                {card.icon}
                <T w="medium" size={15} center style={{ marginTop: 6, lineHeight: 17 }}>
                  {card.label}
                </T>
              </Pressable>
            ))}
          </View>

          {groups.map((group, gi) => (
            <View key={gi} style={styles.group}>
              {group.map((item, i) => (
                <View key={item.label}>
                  <Pressable onPress={() => go(item.path)} style={styles.row}>
                    <View style={{ width: 24, alignItems: 'center' }}>{item.icon}</View>
                    <T w="medium" size={15} style={{ flex: 1, marginLeft: 21 }}>
                      {item.label}
                    </T>
                    <ChevronRight size={18} color={colors.black} />
                  </Pressable>
                  {i < group.length - 1 ? <View style={styles.rowDivider} /> : null}
                </View>
              ))}
            </View>
          ))}

          <View style={styles.group}>
            <Pressable
              onPress={() => {
                void logout();
                onClose();
              }}
              style={styles.row}
            >
              <View style={{ width: 24, alignItems: 'center' }}>
                <LogOut size={20} color="#FF3B30" />
              </View>
              <T w="medium" size={15} color="#FF3B30" style={{ flex: 1, marginLeft: 21 }}>
                Logout
              </T>
              <ChevronRight size={18} color={colors.black} />
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F1F1F1',
    paddingHorizontal: 15,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 40,
  },
  backBtn: {
    width: 31,
    height: 31,
    borderRadius: 16,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 30,
  },
  avatar: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: colors.borderFaint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bookingsRow: {
    flexDirection: 'row',
    gap: 15,
    marginBottom: 34,
  },
  bookingCard: {
    width: 104,
    height: 92,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: '#D0D0D0',
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  group: {
    backgroundColor: colors.white,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#D0D0D0',
    overflow: 'hidden',
    marginBottom: 15,
  },
  row: {
    height: 57,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  rowDivider: {
    marginHorizontal: 20,
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.muted,
    opacity: 0.5,
  },
});
