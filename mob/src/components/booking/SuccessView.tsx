import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Check, User } from 'lucide-react-native';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatPrice } from '../../lib/format';
import { colors, fonts, shadow } from '../../theme';
import { T } from '../ui/Text';

interface Props {
  bookingId: string;
  title: string;
  date: string;
  time: string;
  location: string;
  tickets: string;
  total: number;
  name: string;
  email: string;
  nameLabel?: string;
}

export function SuccessView({
  bookingId,
  title,
  date,
  time,
  location,
  tickets,
  total,
  name,
  email,
  nameLabel = 'Event name',
}: Props) {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const rows = [
    { label: nameLabel, value: title },
    { label: 'Date & Time', value: `${date} | ${time}` },
    { label: 'Location', value: location },
    { label: 'Tickets', value: tickets },
    { label: 'Total amount paid', value: `₹${formatPrice(total)}` },
  ];

  return (
    <View style={styles.root}>
      <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
        <View style={{ flex: 1 }} />
        <View style={styles.avatar}>
          <User size={18} color="#4B5563" />
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 40, gap: 12 }}
      >
        <LinearGradient
          colors={['#D6FAE5', '#FFFFFF']}
          start={{ x: 0, y: 0 }}
          end={{ x: 0.8, y: 1 }}
          style={styles.card}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 }}>
            <T w="semibold" size={22}>
              Booking confirmed
            </T>
            <View style={styles.checkCircle}>
              <Check size={10} color={colors.white} strokeWidth={4} />
            </View>
          </View>

          <T w="medium" size={13} color={colors.muted} style={{ marginBottom: 8 }}>
            Booking ID: #{bookingId.slice(-10)}
          </T>

          {rows.map((row) => (
            <View key={row.label}>
              <View style={styles.hairline} />
              <View style={{ paddingVertical: 6 }}>
                <T w="medium" size={13} color={colors.muted}>
                  {row.label}
                </T>
                <T w="medium" size={15} style={{ marginTop: 2 }}>
                  {row.value}
                </T>
              </View>
            </View>
          ))}
        </LinearGradient>

        <View style={{ alignItems: 'center', gap: 4, paddingVertical: 4 }}>
          <T w="medium" size={15} color={colors.muted} center>
            Booking confirmation has been sent to your email
          </T>
          <T w="regular" size={13} color="#71717A" center>
            Event reminder will be sent to your email before gates open.
          </T>
        </View>

        <T w="semibold" size={16} style={{ paddingHorizontal: 4, marginTop: 4 }}>
          Your details
        </T>
        <View style={styles.detailsCard}>
          <View style={styles.detailsAvatar}>
            <User size={16} color="#4B5563" />
          </View>
          <View style={{ flex: 1 }}>
            <T w="medium" size={15} numberOfLines={1}>
              {name}
            </T>
            <T w="medium" size={14} color={colors.muted} numberOfLines={1}>
              {email}
            </T>
          </View>
        </View>

        <T w="medium" size={13} color={colors.muted} style={{ paddingHorizontal: 4, marginTop: 8 }}>
          Booking date:{' '}
          {new Date().toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          })}
        </T>

        <Pressable
          onPress={() => router.replace('/')}
          style={({ pressed }) => [styles.homeBtn, pressed ? { opacity: 0.92 } : null]}
        >
          <T w="condensedMedium" size={22} color={colors.white} upper>
            Back to home
          </T>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FDFDFD' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingBottom: 12,
  },
  logo: { height: 22, width: 90, tintColor: colors.black },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    borderWidth: 0.5,
    borderColor: colors.muted,
    borderRadius: 20,
    paddingVertical: 14,
    paddingHorizontal: 22,
  },
  checkCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.greenBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hairline: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(104,104,104,0.25)',
  },
  detailsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderWidth: 0.5,
    borderColor: colors.muted,
    borderRadius: 20,
    padding: 16,
    backgroundColor: colors.white,
  },
  detailsAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#EBEBEB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  homeBtn: {
    height: 46,
    borderRadius: 7,
    backgroundColor: colors.black,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    ...shadow.soft,
  },
});

export const successFont = fonts.semibold;
