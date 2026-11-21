import {
  bookingFeeFor,
  capDiscount,
  EVENT_BOOKING_FEE_RATE,
  gstInsideFee,
  grandTotalFor,
  parseScheduleMinutes,
  platformFeeBeforeGst,
  PLAY_BOOKING_FEE_RATE,
  resolveHourlyPriceForSlot,
  roundMoney,
  slotStartMinutes,
} from '../src/lib/pricing';

describe('roundMoney', () => {
  it('keeps two decimals', () => {
    expect(roundMoney(1060.005)).toBe(1060.01);
    expect(roundMoney(50.847)).toBe(50.85);
  });
});

describe('event booking fee (6% gross)', () => {
  it('matches the backend rule', () => {
    expect(bookingFeeFor(1000, EVENT_BOOKING_FEE_RATE)).toBe(60);
    expect(bookingFeeFor(1499, EVENT_BOOKING_FEE_RATE)).toBe(89.94);
  });

  it('charges nothing for a free booking', () => {
    expect(bookingFeeFor(0, EVENT_BOOKING_FEE_RATE)).toBe(0);
  });

  it('splits the gross fee into base + 18% GST', () => {
    const fee = bookingFeeFor(1000, EVENT_BOOKING_FEE_RATE);
    expect(platformFeeBeforeGst(fee)).toBe(50.85);
    expect(gstInsideFee(fee)).toBe(9.15);
    expect(roundMoney(platformFeeBeforeGst(fee) + gstInsideFee(fee))).toBe(fee);
  });
});

describe('play booking fee (13% gross)', () => {
  it('matches the backend rule', () => {
    expect(bookingFeeFor(800, PLAY_BOOKING_FEE_RATE)).toBe(104);
  });
});

describe('capDiscount', () => {
  it('never exceeds the subtotal', () => {
    expect(capDiscount(1000, 1500)).toBe(1000);
  });

  it('keeps a minimum payable of ₹1', () => {
    expect(capDiscount(100, 99.5)).toBe(99);
  });

  it('passes through small discounts', () => {
    expect(capDiscount(1000, 200)).toBe(200);
  });
});

describe('grandTotalFor', () => {
  it('adds the fee on top of the discounted subtotal', () => {
    expect(grandTotalFor(1000, 0, 60)).toBe(1060);
    expect(grandTotalFor(1000, 200, 60)).toBe(860);
  });

  it('still charges the fee when the tickets are fully discounted', () => {
    expect(grandTotalFor(1000, 1000, 60)).toBe(60);
  });

  it('floors a sub-₹1 payable amount at ₹1', () => {
    expect(grandTotalFor(0.5, 0, 0.03)).toBe(1);
  });

  it('is free when nothing is owed', () => {
    expect(grandTotalFor(0, 0, 0)).toBe(0);
  });
});

describe('schedule parsing', () => {
  it('reads 24h and 12h values', () => {
    expect(parseScheduleMinutes('18:00')).toBe(1080);
    expect(parseScheduleMinutes('06:30')).toBe(390);
    expect(parseScheduleMinutes('6:00', 'PM')).toBe(1080);
    expect(parseScheduleMinutes('12:00', 'AM')).toBe(0);
  });

  it('extracts the start of a slot label', () => {
    expect(slotStartMinutes('6:00 PM - 7:00 PM')).toBe(1080);
    expect(slotStartMinutes('12:00 AM - 1:00 AM')).toBe(0);
    expect(slotStartMinutes('not a slot')).toBeNull();
  });
});

describe('resolveHourlyPriceForSlot', () => {
  // 2026-11-07 is a Saturday.
  const saturday = '2026-11-07';
  const monday = '2026-11-09';

  it('falls back to 0 when there is no schedule', () => {
    expect(resolveHourlyPriceForSlot({}, monday, '6:00 PM - 7:00 PM')).toBe(0);
  });

  it('applies weekend pricing inside a fixed plan window', () => {
    const play = {
      pricing_format: 'fixed',
      pricing_plans: [
        {
          start_time: '18:00',
          end_time: '22:00',
          price: 800,
          weekend_price: 1200,
          use_weekend_pricing: true,
        },
      ],
    };
    expect(resolveHourlyPriceForSlot(play, saturday, '6:00 PM - 7:00 PM')).toBe(1200);
    expect(resolveHourlyPriceForSlot(play, monday, '6:00 PM - 7:00 PM')).toBe(800);
  });

  it('ignores a plan window that does not cover the slot', () => {
    const play = {
      pricing_format: 'fixed',
      pricing_plans: [
        {
          start_time: '06:00',
          end_time: '10:00',
          price: 500,
          weekend_price: 700,
          use_weekend_pricing: true,
        },
      ],
    };
    expect(resolveHourlyPriceForSlot(play, monday, '6:00 PM - 7:00 PM')).toBe(0);
  });

  it('prefers a matching custom availability', () => {
    const play = {
      pricing_format: 'custom',
      custom_availabilities: [
        {
          day: 'Monday',
          date: '',
          opening_time: '17:00',
          closing_time: '21:00',
          opening_period: '',
          closing_period: '',
          price: 950,
        },
      ],
    };
    expect(resolveHourlyPriceForSlot(play, monday, '6:00 PM - 7:00 PM')).toBe(950);
    expect(resolveHourlyPriceForSlot(play, saturday, '6:00 PM - 7:00 PM')).toBe(0);
  });
});
