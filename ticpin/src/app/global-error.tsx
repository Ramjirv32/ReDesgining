'use client';

import { useEffect, useState } from 'react';
import ServerUnavailableScreen from '@/components/layout/ServerUnavailableScreen';
import { useServerStatusStore } from '@/lib/server-status';

export default function GlobalError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  const checkHealth = useServerStatusStore((state) => state.checkHealth);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    console.error('Global application error:', error);
  }, [error]);

  const retry = async () => {
    setChecking(true);
    try {
      const healthy = await checkHealth();
      if (healthy) unstable_retry();
    } finally {
      setChecking(false);
    }
  };

  return (
    <html lang="en">
      <body>
        <ServerUnavailableScreen onRetry={retry} checking={checking} />
      </body>
    </html>
  );
}
