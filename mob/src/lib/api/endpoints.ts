import { validateVerifiedIdentity, normalizeIndianPhone } from '../auth/phone';
import { ApiError, extractSessionToken, request, requestFull } from './client';
import {
  asArray,
  asNumber,
  asOptionalString,
  asRecord,
  asString,
  normalizeBooking,
  normalizeEvent,
  normalizeOffers,
  normalizePlay,
  normalizeQuote,
  type BookingModel,
  type EventModel,
  type OfferModel,
  type PlayModel,
  type QuoteModel,
} from './models';

export interface Paginated<T> {
  items: T[];
  nextCursor: string | null;
}

/**
 * Re-exported for callers that only import from this module: `isSlotConflict`
 * detects the backend's 409 "Slot Unavailable" answer to `lockSlot`.
 */
export { isSlotConflict } from './client';

export interface EventLists {
  events: EventModel[];
  plays: PlayModel[];
}

/* ------------------------------------------------------------------ lists */

export async function fetchHome(signal?: AbortSignal): Promise<EventLists> {
  const payload = await request<Record<string, unknown>>('/api/mobile/home', { signal });
  return {
    events: asArray(payload.events)
      .map(normalizeEvent)
      .filter((event): event is EventModel => event !== null),
    plays: asArray(payload.plays)
      .map(normalizePlay)
      .filter((play): play is PlayModel => play !== null),
  };
}

export async function fetchEvents(
  params: {
    category?: string;
    city?: string;
    /** Matches `artists.name` (case-insensitive substring) server-side. */
    artist?: string;
    /** YYYY-MM-DD, filtered server-side in IST. */
    date?: string;
    limit?: number;
    after?: string | null;
  },
  signal?: AbortSignal,
): Promise<Paginated<EventModel>> {
  const query = new URLSearchParams();
  if (params.category) query.set('category', params.category);
  if (params.city) query.set('city', params.city);
  if (params.artist) query.set('artist', params.artist);
  if (params.date) query.set('date', params.date);
  query.set('limit', String(params.limit ?? 20));
  if (params.after) query.set('after', params.after);

  const payload = await request<Record<string, unknown>>(`/api/mobile/events?${query}`, { signal });
  return {
    items: asArray(payload.events)
      .map(normalizeEvent)
      .filter((event): event is EventModel => event !== null),
    nextCursor: asOptionalString(payload.next_cursor) ?? null,
  };
}

/** Pages through the events list so screens that filter client-side see everything. */
export async function fetchAllEvents(
  params: { category?: string; city?: string; artist?: string; limit?: number; maxPages?: number } = {},
  signal?: AbortSignal,
): Promise<EventModel[]> {
  const limit = params.limit ?? 100;
  const maxPages = params.maxPages ?? 5;
  const all: EventModel[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < maxPages; page += 1) {
    const result = await fetchEvents({ ...params, limit, after: cursor }, signal);
    all.push(...result.items);
    if (!result.nextCursor || result.items.length < limit) break;
    cursor = result.nextCursor;
  }
  return all;
}

/** Pages through the plays list so screens that filter client-side see everything. */
export async function fetchAllPlays(
  params: { category?: string; limit?: number; maxPages?: number } = {},
  signal?: AbortSignal,
): Promise<PlayModel[]> {
  const limit = params.limit ?? 100;
  const maxPages = params.maxPages ?? 5;
  const all: PlayModel[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < maxPages; page += 1) {
    const result = await fetchPlays({ ...params, limit, after: cursor }, signal);
    all.push(...result.items);
    if (!result.nextCursor || result.items.length < limit) break;
    cursor = result.nextCursor;
  }
  return all;
}

export async function fetchPlays(
  params: { category?: string; limit?: number; after?: string | null },
  signal?: AbortSignal,
): Promise<Paginated<PlayModel>> {
  const query = new URLSearchParams();
  if (params.category) query.set('category', params.category);
  query.set('limit', String(params.limit ?? 20));
  if (params.after) query.set('after', params.after);

  const payload = await request<Record<string, unknown>>(`/api/mobile/plays?${query}`, { signal });
  return {
    items: asArray(payload.plays)
      .map(normalizePlay)
      .filter((play): play is PlayModel => play !== null),
    nextCursor: asOptionalString(payload.next_cursor) ?? null,
  };
}

