import React, { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { colors } from '../../theme';
import { T } from '../ui/Text';

interface Props {
  /** ISO-8601 timestamp from the backend. When present this is the ONLY timer source. */
  expiresAt?: string;
  /** Legacy fallback, used ONLY when `expiresAt` is absent. Default 10. */
  initialMinutes?: number;
  onExpire?: () => void;
  style?: never;
}

/**
 * Server-authoritative booking countdown.
 *
 * When `expiresAt` is supplied (the reservation / payment window the backend
 * owns) the remaining time is recomputed from that timestamp on every tick, so
 * re-rendering, remounting or navigating back and forth can never restart the
 * clock — the timer always shows what the server will actually enforce.
 *
 * Clock skew: the reservation payloads do not return a server "now"
 * (`GetActiveReservation` answers with `expires_at` only), so the remaining time
 * is derived from the device clock via `Date.now()`. A device with a badly wrong
 * clock will disagree with the backend; the backend stays the authority on
 * whether a hold is still valid, and every call that matters re-verifies it.
 *
 * Without `expiresAt` the old `initialMinutes` behaviour is preserved so other
 * callers keep working, but that deadline is frozen on first render rather than
 * recomputed, so it can no longer be reset by a re-render either.
 */
export function BookingCountdown({ expiresAt, initialMinutes = 10, onExpire, style }: Props) {
  const parsedDeadline = expiresAt ? Date.parse(expiresAt) : Number.NaN;
  const hasServerDeadline = Number.isFinite(parsedDeadline);

  // Legacy fallback deadline, frozen on the first render (lazy state, not a
  // ref, because it is read during render).
  const [fallbackDeadline] = useState<number>(() => Date.now() + initialMinutes * 60 * 1000);
  const deadline = hasServerDeadline ? parsedDeadline : fallbackDeadline;

  const [secondsLeft, setSecondsLeft] = useState<number>(() =>
    Math.max(0, Math.floor((deadline - Date.now()) / 1000)),
  );
  const hasExpiredRef = useRef(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const onExpireRef = useRef(onExpire);

  // Keep the newest callback without re-arming the interval on every render.
  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    // A new server deadline is a new hold: re-arm the once-only expiry guard.
    hasExpiredRef.current = false;

    const stopTicking = () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };

    const updateCountdown = () => {
      const diff = Math.max(0, Math.floor((deadline - Date.now()) / 1000));
      setSecondsLeft(diff);
      if (diff > 0) return;
      stopTicking();
      if (hasExpiredRef.current) return;
      hasExpiredRef.current = true;
      onExpireRef.current?.();
    };

    updateCountdown();
    if (!hasExpiredRef.current) intervalRef.current = setInterval(updateCountdown, 1000);

    // Backgrounding pauses JS timers, so resume recomputes from wall clock.
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        updateCountdown();
      }
    });

    return () => {
      stopTicking();
      subscription.remove();
    };
  }, [deadline]);

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const timeFormatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  return (
    <View style={[styles.timer, style]}>
      <T w="medium" size={13} color={secondsLeft < 60 ? colors.redText : colors.black}>
        Complete your booking in {timeFormatted} mins
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  timer: {
    height: 29,
    borderRadius: 8,
    backgroundColor: '#E4E4E7',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 8,
  },
});
