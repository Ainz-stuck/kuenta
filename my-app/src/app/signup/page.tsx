import type { Metadata } from 'next'
import Link from 'next/link'
import { AuthForm } from '@/src/components/auth/AuthForm'
import { BrandMark } from '@/src/components/ui/FinanceChrome'

export const metadata: Metadata = {
  title: 'Sign up — Kuenta',
  description: 'Start tracking PHP wallets, transfers, and monthly category budgets with Kuenta.',
}

export default function SignupPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-white font-sans text-zinc-950">
      <header className="border-b border-zinc-200 bg-zinc-50">
        <div className="mx-auto flex h-14 max-w-6xl items-center px-4 sm:px-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-sm text-base font-semibold tracking-tight text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
          >
            <BrandMark />
            <span>Kuenta</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10 sm:px-6 sm:py-16">
        <div className="w-full space-y-6">
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
              Sign up for Kuenta
            </h1>
            <p className="text-sm leading-6 text-zinc-600">
              A default Cash wallet is set up automatically so you can log PHP transactions right away.
            </p>
          </div>

          <AuthForm mode="signup" />
        </div>
      </main>
    </div>
  )
}