/* ---------------------------------------------------------------- details */

export async function fetchEventDetail(
  idOrSlug: string,
  signal?: AbortSignal,
): Promise<{ event: EventModel; offers: OfferModel[] }> {
  const payload = await request<Record<string, unknown>>(
    `/api/mobile/event/${encodeURIComponent(idOrSlug)}`,
    { signal },
  );
  const event = normalizeEvent(payload.event);
  if (!event) throw new Error('Event not found');
  return { event, offers: normalizeOffers(payload.offers) };
}

export interface ChooseTicketsPayload {
  event: EventModel;
  booked: Record<string, number>;
  offers: OfferModel[];
}

export async function fetchChooseTickets(
  id: string,
  signal?: AbortSignal,
): Promise<ChooseTicketsPayload> {
  const payload = await request<Record<string, unknown>>(
    `/api/mobile/event/${encodeURIComponent(id)}/choose-tickets`,
    { signal },
  );
  const event = normalizeEvent(payload.event);
  if (!event) throw new Error('Event not found');

  const bookedRaw = asRecord(payload.booked);
  const booked: Record<string, number> = {};
  Object.entries(bookedRaw).forEach(([key, value]) => {
    booked[key] = asNumber(value);
  });

  return { event, booked, offers: normalizeOffers(payload.offers) };
}

export async function fetchPlayDetail(
  id: string,
  signal?: AbortSignal,
): Promise<{ play: PlayModel; offers: OfferModel[] }> {
  const payload = await request<Record<string, unknown>>(
    `/api/mobile/play/${encodeURIComponent(id)}`,
    { signal },
  );
  const play = normalizePlay(payload.play);
  if (!play) throw new Error('Venue not found');
  return { play, offers: normalizeOffers(payload.offers) };
}

/** Play details are ID-only on the backend, so resolve the slug from the list first. */
export async function resolvePlayByName(name: string, signal?: AbortSignal): Promise<PlayModel | null> {
  const slug = slugifyClient(name);
  let cursor: string | null = null;
  for (let page = 0; page < 5; page += 1) {
    const { items, nextCursor } = await fetchPlays({ limit: 50, after: cursor }, signal);
    const match =
      items.find((play) => slugifyClient(play.name) === slug) ??
      items.find((play) => play.id === name) ??
      items.find((play) => play.name.toLowerCase() === name.toLowerCase());
    if (match) return match;
    if (!nextCursor) return null;
    cursor = nextCursor;
  }
  return null;
}

export async function fetchPlayBookedSlots(
  id: string,
  date: string,
  signal?: AbortSignal,
): Promise<unknown> {
  return request(`/api/play/${encodeURIComponent(id)}/booked-slots?date=${encodeURIComponent(date)}`, {
    signal,
  });
}

/* ------------------------------------------------------------------- auth */

export interface SendOtpResult {
  alreadySent: boolean;
  remainingCooldown: number;
}

export async function sendOtp(phone: string): Promise<SendOtpResult> {
  const normalizedPhone = normalizeIndianPhone(phone);
  if (!normalizedPhone) throw new Error('Please enter a valid 10-digit Indian mobile number');

  const payload = await request<Record<string, unknown>>('/api/mobile/send-otp', {
    method: 'POST',
    body: { phone: normalizedPhone },
  });
  return {
    alreadySent: payload.already_sent === true,
    remainingCooldown: asNumber(payload.remaining_cooldown, 120),
  };
}

export interface VerifyOtpResult {
  userId: string;
  phone: string;
  name: string;
  email?: string;
  /** JWT captured from the Set-Cookie header; required for Bearer auth on native. */
  sessionToken: string | null;
}

