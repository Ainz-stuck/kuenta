import { cache, Suspense } from 'react';
import Link from 'next/link';
import {
  formatMoney,
  getBudgetPercent,
  getBudgetStatus,
} from '@/src/lib/money';
import { createClient } from '@/src/lib/supabase/server';
import type { AccountType, BudgetStatus } from '@/src/types/database.types';

const PREVIEW_CURRENCY = 'PHP';

const SAMPLE_WALLETS: ReadonlyArray<{
  name: string;
  type: AccountType;
  typeLabel: string;
  balanceMinor: number;
}> = [
  { name: 'Cash', type: 'cash', typeLabel: 'Cash', balanceMinor: 485050 },
  {
    name: 'BPI Savings',
    type: 'bank',
    typeLabel: 'Bank',
    balanceMinor: 6420000,
  },
  {
    name: 'GCash',
    type: 'e_wallet',
    typeLabel: 'E-Wallet',
    balanceMinor: 1245075,
  },
  {
    name: 'Credit Card',
    type: 'credit_card',
    typeLabel: 'Credit Card',
    balanceMinor: -832025,
  },
];

const SAMPLE_NET_WORTH_MINOR = SAMPLE_WALLETS.reduce(
  (sum, wallet) => sum + BigInt(wallet.balanceMinor),
  BigInt(0)
);

const SAMPLE_BUDGETS: ReadonlyArray<{
  category: string;
  spentMinor: number;
  limitMinor: number;
  thresholdPct: number;
}> = [
  {
    category: 'Groceries',
    spentMinor: 560000,
    limitMinor: 1000000,
    thresholdPct: 80,
  },
  {
    category: 'Dining Out',
    spentMinor: 420000,
    limitMinor: 500000,
    thresholdPct: 80,
  },
  {
    category: 'Transport',
    spentMinor: 318000,
    limitMinor: 300000,
    thresholdPct: 80,
  },
];

const SAMPLE_TRANSFER_MINOR = 500000;

const BUDGET_STATUS_META: Record<
  BudgetStatus,
  {
    label: string;
    badgeClass: string;
    barClass: string;
    noteClass: string;
  }
> = {
  ok: {
    label: 'OK',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    barClass: 'bg-emerald-800',
    noteClass: 'text-zinc-600',
  },
  warning: {
    label: 'Warning',
    badgeClass: 'border-amber-300 bg-amber-50 text-amber-950',
    barClass: 'bg-amber-600',
    noteClass: 'text-amber-900',
  },
  exceeded: {
    label: 'Exceeded',
    badgeClass: 'border-red-300 bg-red-50 text-red-900',
    barClass: 'bg-red-700',
    noteClass: 'text-red-800',
  },
};

const getIsSignedIn = cache(async (): Promise<boolean> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  return !error && typeof data?.claims?.sub === 'string';
});

function BrandMark() {
  return (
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
      <path d="M3 10h18M9 10v10" />
    </svg>
  );
}

function WalletTypeIcon({ type }: { type: AccountType }) {
  switch (type) {
    case 'cash':
      return (
        <svg
          className="h-4 w-4 shrink-0 text-zinc-600"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="2" y="6" width="20" height="12" rx="2" />
          <circle cx="12" cy="12" r="2.5" />
          <path d="M6 12h.01M18 12h.01" />
        </svg>
      );
    case 'bank':
      return (
        <svg
          className="h-4 w-4 shrink-0 text-zinc-600"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 10h18M5 10v8M9 10v8M15 10v8M19 10v8M2 18h20M12 3l9 5H3l9-5Z" />
        </svg>
      );
    case 'e_wallet':
      return (
        <svg
          className="h-4 w-4 shrink-0 text-zinc-600"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="6" y="2.5" width="12" height="19" rx="2" />
          <path d="M10 17.5h4" />
        </svg>
      );
    case 'credit_card':
      return (
        <svg
          className="h-4 w-4 shrink-0 text-zinc-600"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="2" y="5" width="20" height="14" rx="2" />
          <path d="M2 10h20M6 15h4" />
        </svg>
      );
  }
}

function BudgetStatusIcon({ status }: { status: BudgetStatus }) {
  if (status === 'ok') {
    return (
      <svg
        className="h-3 w-3 shrink-0"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M20 6 9 17l-5-5" />
      </svg>
    );
  }
  if (status === 'warning') {
    return (
      <svg
        className="h-3 w-3 shrink-0"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
        <path d="M12 9v4" />
        <path d="M12 17h.01" />
      </svg>
    );
  }
  return (
    <svg
      className="h-3 w-3 shrink-0"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M12 8v4" />
      <path d="M12 16h.01" />
    </svg>
  );
}

