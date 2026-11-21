/**
 * Mobile-side view models.
 *
 * The Go API returns GORM models directly, so every field is optional at the
 * boundary: values can be null, numbers can arrive as strings, and arrays can
 * be missing. These normalizers are the single place that tolerates that.
 */

export interface TicketCategory {
  name: string;
  price: number;
  capacity: number;
  available?: number;
}

export interface EventArtist {
  id?: string;
  name: string;
  image_url?: string;
  description?: string;
  order_number?: number;
}

export interface Faq {
  question: string;
  answer: string;
}

export interface EventGuide {
  languages?: string[];
  min_age?: number;
  ticket_required_above_age?: number;
  venue_type?: string;
  audience_type?: string;
  is_kid_friendly?: boolean;
  is_pet_friendly?: boolean;
  gates_open_before?: boolean;
  gates_open_before_value?: number;
  gates_open_before_unit?: string;
  facilities?: string[];
}

export interface EventModel {
  id: string;
  slug?: string;
  name: string;
  description?: string;
  date?: string;
  time?: string;
  duration?: string;
  venue_name?: string;
  venue_address?: string;
  city?: string;
  portrait_image_url?: string;
  landscape_image_url?: string;
  gallery_urls?: string[];
  price_starts_from: number;
  /** Server-derived: true only when published inventory exists and none is left. */
  is_sold_out: boolean;
  category?: string;
  event_category?: string;
  language?: string;
  age_limit?: string;
  status: string;
  is_sales_paused: boolean;
  is_canceled: boolean;
  is_layout_based: boolean;
  ticket_categories: TicketCategory[];
  artists: EventArtist[];
  guide: EventGuide;
  faqs: Faq[];
  terms?: string;
  event_instructions?: string;
  ticket_open_date?: string;
  ticket_close_date?: string;
  event_end_date?: string;
  timezone?: string;
  layout_json?: string;
  short_url?: string;
  short_code?: string;
}

export interface Court {
  id: string;
  name: string;
  type: string;
  price: number;
  image_url?: string;
}

export interface PlayPricingPlan {
  start_time: string;
  end_time: string;
  price: number;
  weekend_price: number;
  use_weekend_pricing: boolean;
}

export interface PlayCustomAvailability {
  day: string;
  date: string;
  opening_time: string;
  closing_time: string;
  opening_period: string;
  closing_period: string;
  price: number;
}

export interface PlayModel {
  id: string;
  name: string;
  description?: string;
  city?: string;
  venue_address?: string;
  category?: string;
  sub_category?: string;
  dimension?: string;
  rating: number;
  price_starts_from: number;
  portrait_image_url?: string;
  landscape_image_url?: string;
  gallery_urls?: string[];
  opening_time?: string;
  closing_time?: string;
  pricing_format?: string;
  pricing_plans: PlayPricingPlan[];
  custom_availabilities: PlayCustomAvailability[];
  courts: Court[];
  guide: { facilities: string[]; is_pet_friendly?: boolean };
  faqs: Faq[];
  terms?: string;
  status: string;
}

export interface OfferModel {
  id: string;
  title: string;
  description: string;
  discount_type: 'percent' | 'flat';
  discount_value: number;
  image?: string;
}

export interface BookingTicketLine {
  name: string;
  price: number;
  quantity: number;
}

export interface BookingModel {
  id: string;
  category: 'events' | 'play' | 'dining';
  title: string;
  date?: string;
  time?: string;
  venue?: string;
  city?: string;
  image?: string;
  status: 'booked' | 'cancelled' | 'refunded' | 'pending' | 'failed' | 'pending_refund' | 'refund_failed';
  bookedAt?: string;
  tickets: BookingTicketLine[];
  guests?: number;
  duration?: number;
  slot?: string;
  total: number;
  orderAmount: number;
  bookingFee: number;
  raw: Record<string, unknown>;
}