export async function verifyOtp(token: string): Promise<VerifyOtpResult> {
  const separator = token.indexOf(':');
  const phone = separator >= 0 ? token.slice(0, separator) : token;
  const code = separator >= 0 ? token.slice(separator + 1) : '';
  const normalizedPhone = normalizeIndianPhone(phone);
  if (!normalizedPhone || !/^\d{6}$/.test(code)) {
    throw new Error('Please enter a valid mobile number and 6-digit OTP');
  }

  const { data: payload, headers } = await requestFull<Record<string, unknown>>('/api/mobile/verify-otp', {
    method: 'POST',
    body: { token: `${normalizedPhone}:${code}` },
  });
  const user = asRecord(payload.user);
  const identity = validateVerifiedIdentity(
    asString(user.id ?? payload.id),
    asString(user.phone ?? payload.phone),
    normalizedPhone,
  );
  if (!identity) throw new Error('The sign-in response was invalid. Please try again.');
  const rawName = asString(user.name ?? payload.name, '').trim();
  return {
    userId: identity.userId,
    phone: identity.phone,
    // `??` does not catch an empty string, so fall back explicitly.
    name: rawName || 'Ticpin User',
    email: asOptionalString(user.email),
    sessionToken: asOptionalString(payload.session_token) ?? extractSessionToken(headers),
  };
}

export async function fetchProfile(userId: string, signal?: AbortSignal) {
  const payload = await request<Record<string, unknown>>(`/api/user/${encodeURIComponent(userId)}`, {
    auth: true,
    signal,
  });
  const record = asRecord(payload.user ?? payload);
  return {
    id: asString(record.id),
    name: asString(record.name, 'Ticpin User'),
    phone: asString(record.phone),
    email: asOptionalString(record.email),
  };
}

/** Persists the user's display name / billing email on the account. */
export async function updateUserProfile(
  userId: string,
  patch: { name?: string; email?: string },
): Promise<{ name?: string; email?: string }> {
  const payload = await request<Record<string, unknown>>(`/api/user/${encodeURIComponent(userId)}`, {
    method: 'PUT',
    auth: true,
    body: { name: patch.name ?? '', email: patch.email ?? '' },
  });
  const record = asRecord(payload.user);
  return {
    name: asOptionalString(record.name),
    email: asOptionalString(record.email),
  };
}

/* ------------------------------------------------------------------- pass */

export interface PassBenefitCounts {
  total: number;
  used: number;
  remaining: number;
}

export interface PassModel {
  id: string;
  status: string;
  qrToken: string;
  price: number;
  startDate?: string;
  endDate?: string;
  turfBookings: PassBenefitCounts;
  diningVouchers: PassBenefitCounts & { valueEach: number };
  eventsDiscountActive: boolean;
}

export interface PassPlan {
  price: number;
  durationMonths: number;
  turfBookings: number;
  diningVouchers: number;
  diningValueEach: number;
  eventsDiscountPercent: number;
}

export async function fetchPassPlan(signal?: AbortSignal): Promise<PassPlan> {
  const payload = await request<Record<string, unknown>>('/api/pass/price', { signal });
  const benefits = asRecord(payload.benefits);
  const turf = asRecord(benefits.turf_bookings);
  const dining = asRecord(benefits.dining_vouchers);
  return {
    price: asNumber(payload.price),
    durationMonths: asNumber(payload.duration_months, 3),
    turfBookings: asNumber(turf.total, 2),
    diningVouchers: asNumber(dining.total, 2),
    diningValueEach: asNumber(dining.value_each, 250),
    eventsDiscountPercent: asNumber(benefits.events_discount_percent, 10),
  };
}

/** Returns the user's active pass, or null when they do not have one. */
export async function fetchPass(userId: string, signal?: AbortSignal): Promise<PassModel | null> {
  const payload = await request<unknown>(`/api/pass/user/${encodeURIComponent(userId)}`, {
    auth: true,
    signal,
  });
  const record = asRecord(payload);
  if (!record.id) return null;
  const benefits = asRecord(record.benefits);
  const turf = asRecord(benefits.turf_bookings);
  const dining = asRecord(benefits.dining_vouchers);
  return {
    id: asString(record.id),
    status: asString(record.status, 'active'),
    qrToken: asString(record.qr_token),
    price: asNumber(record.price),
    startDate: asOptionalString(record.start_date),
    endDate: asOptionalString(record.end_date),
    turfBookings: {
      total: asNumber(turf.total),
      used: asNumber(turf.used),
      remaining: asNumber(turf.remaining),
    },
    diningVouchers: {
      total: asNumber(dining.total),
      used: asNumber(dining.used),
      remaining: asNumber(dining.remaining),
      valueEach: asNumber(dining.value_each),
    },
    eventsDiscountActive: benefits.events_discount_active === true,
  };
}

