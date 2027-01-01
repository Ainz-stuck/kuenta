import React, { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { BudgetList } from '@/src/components/budgets/BudgetList';
import { QuickAddModal } from '@/src/components/transactions/QuickAddModal';
import {
  AppHeader,
  BudgetStatusIcon,
  MoneyDisplay,
  MonthStepper,
  StatCard,
} from '@/src/components/ui/FinanceChrome';
import {
  formatMonthDisplay,
  getCurrentMonthInTimeZone,
  resolveSafeTimeZone,
  shiftMonth,
} from '@/src/lib/dates';
import {
  getBudgetPercent,
  getBudgetStatus,
  resolveSafeCurrencyCode,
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

function BudgetsSkeleton(): React.JSX.Element {
  return (
    <div
      aria-busy="true"
      aria-label="Loading monthly budgets"
      className="min-h-screen bg-[#fafaf9] text-zinc-950"
    >
      <AppHeader
        activePage="budgets"
        showSignOut={false}
        rightSlot={
          <div className="h-9 w-28 rounded-sm bg-emerald-900/20 animate-pulse motion-reduce:animate-none" />
        }
      />

      <main className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <div className="h-7 w-48 rounded-xs bg-zinc-200/80 animate-pulse motion-reduce:animate-none" />
            <div className="h-4 w-64 rounded-xs bg-zinc-200/50 animate-pulse motion-reduce:animate-none" />
          </div>
          <div className="h-9 w-56 rounded-sm bg-zinc-200/80 animate-pulse motion-reduce:animate-none" />
        </div>

        <div className="grid grid-cols-1 divide-y divide-zinc-200/80 overflow-hidden rounded-md border border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="space-y-2 px-5 py-4 lg:px-6 lg:py-5"
            >
              <div className="h-3.5 w-20 rounded-xs bg-zinc-200/70 animate-pulse motion-reduce:animate-none" />
              <div className="h-6 w-28 rounded-xs bg-zinc-200 animate-pulse motion-reduce:animate-none" />
              <div className="h-3 w-24 rounded-xs bg-zinc-100 animate-pulse motion-reduce:animate-none" />
            </div>
          ))}
        </div>

        <div className="rounded-md border border-zinc-200/90 bg-white px-4 py-4 shadow-[0_1px_2px_rgba(9,9,11,0.03)] sm:px-5">
          <div className="mb-3 h-4 w-36 rounded-xs bg-zinc-200/80 animate-pulse motion-reduce:animate-none" />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="h-9 rounded-sm bg-zinc-200/70 sm:col-span-5 animate-pulse motion-reduce:animate-none" />
            <div className="h-9 rounded-sm bg-zinc-200/70 sm:col-span-3 animate-pulse motion-reduce:animate-none" />
            <div className="h-9 rounded-sm bg-zinc-200/70 sm:col-span-2 animate-pulse motion-reduce:animate-none" />
            <div className="h-9 rounded-sm bg-emerald-900/20 sm:col-span-2 animate-pulse motion-reduce:animate-none" />
          </div>
        </div>

        <div className="divide-y divide-zinc-200/80 overflow-hidden rounded-md border border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)]">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="space-y-2.5 px-4 py-4">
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
  const [resolvedSearchParams, supabase] = await Promise.all([
    searchParams,
    createClient(),
  ]);

  const { data: claimsData, error: claimsError } =
    await supabase.auth.getClaims();

  if (claimsError || !claimsData?.claims) {
    redirect('/login');
  }

  const rawMonthParam = Array.isArray(resolvedSearchParams.month)
    ? resolvedSearchParams.month[0]
    : resolvedSearchParams.month;
  const parsedMonthParam = rawMonthParam
    ? monthSchema.safeParse(rawMonthParam)
    : null;
  const validMonthParam = parsedMonthParam?.success
    ? parsedMonthParam.data
    : null;

  const queryErrors: string[] = [];

  const [
    profileResult,
    walletsResult,
    categoriesResult,
    prefetchedBudgetsResult,
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('currency_code, timezone')
      .maybeSingle(),
    supabase.rpc('get_account_balances'),
    supabase
      .from('categories')
      .select('id, name, type')
      .order('name', { ascending: true }),
    validMonthParam
      ? supabase.rpc('get_monthly_budget_summary', {
          p_month: validMonthParam,
        })
      : Promise.resolve(null),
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

  const currencyCode = resolveSafeCurrencyCode(
    profileResult.data?.currency_code
  );
  const timezone = resolveSafeTimeZone(profileResult.data?.timezone);
  const month = validMonthParam ?? getCurrentMonthInTimeZone(timezone);

  const budgetsResult =
    prefetchedBudgetsResult ??
    (await supabase.rpc('get_monthly_budget_summary', {
      p_month: month,
    }));

  if (budgetsResult.error) {
    queryErrors.push(`Budgets: ${budgetsResult.error.message}`);
  }

  const hasBudgetsError = Boolean(budgetsResult.error);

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
  const retryHref = `/budgets?month=${encodeURIComponent(month)}`;

  return (
    <div className="min-h-screen bg-[#fafaf9] text-zinc-950">
      <AppHeader
        activePage="budgets"
        month={month}
        rightSlot={
          <QuickAddModal
            wallets={activeWallets}
            categories={categories}
            currencyCode={currencyCode}
            timeZone={timezone}
          />
        }
      />

      <main className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6">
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

          <MonthStepper
            basePath="/budgets"
            selectedMonth={month}
            prevMonth={prevMonth}
            nextMonth={nextMonth}
          />
        </div>

        {queryErrors.length > 0 ? (
          <div
            role="alert"
            className="flex flex-col justify-between gap-3 rounded-sm border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 sm:flex-row sm:items-center"
          >
            <div className="flex items-start gap-2.5">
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
            <Link
              href={retryHref}
              className="shrink-0 rounded-sm border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-900 transition-all duration-150 hover:bg-red-100 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
            >
              Retry
            </Link>
          </div>
        ) : null}

        <section aria-label="Monthly budget summary">
          <dl className="grid grid-cols-1 divide-y divide-zinc-200/80 overflow-hidden rounded-md border border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
            <StatCard
              label="Total budgeted"
              value={
                hasBudgetsError ? (
                  <span className="text-base font-medium text-zinc-500">
                    Unavailable
                  </span>
                ) : (
                  <MoneyDisplay
                    amountMinor={totalBudgetedMinor}
                    currencyCode={currencyCode}
                    className="text-xl font-semibold tracking-tight"
                  />
                )
              }
              caption={
                hasBudgetsError
                  ? 'Could not load budgets'
                  : `${budgets.length} ${budgets.length === 1 ? 'category' : 'categories'}`
              }
              className="px-5 py-4 lg:px-6 lg:py-5"
            />

            <StatCard
              label="Total spent"
              value={
                hasBudgetsError ? (
                  <span className="text-base font-medium text-zinc-500">
                    Unavailable
                  </span>
                ) : (
                  <MoneyDisplay
                    amountMinor={totalSpentMinor}
                    currencyCode={currencyCode}
                    className="text-xl font-semibold tracking-tight"
                  />
                )
              }
              caption={
                hasBudgetsError
                  ? 'Could not load budgets'
                  : budgets.length > 0
                    ? `${overallPercent.toFixed(1)}% of total limit`
                    : 'No limits set'
              }
              className="px-5 py-4 sm:border-l sm:border-zinc-200/80 lg:border-l-0 lg:px-6 lg:py-5"
            />

            <StatCard
              label={
                !hasBudgetsError && totalRemainingMinor < 0
                  ? 'Over budget'
                  : 'Remaining'
              }
              value={
                hasBudgetsError ? (
                  <span className="text-base font-medium text-zinc-500">
                    Unavailable
                  </span>
                ) : (
                  <MoneyDisplay
                    amountMinor={Math.abs(totalRemainingMinor)}
                    currencyCode={currencyCode}
                    tone={
                      budgets.length === 0
                        ? 'default'
                        : totalRemainingMinor < 0
                          ? 'negative'
                          : totalRemainingMinor > 0
                            ? 'positive'
                            : 'default'
                    }
                    className="text-xl font-semibold tracking-tight"
                  />
                )
              }
              caption={
                hasBudgetsError
                  ? 'Could not load budgets'
                  : budgets.length === 0
                    ? 'No limits set'
                    : totalRemainingMinor < 0
                      ? 'Above combined limit'
                      : 'Available headroom'
              }
              className="px-5 py-4 sm:border-t sm:border-zinc-200/80 lg:border-t-0 lg:px-6 lg:py-5"
            />

            <StatCard
              label="Alerts"
              value={
                hasBudgetsError ? (
                  <span className="text-base font-medium text-zinc-500">
                    Unavailable
                  </span>
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium tabular-nums">
                    <span
                      className={`inline-flex items-center gap-1 rounded-xs border px-1.5 py-0.5 ${
                        exceededCount > 0
                          ? 'border-red-300 bg-red-50 text-red-900'
                          : 'border-zinc-200 bg-zinc-50 text-zinc-600'
                      }`}
                    >
                      <BudgetStatusIcon status="exceeded" />
                      <span>{exceededCount} Exceeded</span>
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-xs border px-1.5 py-0.5 ${
                        warningCount > 0
                          ? 'border-amber-300 bg-amber-50 text-amber-950'
                          : 'border-zinc-200 bg-zinc-50 text-zinc-600'
                      }`}
                    >
                      <BudgetStatusIcon status="warning" />
                      <span>{warningCount} Warning</span>
                    </span>
                  </div>
                )
              }
              caption={
                hasBudgetsError ? (
                  'Could not load budgets'
                ) : (
                  <span className="inline-flex items-center gap-1">
                    <BudgetStatusIcon status="ok" />
                    <span>{okCount} OK</span>
                  </span>
                )
              }
              className="px-5 py-4 sm:border-t sm:border-l sm:border-zinc-200/80 lg:border-t-0 lg:border-l-0 lg:px-6 lg:py-5"
            />
          </dl>
        </section>

        <section aria-label="Category budgets">
          {hasBudgetsError ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-zinc-200/90 bg-white px-4 py-8 text-sm text-zinc-600 shadow-[0_1px_2px_rgba(9,9,11,0.03)]">
              <span>
                Monthly budgets could not be loaded for {monthHeading}.
              </span>
              <Link
                href={retryHref}
                className="rounded-sm border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-900 transition-all duration-150 hover:bg-zinc-50 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
              >
                Retry
              </Link>
            </div>
          ) : (
            <BudgetList
              key={month}
              budgets={budgets}
              categories={categories}
              month={month}
              currencyCode={currencyCode}
            />
          )}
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
