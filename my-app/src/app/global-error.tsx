'use client';

import { useEffect } from 'react';
import Link from 'next/link';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Unhandled global error:', error);
  }, [error]);

  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-dvh flex-col bg-white font-sans text-zinc-950 antialiased">
        <header className="border-b border-zinc-200 bg-zinc-50">
          <div className="mx-auto flex h-14 max-w-6xl items-center px-4 sm:px-6">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-sm text-base font-semibold tracking-tight text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
            >
              <svg
                className="h-5 w-5 shrink-0 text-emerald-900"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.75}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="3" y="4" width="18" height="16" rx="2" />
                <path d="M3 10h18M9 10v10" />
              </svg>
              <span>Kuenta</span>
            </Link>
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12 sm:px-6">
          <div className="space-y-6 border-y border-zinc-200 py-8">
            <div className="space-y-2">
              <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
                Application error
              </h1>
              <p className="text-sm leading-6 text-zinc-600">
                Kuenta encountered an unexpected error. Try reloading this view,
                or return to your Overview.
              </p>
              {error.digest ? (
                <p className="text-xs tabular-nums text-zinc-600">
                  Reference: {error.digest}
                </p>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => reset()}
                className="inline-flex h-10 items-center justify-center rounded-sm bg-emerald-900 px-4 text-sm font-medium text-white transition-colors duration-150 hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
              >
                Try again
              </button>
              <Link
                href="/dashboard"
                className="inline-flex h-10 items-center justify-center rounded-sm border border-zinc-300 bg-white px-4 text-sm font-medium text-zinc-900 transition-colors duration-150 hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
              >
                Return to Overview
              </Link>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