/* ------------------------------------------------------------------- chat */

export interface ChatMessageModel {
  id: string;
  sender: 'user' | 'admin' | 'assistant' | string;
  message: string;
  createdAt?: string;
}

export async function createChatSession(input: {
  userName: string;
  userEmail: string;
  category?: string;
}): Promise<string> {
  const payload = await request<Record<string, unknown>>('/api/chat/sessions', {
    method: 'POST',
    auth: true,
    body: {
      userName: input.userName,
      userEmail: input.userEmail,
      userType: 'user',
      category: input.category ?? 'event',
    },
  });
  return asString(payload.sessionId ?? payload.session_id ?? payload.id);
}

export async function fetchChatMessages(
  sessionId: string,
  signal?: AbortSignal,
): Promise<ChatMessageModel[]> {
  const payload = await request<unknown>(`/api/chat/sessions/${encodeURIComponent(sessionId)}/messages`, {
    auth: true,
    signal,
  });
  const messages: ChatMessageModel[] = [];
  for (const item of asArray(payload)) {
    const record = asRecord(item);
    const id = asString(record.id);
    if (!id) continue;
    messages.push({
      id,
      sender: asString(record.sender, 'user'),
      message: asString(record.message),
      createdAt: asOptionalString(record.createdAt),
    });
  }
  return messages;
}

export async function sendChatMessage(sessionId: string, message: string): Promise<void> {
  await request(`/api/chat/sessions/${encodeURIComponent(sessionId)}/messages`, {
    method: 'POST',
    auth: true,
    body: { message, sender: 'user' },
  });
}

export async function fetchChatQuestions(category?: string): Promise<{ id: string; question: string }[]> {
  const query = category ? `?category=${encodeURIComponent(category)}` : '';
  const payload = await request<unknown>(`/api/chat/questions${query}`);
  return asArray(payload)
    .map((item) => {
      const record = asRecord(item);
      const question = asString(record.question);
      if (!question) return null;
      return { id: asString(record.id, question), question };
    })
    .filter((q): q is { id: string; question: string } => q !== null);
}

export async function logoutUser(): Promise<void> {
  await request('/api/auth/logout/user', { method: 'POST', auth: true }).catch(() => {});
}

/* ------------------------------------------------------------------ likes */

export type LikeType = 'event' | 'play';

export async function fetchLikes(signal?: AbortSignal): Promise<Record<'events' | 'play', string[]>> {
  const payload = await request<Record<string, unknown>>('/api/user/likes', { auth: true, signal });
  return {
    events: asArray(payload.events ?? payload.likedEventIds).map((id) => asString(id)).filter(Boolean),
    play: asArray(payload.play).map((id) => asString(id)).filter(Boolean),
  };
}

export async function toggleLike(type: LikeType, id: string): Promise<boolean> {
  const payload = await request<Record<string, unknown>>(
    `/api/user/likes/${type}/${encodeURIComponent(id)}`,
    { method: 'POST', auth: true },
  );
  return payload.liked === true;
}

/* --------------------------------------------------------------- bookings */

export async function fetchBookings(signal?: AbortSignal): Promise<BookingModel[]> {
  const payload = await request<unknown>('/api/mobile/bookings', { auth: true, signal });
  return asArray(payload)
    .map((item) => normalizeBooking(item, 'events'))
    .filter((booking): booking is BookingModel => booking !== null);
}

export async function fetchBookingDetails(id: string, signal?: AbortSignal): Promise<BookingModel | null> {
  const payload = await request<unknown>(`/api/mobile/bookings/${encodeURIComponent(id)}`, {
    auth: true,
    signal,
  });
  return normalizeBooking(payload, 'events');
}

