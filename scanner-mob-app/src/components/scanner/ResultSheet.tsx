import { LinearGradient } from 'expo-linear-gradient';
import {
  AlertTriangle,
  Check,
  Clock,
  ScanLine,
  ShieldCheck,
  X,
} from 'lucide-react-native';
import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Divider, PillButton } from '../ui/Kit';
import { T } from '../ui/Text';
import type { ScanOutcome, TicketDetail } from '../../lib/api/models';
import { outcomeMeta, ticketCategories, ticketQuantity } from '../../lib/scan';
import { colors, radius, shadow } from '../../theme';

interface Props {
  visible: boolean;
  ticket: TicketDetail | null;
  outcome: ScanOutcome;
  checkingIn: boolean;
  queued: boolean;
  actionDone?: 'checkin' | 'checkout' | null;
  onClose: () => void;
  onCheckIn: () => void;
  onCheckOut: () => void;
  onViewAttendees?: () => void;
  onBackToHome?: () => void;
}

const ACTION_HEIGHT = 44;
const ACTION_RADIUS = 10;
const ACTION_TEXT = 20;

export function ResultSheet({
  visible,
  ticket,
  outcome,
  checkingIn,
  queued,
  actionDone,
  onClose,
  onCheckIn,
  onCheckOut,
  onViewAttendees,
  onBackToHome,
}: Props) {
  const insets = useSafeAreaInsets();
  const meta = outcomeMeta(outcome, ticket);

  const StatusIcon = meta.tone === 'green' ? Check : meta.tone === 'red' ? X : AlertTriangle;

  const canCheckIn = outcome === 'valid' && ticket?.can_check_in !== false && !actionDone;
  const canCheckOut = outcome === 'already_checked_in' && ticket?.can_check_out !== false && !actionDone;
  const quantity = ticket ? ticketQuantity(ticket) : 1;
  const category = ticket ? ticketCategories(ticket) : 'Standard';
  const recorded = actionDone !== null && actionDone !== undefined;
  const success = recorded && actionDone === 'checkin';

  const statusText =
    outcome === 'valid'
      ? (ticket?.status ?? 'confirmed').replace('_', ' ')
      : outcome === 'already_checked_in'
        ? 'checked in'
        : outcome === 'already_checked_out'
          ? 'checked out'
          : meta.label.toLowerCase();

  const statusColor =
    outcome === 'valid'
      ? colors.purple
      : outcome === 'already_checked_in'
        ? colors.emerald600
        : outcome === 'already_checked_out'
          ? colors.gray500
          : outcome === 'cancelled'
            ? colors.redText
            : outcome === 'not_live'
              ? colors.mutedPurple
              : colors.red;

  const bookingId = ticket?.booking_id || ticket?.id || '—';
  const orderId = `ORD-${String(ticket?.id ?? '—').replace('T-', '99')}`;

  const content = (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 4 }}>
      <View style={styles.header}>
        {success ? (
          <View style={[styles.statusCircle, { backgroundColor: colors.green }]}>
            <StatusIcon size={28} color={colors.white} strokeWidth={3} />
          </View>
        ) : null}
        <T w="semibold" size={22} center style={{ marginTop: success ? 12 : 0, letterSpacing: -0.4 }}>
          {meta.title}
        </T>
        <T w="medium" size={12} color={colors.muted} center style={{ marginTop: 4 }}>
          {ticket?.date ? `${ticket.date}, ` : ''}
          {meta.subtitle}
        </T>
      </View>

      <View style={[styles.detailCard, success ? styles.detailCardTall : null]}>
        <View style={styles.identity}>
          <View style={styles.avatar} />
          <View style={{ flex: 1, marginLeft: 14 }}>
            <T w="semibold" size={18} numberOfLines={1}>
              {ticket?.user_name || 'Guest'}
            </T>
            <T w="medium" size={12} color={colors.muted} style={{ marginTop: 2 }} numberOfLines={1}>
              {category} x {quantity}
            </T>
          </View>
        </View>

        <View style={{ marginTop: 12 }}>
          <Row label="Booking ID" value={`#${bookingId}`} />
          <Row label="Order ID" value={orderId} />
          <Row label="Event" value={ticket?.event_name || 'Ticpin Event'} />
          <Row label="Date" value={ticket?.date || '—'} />
          <Row label="Venue" value={ticket?.venue_name || 'Official venue'} />
          <Row label="Gate" value={ticket?.verified_gate || 'Assigned gate'} />
          <Row label="Status" value={statusText.toUpperCase()} valueColor={statusColor} last />
        </View>
      </View>

      {recorded ? (
        <View style={styles.recordedBanner}>
          <ShieldCheck size={43} color={colors.green} strokeWidth={2.5} />
          <View style={{ flex: 1, marginLeft: 14 }}>
            <T w="semibold" size={15} color={colors.green}>
              {actionDone === 'checkout' ? 'Exit recorded' : 'Entry recorded'}
            </T>
            <T w="medium" size={12} color={colors.muted} style={{ marginTop: 2 }}>
              {queued
                ? 'Saved offline — it will sync when the connection returns.'
                : actionDone === 'checkout'
                  ? 'This ticket has been checked out for re-entry.'
                  : 'This ticket has been checked in.'}
            </T>
          </View>
        </View>
      ) : null}

      {outcome === 'already_checked_in' && ticket?.check_in_time_str ? (
        <View style={styles.note}>
          <Clock size={14} color={colors.emerald700} />
          <T w="medium" size={12} color={colors.muted} style={{ marginLeft: 8, flex: 1 }}>
            Entered at {ticket.check_in_time_str}
            {ticket.verified_day ? ` · ${ticket.verified_day}` : ''}
            {ticket.verified_gate ? ` · ${ticket.verified_gate}` : ''}
          </T>
        </View>
      ) : null}

      {outcome === 'not_live' && ticket?.check_in_blocked_reason ? (
        <View style={styles.note}>
          <AlertTriangle size={14} color={colors.mutedPurple} />
          <T w="medium" size={12} color={colors.muted} style={{ marginLeft: 8, flex: 1 }}>
            {ticket.check_in_blocked_reason}
          </T>
        </View>
      ) : null}

      <Divider style={{ marginVertical: 16, backgroundColor: colors.borderLine }} />

      {canCheckIn ? (
        <PillButton
          label="Check In"
          variant="lavender"
          loading={checkingIn}
          onPress={onCheckIn}
          height={ACTION_HEIGHT}
          radius={ACTION_RADIUS}
          textSize={ACTION_TEXT}
          textWeight="medium"
        />
      ) : null}

      {canCheckOut ? (
        <PillButton
          label="Check Out"
          variant="muted"
          loading={checkingIn}
          onPress={onCheckOut}
          height={ACTION_HEIGHT}
          radius={ACTION_RADIUS}
          textSize={ACTION_TEXT}
          textWeight="medium"
          style={{ width: 254, alignSelf: 'center' }}
        />
      ) : null}

      {success ? (
        <>
          <PillButton
            label="Scan Next Ticket"
            variant="success"
            onPress={onClose}
            height={ACTION_HEIGHT}
            radius={ACTION_RADIUS}
            textSize={ACTION_TEXT}
            textWeight="medium"
            icon={<ScanLine size={24} color={colors.white} />}
          />
          <PillButton
            label="View Attendee List"
            variant="lavender"
            onPress={onViewAttendees ?? onClose}
            height={ACTION_HEIGHT}
            radius={ACTION_RADIUS}
            textSize={ACTION_TEXT}
            textWeight="medium"
            style={{ marginTop: 12, width: 254, alignSelf: 'center' }}
          />
        </>
      ) : null}

      {!canCheckIn && !canCheckOut && !success ? (
        <>
          {outcome === 'cancelled' || outcome === 'event_ended' || outcome === 'not_live' ? (
            <PillButton
              label={
                outcome === 'cancelled'
                  ? 'Ticket Cancelled'
                  : outcome === 'event_ended'
                    ? 'Event Completed'
                    : (ticket?.check_in_button_text || 'Event Is Upcoming')
              }
              disabled
              variant="danger"
              height={ACTION_HEIGHT}
              radius={ACTION_RADIUS}
              textSize={outcome === 'not_live' ? 16 : 18}
              style={{
                backgroundColor:
                  outcome === 'cancelled'
                    ? colors.redText
                    : outcome === 'not_live'
                      ? colors.mutedPurple
                      : colors.red,
              }}
            />
          ) : null}
          <View style={{ flexDirection: 'row', marginTop: 12 }}>
            <PillButton
              label="Back to Scanner"
              onPress={onClose}
              height={ACTION_HEIGHT}
              radius={ACTION_RADIUS}
              textSize={14}
              textWeight="semibold"
              style={{ flex: 1 }}
            />
            <PillButton
              label="Back to Home"
              variant="secondary"
              onPress={onBackToHome ?? onClose}
              height={ACTION_HEIGHT}
              radius={ACTION_RADIUS}
              textSize={14}
              textWeight="semibold"
              style={{ flex: 1, marginLeft: 8, backgroundColor: colors.gray200, borderWidth: 0 }}
            />
          </View>
        </>
      ) : null}
    </ScrollView>
  );

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <View style={styles.handle} />
          {success ? (
            <LinearGradient
              colors={['#D6FAE5', '#FFFFFF']}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={styles.successShell}
            >
              {content}
            </LinearGradient>
          ) : (
            content
          )}
        </View>
      </View>
    </Modal>
  );
}

