/**
 * Local contract harness for manual verification of the mobile app.
 *
 * This is NOT part of the shipped app and is never imported by it. It mirrors
 * the request/response shapes verified in postgresbackend so the UI can be
 * exercised without the production database.
 *
 *   node scripts/mock-api.mjs
 *   EXPO_PUBLIC_API_BASE_URL=http://localhost:4010 npx expo start
 */
import { createServer } from 'node:http';

const PORT = Number(process.env.MOCK_API_PORT ?? 4010);

const EVENT = {
  id: 'ev-1001',
  slug: 'sunburn-arena-ft-nucleya',
  name: 'Sunburn Arena ft. Nucleya',
  description:
    '<p>The country’s biggest electronic dance music arena returns with Nucleya headlining.</p><p>Doors open an hour before the show.</p>',
  date: '2026-12-15',
  time: '19:00',
  duration: '4 hours',
  venue_name: 'Jayamahal Palace Grounds',
  venue_address: 'Jayamahal Road, Vasanth Nagar, Bengaluru 560046',
  city: 'Bengaluru',
  portrait_image_url: 'https://picsum.photos/seed/ticpin-poster/560/780',
  landscape_image_url: 'https://picsum.photos/seed/ticpin-land/640/360',
  gallery_urls: ['https://picsum.photos/seed/g1/400/400'],
  price_starts_from: 1499,
  category: 'Music',
  status: 'approved',
  is_sales_paused: false,
  is_canceled: false,
  is_layout_based: false,
  ticket_categories: [
    { name: 'Phase 1 - General', price: 1499, capacity: 1200, available: 1200 },
    { name: 'VIP Lounge', price: 5999, capacity: 120, available: 0 },
  ],
  artists: [{ name: 'Nucleya', image_url: 'https://picsum.photos/seed/artist/300/300', order_number: 1 }],
  guide: {
    languages: ['English', 'Hindi'],
    min_age: 18,
    ticket_required_above_age: 18,
    venue_type: 'Outdoor',
    audience_type: 'Young Adults',
    is_kid_friendly: false,
    is_pet_friendly: false,
    gates_open_before: true,
    gates_open_before_value: 60,
    gates_open_before_unit: 'Minutes',
    facilities: ['Parking', 'Food Stalls', 'Bar', 'Washrooms', 'Wi-Fi'],
  },
  faqs: [
    { question: 'What is the entry process?', answer: 'Show the QR code from your ticket at the gate.' },
    { question: 'Can I carry food?', answer: 'Outside food and beverages are not permitted.' },
  ],
  terms: '1. Each ticket admits one person.\n2. Entry is subject to security checks.',
};

const EVENT_TWO = {
  ...EVENT,
  id: 'ev-1002',
  slug: 'zakir-khan-live-tathastu',
  name: 'Zakir Khan Live: Tathastu',
  date: '2026-12-20',
  time: '20:00',
  duration: '2 hours',
  venue_name: 'Sir Mutha Venkatasubba Rao Concert Hall',
  city: 'Chennai',
  category: 'Comedy',
  price_starts_from: 999,
  portrait_image_url: 'https://picsum.photos/seed/ticpin-poster2/560/780',
  landscape_image_url: 'https://picsum.photos/seed/ticpin-land2/640/360',
  ticket_categories: [{ name: 'Silver', price: 999, capacity: 500, available: 500 }],
  artists: [{ name: 'Zakir Khan', image_url: 'https://picsum.photos/seed/artist2/300/300', order_number: 1 }],
};

const EVENT_THREE = {
  ...EVENT,
  id: 'ev-1003',
  slug: 'ticpin-play-festival-finals',
  name: 'Ticpin Play Festival — Finals Day',
  date: '2026-12-18',
  time: '09:00',
  venue_name: 'Kanteerava Stadium',
  city: 'Bengaluru',
  category: 'Sports',
  price_starts_from: 0,
  portrait_image_url: null,
  landscape_image_url: null,
  artists: [],
  ticket_categories: [{ name: 'General Stand', price: 0, capacity: 2000, available: 0 }],
};

