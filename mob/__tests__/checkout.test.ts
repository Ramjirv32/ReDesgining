import { setAuthToken } from '../src/lib/api/client';
import {
  createEventBooking,
  createPaymentOrder,
  createPlayBooking,
} from '../src/lib/api/endpoints';

interface Captured {
  url: string;
  body: Record<string, unknown>;
}

function mockFetch(payload: unknown, status = 200): { calls: Captured[] } {
  const calls: Captured[] = [];
  const fn = jest.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init?.body ?? '{}')) });
    return {
      ok: status >= 200 && status < 300,
      status,
      text: async () => JSON.stringify(payload),
      headers: { get: () => null },
    } as unknown as Response;
  });
  (globalThis as unknown as { fetch: typeof fetch }).fetch = fn as unknown as typeof fetch;
  return { calls };
}

beforeEach(() => {
  setAuthToken('test-token');
});

describe('createPaymentOrder', () => {
  it('sends the amount in rupees, type "event" and the booking notes', async () => {
    const { calls } = mockFetch({ order_id: 'order_abc', razorpay_key: 'rzp_test' });

    const result = await createPaymentOrder({
      amount: 1060,
      customerPhone: '9876543210',
      type: 'event',
      notes: { event_id: 'evt-1', reservation_id: 'res-1' },
    });

    expect(calls[0].url).toContain('/api/payment/create-order');
    // Rupees, not paise — the backend multiplies by 100 itself.
    expect(calls[0].body.amount).toBe(1060);
    expect(calls[0].body.type).toBe('event');
    expect(calls[0].body.notes).toEqual({ event_id: 'evt-1', reservation_id: 'res-1' });
    expect(result.orderId).toBe('order_abc');
    expect(result.keyId).toBe('rzp_test');
  });

  it('defaults the type to "event", never the plural form', async () => {
    const { calls } = mockFetch({ order_id: 'order_abc' });
    await createPaymentOrder({ amount: 100, customerPhone: '9876543210' });
    expect(calls[0].body.type).toBe('event');
  });
});

describe('createEventBooking', () => {
  it('stages a pending booking linked to the reservation and order', async () => {
    const { calls } = mockFetch({
      id: 'b-1',
      booking_id: 'TCK-1',
      status: 'pending',
      grand_total: 1060,
    });

    const result = await createEventBooking({
      eventId: 'evt-1',
      userId: 'u-1',
      reservationId: 'res-1',
      userName: 'Ramji',
      userEmail: 'r@example.com',
      userPhone: '9876543210',
      state: 'Tamil Nadu',
      orderId: 'order_abc',
    });

    expect(calls[0].url).toContain('/api/bookings/events');
    expect(calls[0].body.status).toBe('pending');
    expect(calls[0].body.reservation_id).toBe('res-1');
    expect(calls[0].body.order_id).toBe('order_abc');
    expect(calls[0].body.state).toBe('Tamil Nadu');
    expect(result.bookingId).toBe('TCK-1');
    expect(result.grandTotal).toBe(1060);
  });
});

describe('createPlayBooking', () => {
  it('stages a pending play booking with the order id and court tickets', async () => {
    const { calls } = mockFetch({ id: 'p-1', booking_id: 'PLY-1', status: 'pending' });

    await createPlayBooking({
      playId: 'play-1',
      userId: 'u-1',
      venueName: 'Smash Arena',
      userName: 'Ramji',
      userEmail: 'r@example.com',
      userPhone: '9876543210',
      date: '2026-11-10',
      slot: '6:00 PM - 7:00 PM',
      duration: 2,
      courts: [{ name: 'Court 1', price: 800, quantity: 1 }],
      orderAmount: 800,
      bookingFee: 104,
      orderId: 'order_xyz',
    });

    expect(calls[0].url).toContain('/api/bookings/play');
    expect(calls[0].body.status).toBe('pending');
    expect(calls[0].body.payment_gateway).toBe('razorpay');
    expect(calls[0].body.order_id).toBe('order_xyz');
    expect(calls[0].body.tickets).toEqual([{ category: 'Court 1', price: 800, quantity: 1 }]);
  });
});