export interface QuoteModel {
  ticketSubtotal: number;
  discountedTicketSubtotal: number;
  bookingFee: number;
  platformFeeBeforeGST: number;
  totalGST: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalDiscount: number;
  donationAmount: number;
  grandTotal: number;
  couponCode?: string;
  automaticOffer?: { id: string; title?: string } | null;
  ticpassApplied: boolean;
  tickets: BookingTicketLine[];
}

export interface ReservationModel {
  reservationId: string;
  expiresAt?: string;
  eventId: string;
  tickets: BookingTicketLine[];
}

/* ------------------------------------------------------------------ utils */

export function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function asString(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return fallback;
}

export function asOptionalString(value: unknown): string | undefined {
  const str = asString(value, '');
  return str ? str : undefined;
}

export function asNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

export function asBool(value: unknown, fallback = false): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return value === 'true';
  return fallback;
}

export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function asStringArray(value: unknown): string[] {
  return asArray(value).map((item) => asString(item)).filter(Boolean);
}

/**
 * Go serialises non-pointer ints/bools unconditionally, so an "unset" guide
 * number arrives as `0` (and an unset flag as `false`) rather than being
 * omitted. A guide value is only real when it is a positive number, which keeps
 * the UI from rendering "Age 0+" or "0 minutes".
 */
export const hasGuideValue = (n?: number | null): boolean => typeof n === 'number' && n > 0;

/* ------------------------------------------------------------- normalizers */

function normalizeTicketCategories(value: unknown): TicketCategory[] {
  return asArray(value).map((item) => {
    const record = asRecord(item);
    return {
      name: asString(record.name, 'Ticket'),
      price: asNumber(record.price),
      capacity: asNumber(record.capacity),
      available: record.available === undefined ? undefined : asNumber(record.available),
    };
  });
}

function normalizeArtists(value: unknown): EventArtist[] {
  return asArray(value)
    .map((item) => {
      const record = asRecord(item);
      return {
        id: asOptionalString(record.id),
        name: asString(record.name),
        image_url: asOptionalString(record.image_url),
        description: asOptionalString(record.description),
        order_number: record.order_number === undefined ? undefined : asNumber(record.order_number),
      };
    })
    .filter((artist) => artist.name)
    .sort((a, b) => (a.order_number ?? 0) - (b.order_number ?? 0));
}

function normalizeFaqs(value: unknown): Faq[] {
  return asArray(value)
    .map((item) => {
      const record = asRecord(item);
      return { question: asString(record.question), answer: asString(record.answer) };
    })
    .filter((faq) => faq.question);
}

function normalizeGuide(value: unknown): EventGuide {
  const record = asRecord(value);
  return {
    languages: asStringArray(record.languages),
    min_age: record.min_age === undefined ? undefined : asNumber(record.min_age),
    ticket_required_above_age:
      record.ticket_required_above_age === undefined
        ? undefined
        : asNumber(record.ticket_required_above_age),
    venue_type: asOptionalString(record.venue_type),
    audience_type: asOptionalString(record.audience_type),
    is_kid_friendly:
      record.is_kid_friendly === undefined ? undefined : asBool(record.is_kid_friendly),
    is_pet_friendly:
      record.is_pet_friendly === undefined ? undefined : asBool(record.is_pet_friendly),
    gates_open_before:
      record.gates_open_before === undefined ? undefined : asBool(record.gates_open_before),
    gates_open_before_value:
      record.gates_open_before_value === undefined
        ? undefined
        : asNumber(record.gates_open_before_value),
    gates_open_before_unit: asOptionalString(record.gates_open_before_unit),
    facilities: asStringArray(record.facilities),
  };
}

