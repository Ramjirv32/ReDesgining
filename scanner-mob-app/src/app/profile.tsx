import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import {
  ArrowLeft,
  ChevronRight,
  CloudUpload,
  LogOut,
  Mail,
  Phone,
  ShieldCheck,
  Smartphone,
  Zap,
} from 'lucide-react-native';
import React from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Badge, Card, Divider } from '../components/ui/Kit';
import { T } from '../components/ui/Text';
import { initials } from '../lib/format';
import { useScanner } from '../store/ScannerContext';
import { colors, radius } from '../theme';

export default function ProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    session,
    activeEvent,
    gate,
    pending,
    preferences,
    setAutoCheckIn,
    syncPending,
    logout,
    online,
  } = useScanner();

  const confirmLogout = () => {
    Alert.alert('Sign out', 'You will need an OTP to sign back in.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: async () => {
          await logout();
          router.replace('/login');
        },
      },
    ]);
  };

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
          style={styles.backBtn}
          hitSlop={8}
        >
          <ArrowLeft size={18} color={colors.ink} />
        </Pressable>
        <T w="bold" size={17} style={{ flex: 1, marginLeft: 10 }}>
          Profile
        </T>
        <Badge label={session?.role ?? 'scanner'} tone="purple" />
      </View>

      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 32 }}>
        <Card style={styles.identityCard}>
          <LinearGradient
            colors={['#AC9BF7', '#5331EA']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.avatar}
          >
            <T w="black" size={18} color={colors.white}>
              {initials(session?.name)}
            </T>
          </LinearGradient>
          <View style={{ flex: 1, marginLeft: 16, minWidth: 0 }}>
            <T w="black" size={16} numberOfLines={1}>
              {session?.name || 'Scanner'}
            </T>
            <T w="semibold" size={12} color={colors.purple} style={{ marginTop: 2 }}>
              {session?.role === 'admin' ? 'Gate Entry Administrator' : 'Scanner Verifier'}
            </T>
            <T w="regular" size={10} color={colors.gray400} style={{ marginTop: 4 }}>
              TICPIN Organizers Portal
            </T>
          </View>
        </Card>

        <Card style={{ paddingVertical: 4, marginTop: 20 }}>
          <InfoRow
            icon={<ShieldCheck size={15} color={colors.purple} />}
            label="Assigned gate"
            value={gate}
          />
          <Divider />
          <InfoRow
            icon={
              session?.role === 'admin' ? (
                <Mail size={15} color={colors.purple} />
              ) : (
                <Phone size={15} color={colors.purple} />
              )
            }
            label={session?.role === 'admin' ? 'Email' : 'Phone'}
            value={session?.identifier || '—'}
          />
          <Divider />
          <InfoRow
            icon={<Smartphone size={15} color={colors.purple} />}
            label="Active event"
            value={activeEvent?.event?.name ?? 'No live event'}
          />
        </Card>

        <T w="bold" size={11} color={colors.mutedSoft} upper style={{ letterSpacing: 1, marginTop: 24, marginBottom: 8 }}>
          Scanning
        </T>
        <Card style={{ paddingVertical: 4 }}>
          <View style={styles.switchRow}>
            <Zap size={15} color={colors.purple} />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <T w="semibold" size={14}>
                Auto check-in valid tickets
              </T>
              <T w="medium" size={10} color={colors.muted} style={{ marginTop: 2 }}>
                Confirms entry immediately on a valid scan.
              </T>
            </View>
            <Switch
              value={preferences.autoCheckIn}
              onValueChange={(value) => void setAutoCheckIn(value)}
              trackColor={{ false: colors.borderSoft, true: colors.purpleTint }}
              thumbColor={preferences.autoCheckIn ? colors.purple : colors.white}
            />
          </View>
          <Divider />
          <Pressable
            style={styles.switchRow}
            onPress={() => void syncPending()}
            disabled={pending.length === 0}
          >
            <CloudUpload size={15} color={colors.purple} />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <T w="semibold" size={14}>
                Offline queue
              </T>
              <T w="medium" size={10} color={colors.muted} style={{ marginTop: 2 }}>
                {pending.length > 0
                  ? `${pending.length} check-in${pending.length === 1 ? '' : 's'} waiting${online ? '' : ' — offline'}`
                  : 'All check-ins synced'}
              </T>
            </View>
            <ChevronRight size={15} color={colors.mutedLight} />
          </Pressable>
        </Card>

        <Pressable style={styles.logoutBtn} onPress={confirmLogout}>
          <LogOut size={16} color={colors.redText} />
          <T w="bold" size={14} color={colors.redText} style={{ marginLeft: 8 }}>
            Log Out from Scanner console
          </T>
        </Pressable>
        <T w="bold" size={10} color={colors.gray400} center upper style={{ marginTop: 14, letterSpacing: 1 }}>
          TICPIN Mobile Scanner Console • v2.0.4
        </T>
      </ScrollView>
    </View>
  );
}

function InfoRow({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <View style={styles.infoRow}>
      {icon}
      <T w="medium" size={12} color={colors.muted} style={{ flex: 1, marginLeft: 10 }}>
        {label}
      </T>
      <T w="semibold" size={13} numberOfLines={1} style={{ maxWidth: '55%' }}>
        {value}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bgGray },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.muted,
    backgroundColor: colors.white,
  },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.bgGray,
    alignItems: 'center',
    justifyContent: 'center',
  },
  identityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    padding: 20,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 16 },
  switchRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 13 },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 44,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.red200,
    marginTop: 28,
  },
  cardRadius: { borderRadius: radius.lg },
});
