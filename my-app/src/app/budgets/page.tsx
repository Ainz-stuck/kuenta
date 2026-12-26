import React, { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { signOut } from '@/src/actions/auth';
import { BudgetList } from '@/src/components/budgets/BudgetList';
import { QuickAddModal } from '@/src/components/transactions/QuickAddModal';
import {
  formatMoney,
  getBudgetPercent,
  getBudgetStatus,
} from '@/src/lib/money';
import { createClient } from '@/src/lib/supabase/server';
import { monthSchema } from '@/src/lib/validators/finance';
import type {
  AccountBalanceRow,
  CategoryRow,
  MonthlyBudgetSummaryRow,
} from '@/src/types/database.types';

interface BudgetsPageProps {
  searchParams: Promise<{ month?: string | string[] }>;
}

function getCurrentMonthInTimeZone(timeZone: string): string {
  const safeTimeZone = timeZone || 'Asia/Manila';
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: safeTimeZone,
      year: 'numeric',
      month: '2-digit',
    }).formatToParts(new Date());
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    if (year && month) {
      return `${year}-${month}`;
    }
  } catch {
    // Fall back to Asia/Manila if stored timezone is unrecognized.
  }

  const fallbackParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  const year = fallbackParts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = fallbackParts.find((p) => p.type === 'month')?.value ?? '01';
  return `${year}-${month}`;
}

