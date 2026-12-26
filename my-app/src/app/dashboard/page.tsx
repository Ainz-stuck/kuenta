import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { signOut } from '@/src/actions/auth';
import { BudgetList } from '@/src/components/budgets/BudgetList';
import {
  CashflowCharts,
  type CategorySpendPoint,
  type MonthlyCashflowPoint,
} from '@/src/components/dashboard/CashflowCharts';
import { WalletGrid } from '@/src/components/dashboard/WalletGrid';
import { QuickAddModal } from '@/src/components/transactions/QuickAddModal';
import { formatMoney } from '@/src/lib/money';
import { createClient } from '@/src/lib/supabase/server';
import { monthSchema } from '@/src/lib/validators/finance';
import type {
  AccountBalanceRow,
  CategoryRow,
  MonthlyBudgetSummaryRow,
} from '@/src/types/database.types';

type DashboardSearchParams = Promise<{
  month?: string | string[];
}>;

const DEFAULT_TIMEZONE = 'Asia/Manila';
const DEFAULT_CURRENCY = 'PHP';

function resolveSafeTimeZone(rawTimeZone: string | null | undefined): string {
  const candidate = rawTimeZone?.trim() || DEFAULT_TIMEZONE;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate }).format(
      new Date()
    );
    return candidate;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

function getCurrentMonthInTimeZone(timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  return `${year}-${month}`;
}

function getMonthKeyForTimestamp(isoTimestamp: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date(isoTimestamp));

  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  return `${year}-${month}`;
}

function shiftMonth(monthKey: string, deltaMonths: number): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const date = new Date(
    Date.UTC(Number(yearStr), Number(monthStr) - 1 + deltaMonths, 1)
  );
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function formatMonthLong(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const date = new Date(Date.UTC(Number(yearStr), Number(monthStr) - 1, 15));
  return new Intl.DateTimeFormat('en-PH', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function formatMonthShort(monthKey: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const date = new Date(Date.UTC(Number(yearStr), Number(monthStr) - 1, 15));
  return new Intl.DateTimeFormat('en-PH', {
    month: 'short',
    timeZone: 'UTC',
  }).format(date);
}

function zonedMonthStartToUtcIso(monthKey: string, timeZone: string): string {
  const [yearStr, monthStr] = monthKey.split('-');
  const targetYear = Number(yearStr);
  const targetMonthIndex = Number(monthStr) - 1;
  const targetLocalUtcMs = Date.UTC(targetYear, targetMonthIndex, 1, 0, 0, 0);

  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const getOffsetMs = (utcMs: number) => {
    const parts = Object.fromEntries(
      dtf.formatToParts(new Date(utcMs)).map((p) => [p.type, p.value])
    );
    const localAsUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second)
    );
    return localAsUtc - utcMs;
  };

  const firstOffset = getOffsetMs(targetLocalUtcMs);
  const firstCandidate = targetLocalUtcMs - firstOffset;
  const refinedOffset = getOffsetMs(firstCandidate);
  return new Date(targetLocalUtcMs - refinedOffset).toISOString();
}

function formatLedgerDate(isoTimestamp: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-PH', {
    month: 'short',
    day: 'numeric',
    timeZone,
  }).format(new Date(isoTimestamp));
}

function DashboardSkeleton() {
  return (
    <div className="min-h-screen bg-white text-zinc-950">
      <header className="border-b border-zinc-200 bg-zinc-50">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-6">
            <div className="h-5 w-20 animate-pulse rounded-sm bg-zinc-200" />
            <div className="hidden items-center gap-4 sm:flex">
              <div className="h-4 w-16 animate-pulse rounded-sm bg-zinc-200" />
              <div className="h-4 w-14 animate-pulse rounded-sm bg-zinc-200" />
              <div className="h-4 w-16 animate-pulse rounded-sm bg-zinc-200" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="h-8 w-36 animate-pulse rounded-md bg-zinc-200" />
            <div className="h-8 w-24 animate-pulse rounded-md bg-zinc-200" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6">
        <div className="space-y-4">
          <div className="h-6 w-48 animate-pulse rounded-sm bg-zinc-200" />
          <div className="grid grid-cols-2 border-y border-zinc-200 py-5 lg:grid-cols-4 lg:divide-x lg:divide-zinc-200">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="space-y-2 px-4 py-2 first:pl-0">
                <div className="h-3.5 w-20 animate-pulse rounded-sm bg-zinc-200" />
                <div className="h-7 w-32 animate-pulse rounded-sm bg-zinc-200" />
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-7">
            <div className="h-5 w-28 animate-pulse rounded-sm bg-zinc-200" />
            <div className="divide-y divide-zinc-200 border-y border-zinc-200">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between py-3.5"
                >
                  <div className="h-4 w-40 animate-pulse rounded-sm bg-zinc-200" />
                  <div className="h-4 w-24 animate-pulse rounded-sm bg-zinc-200" />
                </div>
              ))}
            </div>
          </div>
          <div className="space-y-3 lg:col-span-5">
            <div className="h-5 w-36 animate-pulse rounded-sm bg-zinc-200" />
            <div className="divide-y divide-zinc-200 border-y border-zinc-200">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="space-y-2 py-3.5">
                  <div className="flex justify-between">
                    <div className="h-4 w-28 animate-pulse rounded-sm bg-zinc-200" />
                    <div className="h-4 w-24 animate-pulse rounded-sm bg-zinc-200" />
                  </div>
                  <div className="h-1.5 w-full animate-pulse rounded-full bg-zinc-200" />
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="h-56 animate-pulse border-y border-zinc-200 bg-zinc-50 lg:col-span-5" />
          <div className="h-56 animate-pulse border-y border-zinc-200 bg-zinc-50 lg:col-span-7" />
        </div>
      </main>
    </div>
  );
}

