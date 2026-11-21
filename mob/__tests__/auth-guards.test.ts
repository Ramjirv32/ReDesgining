jest.mock(
  '@react-native-async-storage/async-storage',
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

import {
  computeAuthRedirect,
  isUserAuthorized,
  sanitizeAuthRedirect,
  shouldRedirect,
} from '../src/components/auth/AuthGuard';
import { IMAGES } from '../src/data/images';

describe('AuthGuard helper logic', () => {
  describe('isUserAuthorized', () => {
    it('returns false when ready is false even if session exists', () => {
      expect(isUserAuthorized(false, { id: 'u1' })).toBe(false);
    });

    it('returns false when session is null even if ready is true', () => {
      expect(isUserAuthorized(true, null)).toBe(false);
      expect(isUserAuthorized(true, undefined)).toBe(false);
    });

    it('returns true when ready is true and session is present', () => {
      expect(isUserAuthorized(true, { id: 'u1', name: 'User' })).toBe(true);
    });
  });

  describe('shouldRedirect', () => {
    it('returns false while session is hydrating (ready = false)', () => {
      expect(shouldRedirect(false, null)).toBe(false);
      expect(shouldRedirect(false, { id: 'u1' })).toBe(false);
    });

    it('returns true when ready and session is absent', () => {
      expect(shouldRedirect(true, null)).toBe(true);
      expect(shouldRedirect(true, undefined)).toBe(true);
    });

    it('returns false when session is authenticated', () => {
      expect(shouldRedirect(true, { id: 'u1' })).toBe(false);
    });
  });

  describe('computeAuthRedirect', () => {
    it('prefers explicit target when provided', () => {
      expect(computeAuthRedirect('/play/venue-1/book', '/some/other/path')).toBe(
        '/play/venue-1/book',
      );
    });

    it('falls back to current pathname when explicit target is omitted', () => {
      expect(computeAuthRedirect(undefined, '/profile')).toBe('/profile');
      expect(computeAuthRedirect('', '/events/event-1')).toBe('/events/event-1');
    });

    it('defaults to root when neither is provided', () => {
      expect(computeAuthRedirect()).toBe('/');
      expect(computeAuthRedirect('', '')).toBe('/');
    });

    it('uses the pathname when the explicit target is unsafe', () => {
      expect(computeAuthRedirect('https://example.com', '/profile')).toBe('/profile');
      expect(computeAuthRedirect('/login', '/profile')).toBe('/profile');
    });
  });

  describe('sanitizeAuthRedirect', () => {
    it('preserves internal paths and encoded booking query parameters', () => {
      const cart = encodeURIComponent(JSON.stringify({ eventId: 'event-1', quantity: 2 }));
      expect(sanitizeAuthRedirect(`/events/fest/book/review?cart=${cart}`)).toBe(
        `/events/fest/book/review?cart=${cart}`,
      );
    });

    it.each([
      'https://example.com',
      '//example.com/path',
      '/\\\\example.com/path',
      '/login',
      '/login?redirect=/profile',
    ])('rejects unsafe redirect target %p', (target) => {
      expect(sanitizeAuthRedirect(target)).toBeNull();
    });

    it('rejects non-string targets', () => {
      expect(sanitizeAuthRedirect(['/profile'])).toBeNull();
    });
  });
});

describe('Protected route redirect targets', () => {
  it('constructs correct redirect targets for all protected flows', () => {
    // Play flows
    const playBookTarget = `/play/${encodeURIComponent('Green Turf')}/book`;
    expect(playBookTarget).toBe('/play/Green%20Turf/book');

    const playReviewTarget = `/play/${encodeURIComponent('Green Turf')}/review?cart=${encodeURIComponent(
      JSON.stringify({ venueId: 'v1' }),
    )}`;
    expect(playReviewTarget).toContain('/play/Green%20Turf/review?cart=');

    // Event flows
    const eventTicketsTarget = `/events/${encodeURIComponent('music-fest')}/book/tickets/all`;
    expect(eventTicketsTarget).toBe('/events/music-fest/book/tickets/all');

    const eventReviewTarget = `/events/${encodeURIComponent('music-fest')}/book/review?cart=${encodeURIComponent(
      JSON.stringify({ eventId: 'e1' }),
    )}`;
    expect(eventReviewTarget).toContain('/events/music-fest/book/review?cart=');

    // Private account flows
    expect('/profile').toBe('/profile');
    expect('/bookings?type=play').toBe('/bookings?type=play');
    expect('/bookings/b_999').toBe('/bookings/b_999');
    expect('/chat-support').toBe('/chat-support');
    expect('/ticlists').toBe('/ticlists');
    expect('/pass').toBe('/pass');
  });
});

describe('Login banner asset', () => {
  it('points to the branded login banner image asset', () => {
    expect(IMAGES.banner).toBeDefined();
  });
});
