import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { BudgetList } from '@/src/components/budgets/BudgetList';
import {
  CashflowCharts,
  type CategorySpendPoint,
  type MonthlyCashflowPoint,
} from '@/src/components/dashboard/CashflowCharts';
import { WalletGrid } from '@/src/components/dashboard/WalletGrid';
import { QuickAddModal } from '@/src/components/transactions/QuickAddModal';
import { AppHeader } from '@/src/components/ui/FinanceChrome';
import {
  DEFAULT_CURRENCY,
  formatLedgerShortDate,
  formatMonthDisplay,
  getCurrentMonthInTimeZone,
  resolveSafeTimeZone,
  shiftMonth,
} from '@/src/lib/dates';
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

function DashboardSkeleton() {
  return (
    <div className="min-h-screen bg-white text-zinc-950">
      <AppHeader
        activePage="dashboard"
        showSignOut={false}
        rightSlot={
          <div className="flex items-center gap-2">
            <div className="h-8 w-36 animate-pulse rounded-md bg-zinc-200" />
            <div className="h-8 w-24 animate-pulse rounded-md bg-zinc-200" />
          </div>
        }
      />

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

  const selectedMonthLabel = formatMonthDisplay(selectedMonth, 'long');
  const prevMonth = shiftMonth(selectedMonth, -1);
  const nextMonth = shiftMonth(selectedMonth, 1);

  const sixMonthKeys = Array.from({ length: 6 }, (_, i) =>
    shiftMonth(selectedMonth, i - 5)
  );

  const [
    walletsResult,
    budgetsResult,
    categoriesResult,
    cashflowSeriesResult,
    categorySpendResult,
    recentTxResult,
  ] = await Promise.all([
    supabase.rpc('get_account_balances'),
    supabase.rpc('get_monthly_budget_summary', { p_month: selectedMonth }),
    supabase
      .from('categories')
      .select('id, name, type, color, icon')
      .order('name', { ascending: true }),
    supabase.rpc('get_monthly_cashflow', {
      p_month: selectedMonth,
      p_months: 6,
    }),
    supabase.rpc('get_monthly_category_spend', { p_month: selectedMonth }),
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
  if (cashflowSeriesResult.error) {
    queryErrors.push(`Cashflow analytics: ${cashflowSeriesResult.error.message}`);
  }
  if (categorySpendResult.error) {
    queryErrors.push(`Category spend: ${categorySpendResult.error.message}`);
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
  const recentTransactions = recentTxResult.data ?? [];

  const categoryById = new Map(categories.map((cat) => [cat.id, cat]));
  const walletById = new Map(wallets.map((w) => [w.id, w]));

  // Aggregate Net Worth across active wallets (BigInt avoids overflow)
  const netWorthMinor = wallets.reduce(
    (sum, wallet) => sum + BigInt(Math.trunc(wallet.balance_minor)),
    BigInt(0)
  );

  // Build 6-month series and selected-month cashflow totals from SQL RPC output
  const cashflowByMonth = new Map(
    (cashflowSeriesResult.data ?? []).map((row) => [
      row.month,
      {
        incomeMinor: Math.trunc(row.income_minor),
        expenseMinor: Math.trunc(row.expense_minor),
      },
    ])
  );

  const monthlySeries: MonthlyCashflowPoint[] = sixMonthKeys.map((month) => {
    const totals = cashflowByMonth.get(month) ?? {
      incomeMinor: 0,
      expenseMinor: 0,
    };
    return {
      month,
      label: formatMonthDisplay(month, 'short', false),
      incomeMinor: totals.incomeMinor,
      expenseMinor: totals.expenseMinor,
    };
  });

  const selectedMonthTotals = cashflowByMonth.get(selectedMonth) ?? {
    incomeMinor: 0,
    expenseMinor: 0,
  };
  const monthIncomeMinor = selectedMonthTotals.incomeMinor;
  const monthExpenseMinor = selectedMonthTotals.expenseMinor;
  const monthNetMinor = monthIncomeMinor - monthExpenseMinor;

  const categoryBreakdown: CategorySpendPoint[] = (
    categorySpendResult.data ?? []
  ).map((row) => ({
    categoryId: row.category_id,
    categoryName: row.category_name,
    color: row.category_color,
    amountMinor: Math.trunc(row.amount_minor),
  }));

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
      <AppHeader
        activePage="dashboard"
        month={selectedMonth}
        rightSlot={
          <>
            <div className="flex items-center rounded-md border border-zinc-300 bg-white">
              <Link
                href={`/dashboard?month=${prevMonth}`}
                aria-label={`Previous month (${formatMonthDisplay(prevMonth, 'long')})`}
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
                key={selectedMonth}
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
                aria-label={`Next month (${formatMonthDisplay(nextMonth, 'long')})`}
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
          </>
        }
      />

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
                          {formatLedgerShortDate(tx.occurred_at, timeZone)}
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