const PLAY = {
  id: 'pl-2001',
  name: 'Turf 91 Arena',
  description: 'FIFA-grade artificial turf, floodlit for night games.',
  city: 'Bengaluru',
  venue_address: '18, Sarjapur Main Road, Bellandur, Bengaluru 560103',
  category: 'Football',
  sub_category: 'Book Turf',
  dimension: '8 vs 8',
  rating: 4.6,
  price_starts_from: 1200,
  portrait_image_url: 'https://picsum.photos/seed/play1/560/780',
  landscape_image_url: 'https://picsum.photos/seed/play1/640/360',
  gallery_urls: ['https://picsum.photos/seed/playg/400/400'],
  opening_time: '06:00',
  closing_time: '23:00',
  courts: [
    { id: 'c-1', name: 'Turf A (8v8)', type: 'Artificial grass', price: 1200, image_url: 'https://picsum.photos/seed/court/400/240' },
    { id: 'c-2', name: 'Turf B (5v5)', type: 'Artificial grass', price: 1250 },
  ],
  guide: { facilities: ['Floodlights', 'Changing Rooms', 'Parking'] },
  faqs: [{ question: 'Do you provide equipment?', answer: 'Rackets and bibs are available on rent.' }],
  terms: '1. Arrive 10 minutes early.',
  status: 'approved',
};

const PLAY_TWO = {
  ...PLAY,
  id: 'pl-2002',
  name: 'Smash Court Pickleball',
  category: 'Pickleball',
  rating: 4.8,
  price_starts_from: 600,
  portrait_image_url: 'https://picsum.photos/seed/play2/560/780',
  landscape_image_url: 'https://picsum.photos/seed/play2/640/360',
  courts: [{ id: 'c-3', name: 'Court 1', type: 'Acrylic', price: 600 }],
};

const OFFERS = [
  {
    id: 'of-1',
    title: 'Flat 15% off on Phase 1',
    description: 'Valid on Phase 1 tickets booked 48h before the show.',
    discount_type: 'percent',
    discount_value: 15,
  },
  {
    id: 'of-2',
    title: '₹200 instant discount',
    description: 'On orders above ₹1500.',
    discount_type: 'flat',
    discount_value: 200,
  },
];

const json = (res, status, body) => {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': new TextEncoder().encode(payload).length,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
  });
  res.end(payload);
};

const readBody = (req) =>
  new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
  });

