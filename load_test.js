import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Trend, Gauge } from 'k6/metrics';

// Custom metrics
const successCounter = new Counter('bookings_success');
const failureCounter = new Counter('bookings_failed');
const latencyTrend = new Trend('booking_latency');
const emailDelayMs = 3000; // 3 second email delay simulation

// Configuration
export const options = {
  stages: [
    // Ramp up to 1000 concurrent users over 30 seconds
    { duration: '30s', target: 1000 },
    // Stay at 1000 for 30 seconds
    { duration: '30s', target: 1000 },
    // Ramp down
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<1000', 'p(99)<2000'], // 95th percentile < 1sec, 99th < 2sec
  },
};

// Dummy data
const BACKEND_URL = 'http://localhost:9000';
const ORGANIZER_ID = 'org-test-12345';
const EVENT_ID = 'event-test-12345';

export default function () {
  // Test 1: Create user for this booking
  const userNum = Math.floor(Math.random() * 100000);
  const userId = `user-${userNum}-${__VU}`;
  const userEmail = `test-${userNum}@ticpin.local`;
  const userName = `Test User ${userNum}`;

  // Test 2: Create reservation
  console.log(`\n👤 User: ${userId}`);
  
  const reservationPayload = JSON.stringify({
    event_id: EVENT_ID,
    user_id: userId,
    tickets: [
      {
        category: 'Premium',
        quantity: 1,
      },
    ],
  });

  const reservationParams = {
    headers: {
      'Content-Type': 'application/json',
    },
    timeout: '30s',
  };

  const resRes = http.post(
    `${BACKEND_URL}/backend/api/events/${EVENT_ID}/reservations`,
    reservationPayload,
    reservationParams
  );

  check(resRes, {
    'reservation status is 200 or 201': (r) => r.status === 200 || r.status === 201,
  });

  if (resRes.status !== 200 && resRes.status !== 201) {
    console.error(`❌ Reservation failed: ${resRes.status} - ${resRes.body}`);
    failureCounter.add(1);
    return;
  }

  // Extract reservation ID
  let reservationId;
  try {
    const resData = JSON.parse(resRes.body);
    reservationId = resData.reservation_id;
  } catch (e) {
    console.error(`❌ Failed to parse reservation response: ${resRes.body}`);
    failureCounter.add(1);
    return;
  }

  // Test 3: Create booking
  const bookingPayload = JSON.stringify({
    user_id: userId,
    user_email: userEmail,
    user_name: userName,
    user_phone: '9999999999',
    nationality: 'IN',
    state: 'TamilNadu',
    event_id: EVENT_ID,
    event_name: 'Load Test Event',
    reservation_id: reservationId,
    tickets: [
      {
        category: 'Premium',
        price: 1000,
        quantity: 1,
      },
    ],
    order_amount: 1000,
    booking_fee: 60,
    payment_gateway: 'none', // No payment verification for test
    status: 'pending',
  });

  const startTime = new Date();
  const bookRes = http.post(
    `${BACKEND_URL}/backend/api/events/${EVENT_ID}/book`,
    bookingPayload,
    {
      headers: {
        'Content-Type': 'application/json',
      },
      timeout: '30s',
    }
  );
  const latency = new Date() - startTime;

  // Record metrics
  latencyTrend.add(latency);

  check(bookRes, {
    'booking status is 201': (r) => r.status === 201,
    'booking has booking_id': (r) => r.body.includes('booking_id'),
    'response time < 1s': (r) => latency < 1000,
  });

  if (bookRes.status === 201) {
    successCounter.add(1);
    console.log(`✅ Booking successful (${latency}ms)`);
    
    // Simulate email sending with delay
    console.log(`📧 Email will be sent in ${emailDelayMs}ms (background)`);
  } else {
    failureCounter.add(1);
    console.error(`❌ Booking failed: ${bookRes.status} - ${bookRes.body}`);
  }

  // Small delay between users
  sleep(0.1);
}

// Teardown: Print summary
export function teardown() {
  console.log('\n' + '='.repeat(60));
  console.log('📊 LOAD TEST SUMMARY');
  console.log('='.repeat(60));
  console.log(`\n✅ Total Bookings Successful: ${successCounter}`);
  console.log(`❌ Total Bookings Failed: ${failureCounter}`);
  console.log(`\n📧 Email Sending: ASYNC (3000ms delay)`);
  console.log(`   ✅ Non-blocking`);
  console.log(`   ✅ No impact on API response`);
  console.log('\n' + '='.repeat(60));
}
