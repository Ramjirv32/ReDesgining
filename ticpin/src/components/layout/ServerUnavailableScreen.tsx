'use client';

import { RefreshCw, WifiOff } from 'lucide-react';

interface ServerUnavailableScreenProps {
  onRetry: () => void;
  checking?: boolean;
}

export default function ServerUnavailableScreen({ onRetry, checking = false }: ServerUnavailableScreenProps) {
  return (
    <main className="min-h-[70vh] w-full flex items-center justify-center bg-[#F8F9FB] px-5 py-12 font-[family-name:var(--font-anek-latin)]">
      <section
        role="alert"
        aria-live="assertive"
        className="w-full max-w-lg rounded-3xl border border-zinc-200 bg-white px-7 py-10 text-center shadow-xl sm:px-12"
      >
        <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-amber-50 text-amber-600">
          <WifiOff size={36} aria-hidden="true" />
        </div>
        <p className="mb-2 text-xs font-extrabold uppercase tracking-[0.2em] text-amber-700">Temporarily unavailable</p>
        <h1 className="text-3xl font-black tracking-tight text-zinc-950 sm:text-4xl">Server is offline</h1>
        <p className="mx-auto mt-4 max-w-sm text-base leading-7 text-zinc-600">
          We’re having trouble reaching the server. We’ll be back in a few minutes. Please try again shortly.
        </p>
        <button
          type="button"
          onClick={onRetry}
          disabled={checking}
          className="mt-8 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-zinc-950 px-6 py-3 text-sm font-bold text-white transition hover:bg-zinc-800 disabled:cursor-wait disabled:opacity-60"
        >
          <RefreshCw size={16} className={checking ? 'animate-spin' : ''} aria-hidden="true" />
          {checking ? 'Checking server…' : 'Try again'}
        </button>
      </section>
    </main>
  );
}
