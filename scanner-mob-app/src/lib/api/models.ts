export type ScannerRole = 'admin' | 'verifier';

export interface ScannerEvent {
  id: string;
  name: string;
  venue_name?: string;
  venueName?: string;
  date?: string;
  time?: string;
  city?: string;
  portrait_image_url?: string;
  landscape_image_url?: string;
  status?: string;
  is_canceled?: boolean;
}

export interface ScannerEventEntry {
  event: ScannerEvent;
  event_id: string;
  lifecycle_status: 'upcoming' | 'live' | 'completed' | 'cancelled' | string;
  is_live: boolean;
  can_check_in: boolean;
  can_check_out: boolean;
  scanner_opens_at?: string;
  event_starts_at?: string;
  event_ends_at?: string;
  status_message?: string;
  gate?: string;
}

export interface ScannerEventsResponse {
  events: ScannerEventEntry[];
}

export interface ScannerStats {
  totalBooked: number;
  totalCheckedIn: number;
  totalCheckedOut: number;
  totalAttendees: number;
  cancelledTickets: number;
}

export interface ActiveEventResponse {
  event: ScannerEvent;
  event_id: string;
  lifecycle_status: string;
  is_live: boolean;
  can_check_in: boolean;
  can_check_out: boolean;
  verifier_gate?: string;
  stats: ScannerStats;
}

export interface TicketTier {
  id?: string;
  category: string;
  quantity: number;
  price?: number;
  checked_in?: boolean;
  check_in_time?: string;
}

export interface AnalyticsTier {
  name: string;
  total: number;
  checkedIn: number;
  checkedOut: number;
}

export interface HourlyVelocity {
  hour: number;
  label: string;
  count: number;
}

export interface ScannerAnalyticsResponse {
  event: { id: string; name: string; date?: string; venue_name?: string; status?: string };
  summary: { totalBooked: number; totalCheckedIn: number; totalCheckedOut: number };
  ticketTiers: AnalyticsTier[];
  hourlyVelocity: HourlyVelocity[];
}

export interface TicketDetail {
  id: string;
  booking_id?: string;
  event_id?: string;
  event_name?: string;
  event_image_url?: string;
  venue_name?: string;
  venue_address?: string;
  city?: string;
  date?: string;
  time?: string;
  user_name?: string;
  user_phone?: string;
  user_email?: string;
  tickets?: TicketTier[];
  status?: string;
  verified_status?: string;
  check_in_time_str?: string;
  check_out_time_str?: string;
  verified_gate?: string;
  verified_day?: string;
  verified_by?: string;
  event_lifecycle?: string;
  event_end_date?: string;
  can_check_in?: boolean;
  can_check_out?: boolean;
  check_in_blocked_reason?: string;
  check_in_button_text?: string;
  status_message?: string;
  scanner_opens_at?: string;
  event_starts_at?: string;
  event_ends_at?: string;
}

export interface LoginResponse {
  token: string;
  role: ScannerRole;
  message?: string;
  email?: string;
  phone?: string;
  id?: string;
  name?: string;
  gate?: string;
}

export interface VerifierAssignment {
  id: string;
  eventId: string;
  gate: string;
  isActive: boolean;
}

export interface Verifier {
  phone: string;
  organizerId?: string;
  eventId?: string;
  name: string;
  gate: string;
  createdAt?: string;
  assignments?: VerifierAssignment[];
}

export interface Gate {
  id: string;
  organizerId?: string;
  name: string;
  createdAt?: string;
}

export interface AttendeeLog {
  id: number;
  booking_id: string;
  user_name: string;
  user_email: string;
  booking_category: string;
  ticket_count: number;
  gate_entered: string;
  verified_by: string;
  status: string;
  booked_at?: string;
  check_in_time_str?: string;
  check_out_time_str?: string;
}

export interface UnverifiedBooking {
  booking_id: string;
  user_name: string;
  user_email: string;
  user_phone?: string;
  booking_category: string;
  ticket_count: number;
  status: string;
  booked_at?: string;
}

export interface AttendeesData {
  totalCheckedIn: number;
  totalRecords: number;
  totalPages: number;
  page: number;
  limit: number;
  checkedIn: AttendeeLog[];
  unverified: UnverifiedBooking[];
  canCheckIn?: boolean;
}

export interface AttendeesResponse {
  success: boolean;
  data: AttendeesData;
}

export interface CheckInResponse {
  message?: string;
  verified?: {
    status?: string;
    checkInTimeStr?: string;
    checkOutTimeStr?: string;
    check_in_time_str?: string;
    check_out_time_str?: string;
    gate?: string;
    day?: string;
  };
}

export type ScanOutcome =
  | 'valid'
  | 'already_checked_in'
  | 'already_checked_out'
  | 'not_live'
  | 'event_ended'
  | 'cancelled';

export interface ScanHistoryEntry {
  id: string;
  bookingId: string;
  userName: string;
  phone: string;
  category: string;
  quantity: number;
  gate: string;
  outcome: ScanOutcome | 'failed';
  message?: string;
  scannedAt: string;
  synced: boolean;
}