async function DashboardContent({
  searchParams,
}: {
  searchParams: DashboardSearchParams;
}) {
  const [resolvedParams, supabase] = await Promise.all([
    searchParams,
    createClient(),
  ]);

  const { data: claimsData, error: authError } =
    await supabase.auth.getClaims();
  const userId =
    typeof claimsData?.claims?.sub === 'string' ? claimsData.claims.sub : null;

  if (authError || !userId) {
    redirect('/login');
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('currency_code, timezone')
    .eq('id', userId)
    .maybeSingle();

  const currencyCode = profile?.currency_code?.trim() || DEFAULT_CURRENCY;
  const timeZone = resolveSafeTimeZone(profile?.timezone);

  const rawMonthParam = Array.isArray(resolvedParams.month)
    ? resolvedParams.month[0]
    : resolvedParams.month;
  const parsedMonth = monthSchema.safeParse(rawMonthParam);
  const selectedMonth = parsedMonth.success
    ? parsedMonth.data
    : getCurrentMonthInTimeZone(timeZone);

  const selectedMonthLabel = formatMonthLong(selectedMonth);
  const prevMonth = shiftMonth(selectedMonth, -1);
  const nextMonth = shiftMonth(selectedMonth, 1);

  const sixMonthKeys = Array.from({ length: 6 }, (_, i) =>
    shiftMonth(selectedMonth, i - 5)
  );
  const windowStartIso = zonedMonthStartToUtcIso(sixMonthKeys[0], timeZone);
  const windowEndIso = zonedMonthStartToUtcIso(nextMonth, timeZone);

  const [
    walletsResult,
    budgetsResult,
    categoriesResult,
    cashflowTxResult,
    recentTxResult,
  ] = await Promise.all([
    supabase.rpc('get_account_balances'),
    supabase.rpc('get_monthly_budget_summary', { p_month: selectedMonth }),
    supabase
      .from('categories')
      .select('id, name, type, color, icon')
      .order('name', { ascending: true }),
    supabase
      .from('transactions')
      .select('id, type, amount_minor, category_id, occurred_at')
      .is('transfer_group_id', null)
      .in('type', ['expense', 'income'])
      .gte('occurred_at', windowStartIso)
      .lt('occurred_at', windowEndIso),
    supabase
      .from('transactions')
      .select(
        'id, account_id, category_id, type, amount_minor, occurred_at, transfer_group_id, note'
      )
      .order('occurred_at', { ascending: false })
      .limit(5),
  ]);

  const queryErrors: string[] = [];
  if (profileError) {
    queryErrors.push(`Profile preferences: ${profileError.message}`);
  }
  if (walletsResult.error) {
    queryErrors.push(`Wallets: ${walletsResult.error.message}`);
  }
  if (budgetsResult.error) {
    queryErrors.push(`Monthly budgets: ${budgetsResult.error.message}`);
  }
  if (categoriesResult.error) {
    queryErrors.push(`Categories: ${categoriesResult.error.message}`);
  }
  if (cashflowTxResult.error) {
    queryErrors.push(`Cashflow analytics: ${cashflowTxResult.error.message}`);
  }
  if (recentTxResult.error) {
    queryErrors.push(`Recent ledger: ${recentTxResult.error.message}`);
  }

  const wallets: AccountBalanceRow[] = walletsResult.data ?? [];
  const budgets: MonthlyBudgetSummaryRow[] = budgetsResult.data ?? [];
  const categories = (categoriesResult.data ?? []) as Pick<
    CategoryRow,
    'id' | 'name' | 'type' | 'color' | 'icon'
  >[];
  const cashflowTransactions = cashflowTxResult.data ?? [];
  const recentTransactions = recentTxResult.data ?? [];

  const categoryById = new Map(categories.map((cat) => [cat.id, cat]));
  const walletById = new Map(wallets.map((w) => [w.id, w]));

  // Aggregate Net Worth across active wallets (BigInt avoids overflow)
  const netWorthMinor = wallets.reduce(
    (sum, wallet) => sum + BigInt(Math.trunc(wallet.balance_minor)),
    BigInt(0)
  );

  // Aggregate 6-month series and selected-month income/expense + category breakdown
  const monthlyMap = new Map<
    string,
    { incomeMinor: number; expenseMinor: number }
  >(sixMonthKeys.map((key) => [key, { incomeMinor: 0, expenseMinor: 0 }]));

  const categoryTotals = new Map<string, CategorySpendPoint>();

  for (const tx of cashflowTransactions) {
    const bucketKey = getMonthKeyForTimestamp(tx.occurred_at, timeZone);
    const bucket = monthlyMap.get(bucketKey);
    if (!bucket) continue;

    const amount = Math.trunc(tx.amount_minor);
    if (tx.type === 'income') {
      bucket.incomeMinor += amount;
    } else if (tx.type === 'expense') {
      bucket.expenseMinor += amount;

      if (bucketKey === selectedMonth) {
        const cat = tx.category_id ? categoryById.get(tx.category_id) : null;
        const mapKey = cat ? cat.id : '__uncategorized__';
        const existing = categoryTotals.get(mapKey);
        if (existing) {
          existing.amountMinor += amount;
        } else {
          categoryTotals.set(mapKey, {
            categoryId: cat ? cat.id : null,
            categoryName: cat ? cat.name : 'Uncategorized',
            color: cat ? cat.color : '#52525b',
            amountMinor: amount,
          });
        }
      }
    }
  }

  const monthlySeries: MonthlyCashflowPoint[] = sixMonthKeys.map((month) => {
    const totals = monthlyMap.get(month) ?? { incomeMinor: 0, expenseMinor: 0 };
    return {
      month,
      label: formatMonthShort(month),
      incomeMinor: totals.incomeMinor,
      expenseMinor: totals.expenseMinor,
    };
  });

  const selectedMonthTotals = monthlyMap.get(selectedMonth) ?? {
    incomeMinor: 0,
    expenseMinor: 0,
  };
  const monthIncomeMinor = selectedMonthTotals.incomeMinor;
  const monthExpenseMinor = selectedMonthTotals.expenseMinor;
  const monthNetMinor = monthIncomeMinor - monthExpenseMinor;
  const categoryBreakdown = Array.from(categoryTotals.values());

  const modalWallets = wallets.map((w) => ({
    id: w.id,
    name: w.name,
    type: w.type,
    balance_minor: w.balance_minor,
  }));
  const modalCategories = categories.map((c) => ({
    id: c.id,
    name: c.name,
    type: c.type,
  }));

  return (
    <div className="min-h-screen bg-white text-zinc-950">
      {/* Minimalist tinted top navigation bar */}
      <header className="border-b border-zinc-200 bg-zinc-50">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-6">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 text-base font-semibold tracking-tight text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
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
                <path d="M3 10h18M9 10v10" />
              </svg>
              <span>Kuenta</span>
            </Link>

            <nav
              aria-label="Primary"
              className="flex items-center gap-1 sm:gap-2"
            >
              <Link
                href={`/dashboard?month=${selectedMonth}`}
                aria-current="page"
                className="rounded-md bg-emerald-900/10 px-2.5 py-1.5 text-sm font-medium text-emerald-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800"
              >
                Overview
              </Link>
              <Link
                href={`/transactions?month=${selectedMonth}`}
                className="rounded-md px-2.5 py-1.5 text-sm font-medium text-zinc-600 transition-colors duration-150 hover:bg-zinc-200/60 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800"
              >
                Ledger
              </Link>
              <Link
                href={`/budgets?month=${selectedMonth}`}
                className="rounded-md px-2.5 py-1.5 text-sm font-medium text-zinc-600 transition-colors duration-150 hover:bg-zinc-200/60 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800"
              >
                Budgets
              </Link>
            </nav>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-md border border-zinc-300 bg-white">
              <Link
                href={`/dashboard?month=${prevMonth}`}
                aria-label={`Previous month (${formatMonthLong(prevMonth)})`}
                className="inline-flex h-8 w-8 items-center justify-center border-r border-zinc-200 text-zinc-600 transition-colors duration-150 hover:bg-zinc-50 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800"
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
              </Link>

              <form
                method="GET"
                action="/dashboard"
                className="flex items-center"
              >
                <label htmlFor="dashboard-month-input" className="sr-only">
                  Select month
                </label>
                <input
                  id="dashboard-month-input"
                  type="month"
                  name="month"
                  defaultValue={selectedMonth}
                  className="h-8 bg-transparent px-2 text-xs font-medium tabular-nums text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800"
                />
                <button
                  type="submit"
                  className="h-8 border-l border-zinc-200 px-2.5 text-xs font-medium text-zinc-700 transition-colors duration-150 hover:bg-zinc-50 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800"
                >
                  Go
                </button>
              </form>

              <Link
                href={`/dashboard?month=${nextMonth}`}
                aria-label={`Next month (${formatMonthLong(nextMonth)})`}
                className="inline-flex h-8 w-8 items-center justify-center border-l border-zinc-200 text-zinc-600 transition-colors duration-150 hover:bg-zinc-50 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800"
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
                  <path d="m9 18 6-6-6-6" />
                </svg>
              </Link>
            </div>

            <QuickAddModal
              wallets={modalWallets}
              categories={modalCategories}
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

      <main className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6">
        {queryErrors.length > 0 && (
          <div
            role="alert"
            className="flex flex-col justify-between gap-3 rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900 sm:flex-row sm:items-center"
          >
            <div>
              <p className="font-medium">
                Some dashboard figures could not be loaded.
              </p>
              <p className="mt-0.5 text-xs text-rose-800">
                {queryErrors.join(' · ')}
              </p>
            </div>
            <Link
              href={`/dashboard?month=${selectedMonth}`}
              className="shrink-0 rounded-md border border-rose-300 bg-white px-3 py-1.5 text-xs font-medium text-rose-900 hover:bg-rose-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700"
            >
              Retry
            </Link>
          </div>
        )}

        {/* Page title & Net Worth summary band */}
        <section aria-labelledby="overview-heading">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <h1
              id="overview-heading"
              className="text-xl font-semibold tracking-tight text-zinc-950"
            >
              Overview
            </h1>
            <p className="text-sm text-zinc-600">
              {selectedMonthLabel} · {timeZone}
            </p>
          </div>

          <dl className="grid grid-cols-1 divide-y divide-zinc-200 border-y border-zinc-200 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
            <div className="py-4 sm:pr-6 lg:py-5">
              <dt className="text-xs font-medium text-zinc-600">Net worth</dt>
              <dd
                className={`mt-1 text-2xl font-semibold tracking-tight tabular-nums ${
                  netWorthMinor < BigInt(0) ? 'text-rose-700' : 'text-zinc-950'
                }`}
              >
                {formatMoney(netWorthMinor, currencyCode)}
              </dd>
              <p className="mt-1 text-xs text-zinc-600 tabular-nums">
                Across {wallets.length}{' '}
                {wallets.length === 1 ? 'wallet' : 'wallets'}
              </p>
            </div>

            <div className="py-4 sm:border-l sm:border-zinc-200 sm:pl-6 lg:border-l-0 lg:px-6 lg:py-5">
              <dt className="text-xs font-medium text-zinc-600">
                Month income
              </dt>
              <dd className="mt-1 text-xl font-semibold tracking-tight tabular-nums text-emerald-900">
                {monthIncomeMinor > 0 ? '+' : ''}
                {formatMoney(monthIncomeMinor, currencyCode)}
              </dd>
              <p className="mt-1 text-xs text-zinc-600">
                {selectedMonthLabel} inflows
              </p>
            </div>

            <div className="py-4 sm:border-t sm:border-zinc-200 sm:pr-6 lg:border-t-0 lg:px-6 lg:py-5">
              <dt className="text-xs font-medium text-zinc-600">
                Month expenses
              </dt>
              <dd className="mt-1 text-xl font-semibold tracking-tight tabular-nums text-zinc-950">
                {formatMoney(monthExpenseMinor, currencyCode)}
              </dd>
              <p className="mt-1 text-xs text-zinc-600">
                Transfers excluded
              </p>
            </div>

            <div className="py-4 sm:border-t sm:border-l sm:border-zinc-200 sm:pl-6 lg:border-t-0 lg:border-l-0 lg:pl-6 lg:py-5">
              <dt className="text-xs font-medium text-zinc-600">
                Net cashflow
              </dt>
              <dd
                className={`mt-1 text-xl font-semibold tracking-tight tabular-nums ${
                  monthNetMinor < 0 ? 'text-rose-700' : 'text-emerald-900'
                }`}
              >
                {monthNetMinor > 0 ? '+' : ''}
                {formatMoney(monthNetMinor, currencyCode)}
              </dd>
              <p className="mt-1 text-xs text-zinc-600">
                Income minus expenses
              </p>
            </div>
          </dl>
        </section>

        {/* Primary workspace band: Wallets + Compact Monthly Budgets */}
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <WalletGrid wallets={wallets} currencyCode={currencyCode} />
          </div>

          <section
            aria-labelledby="budgets-preview-heading"
            className="lg:col-span-5"
          >
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h2
                id="budgets-preview-heading"
                className="text-base font-semibold tracking-tight text-zinc-950"
              >
                Monthly budgets
              </h2>
              <Link
                href={`/budgets?month=${selectedMonth}`}
                className="text-xs font-medium text-emerald-900 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800"
              >
                Manage budgets
              </Link>
            </div>

            <BudgetList
              budgets={budgets}
              categories={modalCategories}
              month={selectedMonth}
              currencyCode={currencyCode}
              compact
            />
          </section>
        </div>

        {/* Cashflow Analytics band */}
        <CashflowCharts
          key={selectedMonth}
          selectedMonth={selectedMonth}
          selectedMonthLabel={selectedMonthLabel}
          categoryBreakdown={categoryBreakdown}
          monthlySeries={monthlySeries}
          currencyCode={currencyCode}
        />

        {/* Recent Ledger Preview */}
        <section aria-labelledby="recent-ledger-heading">
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2
              id="recent-ledger-heading"
              className="text-base font-semibold tracking-tight text-zinc-950"
            >
              Recent ledger
            </h2>
            <Link
              href={`/transactions?month=${selectedMonth}`}
              className="text-xs font-medium text-emerald-900 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800"
            >
              View all transactions
            </Link>
          </div>

          {recentTransactions.length === 0 ? (
            <div className="border-y border-zinc-200 px-4 py-8 text-center">
              <p className="text-sm font-medium text-zinc-900">
                No transactions logged yet
              </p>
              <p className="mx-auto mt-1 max-w-md text-xs text-zinc-600">
                Use Quick Add in the top bar to record an expense, income, or
                wallet-to-wallet transfer.
              </p>
            </div>
          ) : (
            <div className="border-y border-zinc-200">
              <ul className="divide-y divide-zinc-200">
                {recentTransactions.map((tx) => {
                  const isTransfer = tx.transfer_group_id !== null;
                  const walletName =
                    walletById.get(tx.account_id)?.name ?? 'Archived wallet';
                  const categoryName = tx.category_id
                    ? (categoryById.get(tx.category_id)?.name ?? 'Uncategorized')
                    : isTransfer
                      ? 'Wallet transfer'
                      : 'Uncategorized';
                  const isIncome = tx.type === 'income';
                  const signedDisplay = `${isIncome ? '+' : '-'}${formatMoney(tx.amount_minor, currencyCode)}`;

                  return (
                    <li
                      key={tx.id}
                      className="flex items-center justify-between gap-4 py-3 text-sm transition-colors duration-150 hover:bg-zinc-50/70"
                    >
                      <div className="flex min-w-0 flex-1 items-baseline gap-3 sm:gap-4">
                        <span className="w-14 shrink-0 text-xs tabular-nums text-zinc-600">
                          {formatLedgerDate(tx.occurred_at, timeZone)}
                        </span>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate font-medium text-zinc-950">
                              {categoryName}
                            </span>
                            {isTransfer && (
                              <span className="shrink-0 rounded-sm border border-zinc-200 bg-zinc-100 px-1.5 py-0.5 text-[11px] font-medium text-zinc-700">
                                Transfer
                              </span>
                            )}
                            <span className="truncate text-xs text-zinc-600">
                              {walletName}
                            </span>
                          </div>
                          {tx.note && (
                            <p className="mt-0.5 truncate text-xs text-zinc-600">
                              {tx.note}
                            </p>
                          )}
                        </div>
                      </div>

                      <span
                        className={`shrink-0 text-right font-semibold tabular-nums ${
                          isTransfer
                            ? 'text-zinc-600'
                            : isIncome
                              ? 'text-emerald-900'
                              : 'text-zinc-950'
                        }`}
                      >
                        {signedDisplay}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

export default function DashboardPage({
  searchParams,
}: {
  searchParams: DashboardSearchParams;
}) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardContent searchParams={searchParams} />
    </Suspense>
  );
}
