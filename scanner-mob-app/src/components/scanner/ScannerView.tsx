import { CameraView, useCameraPermissions } from 'expo-camera';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Flashlight,
  FlashlightOff,
  Keyboard,
  RefreshCw,
  ShieldCheck,
  WifiOff,
  Zap,
  ZapOff,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ResultSheet } from '../scanner/ResultSheet';
import { PillButton } from '../ui/Kit';
import { Sheet } from '../ui/Sheet';
import { T } from '../ui/Text';
import { ApiError, NetworkError } from '../../lib/api/client';
import { checkInTicket, checkOutTicket, fetchTicket } from '../../lib/api/endpoints';
import type { ScanOutcome, TicketDetail } from '../../lib/api/models';
import { feedbackDuplicate, feedbackError, feedbackValid, tapFeedback } from '../../lib/feedback';
import { extractTicketId, resolveOutcome, ticketCategories, ticketQuantity } from '../../lib/scan';
import { useScanner } from '../../store/ScannerContext';
import { colors, fonts, radius, shadow } from '../../theme';

const SCAN_COOLDOWN_MS = 1500;

interface ErrorDialog {
  title: string;
  message: string;
}

export function ScannerView() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ manual?: string | string[] }>();
  const {
    activeEventId,
    gate,
    online,
    preferences,
    setAutoCheckIn,
    recordScan,
    updateScan,
    queueCheckIn,
    refreshStats,
    showToast,
  } = useScanner();

  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [facing, setFacing] = useState<'back' | 'front'>('back');
  const [manualVisible, setManualVisible] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [ticket, setTicket] = useState<TicketDetail | null>(null);
  const [outcome, setOutcome] = useState<ScanOutcome>('valid');
  const [sheetVisible, setSheetVisible] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [queued, setQueued] = useState(false);
  const [actionDone, setActionDone] = useState<'checkin' | 'checkout' | null>(null);
  const [errorDialog, setErrorDialog] = useState<ErrorDialog | null>(null);

  const lockedRef = useRef(false);
  const historyIdRef = useRef<string | null>(null);

  const manualParam = Array.isArray(params.manual) ? params.manual[0] : params.manual;

  useEffect(() => {
    if (manualParam === '1') {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setManualVisible(true);
    }
  }, [manualParam]);

  const feedbackForOutcome = useCallback((next: ScanOutcome) => {
    if (next === 'valid') feedbackValid();
    else if (next === 'already_checked_in' || next === 'already_checked_out' || next === 'not_live') {
      feedbackDuplicate();
    } else feedbackError();
  }, []);

  const runCheckIn = useCallback(
    async (target: TicketDetail, historyId: string | null) => {
      setCheckingIn(true);
      try {
        const response = await checkInTicket(target.id, target.event_id ?? activeEventId ?? undefined);
        const verified = response.verified ?? {};
        const timeStr =
          verified.checkInTimeStr ??
          verified.check_in_time_str ??
          new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();
        setTicket({
          ...target,
          status: 'checked_in',
          verified_status: 'checked_in',
          check_in_time_str: timeStr,
          verified_gate: verified.gate ?? target.verified_gate ?? gate,
          verified_day: verified.day ?? target.verified_day,
        });
        setActionDone('checkin');
        setQueued(false);
        feedbackValid();
        if (historyId) {
          updateScan(historyId, {
            outcome: 'valid',
            message: `Checked in at ${timeStr}`,
            synced: true,
          });
        }
        void refreshStats();
      } catch (error) {
        if (error instanceof NetworkError) {
          await queueCheckIn(target);
          setActionDone('checkin');
          setQueued(true);
          if (historyId) {
            updateScan(historyId, {
              outcome: 'valid',
              message: 'Queued offline — pending sync',
              synced: false,
            });
          }
        } else {
          feedbackError();
          const message = error instanceof ApiError ? error.message : 'Check-in failed';
          showToast(message, 'error');
          if (historyId) updateScan(historyId, { message });
        }
      } finally {
        setCheckingIn(false);
      }
    },
    [activeEventId, gate, queueCheckIn, refreshStats, showToast, updateScan],
  );

  const runCheckOut = useCallback(
    async (target: TicketDetail, historyId: string | null) => {
      setCheckingIn(true);
      try {
        const response = await checkOutTicket(target.id, target.event_id ?? activeEventId ?? undefined);
        const verified = response.verified ?? {};
        const timeStr =
          verified.checkOutTimeStr ??
          verified.check_out_time_str ??
          new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();
        setTicket({
          ...target,
          status: 'checked_out',
          verified_status: 'checked_out',
          check_out_time_str: timeStr,
          verified_gate: verified.gate ?? target.verified_gate ?? gate,
        });
        setActionDone('checkout');
        feedbackValid();
        if (historyId) {
          updateScan(historyId, { outcome: 'valid', message: `Checked out at ${timeStr}`, synced: true });
        }
        void refreshStats();
      } catch (error) {
        feedbackError();
        const message = error instanceof ApiError ? error.message : 'Check-out failed';
        showToast(message, 'error');
      } finally {
        setCheckingIn(false);
      }
    },
    [activeEventId, gate, refreshStats, showToast, updateScan],
  );

  const processCode = useCallback(
    async (raw: string) => {
      if (verifying || sheetVisible) return;
      const ticketId = extractTicketId(raw);
      if (!ticketId) {
        setErrorDialog({ title: 'No code detected', message: 'Enter a booking ID or scan a ticket QR.' });
        return;
      }

      setVerifying(true);
      setErrorDialog(null);
      try {
        const data = await fetchTicket(ticketId);
        const nextOutcome = resolveOutcome(data);
        const historyId = `${data.id}-${Date.now()}`;
        historyIdRef.current = historyId;
        setTicket(data);
        setOutcome(nextOutcome);
        setActionDone(null);
        setQueued(false);
        setSheetVisible(true);
        feedbackForOutcome(nextOutcome);

        recordScan({
          id: historyId,
          bookingId: data.booking_id || data.id,
          userName: data.user_name || 'Guest',
          phone: data.user_phone || '',
          category: ticketCategories(data),
          quantity: ticketQuantity(data),
          gate: data.verified_gate || gate,
          outcome: nextOutcome,
          message: data.status_message || undefined,
          scannedAt: new Date().toISOString(),
          synced: true,
        });

        if (nextOutcome === 'valid' && preferences.autoCheckIn && data.can_check_in !== false) {
          await runCheckIn(data, historyId);
        }
      } catch (error) {
        feedbackError();
        if (error instanceof ApiError) {
          const code = error.code ?? '';
          const message = error.message;
          if (error.status === 403 || code === 'SCANNER_NOT_ASSIGNED') {
            setErrorDialog({ title: 'Access denied', message: 'You are not a verifier of this event.' });
          } else if (error.status === 404 || code === 'BOOKING_NOT_FOUND') {
            setErrorDialog({ title: 'Ticket not found', message: 'Ticket not found. Check the Booking ID.' });
          } else {
            setErrorDialog({ title: 'Verification failed', message });
          }
          recordScan({
            id: `${ticketId}-${Date.now()}`,
            bookingId: ticketId,
            userName: 'Unknown',
            phone: '',
            category: '—',
            quantity: 0,
            gate,
            outcome: 'failed',
            message,
            scannedAt: new Date().toISOString(),
            synced: true,
          });
        } else {
          setErrorDialog({
            title: 'Connection error',
            message: 'Unable to reach the server. Try again.',
          });
        }
      } finally {
        setVerifying(false);
      }
    },
    [
      verifying,
      sheetVisible,
      recordScan,
      gate,
      preferences.autoCheckIn,
      runCheckIn,
      feedbackForOutcome,
    ],
  );

  const handleBarcode = useCallback(
    ({ data }: { data: string }) => {
      if (lockedRef.current) return;
      lockedRef.current = true;
      setTimeout(() => {
        lockedRef.current = false;
      }, SCAN_COOLDOWN_MS);
      void processCode(data);
    },
    [processCode],
  );

  const closeSheet = () => {
    setSheetVisible(false);
    setTicket(null);
    setActionDone(null);
    setQueued(false);
    historyIdRef.current = null;
    lockedRef.current = false;
  };

  const submitManual = () => {
    const code = manualCode.trim();
    if (!code) return;
    setManualVisible(false);
    setManualCode('');
    void processCode(code);
  };

  const overlays = (
    <>
      <ResultSheet
        visible={sheetVisible}
        ticket={ticket}
        outcome={outcome}
        checkingIn={checkingIn}
        queued={queued}
        actionDone={actionDone}
        onClose={closeSheet}
        onCheckIn={() => {
          if (ticket) void runCheckIn(ticket, historyIdRef.current);
        }}
        onCheckOut={() => {
          if (ticket) void runCheckOut(ticket, historyIdRef.current);
        }}
        onViewAttendees={() => {
          closeSheet();
          router.push('/attendees');
        }}
        onBackToHome={() => {
          closeSheet();
          router.replace('/(tabs)');
        }}
      />

      <ManualSheet
        visible={manualVisible}
        code={manualCode}
        onChange={setManualCode}
        onSubmit={submitManual}
        onClose={() => setManualVisible(false)}
      />

      <Modal
        visible={!!errorDialog}
        transparent
        animationType="fade"
        onRequestClose={() => setErrorDialog(null)}
      >
        <View style={styles.dialogRoot}>
          <View style={styles.dialog}>
            <T w="bold" size={18} center>
              {errorDialog?.title}
            </T>
            <T w="regular" size={13} color={colors.muted} center style={{ marginTop: 8, lineHeight: 19 }}>
              {errorDialog?.message}
            </T>
            <PillButton
              label="Try again"
              onPress={() => setErrorDialog(null)}
              style={{ marginTop: 18 }}
              height={46}
            />
          </View>
        </View>
      </Modal>
    </>
  );

  if (!permission) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.purple} />
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={styles.centered}>
        <View style={styles.permissionIcon}>
          <Camera size={30} color={colors.purple} />
        </View>
        <T w="bold" size={20} center>
          Camera access needed
        </T>
        <T w="regular" size={13} color={colors.muted} center style={{ marginTop: 8, lineHeight: 20 }}>
          Ticpin Scanner uses the camera to read ticket QR codes at the gate. You can still verify
          tickets with manual entry.
        </T>
        <PillButton
          label="Allow camera"
          onPress={() => void requestPermission()}
          style={{ marginTop: 20, alignSelf: 'stretch' }}
        />
        <Pressable onPress={() => setManualVisible(true)} style={{ marginTop: 14 }}>
          <T w="bold" size={13} color={colors.purple}>
            Enter code manually
          </T>
        </Pressable>
        {overlays}
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing={facing}
        enableTorch={torch}
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={sheetVisible || verifying ? undefined : handleBarcode}
      />

      <View style={[styles.overlay, { paddingTop: insets.top + 8 }]}>
        <View style={styles.topBar}>
          <Pressable
            onPress={() => {
              tapFeedback();
              if (router.canGoBack()) router.back();
              else router.replace('/(tabs)');
            }}
            style={styles.circleBtn}
          >
            <ArrowLeft size={18} color={colors.white} />
          </Pressable>

          <View style={styles.topCenter}>
            <T w="bold" size={13} color={colors.white}>
              Scan ticket
            </T>
            <View style={styles.gatePill}>
              <ShieldCheck size={10} color={colors.white} />
              <T w="semibold" size={10} color={colors.white} style={{ marginLeft: 4 }}>
                {gate}
              </T>
            </View>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Pressable
              onPress={() => setTorch((prev) => !prev)}
              style={[styles.torchBtn, torch ? styles.torchOn : null]}
            >
              {torch ? (
                <Flashlight size={18} color={colors.white} />
              ) : (
                <FlashlightOff size={18} color="#2F2F2F" />
              )}
            </Pressable>
            <Pressable
              onPress={() => setFacing((prev) => (prev === 'back' ? 'front' : 'back'))}
              style={[styles.circleBtn, { marginLeft: 10 }]}
            >
              <RefreshCw size={17} color={colors.white} />
            </Pressable>
          </View>
        </View>

        <View style={styles.viewfinderWrap}>
          <View style={styles.viewfinder}>
            <View style={[styles.corner, styles.cornerTL]} />
            <View style={[styles.corner, styles.cornerTR]} />
            <View style={[styles.corner, styles.cornerBL]} />
            <View style={[styles.corner, styles.cornerBR]} />
            {verifying ? (
              <View style={styles.verifyingOverlay}>
                <ActivityIndicator color={colors.white} />
                <T w="semibold" size={12} color={colors.white} style={{ marginTop: 8 }}>
                  Verifying ticket…
                </T>
              </View>
            ) : null}
          </View>
          <View style={styles.instructionChip}>
            <T w="semibold" size={12} color={colors.white} center style={{ letterSpacing: 0.3 }}>
              Align Ticket QR inside the frame
            </T>
          </View>
        </View>

        <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 18) }]}>
          <View style={styles.statusRow}>
            <View style={[styles.statusChip, online ? styles.statusOnline : styles.statusOffline]}>
              {online ? (
                <CheckCircle2 size={11} color={colors.greenBright} />
              ) : (
                <WifiOff size={11} color={colors.redSoft} />
              )}
              <T w="semibold" size={10} color={colors.white} style={{ marginLeft: 5 }}>
                {online ? 'Online' : 'Offline queue'}
              </T>
            </View>

            <Pressable
              onPress={() => {
                tapFeedback();
                void setAutoCheckIn(!preferences.autoCheckIn);
              }}
              style={[styles.statusChip, preferences.autoCheckIn ? styles.autoOn : styles.autoOff]}
            >
              {preferences.autoCheckIn ? (
                <Zap size={11} color={colors.white} />
              ) : (
                <ZapOff size={11} color={colors.white} />
              )}
              <T w="semibold" size={10} color={colors.white} style={{ marginLeft: 5 }}>
                Auto check-in {preferences.autoCheckIn ? 'on' : 'off'}
              </T>
            </Pressable>
          </View>

          <View style={styles.manualRow}>
            <Pressable
              onPress={() => {
                tapFeedback();
                setManualVisible(true);
              }}
              style={styles.manualBtn}
              accessibilityRole="button"
              accessibilityLabel="Enter code manually"
            >
              <Keyboard size={20} color={colors.purple} />
            </Pressable>
          </View>
        </View>
      </View>

      {overlays}
    </View>
  );
}

