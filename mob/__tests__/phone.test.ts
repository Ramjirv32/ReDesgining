import {
  localIndianPhone,
  normalizeIndianPhone,
  validateVerifiedIdentity,
} from '../src/lib/auth/phone';

describe('Indian phone normalization', () => {
  it('normalizes local and international forms to one identity', () => {
    expect(normalizeIndianPhone('6383667872')).toBe('+916383667872');
    expect(normalizeIndianPhone('+91 63836 67872')).toBe('+916383667872');
    expect(normalizeIndianPhone('916383667872')).toBe('+916383667872');
    expect(localIndianPhone('+916383667872')).toBe('6383667872');
  });

  it('rejects non-Indian or malformed input', () => {
    expect(normalizeIndianPhone('')).toBeNull();
    expect(normalizeIndianPhone('1234567890')).toBeNull();
    expect(normalizeIndianPhone('not-a-phone')).toBeNull();
    expect(normalizeIndianPhone('+12025550123')).toBeNull();
  });

  it('requires a non-empty verified user ID and matching canonical phone', () => {
    expect(validateVerifiedIdentity('user-1', '+91 63836 67872', '6383667872')).toEqual({
      userId: 'user-1',
      phone: '+916383667872',
    });
    expect(validateVerifiedIdentity('', '+916383667872', '6383667872')).toBeNull();
    expect(validateVerifiedIdentity('user-1', '', '6383667872')).toBeNull();
    expect(validateVerifiedIdentity('user-1', '+919000000001', '6383667872')).toBeNull();
  });
});