function Row({
  label,
  value,
  valueColor,
  last,
}: {
  label: string;
  value: string;
  valueColor?: string;
  last?: boolean;
}) {
  return (
    <View style={[styles.row, last ? null : styles.rowBorder]}>
      <T w="medium" size={12} color={colors.muted} style={{ flexShrink: 0 }}>
        {label}
      </T>
      <T
        w={valueColor ? 'bold' : 'medium'}
        size={12}
        color={valueColor ?? colors.black}
        numberOfLines={1}
        style={{ marginLeft: 16, flex: 1, textAlign: 'right' }}
      >
        {value}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.overlay },
  sheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 20,
    paddingTop: 10,
    maxHeight: '92%',
    ...shadow.sheet,
  },
  successShell: {
    borderRadius: 20,
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.borderSoft,
    marginBottom: 16,
  },
  header: { alignItems: 'center', paddingBottom: 4 },
  statusCircle: {
    width: 61,
    height: 61,
    borderRadius: 31,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailCard: {
    borderWidth: 1,
    borderColor: 'rgba(104,104,104,0.3)',
    borderRadius: radius.md,
    padding: 16,
    marginTop: 16,
  },
  detailCardTall: { minHeight: 309, justifyContent: 'space-between' },
  identity: { flexDirection: 'row', alignItems: 'center' },
  avatar: {
    width: 63,
    height: 63,
    borderRadius: 32,
    backgroundColor: colors.borderSoft,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
  },
  rowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(174,174,174,0.5)',
  },
  recordedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(104,104,104,0.3)',
    borderRadius: radius.md,
    paddingHorizontal: 16,
    paddingVertical: 10,
    minHeight: 65,
    marginTop: 12,
  },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bgSoft,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 12,
  },
});
