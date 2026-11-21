import {
  Check,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  UsersRound,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Badge, Card, EmptyState, PillButton } from '../../components/ui/Kit';
import { Sheet } from '../../components/ui/Sheet';
import { T } from '../../components/ui/Text';
import { ApiError } from '../../lib/api/client';
import {
  createGate,
  createVerifier,
  deleteGate,
  deleteVerifier,
  fetchGates,
  fetchVerifiers,
  updateVerifier,
} from '../../lib/api/endpoints';
import type { Gate, Verifier } from '../../lib/api/models';
import { tapFeedback } from '../../lib/feedback';
import { useScanner } from '../../store/ScannerContext';
import { colors, fonts, radius, shadow } from '../../theme';

export default function ManageScreen() {
  const insets = useSafeAreaInsets();
  const { activeEventId, activeEvent, gate, isAdmin, online, showToast } = useScanner();

  const [verifiers, setVerifiers] = useState<Verifier[]>([]);
  const [gates, setGates] = useState<Gate[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [gateOpen, setGateOpen] = useState(false);
  const [newGate, setNewGate] = useState('');
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [assignedGate, setAssignedGate] = useState(gate || 'Main Gate');
  const [error, setError] = useState('');

  const gateOptions = gates.length > 0 ? gates.map((item) => item.name) : ['Main Gate'];

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const [verifierList, gateList] = await Promise.all([
          fetchVerifiers(activeEventId ?? undefined),
          fetchGates(),
        ]);
        setVerifiers(verifierList);
        setGates(gateList);
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : 'Could not load verifiers', 'error');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [activeEventId, showToast],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load(true);
  };

  const addVerifier = async () => {
    const cleanPhone = phone.replace(/\D/g, '');
    if (!name.trim()) {
      setError('Enter the verifier name');
      return;
    }
    if (cleanPhone.length !== 10) {
      setError('Enter a valid 10-digit mobile number');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await createVerifier({
        name: name.trim(),
        phone: cleanPhone,
        gate: assignedGate,
        eventId: activeEventId ?? undefined,
      });
      setAddOpen(false);
      setName('');
      setPhone('');
      showToast('Verifier added and assigned', 'success');
      await load(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not add the verifier');
    } finally {
      setSaving(false);
    }
  };

  const removeVerifier = (verifier: Verifier) => {
    Alert.alert(
      'Remove verifier',
      `Remove ${verifier.name || verifier.phone} from this event's gate team?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteVerifier(verifier.phone, activeEventId ?? undefined);
              showToast('Verifier removed', 'success');
              await load(true);
            } catch (err) {
              showToast(err instanceof ApiError ? err.message : 'Could not remove verifier', 'error');
            }
          },
        },
      ],
    );
  };

  const changeGate = async (verifier: Verifier, nextGate: string) => {
    try {
      await updateVerifier(verifier.phone, { gate: nextGate, eventId: activeEventId ?? undefined });
      showToast(`${verifier.name || verifier.phone} moved to ${nextGate}`, 'success');
      await load(true);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not update gate', 'error');
    }
  };

  const addGate = async () => {
    const clean = newGate.trim();
    if (!clean) return;
    setSaving(true);
    try {
      await createGate(clean);
      setNewGate('');
      showToast('Gate created', 'success');
      await load(true);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not create gate', 'error');
    } finally {
      setSaving(false);
    }
  };

  const removeGate = (item: Gate) => {
    Alert.alert('Delete gate', `Delete "${item.name}"? Verifiers on this gate must be reassigned.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteGate(item.id);
            showToast('Gate deleted', 'success');
            await load(true);
          } catch (err) {
            showToast(err instanceof ApiError ? err.message : 'Could not delete gate', 'error');
          }
        },
      },
    ]);
  };

  if (!isAdmin) {
    return (
      <View style={styles.centered}>
        <ShieldCheck size={28} color={colors.muted} />
        <T w="bold" size={18} center style={{ marginTop: 12 }}>
          Admin only
        </T>
        <T w="regular" size={13} color={colors.muted} center style={{ marginTop: 6 }}>
          Verifier and gate management is available to organizers.
        </T>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <View style={{ flex: 1 }}>
          <T w="black" size={22} style={{ letterSpacing: -0.4 }}>
            Gate Verifiers
          </T>
          <T w="medium" size={11} color={colors.muted} style={{ marginTop: 2 }} numberOfLines={1}>
            {activeEvent?.event?.name ?? 'No active event'} · {verifiers.length} verifiers
          </T>
        </View>
        <Pressable onPress={onRefresh} style={styles.iconBtn} hitSlop={8}>
          <RefreshCw size={16} color={colors.muted} />
        </Pressable>
      </View>

      {!online ? (
        <View style={styles.offline}>
          <T w="medium" size={11} color={colors.redText}>
            Offline — changes cannot be saved until the connection returns.
          </T>
        </View>
      ) : null}

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.purple} />
        }
      >
        <PillButton
          label="Add verifier"
          icon={<UserPlus size={17} color={colors.white} />}
          height={44}
          textSize={14}
          onPress={() => {
            tapFeedback();
            setAssignedGate(gate || gateOptions[0]);
            setError('');
            setAddOpen(true);
          }}
          style={{ marginTop: 4 }}
        />

        {loading ? (
          <View style={{ paddingVertical: 40 }}>
            <ActivityIndicator color={colors.purple} />
          </View>
        ) : verifiers.length === 0 ? (
          <EmptyState
            icon={<UsersRound size={26} color={colors.muted} />}
            title="No verifiers yet"
            body="Add gate staff by name and phone. They sign in with a WhatsApp OTP and can only scan the gate you assign."
          />
        ) : (
          verifiers.map((verifier) => (
            <View key={verifier.phone} style={styles.verifierCard}>
              <View style={styles.avatar}>
                <UserCheck size={16} color={colors.zinc600} />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <T w="bold" size={14} numberOfLines={1} style={{ flexShrink: 1 }}>
                    {verifier.name || verifier.phone}
                  </T>
                  <T w="medium" size={11} color={colors.gray400} numberOfLines={1} style={{ marginLeft: 8 }}>
                    {verifier.phone}
                  </T>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4, flexWrap: 'wrap', gap: 6 }}>
                  <Badge label={verifier.gate || 'Main Gate'} tone="purple" />
                  {verifier.assignments && verifier.assignments.length > 1 ? (
                    <Badge
                      label={`${verifier.assignments.length} events`}
                      tone="gray"
                    />
                  ) : null}
                </View>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                {verifier.createdAt ? (
                  <View style={styles.dateChip}>
                    <T w="bold" size={10} color={colors.gray400} upper>
                      {new Date(verifier.createdAt).toLocaleDateString('en-IN', {
                        timeZone: 'Asia/Kolkata',
                        day: 'numeric',
                        month: 'short',
                      })}
                    </T>
                  </View>
                ) : null}
                <Pressable
                  onPress={() => {
                    const index = gateOptions.indexOf(verifier.gate || 'Main Gate');
                    const next = gateOptions[(index + 1) % gateOptions.length];
                    void changeGate(verifier, next);
                  }}
                  style={styles.editBtn}
                  hitSlop={6}
                  accessibilityLabel="Edit verifier gate"
                >
                  <Pencil size={14} color={colors.purple} />
                </Pressable>
                <Pressable onPress={() => removeVerifier(verifier)} hitSlop={6} style={styles.trashBtn}>
                  <Trash2 size={14} color={colors.redText} />
                </Pressable>
              </View>
            </View>
          ))
        )}

        <View style={styles.sectionHeader}>
          <T w="bold" size={15}>
            Gates
          </T>
          <Pressable
            onPress={() => {
              tapFeedback();
              setGateOpen(true);
            }}
            hitSlop={8}
            style={styles.addGateBtn}
          >
            <Plus size={14} color={colors.white} />
            <T w="bold" size={12} color={colors.white} style={{ marginLeft: 4 }}>
              Add Gate
            </T>
          </Pressable>
        </View>

        <Card style={{ paddingVertical: 4, borderRadius: radius.xxl }}>
          {gateOptions.map((name, index) => {
            const item = gates.find((entry) => entry.name === name);
            return (
              <View key={name} style={[styles.gateRow, index > 0 ? styles.gateRowBorder : null]}>
                <ShieldCheck size={15} color={colors.purple} />
                <T w="semibold" size={14} style={{ flex: 1, marginLeft: 10 }}>
                  {name}
                </T>
                {item ? (
                  <Pressable onPress={() => removeGate(item)} hitSlop={8}>
                    <Trash2 size={14} color={colors.mutedSoft} />
                  </Pressable>
                ) : (
                  <Badge label="Default" tone="gray" />
                )}
              </View>
            );
          })}
        </Card>
      </ScrollView>

      <Sheet visible={addOpen} onClose={() => setAddOpen(false)} title="Add verifier">
        <T w="medium" size={12} color={colors.muted} style={{ marginBottom: 12 }}>
          The verifier signs in with this phone number and a WhatsApp OTP.
        </T>

        <FieldLabel>Name</FieldLabel>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Ramesh Kumar"
          placeholderTextColor={colors.grayPlaceholder}
          style={styles.input}
        />

        <FieldLabel>Mobile number</FieldLabel>
        <View style={styles.phoneRow}>
          <View style={styles.country}>
            <T w="bold" size={14}>
              +91
            </T>
          </View>
          <TextInput
            value={phone}
            onChangeText={(value) => setPhone(value.replace(/\D/g, '').slice(0, 10))}
            placeholder="10-digit number"
            placeholderTextColor={colors.grayPlaceholder}
            keyboardType="number-pad"
            maxLength={10}
            style={[styles.input, { flex: 1, marginLeft: 8 }]}
          />
        </View>

        <FieldLabel>Assign gate</FieldLabel>
        <View style={styles.gateOptions}>
          {gateOptions.map((option) => {
            const active = option === assignedGate;
            return (
              <Pressable
                key={option}
                onPress={() => setAssignedGate(option)}
                style={[styles.gateOption, active ? styles.gateOptionActive : null]}
              >
                {active ? <Check size={12} color={colors.white} style={{ marginRight: 4 }} /> : null}
                <T w="semibold" size={12} color={active ? colors.white : colors.text}>
                  {option}
                </T>
              </Pressable>
            );
          })}
        </View>

        {error ? (
          <T w="medium" size={12} color={colors.redText} style={{ marginTop: 10 }}>
            {error}
          </T>
        ) : null}

        <PillButton
          label="Add verifier"
          onPress={addVerifier}
          loading={saving}
          height={44}
          textSize={14}
          style={{ marginTop: 18 }}
        />
      </Sheet>

      <Sheet visible={gateOpen} onClose={() => setGateOpen(false)} title="Add gate">
        <T w="medium" size={12} color={colors.muted} style={{ marginBottom: 12 }}>
          Gates organise where entry is scanned, e.g. Main Gate, VIP Gate, Gate 2.
        </T>
        <TextInput
          value={newGate}
          onChangeText={setNewGate}
          placeholder="Gate name"
          placeholderTextColor={colors.grayPlaceholder}
          style={styles.input}
        />
        <PillButton
          label="Create gate"
          onPress={addGate}
          loading={saving}
          disabled={!newGate.trim()}
          height={44}
          textSize={14}
          style={{ marginTop: 16 }}
        />
      </Sheet>
    </View>
  );
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <T w="bold" size={10} color={colors.gray400} upper style={{ letterSpacing: 0.9, marginBottom: 6, marginTop: 10 }}>
      {children}
    </T>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bgGray },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.bgGray,
    alignItems: 'center',
    justifyContent: 'center',
  },
  offline: {
    backgroundColor: colors.redSoft,
    paddingHorizontal: 20,
    paddingVertical: 8,
  },
  verifierCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: radius.xxl,
    borderWidth: 1,
    borderColor: colors.borderFaint,
    padding: 12,
    marginTop: 10,
    ...shadow.soft,
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.zinc100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateChip: {
    backgroundColor: colors.gray50,
    borderWidth: 1,
    borderColor: colors.gray100,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginRight: 6,
  },
  editBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: colors.indigo50,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
  },
  trashBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: colors.redSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addGateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 44,
    paddingHorizontal: 14,
    borderRadius: radius.lg,
    backgroundColor: colors.purpleSoft,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 24,
    marginBottom: 10,
  },
  gateRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
  gateRowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderHair },
  input: {
    height: 44,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.gray100,
    backgroundColor: colors.bgSoft,
    paddingHorizontal: 16,
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.text,
  },
  phoneRow: { flexDirection: 'row', alignItems: 'center' },
  country: {
    height: 44,
    paddingHorizontal: 14,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.gray100,
    backgroundColor: colors.bgSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gateOptions: { flexDirection: 'row', flexWrap: 'wrap' },
  gateOption: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderSoft,
    backgroundColor: colors.white,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    height: 34,
    marginRight: 8,
    marginBottom: 8,
  },
  gateOptionActive: { backgroundColor: colors.purple, borderColor: colors.purple },
});
