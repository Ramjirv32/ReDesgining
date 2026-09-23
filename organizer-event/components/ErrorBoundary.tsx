'use client';

import React from 'react';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  error?: Error;
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallback?: React.ComponentType<{ error?: Error; reset: () => void }>;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo);
  }

  reset = () => {
    this.setState({ hasError: false, error: undefined });
  };

  render() {
    if (this.state.hasError) {
      const FallbackComponent = this.props.fallback || DefaultErrorFallback;
      return <FallbackComponent error={this.state.error} reset={this.reset} />;
    }

    return this.props.children;
  }
}

function DefaultErrorFallback({ error, reset }: { error?: Error; reset: () => void }) {
  const isServerDown =
    error?.message?.toLowerCase().includes('failed to fetch') ||
    error?.message?.toLowerCase().includes('internal server error') ||
    error?.message?.toLowerCase().includes('networkerror') ||
    error?.message?.toLowerCase().includes('econnrefused');

  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center p-6 text-center font-sans">
      <div className="bg-white rounded-3xl p-8 max-w-md w-full border border-slate-200 shadow-lg space-y-5 animate-fadeIn">
        <div className="w-16 h-16 bg-amber-50 border border-amber-200 rounded-2xl flex items-center justify-center mx-auto text-amber-600 shadow-xs">
          <AlertTriangle className="w-8 h-8" />
        </div>

        <div className="space-y-2">
          <h2 className="text-xl font-black text-slate-900 tracking-tight">
            {isServerDown ? 'Server Connection Issue' : 'Something Went Wrong'}
          </h2>
          <p className="text-xs text-slate-500 font-bold leading-relaxed">
            {isServerDown
              ? 'Our server is currently unreachable or experiencing a temporary disruption. Please try refreshing or check back in a few moments.'
              : (error?.message && !error.message.includes('Internal Server Error')
                  ? error.message
                  : 'We encountered an unexpected issue while processing your request.')}
          </p>
        </div>

        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            onClick={() => (window.location.href = '/')}
            className="px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-black transition-all cursor-pointer shadow-xs flex items-center gap-1.5"
          >
            <Home size={15} /> Go Home
          </button>
          <button
            onClick={reset}
            className="px-6 py-2.5 rounded-xl bg-[#0070e0] hover:bg-[#0060c0] text-white text-xs font-black transition-all cursor-pointer shadow-sm flex items-center gap-1.5"
          >
            <RefreshCw size={15} /> Try Again
          </button>
        </div>
      </div>
    </div>
  );
}

export default ErrorBoundary;