export async function cancelBooking(id: string, category: BookingModel['category']): Promise<void> {
  await request(
    `/api/bookings/${encodeURIComponent(id)}/cancel?category=${encodeURIComponent(category)}`,
    {
      method: 'PUT',
      auth: true,
    },
  );
}

/* -------------------------------------------------------- event checkout */

export interface QuoteInput {
  eventId: string;
  tickets: { category: string; quantity: number }[];
  couponCode?: string;
  offerId?: string;
  reservationId?: string;
  useTicpass?: boolean;
  billingState?: string;
}

export async function fetchEventQuote(input: QuoteInput, signal?: AbortSignal): Promise<QuoteModel> {
  const payload = await request<Record<string, unknown>>('/api/bookings/events/quote', {
    method: 'POST',
    auth: true,
    signal,
    body: {
      event_id: input.eventId,
      tickets: input.tickets,
      coupon_code: input.couponCode ?? '',
      offer_id: input.offerId ?? '',
      reservation_id: input.reservationId ?? '',
      use_ticpass: input.useTicpass ?? false,
      billing_state: input.billingState ?? '',
      // Mobile quotes before it holds a reservation, so the cart must win over
      // any leftover lock from an earlier attempt. The web does not send this.
      prefer_tickets: true,
    },
  });
  return normalizeQuote(payload);
}

export interface ReserveResult {
  reservationId: string;
  expiresAt?: string;
}

export async function reserveTickets(input: {
  eventId: string;
  userId: string;
  tickets: { category: string; quantity: number }[];
  previousReservationId?: string;
}): Promise<ReserveResult> {
  const payload = await request<Record<string, unknown>>('/api/bookings/events/reserve', {
    method: 'POST',
    auth: true,
    body: {
      event_id: input.eventId,
      user_id: input.userId,
      tickets: input.tickets,
      previous_reservation_id: input.previousReservationId ?? '',
    },
  });
  return {
    reservationId: asString(payload.reservation_id ?? asRecord(payload.reservation).id),
    expiresAt: asOptionalString(payload.expires_at ?? payload.expiresAt),
  };
}

export async function verifyReservation(eventId: string, reservationId: string): Promise<boolean> {
  const payload = await request<Record<string, unknown>>('/api/bookings/events/verify-reservation', {
    method: 'POST',
    auth: true,
    body: { event_id: eventId, reservation_id: reservationId },
  });
  return payload.valid === true || payload.success === true || payload.status === 'active';
}

export async function unlockReservation(reservationId: string): Promise<void> {
  await request('/api/bookings/events/unlock-reservation', {
    method: 'POST',
    auth: true,
    body: { reservation_id: reservationId },
  }).catch(() => {});
}

export async function startPayment(reservationId: string): Promise<{ paymentExpiresAt?: string }> {
  const payload = await request<Record<string, unknown>>('/api/bookings/events/start-payment', {
    method: 'POST',
    auth: true,
    body: { reservation_id: reservationId },
  });
  return { paymentExpiresAt: asOptionalString(payload.payment_expires_at) };
}

export async function failPayment(reservationId: string): Promise<void> {
  await request('/api/bookings/events/fail-payment', {
    method: 'POST',
    auth: true,
    body: { reservation_id: reservationId },
  }).catch(() => {});
}

/* ------------------------------------------- reservations & slot locks */

/**
 * A reservation the backend still considers live for this user + event.
 *
 * Shape mirrors `bookingctrl.GetActiveReservation`
 * (`postgresbackend/controller/booking/reservation.go:57-65`).
 */
export interface ActiveReservation {
  reservationId: string;
  expiresAt?: string;
  status?: string;
  tickets?: { category: string; quantity: number }[];
}

/**
 * Recovers an in-flight ticket hold so a checkout can resume after a reload.
 *
 * Returns `null` when nothing is held: the handler answers
 * `200 { active: false }` (`reservation.go:46-48`), and a 404 / empty body is
 * also treated as "none" rather than an error.
 */
