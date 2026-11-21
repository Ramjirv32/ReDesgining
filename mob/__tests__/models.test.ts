import {
  asArray,
  asBool,
  asNumber,
  asString,
  normalizeBooking,
  normalizeEvent,
  normalizeOffer,
  normalizePlay,
  normalizeQuote,
} from '../src/lib/api/models';

describe('scalar coercion', () => {
  it('accepts numeric strings from the Go API', () => {
    expect(asNumber('1499')).toBe(1499);
    expect(asNumber('12.5')).toBe(12.5);
    expect(asNumber(null, 7)).toBe(7);
    expect(asNumber('not-a-number', 3)).toBe(3);
  });

  it('never throws on null / undefined / wrong types', () => {
    expect(asString(null, 'fallback')).toBe('fallback');
    expect(asString(42)).toBe('42');
    expect(asBool('true')).toBe(true);
    expect(asBool(undefined, false)).toBe(false);
    expect(asArray(null)).toEqual([]);
    expect(asArray({ not: 'an array' })).toEqual([]);
  });
});

describe('normalizeEvent', () => {
  it('returns null when the id is missing', () => {
    expect(normalizeEvent({ name: 'No id' })).toBeNull();
    expect(normalizeEvent(null)).toBeNull();
  });

  it('fills defaults for a sparse payload', () => {
    const event = normalizeEvent({ id: 'ev1', name: 'Sparse' });
    expect(event).not.toBeNull();
    expect(event?.price_starts_from).toBe(0);
    expect(event?.ticket_categories).toEqual([]);
    expect(event?.artists).toEqual([]);
    expect(event?.faqs).toEqual([]);
    expect(event?.status).toBe('approved');
    expect(event?.is_sales_paused).toBe(false);
  });

  it('normalizes nested collections and sorts artists by order', () => {
    const event = normalizeEvent({
      id: 'ev2',
      name: 'Nested',
      ticket_categories: [{ name: 'GA', price: '499', capacity: '100' }],
      artists: [
        { name: 'Second', order_number: '2' },
        { name: 'First', order_number: 1 },
      ],
      guide: { languages: ['English', null, 'Hindi'], facilities: 'not-an-array' },
      faqs: [{ question: 'Q?', answer: 'A.' }, { answer: 'no question' }],
    });

    expect(event?.ticket_categories).toEqual([
      { name: 'GA', price: 499, capacity: 100, available: undefined },
    ]);
    expect(event?.artists.map((artist) => artist.name)).toEqual(['First', 'Second']);
    expect(event?.guide.languages).toEqual(['English', 'Hindi']);
    expect(event?.guide.facilities).toEqual([]);
    expect(event?.faqs).toHaveLength(1);
  });
});

describe('normalizePlay', () => {
  it('maps courts and tolerates a missing guide', () => {
    const play = normalizePlay({
      id: 'p1',
      name: 'Turf',
      rating: '4.5',
      courts: [{ id: 'c1', name: 'Court A', price: '900' }],
    });
    expect(play?.rating).toBe(4.5);
    expect(play?.courts).toHaveLength(1);
    expect(play?.courts[0].price).toBe(900);
    expect(play?.guide.facilities).toEqual([]);
  });
});

describe('normalizeOffer', () => {
  it('defaults unknown discount types to percent', () => {
    expect(normalizeOffer({ id: 'o1', title: 'X', discount_type: 'bogus' })?.discount_type).toBe(
      'percent',
    );
    expect(normalizeOffer({ id: 'o2', discount_type: 'flat', discount_value: '250' })).toMatchObject({
      discount_type: 'flat',
      discount_value: 250,
    });
    expect(normalizeOffer({ title: 'no id' })).toBeNull();
  });
});

describe('normalizeQuote', () => {
  it('reads the authoritative totals from the pricing service', () => {
    const quote = normalizeQuote({
      ticket_subtotal: '2000',
      booking_fee: 75,
      total_discount: 200,
      grand_total: '1875',
      coupon: { code: 'TICPIN10' },
      tickets: [{ category: 'GA', price: '1000', quantity: 2 }],
    });
    expect(quote.ticketSubtotal).toBe(2000);
    expect(quote.grandTotal).toBe(1875);
    expect(quote.couponCode).toBe('TICPIN10');
    expect(quote.tickets[0]).toEqual({ name: 'GA', price: 1000, quantity: 2 });
  });
});

describe('normalizeBooking', () => {
  it('maps cancelled/refunded statuses to appropriate booking states', () => {
    expect(normalizeBooking({ id: 'b1', status: 'refunded' }, 'events')?.status).toBe('refunded');
    expect(normalizeBooking({ id: 'b2', status: 'CANCELLED' }, 'events')?.status).toBe('cancelled');
    expect(normalizeBooking({ id: 'b3', status: 'booked' }, 'events')?.status).toBe('booked');
  });

  it('falls back to the requested category when the payload omits it', () => {
    expect(normalizeBooking({ id: 'b4' }, 'play')?.category).toBe('play');
    expect(normalizeBooking({ id: 'b5', category: 'weird' }, 'events')?.category).toBe('events');
  });

  it('reads totals from grand_total, then order_amount', () => {
    expect(normalizeBooking({ id: 'b6', grand_total: '3148' }, 'events')?.total).toBe(3148);
    expect(normalizeBooking({ id: 'b7', order_amount: 999 }, 'events')?.total).toBe(999);
  });

  it('returns null without an id', () => {
    expect(normalizeBooking({ event_name: 'No id' }, 'events')).toBeNull();
  });
});
