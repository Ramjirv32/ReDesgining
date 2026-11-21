import { mergeValidProfile, profileIdentityMismatch } from '../src/lib/auth/profile';

const current = {
  id: 'user-1',
  name: 'Member',
  phone: '+916383667872',
  email: 'old@example.com',
};

describe('profile identity merging', () => {
  it('merges valid non-empty profile fields only', () => {
    expect(
      mergeValidProfile(current, {
        id: 'user-1',
        phone: '6383667872',
        name: 'Updated User',
        email: 'new@example.com',
      }),
    ).toEqual({
      id: 'user-1',
      name: 'Updated User',
      phone: '+916383667872',
      email: 'new@example.com',
    });
  });

  it('does not overwrite identity with empty or mismatched profile data', () => {
    expect(mergeValidProfile(current, { id: '', phone: '', name: '' })).toBeNull();
    expect(mergeValidProfile(current, { id: 'user-2', phone: '+916383667872' })).toBeNull();
    expect(mergeValidProfile(current, { id: 'user-1', phone: '+919000000001' })).toBeNull();
    expect(profileIdentityMismatch(current, { id: 'user-2', phone: '+916383667872' })).toBe(true);
  });

  it('keeps existing optional fields when the response sends them empty', () => {
    expect(
      mergeValidProfile(current, { id: 'user-1', phone: '+916383667872', name: '', email: '' }),
    ).toEqual(current);
  });
});