export async function fetchActiveReservation(input: {
  eventId: string;
  userId: string;
  reservationId?: string;
}): Promise<ActiveReservation | null> {
  const query = new URLSearchParams();
  query.set('event_id', input.eventId);
  query.set('user_id', input.userId);
  if (input.reservationId) query.set('reservation_id', input.reservationId);

  // A 404 means "nothing held" here, not a failure — the endpoint is a lookup,
  // not a resource fetch.
  const payload = await request<Record<string, unknown>>(
    `/api/bookings/events/active-reservation?${query}`,
    { auth: true },
  ).catch((error) => {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  });
  if (!payload) return null;

  const record = asRecord(payload);
  // `{ active: false }` is the explicit "no hold" answer.
  if (record.active === false) return null;

  const reservation = asRecord(record.reservation);
  const reservationId = asOptionalString(record.reservation_id ?? reservation.id);
  if (!reservationId) return null;

  return {
    reservationId,
    expiresAt: asOptionalString(record.expires_at ?? record.expiresAt ?? reservation.expires_at ?? reservation.expiresAt),
    status: asOptionalString(record.status ?? reservation.status),
    tickets: asArray(record.tickets ?? reservation.tickets)
      .map((item) => {
        const ticket = asRecord(item);
        return { category: asString(ticket.category), quantity: asNumber(ticket.quantity) };
      })
      .filter((ticket) => ticket.category && ticket.quantity > 0),
  };
}

export type SlotLockType = 'play' | 'event' | 'dining';

/** Mirrors `models.SlotLock` (`postgresbackend/models/lock.go:7-21`). */
export interface SlotLock {
  id: string;
  lockKey: string;
  type: string;
  referenceId: string;
  date: string;
  slot: string;
  courtName?: string;
  expiresAt?: string;
}

export interface SlotLockInput {
  type: SlotLockType;
  referenceId: string;
  date: string;
  slot: string;
  /** Required by the backend when `type` is `play` (`lock.go:36-38`). */
  courtName?: string;
}

function normalizeSlotLock(value: unknown): SlotLock | null {
  const record = asRecord(value);
  const id = asString(record.id);
  if (!id) return null;
  return {
    id,
    lockKey: asString(record.lock_key),
    type: asString(record.type),
    referenceId: asString(record.reference_id),
    date: asString(record.date),
    slot: asString(record.slot),
    courtName: asOptionalString(record.court_name),
    expiresAt: asOptionalString(record.expires_at),
  };
}

/**
 * Body shared by lock/unlock. `lock_key` is deliberately absent: the backend
 * overwrites it with the authenticated user id (`lock.go:25-27` and `:73`), so
 * the client must never send one.
 */
function slotLockBody(input: SlotLockInput) {
  return {
    type: input.type,
    reference_id: input.referenceId,
    date: input.date,
    slot: input.slot,
    court_name: input.courtName ?? '',
  };
}

/**
 * Holds a slot for the current user. Throws an `ApiError` with `status === 409`
 * when someone else holds it — use `isSlotConflict` (from `./client`) to branch.
 */
export async function lockSlot(input: SlotLockInput): Promise<SlotLock> {
  const payload = await request<Record<string, unknown>>('/api/booking/lock', {
    method: 'POST',
    auth: true,
    body: slotLockBody(input),
  });
  const lock = normalizeSlotLock(payload.lock);
  if (!lock) {
    throw new ApiError('The slot lock could not be confirmed. Please try again.', 502);
  }
  return lock;
}

/** Releases one held slot. Best-effort, like `unlockReservation`. */
export async function unlockSlot(input: SlotLockInput): Promise<void> {
  await request('/api/booking/unlock', {
    method: 'POST',
    auth: true,
    body: slotLockBody(input),
  }).catch(() => {});
}

/**
 * Releases every lock this user holds for a category.
 *
 * The handler only reads `type` from the body (`lock.go:87-99`) — it resolves
 * the owner from the authenticated account.
 */
export async function unlockAllSlots(type: SlotLockType): Promise<void> {
  await request('/api/booking/unlock-all', {
    method: 'POST',
    auth: true,
    body: { type },
  }).catch(() => {});
}