function ManualSheet({
  visible,
  code,
  onChange,
  onSubmit,
  onClose,
}: {
  visible: boolean;
  code: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Manual code entry">
      <T w="medium" size={12} color={colors.muted} style={{ marginBottom: 12 }}>
        Enter the booking ID, QR token, or paste the QR link printed on the ticket.
      </T>
      <TextInput
        value={code}
        onChangeText={onChange}
        placeholder="e.g. TCP-8F3K2L or 1234567890"
        placeholderTextColor={colors.grayPlaceholder}
        autoCapitalize="characters"
        autoCorrect={false}
        style={styles.manualInput}
        onSubmitEditing={onSubmit}
        returnKeyType="go"
      />
      <PillButton label="Verify ticket" onPress={onSubmit} disabled={!code.trim()} style={{ marginTop: 16 }} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    backgroundColor: colors.white,
  },
  permissionIcon: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: colors.purpleTintSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  overlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    justifyContent: 'space-between',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
  },
  topCenter: { flex: 1, alignItems: 'center' },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.42)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gatePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(83,49,234,0.85)',
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginTop: 4,
  },
  viewfinderWrap: { alignItems: 'center', justifyContent: 'center' },
  viewfinder: {
    width: 260,
    height: 260,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
  },
  corner: {
    position: 'absolute',
    width: 24,
    height: 24,
    borderColor: 'rgba(255,255,255,0.65)',
  },
  cornerTL: { top: 0, left: 0, borderTopWidth: 1.5, borderLeftWidth: 1.5, borderTopLeftRadius: 16 },
  cornerTR: { top: 0, right: 0, borderTopWidth: 1.5, borderRightWidth: 1.5, borderTopRightRadius: 16 },
  cornerBL: { bottom: 0, left: 0, borderBottomWidth: 1.5, borderLeftWidth: 1.5, borderBottomLeftRadius: 16 },
  cornerBR: { bottom: 0, right: 0, borderBottomWidth: 1.5, borderRightWidth: 1.5, borderBottomRightRadius: 16 },
  instructionChip: {
    marginTop: 18,
    backgroundColor: 'rgba(0,0,0,0.70)',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  torchBtn: {
    width: 33,
    height: 33,
    borderRadius: 17,
    backgroundColor: colors.borderSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  torchOn: { backgroundColor: colors.purple },
  verifyingOverlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomBar: { paddingHorizontal: 18 },
  statusRow: { flexDirection: 'row', justifyContent: 'center', marginBottom: 12 },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginHorizontal: 4,
  },
  statusOnline: { backgroundColor: 'rgba(0,145,51,0.8)' },
  statusOffline: { backgroundColor: 'rgba(220,38,38,0.85)' },
  autoOn: { backgroundColor: 'rgba(83,49,234,0.9)' },
  autoOff: { backgroundColor: 'rgba(0,0,0,0.45)' },
  manualRow: { alignItems: 'flex-end', marginTop: 12 },
  manualBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.soft,
  },
  manualInput: {
    height: 54,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    backgroundColor: colors.bgGray,
    paddingHorizontal: 14,
    fontFamily: fonts.semibold,
    fontSize: 16,
    color: colors.text,
  },
  dialogRoot: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  dialog: {
    width: '100%',
    backgroundColor: colors.white,
    borderRadius: radius.xxl,
    padding: 22,
    ...shadow.card,
  },
});