const server = createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
    });
    res.end();
    return;
  }

  const url = new URL(req.url, `http://localhost:${PORT}`);
  const path = url.pathname;
  const body = req.method === 'POST' || req.method === 'PUT' ? await readBody(req) : {};

  // lists
  if (path === '/api/mobile/home') {
    return json(res, 200, { events: [EVENT, EVENT_TWO, EVENT_THREE], dinings: [], plays: [PLAY, PLAY_TWO] });
  }
  if (path === '/api/mobile/events') {
    const all = [EVENT, EVENT_TWO, EVENT_THREE];
    const category = url.searchParams.get('category');
    const filtered = category ? all.filter((e) => e.category === category) : all;
    return json(res, 200, { events: filtered, next_cursor: '' });
  }
  if (path === '/api/mobile/plays') {
    const all = [PLAY, PLAY_TWO];
    const category = url.searchParams.get('category');
    const filtered = category ? all.filter((p) => p.category === category) : all;
    return json(res, 200, { plays: filtered, next_cursor: '' });
  }

  // details
  const eventMatch = path.match(/^\/api\/mobile\/event\/([^/]+)$/);
  if (eventMatch) {
    const key = decodeURIComponent(eventMatch[1]);
    const event = [EVENT, EVENT_TWO, EVENT_THREE].find((e) => e.id === key || e.slug === key);
    if (!event) return json(res, 404, { error: 'event not found' });
    return json(res, 200, { event, offers: OFFERS });
  }
  const chooseMatch = path.match(/^\/api\/mobile\/event\/([^/]+)\/choose-tickets$/);
  if (chooseMatch) {
    const key = decodeURIComponent(chooseMatch[1]);
    const event = [EVENT, EVENT_TWO, EVENT_THREE].find((e) => e.id === key || e.slug === key);
    if (!event) return json(res, 404, { error: 'event not found' });
    return json(res, 200, { event, booked: { 'Phase 1 - General': 12 }, offers: OFFERS });
  }
  const playMatch = path.match(/^\/api\/mobile\/play\/([^/]+)$/);
  if (playMatch) {
    const key = decodeURIComponent(playMatch[1]);
    const play = [PLAY, PLAY_TWO].find((p) => p.id === key);
    if (!play) return json(res, 404, { error: 'play not found' });
    return json(res, 200, { play, offers: OFFERS.slice(0, 1) });
  }

  // auth
  if (path === '/api/mobile/send-otp') {
    return json(res, 200, { message: 'otp sent successfully', already_sent: false, remaining_cooldown: 120 });
  }
  if (path === '/api/mobile/verify-otp') {
    if (!body.token) return json(res, 400, { error: 'token is required' });
    return json(res, 200, {
      message: 'logged in successfully',
      user: { id: 'user-1', phone: '9876543210', name: 'Ticpin User', email: 'user@example.com' },
      id: 'user-1',
      phone: '9876543210',
      name: 'Ticpin User',
      session_token: 'mock-session-token',
    });
  }
  if (path === '/api/auth/logout/user') return json(res, 200, { success: true });
  if (path.startsWith('/api/user/likes')) {
    if (req.method === 'POST') return json(res, 200, { liked: true });
    return json(res, 200, { events: ['ev-1002'], play: ['pl-2001'], dining: [], likedEventIds: ['ev-1002'] });
  }
  const profileMatch = path.match(/^\/api\/user\/([^/]+)$/);
  if (profileMatch) {
    return json(res, 200, { id: profileMatch[1], name: 'Ticpin User', phone: '9876543210', email: 'user@example.com' });
  }

  // bookings
  if (path === '/api/mobile/bookings') {
    return json(res, 200, [
      {
        id: 'TICPIN-ABC123',
        category: 'events',
        event_name: 'Sunburn Arena ft. Nucleya',
        date: '2026-12-15',
        time: '7:00 PM',
        venue_address: 'Jayamahal Palace Grounds, Vasanth Nagar',
        city: 'Bengaluru',
        event_image_url: 'https://picsum.photos/seed/ticpin-land/640/360',
        status: 'booked',
        booked_at: '2026-11-01T10:00:00Z',
        tickets: [{ category: 'Phase 1 - General', price: 1499, quantity: 2 }],
        grand_total: 3148,
        order_amount: 2998,
        booking_fee: 150,
      },
      {
        id: 'TICPIN-DEF456',
        category: 'play',
        venue_name: 'Turf 91 Arena',
        date: '2026-11-20',
        time: '7:00 PM',
        city: 'Bengaluru',
        status: 'cancelled',
        booked_at: '2026-10-20T09:00:00Z',
        duration: 2,
        grand_total: 1200,
      },
    ]);
  }
  if (path.startsWith('/api/mobile/bookings/')) {
    return json(res, 200, {
      id: 'TICPIN-ABC123',
      category: 'events',
      event_name: 'Sunburn Arena ft. Nucleya',
      date: '2026-12-15',
      time: '7:00 PM',
      venue_address: 'Jayamahal Palace Grounds, Vasanth Nagar',
      city: 'Bengaluru',
      event_image_url: 'https://picsum.photos/seed/ticpin-land/640/360',
      status: 'booked',
      booked_at: '2026-11-01T10:00:00Z',
      tickets: [{ category: 'Phase 1 - General', price: 1499, quantity: 2 }],
      grand_total: 3148,
      order_amount: 2998,
      booking_fee: 150,
    });
  }
  if (path.match(/^\/api\/bookings\/[^/]+\/cancel$/)) return json(res, 200, { success: true });

  // checkout
  if (path === '/api/bookings/events/quote') {
    const tickets = Array.isArray(body.tickets) ? body.tickets : [];
    const subtotal = tickets.reduce((sum, t) => sum + 1499 * (t.quantity ?? 0), 0);
    const bookingFee = Math.round(subtotal * 0.05);
    return json(res, 200, {
      ticket_subtotal: subtotal,
      discounted_ticket_subtotal: subtotal,
      booking_fee: bookingFee,
      platform_fee_before_gst: Math.round(bookingFee / 1.18),
      total_gst: Math.round(bookingFee - bookingFee / 1.18),
      total_discount: 0,
      grand_total: subtotal + bookingFee,
      tickets: tickets.map((t) => ({ name: t.category, price: 1499, quantity: t.quantity })),
    });
  }
  if (path === '/api/bookings/events/reserve') {
    return json(res, 200, { reservation_id: 'res-1', expires_at: '2026-12-15T10:15:00Z' });
  }
  if (path === '/api/bookings/events/start-payment') {
    return json(res, 200, { success: true, status: 'PENDING_PAYMENT', payment_expires_at: '2026-12-15T10:25:00Z' });
  }
  if (path === '/api/bookings/events/verify-reservation') return json(res, 200, { valid: true });
  if (path.startsWith('/api/bookings/events/unlock-reservation')) return json(res, 200, { success: true });
  if (path === '/api/payment/create-order') {
    return json(res, 200, { order_id: 'order_mock_1', amount: body.amount ?? 0, currency: 'INR' });
  }
  if (path === '/api/coupons/validate') {
    if (String(body.code ?? '').toUpperCase() === 'TICPIN10') {
      return json(res, 200, { valid: true, discount_amount: 150, coupon: { code: 'TICPIN10' } });
    }
    return json(res, 400, { error: 'Invalid coupon' });
  }

  return json(res, 404, { error: `No mock for ${req.method} ${path}` });
});

server.listen(PORT, () => {
  console.log(`mock API listening on http://localhost:${PORT}`);
});