/** Locks the current user still holds for a category (`{ success, locks }`). */
export async function fetchActiveLocks(type: SlotLockType): Promise<SlotLock[]> {
  const query = new URLSearchParams();
  query.set('type', type);
  // `GetUserActiveLocks` rejects an empty `lock_key` query param but then
  // replaces it with the authenticated user id (`lock.go:111-121`), so this is
  // only there to satisfy validation. The real key is never client-chosen.
  query.set('lock_key', 'self');

  const payload = await request<Record<string, unknown>>(`/api/booking/lock/status?${query}`, {
    auth: true,
  });
  return asArray(payload.locks)
    .map(normalizeSlotLock)
    .filter((lock): lock is SlotLock => lock !== null);
}

/**
 * Creates the payment-provider order. The native provider SDK is required to pay it.
 *
 * `amount` is in rupees — the backend converts to paise for the provider.
 * `notes` carries the booking context (`event_id`, `reservation_id`, `coupon_code`,
 * `offer_id`, `billing_state`) so the backend can re-price the order server-side.
 */
export async function createPaymentOrder(input: {
  amount: number;
  currency?: string;
  receipt?: string;
  customerId?: string;
  customerEmail?: string;
  customerPhone: string;
  type?: string;
  notes?: Record<string, string>;
}): Promise<{ orderId: string; amount: number; currency: string; keyId?: string }> {
  // Backend requires a positive amount and customer_phone (see payment.CreateOrderHandler).
  const payload = await request<Record<string, unknown>>('/api/payment/create-order', {
    method: 'POST',
    auth: true,
    body: {
      amount: input.amount,
      currency: input.currency ?? 'INR',
      receipt: input.receipt ?? '',
      customer_id: input.customerId ?? '',
      customer_email: input.customerEmail ?? '',
      customer_phone: input.customerPhone,
      return_url: '',
      type: input.type ?? 'event',
      notes: input.notes ?? {},
    },
  });
  return {
    orderId: asString(payload.order_id ?? payload.id),
    amount: asNumber(payload.amount, input.amount),
    currency: asString(payload.currency, 'INR'),
    // The provider key is returned as `razorpay_key` (see payment.OrderResponse).
    keyId: asOptionalString(payload.razorpay_key ?? payload.key_id ?? payload.keyId),
  };
}

/**
 * Server-side reconciliation of a provider order. Returns PAID once the backend
 * has matched the payment and confirmed the booking, which lets the app resume a
 * checkout that was completed while it was backgrounded (UPI app / browser).
 */
export async function fetchPaymentOrderStatus(orderId: string): Promise<{
  paid: boolean;
  paymentId?: string;
  bookingId?: string;
}> {
  const payload = await request<Record<string, unknown>>(
    `/api/mobile/payment/check-order-status?order_id=${encodeURIComponent(orderId)}`,
    { auth: true },
  );
  const status = asString(payload.status).toUpperCase();
  return {
    paid: status === 'PAID' || payload.paid === true,
    paymentId: asOptionalString(payload.payment_id),
    bookingId: asOptionalString(payload.booking_id),
  };
}

/** Confirms a pass purchase with the provider signature (activates the pass). */export async function verifyPassPayment(input: {
  razorpayPaymentId: string;
  razorpayOrderId: string;
  razorpaySignature: string;
  userId: string;
  email?: string;
  phone?: string;
}): Promise<void> {
  await request('/api/payment/verify-pass', {
    method: 'POST',
    auth: true,
    body: {
      razorpay_payment_id: input.razorpayPaymentId,
      razorpay_order_id: input.razorpayOrderId,
      razorpay_signature: input.razorpaySignature,
      user_id: input.userId,
      email: input.email ?? '',
      phone: input.phone ?? '',
    },
  });
}

export interface CreatedBooking {
  id: string;
  bookingId: string;
  status: string;
  grandTotal: number;
}

function normalizeCreatedBooking(payload: Record<string, unknown>): CreatedBooking {
  return {
    id: asString(payload.id),
    bookingId: asString(payload.booking_id ?? payload.id),
    status: asString(payload.status),
    grandTotal: asNumber(payload.grand_total),
  };
}

/**
 * Stages the event booking (`status: "pending"`) so the provider webhook has a row
 * to confirm once payment lands. Requires an active reservation.
 */