export function normalizeEvent(value: unknown): EventModel | null {
  const record = asRecord(value);
  const id = asString(record.id);
  if (!id) return null;
  return {
    id,
    slug: asOptionalString(record.slug),
    name: asString(record.name, 'Event'),
    description: asOptionalString(record.description),
    date: asOptionalString(record.date),
    time: asOptionalString(record.time),
    duration: asOptionalString(record.duration),
    venue_name: asOptionalString(record.venue_name),
    venue_address: asOptionalString(record.venue_address),
    city: asOptionalString(record.city),
    portrait_image_url: asOptionalString(record.portrait_image_url),
    landscape_image_url: asOptionalString(record.landscape_image_url),
    gallery_urls: asStringArray(record.gallery_urls),
    price_starts_from: asNumber(record.price_starts_from),
    is_sold_out: asBool(record.is_sold_out),
    category: asOptionalString(record.category),
    event_category: asOptionalString(record.event_category),
    language: asOptionalString(record.language),
    age_limit: asOptionalString(record.age_limit),
    status: asString(record.status, 'approved'),
    is_sales_paused: asBool(record.is_sales_paused),
    is_canceled: asBool(record.is_canceled),
    is_layout_based: asBool(record.is_layout_based),
    ticket_categories: normalizeTicketCategories(record.ticket_categories),
    artists: normalizeArtists(record.artists),
    guide: normalizeGuide(record.guide),
    faqs: normalizeFaqs(record.faqs),
    terms: asOptionalString(record.terms),
    event_instructions: asOptionalString(record.event_instructions),
    ticket_open_date: asOptionalString(record.ticket_open_date),
    ticket_close_date: asOptionalString(record.ticket_close_date),
    event_end_date: asOptionalString(record.event_end_date),
    timezone: asOptionalString(record.timezone),
    layout_json: asOptionalString(record.layout_json),
    short_url: asOptionalString(record.short_url),
    short_code: asOptionalString(record.short_code),
  };
}

export function normalizePlay(value: unknown): PlayModel | null {
  const record = asRecord(value);
  const id = asString(record.id);
  if (!id) return null;
  const guide = asRecord(record.guide);
  return {
    id,
    name: asString(record.name, 'Venue'),
    description: asOptionalString(record.description),
    city: asOptionalString(record.city),
    venue_address: asOptionalString(record.venue_address),
    category: asOptionalString(record.category),
    sub_category: asOptionalString(record.sub_category),
    dimension: asOptionalString(record.dimension),
    rating: asNumber(record.rating),
    price_starts_from: asNumber(record.price_starts_from),
    portrait_image_url: asOptionalString(record.portrait_image_url),
    landscape_image_url: asOptionalString(record.landscape_image_url),
    gallery_urls: asStringArray(record.gallery_urls),
    opening_time: asOptionalString(record.opening_time),
    closing_time: asOptionalString(record.closing_time),
    pricing_format: asOptionalString(record.pricing_format),
    pricing_plans: asArray(record.pricing_plans).map((item) => {
      const plan = asRecord(item);
      return {
        start_time: asString(plan.start_time),
        end_time: asString(plan.end_time),
        price: asNumber(plan.price),
        weekend_price: asNumber(plan.weekend_price),
        use_weekend_pricing: asBool(plan.use_weekend_pricing),
      };
    }),
    custom_availabilities: asArray(record.custom_availabilities).map((item) => {
      const slot = asRecord(item);
      return {
        day: asString(slot.day),
        date: asString(slot.date),
        opening_time: asString(slot.opening_time),
        closing_time: asString(slot.closing_time),
        opening_period: asString(slot.opening_period),
        closing_period: asString(slot.closing_period),
        price: asNumber(slot.price),
      };
    }),
    courts: asArray(record.courts).map((item) => {
      const court = asRecord(item);
      return {
        id: asString(court.id),
        name: asString(court.name, 'Court'),
        type: asString(court.type),
        price: asNumber(court.price),
        image_url: asOptionalString(court.image_url),
      };
    }),
    guide: {
      facilities: asStringArray(guide.facilities),
      is_pet_friendly:
        guide.is_pet_friendly === undefined ? undefined : asBool(guide.is_pet_friendly),
    },
    faqs: normalizeFaqs(record.faqs),
    terms: asOptionalString(record.terms),
    status: asString(record.status, 'approved'),
  };
}

export function normalizeOffer(value: unknown): OfferModel | null {
  const record = asRecord(value);
  const id = asString(record.id);
  if (!id) return null;
  const type = asString(record.discount_type) === 'flat' ? 'flat' : 'percent';
  return {
    id,
    title: asString(record.title, 'Offer'),
    description: asString(record.description),
    discount_type: type,
    discount_value: asNumber(record.discount_value),
    image: asOptionalString(record.image),
  };
}

