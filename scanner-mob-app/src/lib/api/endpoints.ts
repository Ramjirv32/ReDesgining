import { request } from './client';
import type {
  ActiveEventResponse,
  AttendeesResponse,
  CheckInResponse,
  Gate,
  LoginResponse,
  ScannerEventsResponse,
  ScannerRole,
  ScannerAnalyticsResponse,
  TicketDetail,
  Verifier,
} from './models';

/**
 * Scanner backend contract.
 *
 * These paths are implemented in `postgresbackend/routes/scanner/scanner.go`
 * and `postgresbackend/routes/booking/booking.go`. The login endpoints take
 * `type` ("admin" | "verifier") and `otp` — the older Flutter client called the
 * field `mode` / `code`, which the Go handlers never parsed.
 */

export interface SendOtpResult {
  message?: string;
  cooldown?: boolean;
  remaining?: number;
}

export function sendScannerOtp(input: {
  role: ScannerRole;
  email?: string;
  phone?: string;
}): Promise<SendOtpResult> {
  return request<SendOtpResult>('/api/scanner/login/send-otp', {
    method: 'POST',
    body: {
      type: input.role,
      ...(input.role === 'admin' ? { email: input.email } : { phone: input.phone }),
    },
  });
}

export function verifyScannerOtp(input: {
  role: ScannerRole;
  email?: string;
  phone?: string;
  otp: string;
}): Promise<LoginResponse> {
  return request<LoginResponse>('/api/scanner/login/verify-otp', {
    method: 'POST',
    body: {
      type: input.role,
      ...(input.role === 'admin' ? { email: input.email } : { phone: input.phone }),
      otp: input.otp,
    },
  });
}

export function logoutScanner(): Promise<{ message?: string }> {
  return request<{ message?: string }>('/api/scanner/logout', { method: 'POST', auth: true });
}

export function fetchScannerEvents(): Promise<ScannerEventsResponse> {
  return request<ScannerEventsResponse>('/api/scanner/events', { auth: true });
}

export function fetchActiveEvent(eventId: string): Promise<ActiveEventResponse> {
  return request<ActiveEventResponse>(
    `/api/scanner/active-event?event_id=${encodeURIComponent(eventId)}`,
    { auth: true },
  );
}

export function fetchAnalytics(eventId: string): Promise<ScannerAnalyticsResponse> {
  return request<ScannerAnalyticsResponse>(
    `/api/scanner/analytics?event_id=${encodeURIComponent(eventId)}`,
    { auth: true },
  );
}

export function fetchGates(): Promise<Gate[]> {
  return request<Gate[]>('/api/scanner/gates', { auth: true });
}

export function createGate(name: string): Promise<{ message?: string; gate?: Gate }> {
  return request('/api/scanner/gates', { method: 'POST', body: { name }, auth: true });
}

export function deleteGate(id: string): Promise<{ message?: string }> {
  return request(`/api/scanner/gates/${encodeURIComponent(id)}`, { method: 'DELETE', auth: true });
}

export function fetchVerifiers(eventId?: string): Promise<Verifier[]> {
  const query = eventId ? `?event_id=${encodeURIComponent(eventId)}` : '';
  return request<Verifier[]>(`/api/scanner/verifiers${query}`, { auth: true });
}

export function createVerifier(input: {
  name: string;
  phone: string;
  gate: string;
  eventId?: string;
}): Promise<{ message?: string; verifier?: Partial<Verifier> }> {
  return request('/api/scanner/verifiers', {
    method: 'POST',
    body: {
      name: input.name,
      phone: input.phone,
      gate: input.gate,
      event_id: input.eventId,
      eventId: input.eventId,
    },
    auth: true,
  });
}

export function updateVerifier(
  phone: string,
  input: { name?: string; phone?: string; gate?: string; eventId?: string },
): Promise<{ message?: string }> {
  return request(`/api/scanner/verifiers/${encodeURIComponent(phone)}`, {
    method: 'PUT',
    body: input,
    auth: true,
  });
}

export function deleteVerifier(phone: string, eventId?: string): Promise<{ message?: string }> {
  const query = eventId ? `?event_id=${encodeURIComponent(eventId)}` : '';
  return request(`/api/scanner/verifiers/${encodeURIComponent(phone)}${query}`, {
    method: 'DELETE',
    auth: true,
  });
}

/**
 * Looks a ticket up by booking id, QR short token, or the JWT embedded in the
 * QR payload. The Go handler resolves all three.
 */
export function fetchTicket(ticketId: string): Promise<TicketDetail> {
  return request<TicketDetail>(`/api/bookings/public/${encodeURIComponent(ticketId)}`, {
    auth: true,
  });
}

export function checkInTicket(ticketId: string, eventId?: string): Promise<CheckInResponse> {
  return request<CheckInResponse>(
    `/api/bookings/public/${encodeURIComponent(ticketId)}/checkin`,
    { method: 'POST', body: { event_id: eventId }, auth: true },
  );
}

export function checkOutTicket(ticketId: string, eventId?: string): Promise<CheckInResponse> {
  return request<CheckInResponse>(
    `/api/bookings/public/${encodeURIComponent(ticketId)}/checkout`,
    { method: 'POST', body: { event_id: eventId }, auth: true },
  );
}

export function fetchAttendees(options?: {
  eventId?: string;
  query?: string;
  category?: string;
  page?: number;
  limit?: number;
}): Promise<AttendeesResponse> {
  const params = new URLSearchParams();
  if (options?.eventId) params.append('event_id', options.eventId);
  if (options?.query) params.append('query', options.query);
  if (options?.category) params.append('category', options.category);
  if (options?.page) params.append('page', String(options.page));
  if (options?.limit) params.append('limit', String(options.limit));

  const qs = params.toString();
  return request<AttendeesResponse>(`/api/scanner/attendees${qs ? `?${qs}` : ''}`, {
    auth: true,
  });
}
