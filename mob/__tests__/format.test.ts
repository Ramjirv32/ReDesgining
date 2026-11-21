import {
  buildDateStrip,
  endTimeFrom,
  formatEventDate,
  formatTime12h,
  gatesOpenTime,
  slugify,
} from '../src/lib/format';

describe('formatTime12h', () => {
  it('converts 24h times to 12h with minutes', () => {
    expect(formatTime12h('19:00')).toBe('7:00 PM');
    expect(formatTime12h('00:30')).toBe('12:30 AM');
    expect(formatTime12h('12:15')).toBe('12:15 PM');
  });

  it('passes through already formatted values and empty input', () => {
    expect(formatTime12h('7 PM')).toBe('7 PM');
    expect(formatTime12h('')).toBe('');
    expect(formatTime12h(undefined)).toBe('');
  });
});

describe('formatEventDate', () => {
  it('renders date and time together', () => {
    expect(formatEventDate('2026-12-15', '19:00')).toBe('15 Dec 2026 | 7:00 PM');
  });

  it('degrades safely for missing or invalid dates', () => {
    expect(formatEventDate(undefined)).toBe('Date TBA');
    expect(formatEventDate('not-a-date')).toBe('not-a-date');
  });
});

describe('endTimeFrom', () => {
  it('adds hours and minutes from a duration string', () => {
    expect(endTimeFrom('19:00', '3 hours')).toBe('10:00 PM');
    expect(endTimeFrom('18:30', '90 mins')).toBe('8:00 PM');
  });

  it('returns TBA when the duration cannot be parsed', () => {
    expect(endTimeFrom('19:00', '')).toBe('TBA');
    expect(endTimeFrom(undefined, '2 hours')).toBe('TBA');
  });
});

describe('gatesOpenTime', () => {
  it('subtracts the configured lead time', () => {
    expect(gatesOpenTime('19:00', 60, 'Minutes')).toBe('6:00 PM');
    expect(gatesOpenTime('19:00', 2, 'Hours')).toBe('5:00 PM');
  });

  it('wraps across midnight', () => {
    expect(gatesOpenTime('00:30', 60, 'Minutes')).toBe('11:30 PM');
  });
});

describe('slugify', () => {
  it('matches the backend slug rules', () => {
    expect(slugify('Sunburn Arena ft. Nucleya')).toBe('sunburn-arena-ft-nucleya');
    expect(slugify('  Kenny   Sebastian!  ')).toBe('kenny-sebastian');
  });
});

describe('buildDateStrip', () => {
  it('returns sequential ISO keys with labels', () => {
    const strip = buildDateStrip(3, new Date('2026-12-15T10:00:00'));
    expect(strip).toHaveLength(3);
    expect(strip[0].key).toBe('2026-12-15');
    expect(strip[1].key).toBe('2026-12-16');
    expect(strip[0].label).toBe('15');
    expect(strip[0].month).toBe('DEC');
  });
});
