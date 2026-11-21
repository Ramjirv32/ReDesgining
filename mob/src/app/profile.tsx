import { useRouter } from 'expo-router';
import {
  Bell,
  ChevronRight,
  Heart,
  Info,
  LogOut,
  Mail,
  MessageCircle,
  PlayCircle,
  Ticket,
  User,
} from 'lucide-react-native';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useRequireAuth } from '../components/auth/AuthGuard';
import { T } from '../components/ui/Text';
import { updateUserProfile } from '../lib/api/endpoints';
import { localIndianPhone } from '../lib/auth/phone';
import { useApp } from '../store/AppContext';
import { colors, fonts } from '../theme';

export default function ProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isAuthorized } = useRequireAuth('/profile');
  const { session, logout, email, setEmail, showToast } = useApp();
  const [editingEmail, setEditingEmail] = useState(false);
  const [emailDraft, setEmailDraft] = useState('');
  const [savingEmail, setSavingEmail] = useState(false);

  const startEditingEmail = () => {
    setEmailDraft(email ?? '');
    setEditingEmail(true);
  };

  const saveEmail = async () => {
    const value = emailDraft.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      showToast('Enter a valid email address', 'error');
      return;
    }
    setSavingEmail(true);
    // Store on the device first so it is remembered even if the sync fails.
    setEmail(value);
    if (session) {
      try {
        await updateUserProfile(session.id, { email: value });
        showToast('Email saved');
      } catch {
        showToast('Saved on this device, but we could not sync it to your account', 'warning');
      }
    }
    setSavingEmail(false);
    setEditingEmail(false);
  };

  if (!isAuthorized || !session) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white }}>
        <ActivityIndicator color={colors.black} />
      </View>
    );
  }

  const bookingCards = [
    { label: 'Event tickets', icon: <Ticket size={20} color="#3F3F46" />, path: '/bookings?type=events' },
    { label: 'Play bookings', icon: <PlayCircle size={20} color="#3F3F46" />, path: '/bookings?type=play' },
  ];

  const groups = [
    [
      { label: 'Ticlists', icon: <Heart size={20} color="#52525B" />, path: '/ticlists' },
      { label: 'Event reminders', icon: <Bell size={20} color="#52525B" />, path: '/bookings?type=events' },
      { label: 'Play reminders', icon: <Bell size={20} color="#52525B" />, path: '/bookings?type=play' },
    ],
    [{ label: 'Chat with us', icon: <MessageCircle size={20} color="#52525B" />, path: '/chat-support' }],
    [{ label: 'About us', icon: <Info size={20} color="#52525B" />, path: '/terms' }],
  ];

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={{ paddingTop: insets.top + 20, paddingHorizontal: 20, paddingBottom: 60 }}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.headerRow}>
        <T w="semibold" size={18}>
          Profile
        </T>
      </View>

      <View style={styles.userRow}>
        <View style={styles.avatar}>
          <User size={36} color="#71717A" />
        </View>
        <View style={{ flex: 1 }}>
          <T w="bold" size={22} style={{ lineHeight: 26 }}>
            {session.name || 'Ticpin User'}
          </T>
          <T w="medium" size={15} color="#71717A" style={{ marginTop: 2 }}>
            +91 {localIndianPhone(session.phone)}
          </T>
        </View>
      </View>

      {editingEmail ? (
        <View style={styles.emailCard}>
          <T w="semibold" size={12} color="#71717A">
            Billing email
          </T>
          <TextInput
            value={emailDraft}
            onChangeText={setEmailDraft}
            placeholder="you@example.com"
            placeholderTextColor="#A1A1AA"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.emailInput}
          />
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
            <Pressable
              onPress={() => setEditingEmail(false)}
              style={[styles.emailBtn, styles.emailBtnGhost]}
            >
              <T w="semibold" size={13}>
                Cancel
              </T>
            </Pressable>
            <Pressable
              onPress={() => void saveEmail()}
              disabled={savingEmail}
              style={[styles.emailBtn, savingEmail ? { opacity: 0.6 } : null]}
            >
              <T w="semibold" size={13} color={colors.white}>
                {savingEmail ? 'Saving…' : 'Save email'}
              </T>
            </Pressable>
          </View>
        </View>
      ) : (
        <Pressable onPress={startEditingEmail} style={styles.emailRow}>
          <Mail size={18} color="#52525B" />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <T w="medium" size={12} color="#71717A">
              Billing email
            </T>
            <T w="semibold" size={14} numberOfLines={1} style={{ marginTop: 2 }}>
              {email || 'Add your email'}
            </T>
          </View>
          <ChevronRight size={16} color="#A1A1AA" />
        </Pressable>
      )}

      <T w="bold" size={18} style={{ marginTop: 22, marginBottom: 12 }}>
        Your bookings
      </T>
      <View style={styles.bookingGrid}>
        {bookingCards.map((card) => (
          <Pressable
            key={card.label}
            onPress={() => router.push(card.path as any)}
            style={({ pressed }) => [styles.bookingCard, pressed ? { opacity: 0.85 } : null]}
          >
            <View style={styles.bookingIcon}>{card.icon}</View>
            <T w="bold" size={12} center style={{ lineHeight: 15 }}>
              {card.label}
            </T>
          </Pressable>
        ))}
      </View>

      {groups.map((group, gi) => (
        <View key={gi} style={styles.group}>
          {group.map((item, i) => (
            <View key={item.label}>
              <Pressable
                onPress={() => router.push(item.path as any)}
                style={({ pressed }) => [styles.row, pressed ? { backgroundColor: '#FAFAFA' } : null]}
              >
                {item.icon}
                <T w="semibold" size={15} color="#27272A" style={{ flex: 1, marginLeft: 16 }}>
                  {item.label}
                </T>
                <ChevronRight size={18} color="#A1A1AA" />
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
            router.replace('/');
          }}
          style={({ pressed }) => [styles.row, pressed ? { backgroundColor: '#FAFAFA' } : null]}
        >
          <LogOut size={20} color="#52525B" />
          <T w="semibold" size={15} color="#27272A" style={{ flex: 1, marginLeft: 16 }}>
            Logout
          </T>
          <ChevronRight size={18} color="#A1A1AA" />
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bgGray },
  headerRow: { marginBottom: 24 },
  signedOutCard: {
    backgroundColor: colors.white,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#E5E5E5',
    alignItems: 'center',
    paddingVertical: 64,
    paddingHorizontal: 24,
  },
  signedOutIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#F4F4F5',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  signInBtn: {
    width: 200,
    height: 48,
    borderRadius: 999,
    backgroundColor: colors.black,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
    marginBottom: 30,
    paddingHorizontal: 4,
  },
  avatar: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.borderFaint,
    borderWidth: 2,
    borderColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E5E5',
    paddingHorizontal: 18,
    paddingVertical: 14,
    marginBottom: 22,
  },
  emailCard: {
    backgroundColor: colors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E5E5',
    padding: 16,
    marginBottom: 22,
  },
  emailInput: {
    height: 44,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    borderRadius: 10,
    paddingHorizontal: 12,
    marginTop: 8,
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.black,
  },
  emailBtn: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    backgroundColor: colors.black,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emailBtnGhost: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  bookingGrid: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 22,
  },
  bookingCard: {
    flex: 1,
    height: 110,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: '#E5E5E5',
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  bookingIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F5F5F7',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  group: {
    backgroundColor: colors.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E5E5E5',
    overflow: 'hidden',
    marginBottom: 14,
  },
  row: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  rowDivider: {
    marginHorizontal: 20,
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#F0F0F0',
  },
});
