'use client';

import React, { useEffect } from 'react';
import { installServerFetchMonitor, markServerOffline, useServerStatusStore } from '@/lib/server-status';
import { WifiOff } from 'lucide-react';
import { toast } from '@/components/ui/Toast';
import ServerUnavailableScreen from './ServerUnavailableScreen';

export default function ServerOfflineBanner() {
  const { isOffline, checkHealth, isChecking } = useServerStatusStore();

  useEffect(() => {
    const uninstallFetchMonitor = installServerFetchMonitor();
    const handleOfflineAction = () => {
      toast.error('Server is currently offline. We will be back in a few minutes!');
    };
    const handleNetworkOffline = () => markServerOffline();
    const handleNetworkOnline = () => { void checkHealth(); };
    window.addEventListener('ticpin-server-offline-action', handleOfflineAction);
    window.addEventListener('offline', handleNetworkOffline);
    window.addEventListener('online', handleNetworkOnline);
    return () => {
      window.removeEventListener('ticpin-server-offline-action', handleOfflineAction);
      window.removeEventListener('offline', handleNetworkOffline);
      window.removeEventListener('online', handleNetworkOnline);
      uninstallFetchMonitor();
    };
  }, []);

  useEffect(() => {
    checkHealth();
    const intervalTime = isOffline ? 10000 : 30000;
    const interval = setInterval(() => {
      checkHealth();
    }, intervalTime);
    return () => clearInterval(interval);
  }, [isOffline, checkHealth]);

  if (!isOffline) return null;

  return (
    <div className="fixed inset-0 z-[999998] overflow-y-auto bg-white" role="presentation">
      <div className="sticky top-0 z-10 flex min-h-12 items-center justify-center gap-2 border-b border-amber-500/30 bg-zinc-950 px-3 py-2 text-center font-[family-name:var(--font-anek-latin)] text-xs font-semibold text-white sm:text-sm">
        <span className="relative flex h-2.5 w-2.5 shrink-0">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-75" />
          <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-amber-500" />
        </span>
        Server is offline. We’ll be back in a few minutes.
        <WifiOff size={14} className="shrink-0 text-amber-400" aria-hidden="true" />
      </div>
      <ServerUnavailableScreen onRetry={() => { void checkHealth(); }} checking={isChecking} />
    </div>
  );
}
