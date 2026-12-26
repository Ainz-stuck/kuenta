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
import {
  AppHeader,
  EmptyState,
  MoneyDisplay,
  StatCard,
} from '@/src/components/ui/FinanceChrome';
import {
  DEFAULT_CURRENCY,
  formatLedgerShortDate,
  formatMonthDisplay,
  getCurrentMonthInTimeZone,
  resolveSafeTimeZone,
  shiftMonth,
} from '@/src/lib/dates';
import { createClient } from '@/src/lib/supabase/server';
import { monthSchema } from '@/src/lib/validators/finance';
import type {
  AccountBalanceRow,
  CategoryRow,
  MonthlyBudgetSummaryRow,
  TransactionType,
} from '@/src/types/database.types';

function RecentLedgerTypeBadge({
  isTransfer,
  type,
}: {
  isTransfer: boolean;
  type: TransactionType;
}) {
  if (isTransfer) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-xs border border-zinc-300 bg-zinc-100 px-1.5 py-0.5 text-[11px] font-medium leading-none text-zinc-800">
        <svg
          className="h-3 w-3 shrink-0 text-zinc-700"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M8 7h12m0 0-3.5-3.5M20 7l-3.5 3.5" />
          <path d="M16 17H4m0 0 3.5 3.5M4 17l3.5-3.5" />
        </svg>
        <span>Transfer</span>
      </span>
    );
  }

  if (type === 'income') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-xs border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium leading-none text-emerald-900">
        <svg
          className="h-3 w-3 shrink-0 text-emerald-800"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M7 17 17 7" />
          <path d="M8 7h9v9" />
        </svg>
        <span>Income</span>
      </span>
    );
  }

  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-xs border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-[11px] font-medium leading-none text-zinc-800">
      <svg
        className="h-3 w-3 shrink-0 text-zinc-600"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M17 7 7 17" />
        <path d="M16 17H7V8" />
      </svg>
      <span>Expense</span>
    </span>
  );
}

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
          <div className="h-9 w-28 animate-pulse rounded-sm bg-zinc-200" />
        }
      />

      <main className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6">
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-2">
              <div className="h-7 w-28 animate-pulse rounded-sm bg-zinc-200" />
              <div className="h-4 w-48 animate-pulse rounded-sm bg-zinc-100" />
            </div>
            <div className="h-9 w-56 animate-pulse rounded-sm bg-zinc-200" />
          </div>
          <div className="grid grid-cols-1 border-y border-zinc-200 sm:grid-cols-3 lg:grid-cols-[minmax(0,1.45fr)_repeat(3,minmax(0,1fr))]">
            <div className="space-y-2 border-b border-zinc-200 py-5 sm:col-span-3 lg:col-span-1 lg:border-b-0 lg:border-r lg:py-6 lg:pr-6">
              <div className="h-3.5 w-20 animate-pulse rounded-sm bg-zinc-200" />
              <div className="h-9 w-44 animate-pulse rounded-sm bg-zinc-200" />
            </div>
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="space-y-2 border-b border-zinc-200 py-4 last:border-b-0 sm:border-b-0 sm:border-l sm:border-zinc-200 sm:px-5 sm:first-of-type:border-l-0 lg:px-6 lg:py-6"
              >
                <div className="h-3.5 w-20 animate-pulse rounded-sm bg-zinc-200" />
                <div className="h-6 w-28 animate-pulse rounded-sm bg-zinc-200" />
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
                  <div className="h-2 w-full animate-pulse rounded-xs bg-zinc-200" />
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
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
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
  const walletNameById = new Map(wallets.map((w) => [w.id, w.name]));

  const transferGroupIds = Array.from(
    new Set(
      recentTransactions
        .map((tx) => tx.transfer_group_id)
        .filter((id): id is string => typeof id === 'string')
    )
  );

  const transferLegsByGroup = new Map<
    string,
    Array<{ id: string; account_id: string }>
  >();

  if (transferGroupIds.length > 0 && !recentTxResult.error) {
    const { data: transferLegs } = await supabase
      .from('transactions')
      .select('id, account_id, transfer_group_id')
      .eq('user_id', userId)
      .in('transfer_group_id', transferGroupIds);

    for (const leg of transferLegs ?? []) {
      if (!leg.transfer_group_id) continue;
      const existing = transferLegsByGroup.get(leg.transfer_group_id) ?? [];
      existing.push({ id: leg.id, account_id: leg.account_id });
      transferLegsByGroup.set(leg.transfer_group_id, existing);
    }
  }

  const referencedWalletIds = new Set<string>(
    recentTransactions.map((tx) => tx.account_id)
  );
  for (const legs of transferLegsByGroup.values()) {
    for (const leg of legs) {
      referencedWalletIds.add(leg.account_id);
    }
  }

  const missingWalletIds = Array.from(referencedWalletIds).filter(
    (accountId) => !walletNameById.has(accountId)
  );

  if (!walletsResult.error && missingWalletIds.length > 0) {
    const { data: extraWallets } = await supabase
      .from('accounts')
      .select('id, name')
      .in('id', missingWalletIds);

    for (const extra of extraWallets ?? []) {
      walletNameById.set(extra.id, extra.name);
    }
  }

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
          <QuickAddModal
            wallets={modalWallets}
            categories={modalCategories}
            currencyCode={currencyCode}
          />
        }
      />

      <main className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6">
        {queryErrors.length > 0 && (
          <div
            role="alert"
            className="flex flex-col justify-between gap-3 rounded-sm border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900 sm:flex-row sm:items-center"
          >
            <div>
              <p className="font-medium">
                Some dashboard figures could not be loaded.
              </p>
              <p className="mt-0.5 text-xs text-red-800">
                {queryErrors.join(' · ')}
              </p>
            </div>
            <Link
              href={`/dashboard?month=${selectedMonth}`}
              className="shrink-0 rounded-sm border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-900 transition-colors duration-150 hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
            >
              Retry
            </Link>
          </div>
        )}

        {/* Page title & Net Worth summary band */}
        <section aria-labelledby="overview-heading">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <h1
                id="overview-heading"
                className="text-2xl font-semibold tracking-tight text-zinc-950"
              >
                Overview
              </h1>
              <p className="mt-1 text-sm text-zinc-600">
                {selectedMonthLabel} · {timeZone}
              </p>
            </div>

            <div className="flex max-w-full min-w-0 items-center rounded-sm border border-zinc-300 bg-white">
              <Link
                href={`/dashboard?month=${prevMonth}`}
                aria-label={`Previous month (${formatMonthDisplay(prevMonth, 'long')})`}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-l-sm border-r border-zinc-200 text-zinc-600 transition-colors duration-150 hover:bg-zinc-50 hover:text-zinc-950 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
              >
                <svg
                  className="h-4 w-4"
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
                className="flex min-w-0 items-center"
              >
                <label htmlFor="dashboard-month-input" className="sr-only">
                  Select month
                </label>
                <input
                  id="dashboard-month-input"
                  type="month"
                  name="month"
                  defaultValue={selectedMonth}
                  className="h-9 w-[9.5rem] min-w-0 bg-transparent px-2.5 text-base font-medium tabular-nums text-zinc-900 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 sm:w-auto sm:text-sm"
                />
                <button
                  type="submit"
                  className="h-9 shrink-0 border-l border-zinc-200 px-3 text-sm font-medium text-zinc-700 transition-colors duration-150 hover:bg-zinc-50 hover:text-zinc-950 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
                >
                  Go
                </button>
              </form>

              <Link
                href={`/dashboard?month=${nextMonth}`}
                aria-label={`Next month (${formatMonthDisplay(nextMonth, 'long')})`}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-r-sm border-l border-zinc-200 text-zinc-600 transition-colors duration-150 hover:bg-zinc-50 hover:text-zinc-950 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
              >
                <svg
                  className="h-4 w-4"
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

          <dl className="grid grid-cols-1 border-y border-zinc-200 sm:grid-cols-3 lg:grid-cols-[minmax(0,1.45fr)_repeat(3,minmax(0,1fr))]">
            <StatCard
              label="Net worth"
              value={
                <MoneyDisplay
                  amountMinor={netWorthMinor}
                  currencyCode={currencyCode}
                  tone={netWorthMinor < BigInt(0) ? 'negative' : 'default'}
                  className="block text-3xl font-semibold leading-[1.15] tracking-tight"
                />
              }
              caption={`Across ${wallets.length} ${
                wallets.length === 1 ? 'wallet' : 'wallets'
              }`}
              className="border-b border-zinc-200 py-5 sm:col-span-3 lg:col-span-1 lg:border-b-0 lg:border-r lg:py-6 lg:pr-6"
            />

            <StatCard
              label="Month income"
              value={
                <MoneyDisplay
                  amountMinor={monthIncomeMinor}
                  currencyCode={currencyCode}
                  signMode="signed"
                  tone={monthIncomeMinor > 0 ? 'positive' : 'default'}
                  className="block text-lg font-semibold tracking-tight"
                />
              }
              caption={`${selectedMonthLabel} inflows`}
              className="border-b border-zinc-200 py-4 sm:border-b-0 sm:pr-5 lg:px-6 lg:py-6"
            />

            <StatCard
              label="Month expenses"
              value={
                <MoneyDisplay
                  amountMinor={monthExpenseMinor}
                  currencyCode={currencyCode}
                  tone="default"
                  className="block text-lg font-semibold tracking-tight"
                />
              }
              caption="Transfers excluded"
              className="border-b border-zinc-200 py-4 sm:border-b-0 sm:border-l sm:border-zinc-200 sm:px-5 lg:px-6 lg:py-6"
            />

            <StatCard
              label="Net cashflow"
              value={
                <MoneyDisplay
                  amountMinor={monthNetMinor}
                  currencyCode={currencyCode}
                  signMode="signed"
                  tone={
                    monthNetMinor < 0
                      ? 'negative'
                      : monthNetMinor > 0
                        ? 'positive'
                        : 'default'
                  }
                  className="block text-lg font-semibold tracking-tight"
                />
              }
              caption="Income minus expenses"
              className="py-4 sm:border-l sm:border-zinc-200 sm:pl-5 lg:py-6 lg:pl-6"
            />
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
                className="rounded-xs text-xs font-medium text-emerald-900 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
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
              className="rounded-xs text-xs font-medium text-emerald-900 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
            >
              View all transactions
            </Link>
          </div>

          {recentTransactions.length === 0 ? (
            <EmptyState
              compact
              title="No transactions logged yet"
              description="Use Quick add in the top bar to record an expense, income, or wallet-to-wallet transfer."
            />
          ) : (
            <div className="border-y border-zinc-200">
              <ul className="divide-y divide-zinc-200">
                {recentTransactions.map((tx) => {
                  const isTransfer =
                    tx.transfer_group_id !== null || tx.type === 'transfer';
                  const isInflow = tx.type === 'income';
                  const isIncome = !isTransfer && tx.type === 'income';
                  const walletName =
                    walletNameById.get(tx.account_id) ?? 'Unknown wallet';

                  let counterpartWalletName: string | null = null;
                  if (tx.transfer_group_id) {
                    const legs =
                      transferLegsByGroup.get(tx.transfer_group_id) ?? [];
                    const peer = legs.find((leg) => leg.id !== tx.id);
                    if (peer) {
                      counterpartWalletName =
                        walletNameById.get(peer.account_id) ?? null;
                    }
                  }

                  const primaryTitle = isTransfer
                    ? counterpartWalletName
                      ? isInflow
                        ? `Transfer from ${counterpartWalletName}`
                        : `Transfer to ${counterpartWalletName}`
                      : isInflow
                        ? 'Transfer in'
                        : 'Transfer out'
                    : tx.category_id
                      ? (categoryById.get(tx.category_id)?.name ??
                        'Uncategorized')
                      : 'Uncategorized';

                  return (
                    <li
                      key={tx.id}
                      className="flex items-center justify-between gap-4 px-2 py-3 text-sm transition-colors duration-150 hover:bg-zinc-50/70"
                    >
                      <div className="flex min-w-0 flex-1 items-baseline gap-3 sm:gap-4">
                        <span className="w-14 shrink-0 text-xs tabular-nums text-zinc-600">
                          {formatLedgerShortDate(tx.occurred_at, timeZone)}
                        </span>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="truncate font-medium text-zinc-950">
                              {primaryTitle}
                            </span>
                            <RecentLedgerTypeBadge
                              isTransfer={isTransfer}
                              type={tx.type}
                            />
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

                      <div className="shrink-0 text-right">
                        <MoneyDisplay
                          amountMinor={tx.amount_minor}
                          currencyCode={currencyCode}
                          signMode={isInflow ? 'inflow' : 'outflow'}
                          tone={
                            isTransfer
                              ? 'muted'
                              : isIncome
                                ? 'positive'
                                : 'default'
                          }
                          className="block font-semibold"
                        />
                        {isTransfer && (
                          <span className="block text-[11px] leading-tight text-zinc-600">
                            Excluded
                          </span>
                        )}
                      </div>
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