export async function createEventBooking(input: {
  eventId: string;
  userId: string;
  reservationId: string;
  userName: string;
  userEmail: string;
  userPhone: string;
  nationality?: string;
  state?: string;
  orderId?: string;
  couponCode?: string;
  offerId?: string;
  status?: 'pending' | 'booked' | 'failed' | 'cancelled';
  paymentId?: string;
  paymentGateway?: 'razorpay' | 'cashfree';
}): Promise<CreatedBooking> {
  const payload = await request<Record<string, unknown>>('/api/bookings/events', {
    method: 'POST',
    auth: true,
    body: {
      event_id: input.eventId,
      user_id: input.userId,
      reservation_id: input.reservationId,
      user_name: input.userName,
      user_email: input.userEmail,
      user_phone: input.userPhone,
      nationality: input.nationality ?? '',
      state: input.state ?? '',
      order_id: input.orderId ?? '',
      coupon_code: input.couponCode ?? '',
      offer_id: input.offerId ?? '',
      status: input.status ?? 'pending',
      payment_id: input.paymentId ?? '',
      payment_gateway: input.paymentGateway ?? 'razorpay',
    },
  });
  return normalizeCreatedBooking(payload);
}

/** Stages a play booking (`status: "pending"`) for webhook confirmation. */
export async function createPlayBooking(input: {
  playId: string;
  userId: string;
  venueName: string;
  userName: string;
  userEmail: string;
  userPhone: string;
  date: string;
  slot: string;
  duration: number;
  courts: { name: string; price: number; quantity: number }[];
  orderAmount: number;
  bookingFee: number;
  /**
   * Key of the slot lock being redeemed (`POST /api/booking/lock`). The backend
   * only honours it when it belongs to the authenticated user
   * (`controller/booking/play.go:131-147`).
   */
  lockKey?: string;
  couponCode?: string;
  offerId?: string;
  orderId?: string;
  state?: string;
  city?: string;
  status?: 'pending' | 'booked' | 'failed' | 'cancelled';
  paymentId?: string;
  paymentGateway?: 'razorpay' | 'cashfree';
}): Promise<CreatedBooking> {
  const payload = await request<Record<string, unknown>>('/api/bookings/play', {
    method: 'POST',
    auth: true,
    body: {
      play_id: input.playId,
      user_id: input.userId,
      venue_name: input.venueName,
      user_name: input.userName,
      user_email: input.userEmail,
      user_phone: input.userPhone,
      date: input.date,
      slot: input.slot,
      duration: input.duration,
      tickets: input.courts.map((court) => ({
        category: court.name,
        price: court.price,
        quantity: court.quantity,
      })),
      order_amount: input.orderAmount,
      booking_fee: input.bookingFee,
      lock_key: input.lockKey ?? '',
      coupon_code: input.couponCode ?? '',
      offer_id: input.offerId ?? '',
      order_id: input.orderId ?? '',
      state: input.state ?? '',
      city: input.city ?? '',
      payment_gateway: input.paymentGateway ?? 'razorpay',
      payment_id: input.paymentId ?? '',
      status: input.status ?? 'pending',
    },
  });
  return normalizeCreatedBooking(payload);
}

export interface CouponValidation {
  valid: boolean;
  discountAmount: number;
  code?: string;
  description?: string;
}

export async function validateCoupon(input: {
  code: string;
  category: 'events' | 'play';
  orderAmount: number;
  entityId?: string;
}): Promise<CouponValidation> {
  const payload = await request<Record<string, unknown>>('/api/coupons/validate', {
    method: 'POST',
    auth: true,
    body: {
      code: input.code,
      category: input.category,
      order_amount: input.orderAmount,
      entity_id: input.entityId ?? '',
    },
  });
  const coupon = asRecord(payload.coupon);
  return {
    valid: payload.valid === true,
    discountAmount: asNumber(payload.discount_amount),
    code: asOptionalString(coupon.code) ?? input.code,
    description: asOptionalString(coupon.description),
  };
}

/* ------------------------------------------------------------------ utils */

export function slugifyClient(text: string): string {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9 -]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}
