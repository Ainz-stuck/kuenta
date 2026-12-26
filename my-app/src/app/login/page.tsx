import type { Metadata } from 'next'
import Link from 'next/link'
import { AuthForm } from '@/src/components/auth/AuthForm'

export const metadata: Metadata = {
  title: 'Sign in — Kuenta',
  description: 'Sign in to Kuenta to check your PHP wallet balances, log transactions, and track monthly budgets.',
}

export default function LoginPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-white font-sans text-zinc-950 selection:bg-emerald-100 selection:text-emerald-950">
      <header className="border-b border-zinc-200 bg-zinc-50">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-sm text-base font-semibold tracking-tight text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
          >
            <svg
              className="h-5 w-5 text-emerald-900"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.75}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <line x1="3" y1="10" x2="21" y2="10" />
              <line x1="8" y1="15" x2="12" y2="15" />
            </svg>
            <span>Kuenta</span>
          </Link>

          <Link
            href="/signup"
            className="rounded-md border border-zinc-200 bg-white px-3 py-1.5 text-sm font-medium text-zinc-950 transition-colors duration-150 hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
          >
            Sign up
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12 sm:px-6">
        <div className="w-full space-y-6">
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
              Sign in to Kuenta
            </h1>
            <p className="text-sm leading-6 text-zinc-600">
              Check your wallet balances, log daily spending, and review monthly budgets.
            </p>
          </div>

          <AuthForm mode="login" />
        </div>
      </main>
    </div>
  )
}
