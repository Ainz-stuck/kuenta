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
  MonthStepper,
  StatCard,
  TransactionTypeBadge,
  WALLET_TYPE_LABELS,
} from '@/src/components/ui/FinanceChrome';
import {
  formatLedgerShortDate,
  formatMonthDisplay,
  getCurrentMonthInTimeZone,
  getMonthBoundsUtcIso,
  resolveSafeTimeZone,
  shiftMonth,
} from '@/src/lib/dates';
import { resolveSafeCurrencyCode } from '@/src/lib/money';
import { createClient } from '@/src/lib/supabase/server';
import {
  buildTransferLegsByGroup,
  findTransferCounterpart,
  resolveTransferTitle,
} from '@/src/lib/transfer-helpers';
import { monthSchema } from '@/src/lib/validators/finance';
import type {
  AccountBalanceRow,
  AccountType,
  CategoryRow,
  MonthlyBudgetSummaryRow,
} from '@/src/types/database.types';

const COMPOSITION_TYPE_ORDER: ReadonlyArray<{
  type: AccountType;
  barClass: string;
  dotClass: string;
}> = [
  { type: 'bank', barClass: 'bg-emerald-900', dotClass: 'bg-emerald-900' },
  { type: 'e_wallet', barClass: 'bg-emerald-600', dotClass: 'bg-emerald-600' },
  { type: 'cash', barClass: 'bg-zinc-700', dotClass: 'bg-zinc-700' },
  { type: 'credit_card', barClass: 'bg-zinc-400', dotClass: 'bg-zinc-400' },
];

type DashboardSearchParams = Promise<{
  month?: string | string[];
}>;

