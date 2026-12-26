import React, { Suspense } from 'react'
import type { Metadata } from 'next'
import Link from 'next/link'
import { AuthForm } from '@/src/components/auth/AuthForm'
import { BrandMark } from '@/src/components/ui/FinanceChrome'

export const metadata: Metadata = {
  title: 'Sign in — Kuenta',
  description: 'Sign in to Kuenta to check your PHP wallet balances, log transactions, and track monthly budgets.',
}

interface LoginPageProps {
  searchParams: Promise<{ error?: string | string[] }>
}

async function CallbackErrorBanner({
  searchParams,
}: LoginPageProps): Promise<React.JSX.Element | null> {
  const resolvedParams = await searchParams
  const rawError = Array.isArray(resolvedParams.error)
    ? resolvedParams.error[0]
    : resolvedParams.error

  if (rawError !== 'auth_callback_failed') {
    return null
  }

  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-sm border border-red-200 bg-red-50 px-3.5 py-3 text-sm leading-5 text-red-900"
    >
      <svg
        className="mt-0.5 h-4 w-4 shrink-0 text-red-700"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="10" />
        <line x1="12" x2="12" y1="8" y2="12" />
        <line x1="12" x2="12.01" y1="16" y2="16" />
      </svg>
      <span>
        Your verification link is invalid or has expired. Sign in with your
        password below, or{' '}
        <Link
          href="/signup"
          className="rounded-sm font-medium underline underline-offset-4 hover:text-red-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
        >
          request a new link
        </Link>
        .
      </span>
    </div>
  )
}

export default function LoginPage({ searchParams }: LoginPageProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-white font-sans text-zinc-950 selection:bg-emerald-100 selection:text-emerald-950">
      <header className="border-b border-zinc-200 bg-zinc-50">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-sm text-base font-semibold tracking-tight text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
          >
            <BrandMark />
            <span>Kuenta</span>
          </Link>

          <Link
            href="/signup"
            className="inline-flex items-center justify-center rounded-sm border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-950 transition-colors duration-150 hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
          >
            Sign up
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10 sm:px-6 sm:py-16">
        <div className="w-full space-y-6">
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
              Sign in to Kuenta
            </h1>
            <p className="text-sm leading-6 text-zinc-600">
              Check your wallet balances, log daily spending, and review monthly budgets.
            </p>
          </div>

          <Suspense fallback={null}>
            <CallbackErrorBanner searchParams={searchParams} />
          </Suspense>

          <AuthForm mode="login" />
        </div>
      </main>
    </div>
  )
}
