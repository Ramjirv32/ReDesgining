import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  loadPendingPayment,
  loadSession,
  loadPreferences,
  savePendingPayment,
  savePreferences,
  saveSession,
} from '../src/lib/storage';

// jest.mock is hoisted above imports by babel-jest, so the order here is irrelevant.
jest.mock(
  '@react-native-async-storage/async-storage',
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- jest factory requires the CJS mock
  () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

describe('session persistence', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('round-trips a cached session so a restored token still has a user', async () => {
    const session = { id: 'user-1', name: 'Ticpin User', phone: '9876543210', email: 'u@e.com' };
    await saveSession(session);
    await expect(loadSession()).resolves.toEqual(session);
  });

  it('returns null when nothing is cached', async () => {
    await expect(loadSession()).resolves.toBeNull();
  });

  it('rejects a corrupt payload instead of throwing', async () => {
    await AsyncStorage.setItem('ticpin.auth.session', '{"nope":true}');
    await expect(loadSession()).resolves.toBeNull();
    await AsyncStorage.setItem('ticpin.auth.session', 'not-json');
    await expect(loadSession()).resolves.toBeNull();
  });

  it('clears the cached session on sign-out', async () => {
    await saveSession({ id: 'user-1', name: 'A', phone: '9000000000' });
    await saveSession(null);
    await expect(loadSession()).resolves.toBeNull();
  });

  it('can clear pending checkout state when an account is replaced', async () => {
    await savePendingPayment({ orderId: 'order-1', type: 'event', createdAt: Date.now() });
    await savePendingPayment(null);
    await expect(loadPendingPayment()).resolves.toBeNull();
  });
});

describe('preferences', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('persists the selected city and survives a corrupt payload', async () => {
    await savePreferences({ location: 'Chennai' });
    await expect(loadPreferences()).resolves.toEqual({ location: 'Chennai', email: null });

    await AsyncStorage.setItem('ticpin.preferences.v1', 'broken');
    await expect(loadPreferences()).resolves.toEqual({ location: null, email: null });
  });

  it('merges patches so saving one preference does not clear the other', async () => {
    await savePreferences({ location: 'Chennai', email: 'r@example.com' });
    await savePreferences({ email: 'new@example.com' });
    await expect(loadPreferences()).resolves.toEqual({
      location: 'Chennai',
      email: 'new@example.com',
    });

    await savePreferences({ location: null });
    await expect(loadPreferences()).resolves.toEqual({
      location: null,
      email: 'new@example.com',
    });
  });
});
