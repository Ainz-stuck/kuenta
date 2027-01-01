'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { BrandMark } from '@/src/components/ui/FinanceChrome';

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Unhandled route error:', error);
  }, [error]);

  return (
    <div className="flex min-h-dvh flex-col bg-[#fafaf9] font-sans text-zinc-950">
      <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center px-4 sm:px-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-sm text-base font-semibold tracking-tight text-zinc-950 transition-opacity duration-150 hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
          >
            <BrandMark />
            <span>Kuenta</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12 sm:px-6">
        <div className="space-y-6 rounded-md border border-zinc-200/90 bg-white p-7 shadow-[0_1px_2px_rgba(9,9,11,0.03)]">
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
              Something went wrong
            </h1>
            <p className="text-sm leading-6 text-zinc-600">
              Kuenta hit an unexpected problem loading this page. Your saved
              wallets, ledger entries, and budgets are unaffected.
            </p>
            {error.digest ? (
              <p className="font-mono text-xs tabular-nums text-zinc-600">
                Reference: {error.digest}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => reset()}
              className="inline-flex h-10 items-center justify-center rounded-sm bg-emerald-900 px-4 text-sm font-medium text-white transition-all duration-150 hover:bg-emerald-800 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
            >
              Try again
            </button>
            <Link
              href="/dashboard"
              className="inline-flex h-10 items-center justify-center rounded-sm border border-zinc-300/90 bg-white px-4 text-sm font-medium text-zinc-900 transition-all duration-150 hover:border-zinc-400 hover:bg-zinc-50 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
            >
              Return to Overview
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