function AuthCtaLinks({
  isSignedIn,
  variant,
}: {
  isSignedIn: boolean;
  variant: 'header' | 'hero' | 'footer';
}) {
  if (isSignedIn) {
    return (
      <div className="flex flex-wrap items-center gap-2.5">
        <Link
          href="/dashboard"
          className={
            variant === 'header'
              ? 'inline-flex items-center justify-center rounded-sm bg-emerald-900 px-3.5 py-1.5 text-sm font-medium text-white transition-colors duration-150 hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2'
              : 'inline-flex items-center justify-center rounded-sm bg-emerald-900 px-5 py-2.5 text-sm font-medium text-white transition-colors duration-150 hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2'
          }
        >
          Open Dashboard
        </Link>
      </div>
    );
  }

  if (variant === 'header') {
    return (
      <div className="flex items-center gap-2">
        <Link
          href="/login"
          className="inline-flex items-center justify-center rounded-sm border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-900 transition-colors duration-150 hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
        >
          Sign in
        </Link>
        <Link
          href="/signup"
          className="inline-flex items-center justify-center rounded-sm bg-emerald-900 px-3.5 py-1.5 text-sm font-medium text-white transition-colors duration-150 hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
        >
          Create free account
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Link
        href="/signup"
        className="inline-flex items-center justify-center rounded-sm bg-emerald-900 px-5 py-2.5 text-sm font-medium text-white transition-colors duration-150 hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
      >
        Create free account
      </Link>
      <Link
        href="/login"
        className="inline-flex items-center justify-center rounded-sm border border-zinc-300 bg-white px-5 py-2.5 text-sm font-medium text-zinc-900 transition-colors duration-150 hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
      >
        Sign in
      </Link>
    </div>
  );
}

function AuthCtaFallback({
  variant,
}: {
  variant: 'header' | 'hero' | 'footer';
}) {
  return <AuthCtaLinks isSignedIn={false} variant={variant} />;
}

async function AuthCta({
  variant,
}: {
  variant: 'header' | 'hero' | 'footer';
}) {
  const isSignedIn = await getIsSignedIn();
  return <AuthCtaLinks isSignedIn={isSignedIn} variant={variant} />;
}

export default function HomePage() {
  return (
    <div className="flex min-h-dvh flex-col bg-white text-zinc-950">
      <header className="border-b border-zinc-200 bg-zinc-50">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xs text-base font-semibold tracking-tight text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
          >
            <BrandMark />
            <span>Kuenta</span>
          </Link>

          <nav aria-label="Account actions">
            <Suspense fallback={<AuthCtaFallback variant="header" />}>
              <AuthCta variant="header" />
            </Suspense>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        {/* First-viewport thesis + live mechanism preview */}
        <section
          aria-labelledby="hero-heading"
          className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:py-14"
        >
          <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12 lg:gap-12">
            {/* Left column: Product thesis & CTA */}
            <div className="space-y-6 lg:col-span-5 lg:pt-2">
              <div className="space-y-4">
                <h1
                  id="hero-heading"
                  className="text-balance text-3xl font-semibold leading-[1.12] tracking-[-0.03em] text-zinc-950 sm:text-4xl"
                >
                  Know where every peso stands before you spend.
                </h1>
                <p className="max-w-[54ch] text-base leading-7 text-zinc-600">
                  Kuenta brings cash on hand, Philippine bank accounts,
                  e-wallets like GCash and Maya, and credit cards into one
                  centavo-exact ledger — with monthly category guardrails that
                  never double-count transfers.
                </p>
              </div>

              <div>
                <Suspense fallback={<AuthCtaFallback variant="hero" />}>
                  <AuthCta variant="hero" />
                </Suspense>
              </div>

              <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-t border-zinc-200 pt-6 text-xs">
                <div>
                  <dt className="font-medium text-zinc-950">Currency & clock</dt>
                  <dd className="mt-1 text-zinc-600">
                    PHP (₱) minor units · Asia/Manila months
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-zinc-950">Manual by design</dt>
                  <dd className="mt-1 text-zinc-600">
                    Fast entry without brittle bank-sync logins
                  </dd>
                </div>
              </dl>
            </div>

            {/* Right column: Flat hairline synthetic workspace preview */}
            <div
              aria-label="Sample workspace preview with illustrative Philippine peso figures"
              className="border border-zinc-200 bg-white lg:col-span-7"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-zinc-50 px-4 py-2.5">
                <span className="text-xs font-medium text-zinc-800">
                  Sample workspace preview (illustrative PHP figures)
                </span>
                <span className="text-xs tabular-nums text-zinc-600">
                  PHP · Asia/Manila
                </span>
              </div>

              {/* Preview band 1: Wallets */}
              <div className="border-b border-zinc-200 px-4 py-4 sm:px-5">
                <div className="mb-2.5 flex items-baseline justify-between gap-4">
                  <h2 className="text-sm font-semibold tracking-tight text-zinc-950">
                    Wallets
                  </h2>
                  <div className="text-right text-xs text-zinc-600">
                    <span>Net total </span>
                    <span className="font-semibold tabular-nums text-zinc-950">
                      {formatMoney(SAMPLE_NET_WORTH_MINOR, PREVIEW_CURRENCY)}
                    </span>
                  </div>
                </div>

                <ul className="divide-y divide-zinc-200 border-t border-zinc-200">
                  {SAMPLE_WALLETS.map((wallet) => {
                    const isNegative = wallet.balanceMinor < 0;
                    return (
                      <li
                        key={wallet.name}
                        className="flex items-center justify-between gap-3 py-2 text-sm"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <WalletTypeIcon type={wallet.type} />
                          <span className="truncate font-medium text-zinc-950">
                            {wallet.name}
                          </span>
                          <span className="shrink-0 rounded-xs border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-[11px] font-medium text-zinc-700">
                            {wallet.typeLabel}
                          </span>
                        </div>
                        <span
                          className={`shrink-0 text-right font-semibold tabular-nums ${
                            isNegative ? 'text-rose-700' : 'text-zinc-950'
                          }`}
                        >
                          {formatMoney(wallet.balanceMinor, PREVIEW_CURRENCY)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* Preview band 2: Inline Budget Runway Bars */}
              <div className="border-b border-zinc-200 px-4 py-4 sm:px-5">
                <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-sm font-semibold tracking-tight text-zinc-950">
                    Monthly budgets
                  </h2>
                  <span className="text-xs tabular-nums text-zinc-600">
                    80% warning tick
                  </span>
                </div>

                <ul className="divide-y divide-zinc-200 border-t border-zinc-200">
                  {SAMPLE_BUDGETS.map((budget) => {
                    const status = getBudgetStatus(
                      budget.spentMinor,
                      budget.limitMinor,
                      budget.thresholdPct
                    );
                    const percent = getBudgetPercent(
                      budget.spentMinor,
                      budget.limitMinor
                    );
                    const fillWidthPct = Math.min(Math.max(percent, 0), 100);
                    const percentLabel = `${Math.round(percent)}%`;
                    const meta = BUDGET_STATUS_META[status];
                    const remainingMinor =
                      budget.limitMinor - budget.spentMinor;
                    const remainingText =
                      remainingMinor < 0
                        ? `Over by ${formatMoney(Math.abs(remainingMinor), PREVIEW_CURRENCY)}`
                        : `${formatMoney(remainingMinor, PREVIEW_CURRENCY)} left`;

                    return (
                      <li key={budget.category} className="space-y-1.5 py-2.5">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-zinc-950">
                              {budget.category}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 rounded-xs border px-1.5 py-0.5 text-[11px] font-medium leading-none ${meta.badgeClass}`}
                            >
                              <BudgetStatusIcon status={status} />
                              <span>{meta.label}</span>
                            </span>
                            <span className="text-xs font-medium tabular-nums text-zinc-600">
                              {percentLabel}
                            </span>
                          </div>

                          <div className="text-right text-xs tabular-nums">
                            <span className="font-semibold text-zinc-950">
                              {formatMoney(budget.spentMinor, PREVIEW_CURRENCY)}
                            </span>
                            <span className="mx-1 text-zinc-400">/</span>
                            <span className="text-zinc-600">
                              {formatMoney(budget.limitMinor, PREVIEW_CURRENCY)}
                            </span>
                          </div>
                        </div>

                        <div
                          role="progressbar"
                          aria-valuenow={Math.round(percent)}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={`${budget.category} sample budget: ${percentLabel} used (${meta.label}), alert threshold at ${budget.thresholdPct}%`}
                          className="relative h-2 w-full rounded-xs bg-zinc-100 ring-1 ring-inset ring-zinc-200/80"
                        >
                          <div
                            className={`h-full rounded-xs ${meta.barClass}`}
                            style={{ width: `${fillWidthPct}%` }}
                          />
                          <span
                            aria-hidden="true"
                            title={`Alert threshold: ${budget.thresholdPct}%`}
                            className="pointer-events-none absolute -top-1 -bottom-1 w-0.5 -translate-x-1/2 bg-zinc-700"
                            style={{ left: `${budget.thresholdPct}%` }}
                          />
                          {status === 'exceeded' ? (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute -top-0.5 -bottom-0.5 right-0 w-1 rounded-r-xs bg-red-900"
                            />
                          ) : null}
                        </div>

                        <div className="flex items-center justify-between text-[11px] tabular-nums">
                          <span className="text-zinc-600">
                            Threshold {budget.thresholdPct}%
                          </span>
                          <span className={`font-medium ${meta.noteClass}`}>
                            {remainingText}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* Preview band 3: Atomic Transfer Row */}
              <div className="bg-zinc-50/70 px-4 py-3 sm:px-5">
                <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 font-medium text-zinc-950">
                        <span>BPI Savings</span>
                        <svg
                          className="h-3.5 w-3.5 shrink-0 text-zinc-600"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={1.75}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M5 12h14" />
                          <path d="m12 5 7 7-7 7" />
                        </svg>
                        <span>GCash</span>
                      </span>
                      <span className="rounded-xs border border-zinc-200 bg-zinc-100 px-1.5 py-0.5 text-[11px] font-medium text-zinc-700">
                        Transfer
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-zinc-600">
                      Linked wallet transfer · Excluded from spending &amp;
                      budgets
                    </p>
                  </div>

                  <span className="shrink-0 text-right font-semibold tabular-nums text-zinc-700">
                    {formatMoney(SAMPLE_TRANSFER_MINOR, PREVIEW_CURRENCY)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Below the fold: 3-column hairline guarantees */}
        <section
          aria-labelledby="guarantees-heading"
          className="border-t border-zinc-200 bg-white"
        >
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-16">
            <h2
              id="guarantees-heading"
              className="text-xl font-semibold tracking-tight text-zinc-950 sm:text-2xl"
            >
              Built for ledger accuracy
            </h2>

            <div className="mt-8 grid grid-cols-1 divide-y divide-zinc-200 border-y border-zinc-200 lg:grid-cols-3 lg:divide-x lg:divide-y-0">
              <div className="py-6 lg:py-8 lg:pr-8">
                <h3 className="text-base font-semibold tracking-tight text-zinc-950">
                  Centavo-exact PHP integer math
                </h3>
                <p className="mt-2.5 max-w-[42ch] text-sm leading-6 text-zinc-600">
                  Every transaction, opening balance, and monthly budget is
                  stored as exact integer centavos in PostgreSQL and formatted
                  in PHP (₱) so peso totals never suffer from floating-point
                  drift.
                </p>
              </div>

              <div className="py-6 lg:px-8 lg:py-8">
                <h3 className="text-base font-semibold tracking-tight text-zinc-950">
                  Atomic transfers excluded from budgets
                </h3>
                <p className="mt-2.5 max-w-[42ch] text-sm leading-6 text-zinc-600">
                  Cash-ins from a bank to GCash or card payments create two
                  linked ledger rows in one atomic database call — updating both
                  wallets while staying completely out of expenses and budgets.
                </p>
              </div>

              <div className="py-6 lg:py-8 lg:pl-8">
                <h3 className="text-base font-semibold tracking-tight text-zinc-950">
                  PostgreSQL RLS isolation
                </h3>
                <p className="mt-2.5 max-w-[42ch] text-sm leading-6 text-zinc-600">
                  Wallets, ledger entries, custom categories, and monthly
                  budgets are scoped per user by PostgreSQL Row-Level Security,
                  with RFC-4180 CSV export hardened against spreadsheet formula
                  injection.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Clean footer CTA */}
      <footer className="border-t border-zinc-200 bg-zinc-50">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
          <div className="flex flex-col items-start justify-between gap-6 border-b border-zinc-200 pb-8 sm:flex-row sm:items-center">
            <div className="space-y-1.5">
              <h2 className="text-lg font-semibold tracking-tight text-zinc-950">
                Start your Kuenta ledger
              </h2>
              <p className="max-w-[56ch] text-sm text-zinc-600">
                Sign up with an auto-provisioned Cash wallet in PHP, then add
                your bank accounts, e-wallets, and monthly category limits.
              </p>
            </div>

            <div className="shrink-0">
              <Suspense fallback={<AuthCtaFallback variant="footer" />}>
                <AuthCta variant="footer" />
              </Suspense>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-600">
            <span className="font-medium text-zinc-950">Kuenta</span>
            <span>Personal expense tracking &amp; budgeting · PHP (₱) · Asia/Manila</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