export function normalizeOffers(value: unknown): OfferModel[] {
  return asArray(value)
    .map(normalizeOffer)
    .filter((offer): offer is OfferModel => offer !== null);
}

export function normalizeQuote(value: unknown): QuoteModel {
  const record = asRecord(value);
  const automatic = record.automatic_offer ? asRecord(record.automatic_offer) : null;
  return {
    ticketSubtotal: asNumber(record.ticket_subtotal),
    discountedTicketSubtotal: asNumber(record.discounted_ticket_subtotal),
    bookingFee: asNumber(record.booking_fee),
    platformFeeBeforeGST: asNumber(record.platform_fee_before_gst),
    totalGST: asNumber(record.total_gst),
    cgst: asNumber(record.cgst),
    sgst: asNumber(record.sgst),
    igst: asNumber(record.igst),
    totalDiscount: asNumber(record.total_discount),
    donationAmount: asNumber(record.donation_amount),
    grandTotal: asNumber(record.grand_total),
    couponCode: asOptionalString(asRecord(record.coupon).code),
    automaticOffer: automatic
      ? { id: asString(automatic.id), title: asOptionalString(automatic.title) }
      : null,
    ticpassApplied: asBool(record.ticpass_applied),
    tickets: asArray(record.tickets).map((item) => {
      const ticket = asRecord(item);
      return {
        name: asString(ticket.name ?? ticket.category, 'Ticket'),
        price: asNumber(ticket.price),
        quantity: asNumber(ticket.quantity),
      };
    }),
  };
}

export function normalizeBooking(value: unknown, fallbackCategory: BookingModel['category']): BookingModel | null {
  const record = asRecord(value);
  const id = asString(record.id ?? record.booking_id);
  if (!id) return null;

  const categoryRaw = asString(record.category ?? record.type, fallbackCategory).toLowerCase();
  const category: BookingModel['category'] =
    categoryRaw === 'play' ? 'play' : categoryRaw === 'dining' ? 'dining' : 'events';

  const tickets = asArray(record.tickets).map((item) => {
    const ticket = asRecord(item);
    return {
      name: asString(ticket.category ?? ticket.name, 'Ticket'),
      price: asNumber(ticket.price),
      quantity: asNumber(ticket.quantity, 1),
    };
  });

  const statusRaw = asString(record.status, 'booked').toLowerCase();
  const status: BookingModel['status'] =
    statusRaw === 'canceled'
      ? 'cancelled'
      : statusRaw === 'cancelled' || statusRaw === 'refunded'
        ? statusRaw
        : statusRaw === 'pending_refund' || statusRaw === 'refund_failed'
          ? statusRaw
          : statusRaw === 'failed'
            ? 'failed'
            : statusRaw === 'booked' || statusRaw === 'confirmed' || statusRaw === 'checked_in' ||
                statusRaw === 'checked_out' || statusRaw === 'completed'
              ? 'booked'
              : 'pending';

  return {
    id,
    category,
    title: asString(record.event_name ?? record.venue_name ?? record.play_name, 'Booking'),
    date: asOptionalString(record.date),
    time: asOptionalString(record.time ?? record.time_slot ?? record.slot),
    venue: asOptionalString(record.venue_address ?? record.address ?? record.city),
    city: asOptionalString(record.city),
    image: asOptionalString(
      record.event_image_url ?? record.play_image ?? record.venue_image_url ?? record.image_url,
    ),
    status,
    bookedAt: asOptionalString(record.booked_at ?? record.created_at),
    tickets,
    guests: record.guests === undefined ? undefined : asNumber(record.guests),
    duration: record.duration === undefined ? undefined : asNumber(record.duration),
    slot: asOptionalString(record.slot ?? record.time_slot),
    total: asNumber(record.grand_total ?? record.order_amount ?? record.total_amount),
    orderAmount: asNumber(record.order_amount),
    bookingFee: asNumber(record.booking_fee),
    raw: record,
  };
}