function SectionUnavailable({
  message,
  retryHref,
}: {
  message: string;
  retryHref: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-zinc-200/90 bg-white px-4 py-6 text-sm text-zinc-600 shadow-[0_1px_2px_rgba(9,9,11,0.03)]">
      <span>{message}</span>
      <Link
        href={retryHref}
        className="rounded-sm border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-900 transition-all duration-150 hover:bg-zinc-50 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
      >
        Retry
      </Link>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="min-h-screen bg-[#fafaf9] text-zinc-950">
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
              <div className="h-4 w-48 animate-pulse rounded-sm bg-zinc-200/60" />
            </div>
            <div className="h-9 w-56 animate-pulse rounded-sm bg-zinc-200" />
          </div>
          <div className="grid grid-cols-1 overflow-hidden rounded-md border border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)] sm:grid-cols-3 lg:grid-cols-[minmax(0,1.45fr)_repeat(3,minmax(0,1fr))]">
            <div className="space-y-2 border-b border-zinc-200/80 px-5 py-5 sm:col-span-3 lg:col-span-1 lg:border-b-0 lg:border-r lg:py-6">
              <div className="h-3.5 w-20 animate-pulse rounded-sm bg-zinc-200" />
              <div className="h-9 w-44 animate-pulse rounded-sm bg-zinc-200" />
            </div>
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="space-y-2 border-b border-zinc-200/80 px-5 py-4 last:border-b-0 sm:border-b-0 sm:border-l sm:border-zinc-200/80 sm:first-of-type:border-l-0 lg:px-6 lg:py-6"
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
            <div className="divide-y divide-zinc-200/80 overflow-hidden rounded-md border border-zinc-200/90 bg-white px-4">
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
            <div className="divide-y divide-zinc-200/80 overflow-hidden rounded-md border border-zinc-200/90 bg-white px-4">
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
          <div className="h-56 animate-pulse rounded-md border border-zinc-200/90 bg-white lg:col-span-5" />
          <div className="h-56 animate-pulse rounded-md border border-zinc-200/90 bg-white lg:col-span-7" />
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

  const rawMonthParam = Array.isArray(resolvedParams.month)
    ? resolvedParams.month[0]
    : resolvedParams.month;
  const parsedMonth = rawMonthParam
    ? monthSchema.safeParse(rawMonthParam)
    : null;
  const validMonthParam = parsedMonth?.success ? parsedMonth.data : null;

  // Parallelize profile and all non-month-dependent queries (plus month-dependent RPCs when ?month= is provided)
  const [
    profileResult,
    walletsResult,
    archivedWalletsResult,
    categoriesResult,
    prefetchedBudgetsResult,
    prefetchedCashflowResult,
    prefetchedCategorySpendResult,
  ] = await Promise.all([
    supabase
      .from('profiles')
      .select('currency_code, timezone')
      .eq('id', userId)
      .maybeSingle(),
    supabase.rpc('get_account_balances'),
    supabase.rpc('get_archived_account_balances'),
    supabase
      .from('categories')
      .select('id, name, type, color')
      .order('name', { ascending: true }),
    validMonthParam
      ? supabase.rpc('get_monthly_budget_summary', { p_month: validMonthParam })
      : Promise.resolve(null),
    validMonthParam
      ? supabase.rpc('get_monthly_cashflow', {
          p_month: validMonthParam,
          p_months: 6,
        })
      : Promise.resolve(null),
    validMonthParam
      ? supabase.rpc('get_monthly_category_spend', { p_month: validMonthParam })
      : Promise.resolve(null),
  ]);

  const currencyCode = resolveSafeCurrencyCode(
    profileResult.data?.currency_code
  );
  const timeZone = resolveSafeTimeZone(profileResult.data?.timezone);
  const selectedMonth = validMonthParam ?? getCurrentMonthInTimeZone(timeZone);
  const { startIso: monthStartIso, endIso: monthEndIso } =
    getMonthBoundsUtcIso(selectedMonth, timeZone);

  const recentTxQuery = supabase
    .from('transactions')
    .select(
      'id, account_id, category_id, type, amount_minor, occurred_at, transfer_group_id, note'
    )
    .gte('occurred_at', monthStartIso)
    .lt('occurred_at', monthEndIso)
    .order('occurred_at', { ascending: false })
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(5);

  const [
    budgetsResult,
    cashflowSeriesResult,
    categorySpendResult,
    recentTxResult,
  ] =
    prefetchedBudgetsResult &&
    prefetchedCashflowResult &&
    prefetchedCategorySpendResult
      ? [
          prefetchedBudgetsResult,
          prefetchedCashflowResult,
          prefetchedCategorySpendResult,
          await recentTxQuery,
        ]
      : await Promise.all([
          supabase.rpc('get_monthly_budget_summary', {
            p_month: selectedMonth,
          }),
          supabase.rpc('get_monthly_cashflow', {
            p_month: selectedMonth,
            p_months: 6,
          }),
          supabase.rpc('get_monthly_category_spend', {
            p_month: selectedMonth,
          }),
          recentTxQuery,
        ]);

  const selectedMonthLabel = formatMonthDisplay(selectedMonth, 'long');
  const prevMonth = shiftMonth(selectedMonth, -1);
  const nextMonth = shiftMonth(selectedMonth, 1);
  const retryHref = `/dashboard?month=${encodeURIComponent(selectedMonth)}`;

  const sixMonthKeys = Array.from({ length: 6 }, (_, i) =>
    shiftMonth(selectedMonth, i - 5)
  );

  const queryErrors: string[] = [];
  if (profileResult.error) {
    console.error('[dashboard] Profile preferences:', profileResult.error);
    queryErrors.push('Profile preferences');
  }
  if (walletsResult.error) {
    console.error('[dashboard] Wallets:', walletsResult.error);
    queryErrors.push('Wallets');
  }
  if (archivedWalletsResult.error) {
    console.error('[dashboard] Archived wallets:', archivedWalletsResult.error);
    queryErrors.push('Archived wallets');
  }
  if (budgetsResult.error) {
    console.error('[dashboard] Monthly budgets:', budgetsResult.error);
    queryErrors.push('Monthly budgets');
  }
  if (categoriesResult.error) {
    console.error('[dashboard] Categories:', categoriesResult.error);
    queryErrors.push('Categories');
  }
  if (cashflowSeriesResult.error) {
    console.error('[dashboard] Cashflow analytics:', cashflowSeriesResult.error);
    queryErrors.push('Cashflow analytics');
  }
  if (categorySpendResult.error) {
    console.error('[dashboard] Category spend:', categorySpendResult.error);
    queryErrors.push('Category spend');
  }
  if (recentTxResult.error) {
    console.error('[dashboard] Recent ledger:', recentTxResult.error);
    queryErrors.push('Recent ledger');
  }

  const wallets: AccountBalanceRow[] = walletsResult.data ?? [];
  const archivedWallets: AccountBalanceRow[] = archivedWalletsResult.data ?? [];
  const budgets: MonthlyBudgetSummaryRow[] = budgetsResult.data ?? [];
  const categories = (categoriesResult.data ?? []) as Pick<
    CategoryRow,
    'id' | 'name' | 'type' | 'color'
  >[];
  const recentTransactions = recentTxResult.data ?? [];

  const categoryById = new Map(categories.map((cat) => [cat.id, cat]));
  const walletNameById = new Map<string, string>([
    ...wallets.map((w): [string, string] => [w.id, w.name]),
    ...archivedWallets.map((w): [string, string] => [w.id, w.name]),
  ]);

  const transferLegsByGroup = buildTransferLegsByGroup(recentTransactions);
  const missingTransferGroupIds = Array.from(transferLegsByGroup.entries())
    .filter(([, legs]) => legs.length < 2)
    .map(([groupId]) => groupId);

  if (missingTransferGroupIds.length > 0 && !recentTxResult.error) {
    const { data: extraTransferLegs, error: transferLegsError } = await supabase
      .from('transactions')
      .select('id, account_id, transfer_group_id')
      .eq('user_id', userId)
      .in('transfer_group_id', missingTransferGroupIds);

    if (transferLegsError) {
      console.error('[dashboard] Transfer details:', transferLegsError);
      queryErrors.push('Transfer details');
    } else {
      for (const leg of extraTransferLegs ?? []) {
        if (!leg.transfer_group_id) continue;
        const existing = transferLegsByGroup.get(leg.transfer_group_id) ?? [];
        if (!existing.some((item) => item.id === leg.id)) {
          existing.push({ id: leg.id, account_id: leg.account_id });
          transferLegsByGroup.set(leg.transfer_group_id, existing);
        }
      }
    }
  }

  // Aggregate Net Worth across active wallets (BigInt avoids overflow)
  const netWorthMinor = wallets.reduce(
    (sum, wallet) => sum + BigInt(Math.trunc(wallet.balance_minor)),
    BigInt(0)
  );

  // Positive-balance wallet composition by wallet type for Net Worth strip
  const positiveByType = new Map<AccountType, bigint>();
  let totalPositiveMinor = BigInt(0);
  for (const wallet of wallets) {
    const minor = BigInt(Math.trunc(wallet.balance_minor));
    if (minor > BigInt(0)) {
      totalPositiveMinor += minor;
      positiveByType.set(
        wallet.type,
        (positiveByType.get(wallet.type) ?? BigInt(0)) + minor
      );
    }
  }
  const compositionSegments =
    totalPositiveMinor > BigInt(0)
      ? COMPOSITION_TYPE_ORDER.flatMap((entry) => {
          const amount = positiveByType.get(entry.type) ?? BigInt(0);
          if (amount <= BigInt(0)) {
            return [];
          }
          const sharePct = Number(
            (amount * BigInt(1000)) / totalPositiveMinor
          ) / 10;
          return [
            {
              ...entry,
              label: WALLET_TYPE_LABELS[entry.type],
              sharePct,
            },
          ];
        })
      : [];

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

  const hasWalletsError = Boolean(walletsResult.error);
  const hasCashflowError = Boolean(cashflowSeriesResult.error);
  const hasBudgetsError = Boolean(budgetsResult.error);
  const hasAnalyticsError = Boolean(
    categorySpendResult.error || cashflowSeriesResult.error
  );
  const hasRecentTxError = Boolean(recentTxResult.error);

  return (
    <div className="min-h-screen bg-[#fafaf9] text-zinc-950">
      <AppHeader
        activePage="dashboard"
        month={selectedMonth}
        rightSlot={
          <QuickAddModal
            wallets={modalWallets}
            categories={modalCategories}
            currencyCode={currencyCode}
            timeZone={timeZone}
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
                Affected sections: {queryErrors.join(' · ')}
              </p>
            </div>
            <Link
              href={retryHref}
              className="shrink-0 rounded-sm border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-900 transition-all duration-150 hover:bg-red-100 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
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
              <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-zinc-600">
                <span>{selectedMonthLabel}</span>
                <span className="inline-flex items-center rounded-xs border border-zinc-200/90 bg-white px-1.5 py-0.5 font-mono text-[11px] leading-none text-zinc-600">
                  {timeZone}
                </span>
                <span className="inline-flex items-center rounded-xs border border-zinc-200/90 bg-white px-1.5 py-0.5 font-mono text-[11px] leading-none text-zinc-600">
                  {currencyCode}
                </span>
              </div>
            </div>

            <MonthStepper
              basePath="/dashboard"
              selectedMonth={selectedMonth}
              prevMonth={prevMonth}
              nextMonth={nextMonth}
            />
          </div>

          <dl className="grid grid-cols-1 overflow-hidden rounded-md border border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)] sm:grid-cols-3 lg:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))]">
            <StatCard
              label="Net worth"
              value={
                hasWalletsError ? (
                  <span className="block text-xl font-medium text-zinc-500">
                    Unavailable
                  </span>
                ) : (
                  <MoneyDisplay
                    amountMinor={netWorthMinor}
                    currencyCode={currencyCode}
                    tone={netWorthMinor < BigInt(0) ? 'negative' : 'default'}
                    className="block text-3xl font-semibold leading-[1.1] tracking-[-0.03em] sm:text-4xl"
                  />
                )
              }
              caption={
                hasWalletsError ? (
                  'Could not load wallets'
                ) : (
                  <div className="space-y-2">
                    <span>
                      Across {wallets.length}{' '}
                      {wallets.length === 1 ? 'wallet' : 'wallets'}
                    </span>
                    {compositionSegments.length > 0 && (
                      <div className="space-y-1.5 pt-0.5">
                        <div
                          role="img"
                          aria-label={`Positive wallet balance share: ${compositionSegments
                            .map((seg) => `${seg.label} ${Math.round(seg.sharePct)}%`)
                            .join(', ')}`}
                          className="flex h-1.5 w-full overflow-hidden rounded-xs bg-zinc-100"
                        >
                          {compositionSegments.map((seg, idx) => (
                            <div
                              key={seg.type}
                              title={`${seg.label}: ${Math.round(seg.sharePct)}%`}
                              className={`h-full ${seg.barClass} ${
                                idx > 0 ? 'border-l border-white' : ''
                              }`}
                              style={{ width: `${seg.sharePct}%` }}
                            />
                          ))}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-zinc-600">
                          {compositionSegments.map((seg) => (
                            <span
                              key={seg.type}
                              className="inline-flex items-center gap-1"
                            >
                              <span
                                aria-hidden="true"
                                className={`h-1.5 w-1.5 rounded-xs ${seg.dotClass}`}
                              />
                              <span>{seg.label}</span>
                              <span className="font-mono text-[10px] text-zinc-500">
                                {Math.round(seg.sharePct)}%
                              </span>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )
              }
              className="border-t-2 border-t-emerald-900 border-b border-zinc-200/80 px-5 py-5 sm:col-span-3 lg:col-span-1 lg:border-b-0 lg:border-r lg:px-6 lg:py-6"
            />

            <StatCard
              label="Month income"
              value={
                hasCashflowError ? (
                  <span className="block text-base font-medium text-zinc-500">
                    Unavailable
                  </span>
                ) : (
                  <MoneyDisplay
                    amountMinor={monthIncomeMinor}
                    currencyCode={currencyCode}
                    signMode="signed"
                    tone={monthIncomeMinor > 0 ? 'positive' : 'default'}
                    className="block text-lg font-semibold tracking-tight"
                  />
                )
              }
              caption={
                hasCashflowError
                  ? 'Could not load cashflow'
                  : `${selectedMonthLabel} inflows`
              }
              className="border-b border-zinc-200/80 px-5 py-4 sm:border-b-0 lg:px-6 lg:py-6"
            />

            <StatCard
              label="Month expenses"
              value={
                hasCashflowError ? (
                  <span className="block text-base font-medium text-zinc-500">
                    Unavailable
                  </span>
                ) : (
                  <MoneyDisplay
                    amountMinor={monthExpenseMinor}
                    currencyCode={currencyCode}
                    tone="default"
                    className="block text-lg font-semibold tracking-tight"
                  />
                )
              }
              caption={
                hasCashflowError
                  ? 'Could not load cashflow'
                  : 'Transfers excluded'
              }
              className="border-b border-zinc-200/80 px-5 py-4 sm:border-b-0 sm:border-l sm:border-zinc-200/80 lg:px-6 lg:py-6"
            />

            <StatCard
              label="Net cashflow"
              value={
                hasCashflowError ? (
                  <span className="block text-base font-medium text-zinc-500">
                    Unavailable
                  </span>
                ) : (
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
                )
              }
              caption={
                hasCashflowError
                  ? 'Could not load cashflow'
                  : 'Income minus expenses'
              }
              className="px-5 py-4 sm:border-l sm:border-zinc-200/80 lg:px-6 lg:py-6"
            />
          </dl>
        </section>

        {/* Primary workspace band: Wallets + Compact Monthly Budgets */}
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="lg:col-span-7">
            {hasWalletsError ? (
              <section aria-labelledby="wallets-heading">
                <h2
                  id="wallets-heading"
                  className="mb-3 text-base font-semibold tracking-tight text-zinc-950"
                >
                  Wallets
                </h2>
                <SectionUnavailable
                  message="Wallets are temporarily unavailable."
                  retryHref={retryHref}
                />
              </section>
            ) : (
              <WalletGrid
                wallets={wallets}
                archivedWallets={archivedWallets}
                currencyCode={currencyCode}
              />
            )}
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
                href={`/budgets?month=${encodeURIComponent(selectedMonth)}`}
                className="rounded-xs text-xs font-medium text-emerald-900 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
              >
                Manage budgets
              </Link>
            </div>

            {hasBudgetsError ? (
              <SectionUnavailable
                message="Monthly budgets are temporarily unavailable."
                retryHref={retryHref}
              />
            ) : (
              <BudgetList
                budgets={budgets}
                categories={modalCategories}
                month={selectedMonth}
                currencyCode={currencyCode}
                compact
              />
            )}
          </section>
        </div>

        {/* Cashflow Analytics band */}
        {hasAnalyticsError ? (
          <section aria-labelledby="cashflow-heading">
            <h2
              id="cashflow-heading"
              className="mb-3 text-base font-semibold tracking-tight text-zinc-950"
            >
              Spending &amp; cashflow
            </h2>
            <SectionUnavailable
              message="Spending and cashflow charts are temporarily unavailable."
              retryHref={retryHref}
            />
          </section>
        ) : (
          <CashflowCharts
            key={selectedMonth}
            selectedMonth={selectedMonth}
            selectedMonthLabel={selectedMonthLabel}
            categoryBreakdown={categoryBreakdown}
            monthlySeries={monthlySeries}
            currencyCode={currencyCode}
          />
        )}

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
              href={`/transactions?month=${encodeURIComponent(selectedMonth)}`}
              className="rounded-xs text-xs font-medium text-emerald-900 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
            >
              View all transactions
            </Link>
          </div>

          {hasRecentTxError ? (
            <SectionUnavailable
              message="Recent ledger entries are temporarily unavailable."
              retryHref={retryHref}
            />
          ) : recentTransactions.length === 0 ? (
            <EmptyState
              compact
              title={`No transactions logged for ${selectedMonthLabel}`}
              description="Use Quick add in the top bar to record an expense, income, or wallet-to-wallet transfer."
            />
          ) : (
            <div className="overflow-hidden rounded-md border border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)]">
              <ul className="divide-y divide-zinc-200/80">
                {recentTransactions.map((tx) => {
                  const isTransfer = tx.transfer_group_id !== null;
                  const isInflow = tx.type === 'income';
                  const isIncome = !isTransfer && isInflow;
                  const walletName =
                    walletNameById.get(tx.account_id) ?? 'Unknown wallet';

                  const peer = findTransferCounterpart(tx, transferLegsByGroup);
                  const counterpartWalletName = peer
                    ? (walletNameById.get(peer.account_id) ?? null)
                    : null;

                  const primaryTitle = isTransfer
                    ? resolveTransferTitle({
                        isInflow,
                        counterpartName: counterpartWalletName,
                      })
                    : tx.category_id
                      ? (categoryById.get(tx.category_id)?.name ??
                        'Uncategorized')
                      : 'Uncategorized';

                  return (
                    <li
                      key={tx.id}
                      className="flex items-center justify-between gap-4 px-4 py-3 text-sm transition-colors duration-150 hover:bg-zinc-50/90"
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
                            <TransactionTypeBadge
                              isTransfer={isTransfer}
                              type={tx.type}
                              size="sm"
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
