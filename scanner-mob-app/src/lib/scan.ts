import { colors } from '../theme';
import type { ScanOutcome, TicketDetail } from './api/models';

export interface OutcomeMeta {
  title: string;
  subtitle: string;
  tone: 'green' | 'amber' | 'red' | 'gray';
  color: string;
  soft: string;
  label: string;
}

export function resolveOutcome(ticket: TicketDetail): ScanOutcome {
  const lifecycle = (ticket.event_lifecycle ?? '').toLowerCase();
  const status = (ticket.status ?? '').toLowerCase();
  const verified = (ticket.verified_status ?? '').toLowerCase();

  if (status === 'cancelled' || status === 'refunded' || lifecycle === 'cancelled') return 'cancelled';
  if (lifecycle === 'completed' || lifecycle === 'past' || ticket.status_message === 'Event Completed') {
    return 'event_ended';
  }
  if (lifecycle === 'upcoming' || (ticket.can_check_in === false && lifecycle !== 'live')) return 'not_live';
  if (status === 'checked_in' || verified === 'checked_in' || status === 'partially_checked_in') {
    return 'already_checked_in';
  }
  if (status === 'checked_out' || verified === 'checked_out') return 'already_checked_out';
  return 'valid';
}

export function outcomeMeta(outcome: ScanOutcome, ticket?: TicketDetail | null): OutcomeMeta {
  switch (outcome) {
    case 'valid':
      return {
        title: 'Ticket Verified!',
        subtitle: 'ENTRY APPROVED',
        tone: 'green',
        color: colors.green,
        soft: colors.greenSoft,
        label: 'VALID',
      };
    case 'already_checked_in':
      return {
        title: 'Already Checked In',
        subtitle: ticket?.check_in_time_str ? `AT ${ticket.check_in_time_str}` : 'DUPLICATE ENTRY',
        tone: 'amber',
        color: colors.greenDark,
        soft: colors.greenSoft,
        label: 'CHECKED IN',
      };
    case 'already_checked_out':
      return {
        title: 'Already Checked Out',
        subtitle: ticket?.check_out_time_str ? `AT ${ticket.check_out_time_str}` : 'LEFT THE VENUE',
        tone: 'gray',
        color: colors.muted,
        soft: colors.bgSoft,
        label: 'CHECKED OUT',
      };
    case 'not_live':
      return {
        title: 'Scanner Not Open',
        subtitle: (ticket?.check_in_blocked_reason ?? 'EVENT IS NOT LIVE').toUpperCase(),
        tone: 'amber',
        color: colors.mutedPurple,
        soft: colors.bgSoft,
        label: 'NOT LIVE',
      };
    case 'event_ended':
      return {
        title: 'Event Completed',
        subtitle: 'THIS EVENT HAS ENDED',
        tone: 'red',
        color: colors.red,
        soft: colors.redSoft,
        label: 'EXPIRED',
      };
    case 'cancelled':
      return {
        title: 'Ticket Cancelled',
        subtitle: 'ENTRY NOT PERMITTED',
        tone: 'red',
        color: colors.red,
        soft: colors.redSoft,
        label: 'INVALID',
      };
    default:
      return {
        title: 'Invalid Ticket',
        subtitle: 'ENTRY NOT PERMITTED',
        tone: 'red',
        color: colors.red,
        soft: colors.redSoft,
        label: 'INVALID',
      };
  }
}

export function ticketQuantity(ticket: TicketDetail): number {
  if (!ticket.tickets || ticket.tickets.length === 0) return 1;
  const total = ticket.tickets.reduce((sum, tier) => sum + (Number(tier.quantity) || 0), 0);
  return total || 1;
}

export function ticketCategories(ticket: TicketDetail): string {
  if (!ticket.tickets || ticket.tickets.length === 0) return 'Standard';
  const names = Array.from(new Set(ticket.tickets.map((tier) => tier.category).filter(Boolean)));
  return names.length > 0 ? names.join(' + ') : 'Standard';
}

export function extractTicketId(raw: string): string {
  const value = raw.trim();
  if (value.includes('/qr-verify/') || value.includes('/ticket/')) {
    const parts = value.split('/');
    return parts[parts.length - 1];
  }
  return value;
}