function shiftMonth(month: string, delta: number): string {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!match) {
    return month;
  }
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1 + delta, 1)
  );
  const year = date.getUTCFullYear();
  const nextMonth = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${nextMonth}`;
}

function formatMonthDisplay(month: string, style: 'long' | 'short' = 'long'): string {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!match) {
    return month;
  }
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));
  return new Intl.DateTimeFormat('en-PH', {
    month: style,
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function BudgetsSkeleton(): React.JSX.Element {
  return (
    <div
      aria-busy="true"
      aria-label="Loading monthly budgets"
      className="min-h-screen bg-white text-zinc-950"
    >
      <header className="border-b border-zinc-200 bg-zinc-50">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-6">
            <span className="text-base font-semibold tracking-tight text-zinc-950">
              Kuenta
            </span>
            <div className="flex items-center gap-4">
              <div className="h-4 w-16 rounded-xs bg-zinc-200/80 animate-pulse motion-reduce:animate-none" />
              <div className="h-4 w-14 rounded-xs bg-zinc-200/80 animate-pulse motion-reduce:animate-none" />
              <div className="h-4 w-16 rounded-xs bg-zinc-300/80 animate-pulse motion-reduce:animate-none" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="h-9 w-36 rounded-sm bg-zinc-200/80 animate-pulse motion-reduce:animate-none" />
            <div className="h-9 w-32 rounded-sm bg-emerald-900/20 animate-pulse motion-reduce:animate-none" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <div className="h-7 w-48 rounded-xs bg-zinc-200/80 animate-pulse motion-reduce:animate-none" />
            <div className="h-4 w-64 rounded-xs bg-zinc-100 animate-pulse motion-reduce:animate-none" />
          </div>
          <div className="flex items-center gap-2">
            <div className="h-8 w-24 rounded-sm bg-zinc-100 animate-pulse motion-reduce:animate-none" />
            <div className="h-8 w-24 rounded-sm bg-zinc-100 animate-pulse motion-reduce:animate-none" />
          </div>
        </div>

        <div className="grid grid-cols-2 border-y border-zinc-200 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="space-y-2 border-b border-zinc-200 px-4 py-4 sm:border-r sm:border-b-0 sm:last:border-r-0"
            >
              <div className="h-3.5 w-20 rounded-xs bg-zinc-200/70 animate-pulse motion-reduce:animate-none" />
              <div className="h-6 w-28 rounded-xs bg-zinc-200 animate-pulse motion-reduce:animate-none" />
              <div className="h-3 w-24 rounded-xs bg-zinc-100 animate-pulse motion-reduce:animate-none" />
            </div>
          ))}
        </div>

        <div className="border-y border-zinc-200 bg-zinc-50/60 px-4 py-4 sm:px-5">
          <div className="mb-3 h-4 w-36 rounded-xs bg-zinc-200/80 animate-pulse motion-reduce:animate-none" />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="h-9 rounded-sm bg-zinc-200/70 sm:col-span-5 animate-pulse motion-reduce:animate-none" />
            <div className="h-9 rounded-sm bg-zinc-200/70 sm:col-span-3 animate-pulse motion-reduce:animate-none" />
            <div className="h-9 rounded-sm bg-zinc-200/70 sm:col-span-2 animate-pulse motion-reduce:animate-none" />
            <div className="h-9 rounded-sm bg-emerald-900/20 sm:col-span-2 animate-pulse motion-reduce:animate-none" />
          </div>
        </div>

        <div className="divide-y divide-zinc-200 border-y border-zinc-200">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="space-y-2.5 py-4">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <div className="h-4 w-28 rounded-xs bg-zinc-200 animate-pulse motion-reduce:animate-none" />
                  <div className="h-4 w-14 rounded-xs bg-zinc-100 animate-pulse motion-reduce:animate-none" />
                </div>
                <div className="h-4 w-36 rounded-xs bg-zinc-200 animate-pulse motion-reduce:animate-none" />
              </div>
              <div className="h-2 w-full rounded-xs bg-zinc-100 animate-pulse motion-reduce:animate-none" />
              <div className="flex items-center justify-between">
                <div className="h-3 w-24 rounded-xs bg-zinc-100 animate-pulse motion-reduce:animate-none" />
                <div className="h-3 w-28 rounded-xs bg-zinc-100 animate-pulse motion-reduce:animate-none" />
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}

async function BudgetsContent({
  searchParams,
}: BudgetsPageProps): Promise<React.JSX.Element> {
  const supabase = await createClient();
  const { data: claimsData, error: claimsError } =
    await supabase.auth.getClaims();

  if (claimsError || !claimsData?.claims) {
    redirect('/login');
  }

  const resolvedSearchParams = await searchParams;
  const rawMonthParam = Array.isArray(resolvedSearchParams.month)
    ? resolvedSearchParams.month[0]
    : resolvedSearchParams.month;
  const parsedMonthParam = rawMonthParam
    ? monthSchema.safeParse(rawMonthParam)
    : null;

  const queryErrors: string[] = [];

  const [profileResult, walletsResult, categoriesResult] = await Promise.all([
    supabase
      .from('profiles')
      .select('currency_code, timezone')
      .maybeSingle(),
    supabase.rpc('get_account_balances'),
    supabase
      .from('categories')
      .select('id, name, type')
      .order('name', { ascending: true }),
  ]);

  if (profileResult.error) {
    queryErrors.push(`Profile: ${profileResult.error.message}`);
  }
  if (walletsResult.error) {
    queryErrors.push(`Wallets: ${walletsResult.error.message}`);
  }
  if (categoriesResult.error) {
    queryErrors.push(`Categories: ${categoriesResult.error.message}`);
  }

  const currencyCode = profileResult.data?.currency_code ?? 'PHP';
  const timezone = profileResult.data?.timezone ?? 'Asia/Manila';
  const month =
    parsedMonthParam && parsedMonthParam.success
      ? parsedMonthParam.data
      : getCurrentMonthInTimeZone(timezone);

  const budgetsResult = await supabase.rpc('get_monthly_budget_summary', {
    p_month: month,
  });

  if (budgetsResult.error) {
    queryErrors.push(`Budgets: ${budgetsResult.error.message}`);
  }

  const activeWallets: Pick<
    AccountBalanceRow,
    'id' | 'name' | 'type' | 'balance_minor'
  >[] = (walletsResult.data ?? [])
    .filter((wallet) => !wallet.is_archived)
    .map(({ id, name, type, balance_minor }) => ({
      id,
      name,
      type,
      balance_minor,
    }));

  const categories: Pick<CategoryRow, 'id' | 'name' | 'type'>[] =
    categoriesResult.data ?? [];

  const budgets: MonthlyBudgetSummaryRow[] = [...(budgetsResult.data ?? [])].sort(
    (a, b) => {
      const pctA = getBudgetPercent(a.spent_minor, a.limit_minor);
      const pctB = getBudgetPercent(b.spent_minor, b.limit_minor);
      if (pctB !== pctA) {
        return pctB - pctA;
      }
      return a.category_name.localeCompare(b.category_name);
    }
  );

  let totalBudgetedMinor = 0;
  let totalSpentMinor = 0;
  let okCount = 0;
  let warningCount = 0;
  let exceededCount = 0;

  for (const budget of budgets) {
    totalBudgetedMinor += budget.limit_minor;
    totalSpentMinor += budget.spent_minor;
    const status = getBudgetStatus(
      budget.spent_minor,
      budget.limit_minor,
      budget.alert_threshold_pct
    );
    if (status === 'exceeded') {
      exceededCount += 1;
    } else if (status === 'warning') {
      warningCount += 1;
    } else {
      okCount += 1;
    }
  }

  const totalRemainingMinor = totalBudgetedMinor - totalSpentMinor;
  const overallPercent = getBudgetPercent(totalSpentMinor, totalBudgetedMinor);
  const prevMonth = shiftMonth(month, -1);
  const nextMonth = shiftMonth(month, 1);
  const monthHeading = formatMonthDisplay(month, 'long');

  return (
    <div className="min-h-screen bg-white text-zinc-950">
      <header className="border-b border-zinc-200 bg-zinc-50">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-6">
            <Link
              href="/dashboard"
              className="text-base font-semibold tracking-tight text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
            >
              Kuenta
            </Link>

            <nav aria-label="Primary navigation" className="flex items-center gap-1">
              <Link
                href={`/dashboard?month=${encodeURIComponent(month)}`}
                className="rounded-sm px-2.5 py-1.5 text-sm font-medium text-zinc-600 transition-colors duration-150 hover:bg-zinc-200/60 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
              >
                Overview
              </Link>
              <Link
                href={`/transactions?month=${encodeURIComponent(month)}`}
                className="rounded-sm px-2.5 py-1.5 text-sm font-medium text-zinc-600 transition-colors duration-150 hover:bg-zinc-200/60 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
              >
                Ledger
              </Link>
              <Link
                href={`/budgets?month=${encodeURIComponent(month)}`}
                aria-current="page"
                className="rounded-sm bg-emerald-900/10 px-2.5 py-1.5 text-sm font-semibold text-emerald-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
              >
                Budgets
              </Link>
            </nav>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <form
              method="GET"
              action="/budgets"
              className="flex items-center gap-1.5"
            >
              <label htmlFor="budgets-month-picker" className="sr-only">
                Select budget month
              </label>
              <input
                id="budgets-month-picker"
                type="month"
                name="month"
                defaultValue={month}
                className="rounded-sm border border-zinc-300 bg-white px-2.5 py-1.5 text-sm tabular-nums text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-1"
              />
              <button
                type="submit"
                className="rounded-sm border border-zinc-300 bg-white px-2.5 py-1.5 text-sm font-medium text-zinc-800 transition-colors duration-150 hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
              >
                Go
              </button>
            </form>

            <QuickAddModal
              wallets={activeWallets}
              categories={categories}
              currencyCode={currencyCode}
            />

            <form action={signOut}>
              <button
                type="submit"
                className="inline-flex items-center justify-center rounded-sm border border-zinc-200 bg-white px-3 py-2 text-sm font-medium text-zinc-700 transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
              >
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
              Monthly Budgets
            </h1>
            <p className="mt-1 text-sm text-zinc-600">
              {monthHeading} spending limits across expense categories. Transfers
              between wallets are excluded.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href={`/budgets?month=${encodeURIComponent(prevMonth)}`}
              className="inline-flex items-center gap-1 rounded-sm border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors duration-150 hover:bg-zinc-50 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
            >
              <svg
                className="h-3.5 w-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.75}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m15 18-6-6 6-6" />
              </svg>
              <span>{formatMonthDisplay(prevMonth, 'short')}</span>
            </Link>
            <Link
              href={`/budgets?month=${encodeURIComponent(nextMonth)}`}
              className="inline-flex items-center gap-1 rounded-sm border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors duration-150 hover:bg-zinc-50 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
            >
              <span>{formatMonthDisplay(nextMonth, 'short')}</span>
              <svg
                className="h-3.5 w-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.75}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m9 18 6-6-6-6" />
              </svg>
            </Link>
          </div>
        </div>

        {queryErrors.length > 0 ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-sm border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900"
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
              <path d="M12 8v4" />
              <path d="M12 16h.01" />
            </svg>
            <div>
              <p className="font-medium">
                Some budget data could not be loaded. Reload the page to try
                again.
              </p>
              <p className="mt-0.5 text-xs text-red-800">
                {queryErrors.join(' · ')}
              </p>
            </div>
          </div>
        ) : null}

        <section
          aria-label="Monthly budget summary"
          className="grid grid-cols-2 border-y border-zinc-200 sm:grid-cols-4"
        >
          <div className="border-r border-b border-zinc-200 px-4 py-4 sm:border-b-0">
            <p className="text-xs font-medium text-zinc-600">Total budgeted</p>
            <p className="mt-1.5 text-right text-lg font-semibold tabular-nums text-zinc-950">
              {formatMoney(totalBudgetedMinor, currencyCode)}
            </p>
            <p className="mt-1 text-right text-xs tabular-nums text-zinc-600">
              {budgets.length}{' '}
              {budgets.length === 1 ? 'category' : 'categories'}
            </p>
          </div>

          <div className="border-b border-zinc-200 px-4 py-4 sm:border-r sm:border-b-0">
            <p className="text-xs font-medium text-zinc-600">Total spent</p>
            <p className="mt-1.5 text-right text-lg font-semibold tabular-nums text-zinc-950">
              {formatMoney(totalSpentMinor, currencyCode)}
            </p>
            <p className="mt-1 text-right text-xs tabular-nums text-zinc-600">
              {budgets.length > 0
                ? `${overallPercent.toFixed(1)}% of total limit`
                : 'No limits set'}
            </p>
          </div>

          <div className="border-r border-zinc-200 px-4 py-4">
            <p className="text-xs font-medium text-zinc-600">
              {totalRemainingMinor < 0 ? 'Over budget' : 'Remaining'}
            </p>
            <p
              className={`mt-1.5 text-right text-lg font-semibold tabular-nums ${
                totalRemainingMinor < 0 ? 'text-red-800' : 'text-emerald-900'
              }`}
            >
              {formatMoney(Math.abs(totalRemainingMinor), currencyCode)}
            </p>
            <p className="mt-1 text-right text-xs text-zinc-600">
              {totalRemainingMinor < 0
                ? 'Above combined limit'
                : 'Available headroom'}
            </p>
          </div>

          <div className="px-4 py-4">
            <p className="text-xs font-medium text-zinc-600">Alerts</p>
            <div className="mt-1.5 flex flex-wrap items-center justify-end gap-1.5 text-xs font-medium tabular-nums">
              <span
                className={`rounded-xs border px-1.5 py-0.5 ${
                  exceededCount > 0
                    ? 'border-red-300 bg-red-50 text-red-900'
                    : 'border-zinc-200 bg-zinc-50 text-zinc-600'
                }`}
              >
                {exceededCount} Exceeded
              </span>
              <span
                className={`rounded-xs border px-1.5 py-0.5 ${
                  warningCount > 0
                    ? 'border-amber-300 bg-amber-50 text-amber-950'
                    : 'border-zinc-200 bg-zinc-50 text-zinc-600'
                }`}
              >
                {warningCount} Warning
              </span>
            </div>
            <p className="mt-1.5 text-right text-xs tabular-nums text-zinc-600">
              {okCount} OK
            </p>
          </div>
        </section>

        <section aria-label="Category budgets">
          <BudgetList
            budgets={budgets}
            categories={categories}
            month={month}
            currencyCode={currencyCode}
          />
        </section>
      </main>
    </div>
  );
}

export default function BudgetsPage({
  searchParams,
}: BudgetsPageProps): React.JSX.Element {
  return (
    <Suspense fallback={<BudgetsSkeleton />}>
      <BudgetsContent searchParams={searchParams} />
    </Suspense>
  );
}
