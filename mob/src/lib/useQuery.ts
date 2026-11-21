/* eslint-disable react-hooks/set-state-in-effect -- data-fetching hook: state is updated from async callbacks, not render */
import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError, NetworkError } from './api/client';

export interface QueryState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  retry: () => void;
}

/**
 * Minimal data-fetching hook: cancels in-flight requests on unmount/dep change,
 * ignores stale responses, and exposes a user-triggered retry.
 */
export function useQuery<T>(
  fetcher: (signal: AbortSignal) => Promise<T>,
  deps: unknown[],
  options: { enabled?: boolean } = {},
): QueryState<T> {
  const { enabled = true } = options;
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const runId = useRef(0);
  const fetcherRef = useRef(fetcher);
  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const id = ++runId.current;
    setLoading(true);
    setError(null);

    fetcherRef
      .current(controller.signal)
      .then((result) => {
        if (id !== runId.current || controller.signal.aborted) return;
        setData(result);
      })
      .catch((err: unknown) => {
        if (id !== runId.current || controller.signal.aborted) return;
        if ((err as Error)?.name === 'AbortError') return;
        setError(messageFor(err));
      })
      .finally(() => {
        if (id !== runId.current) return;
        setLoading(false);
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, attempt, enabled]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  return { data, loading, error, retry };
}

export function messageFor(error: unknown): string {
  if (error instanceof NetworkError) {
    return error.code === 'TIMEOUT'
      ? 'The server is taking longer than expected. Please try again.'
      : error.message;
  }
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return 'Something went wrong. Please try again.';
}
