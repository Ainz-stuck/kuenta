import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { ExportCsvButton } from '@/src/components/transactions/ExportCsvButton';
import {
  LedgerTable,
  type LedgerTransactionItem,
} from '@/src/components/transactions/LedgerTable';
import { QuickAddModal } from '@/src/components/transactions/QuickAddModal';
import { AppHeader } from '@/src/components/ui/FinanceChrome';
import {
  formatMonthDisplay,
  getCurrentMonthInTimeZone,
  resolveSafeTimeZone,
} from '@/src/lib/dates';
import { resolveSafeCurrencyCode } from '@/src/lib/money';
import { createClient } from '@/src/lib/supabase/server';
import {
  applyTransactionFilters,
  applyTransactionSort,
  type TransactionFilters,
} from '@/src/lib/transaction-filters';
import {
  buildTransferLegsByGroup,
  findTransferCounterpart,
} from '@/src/lib/transfer-helpers';
import {
  monthSchema,
  transactionTypeSchema,
} from '@/src/lib/validators/finance';
import type {
  AccountBalanceRow,
  AccountType,
  CategoryRow,
  TransactionType,
} from '@/src/types/database.types';

const PAGE_SIZE = 25;
const uuidSchema = z.uuid();
const MONTH_NUM_REGEX = /^(0[1-9]|1[0-2])$/;
const YEAR_REGEX = /^\d{4}$/;

const MONTH_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: '01', label: 'Jan' },
  { value: '02', label: 'Feb' },
  { value: '03', label: 'Mar' },
  { value: '04', label: 'Apr' },
  { value: '05', label: 'May' },
  { value: '06', label: 'Jun' },
  { value: '07', label: 'Jul' },
  { value: '08', label: 'Aug' },
  { value: '09', label: 'Sep' },
  { value: '10', label: 'Oct' },
  { value: '11', label: 'Nov' },
  { value: '12', label: 'Dec' },
];

interface RawSearchParams {
  month?: string | string[];
  monthNum?: string | string[];
  year?: string | string[];
  accountId?: string | string[];
  wallet?: string | string[];
  categoryId?: string | string[];
  type?: string | string[];
  q?: string | string[];
  page?: string | string[];
}

interface TransactionsPageProps {
  searchParams: Promise<RawSearchParams>;
}

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return (value[0] ?? '').trim();
  }
  return (value ?? '').trim();
}

function buildFilterQueryString(params: {
  month?: string;
  year?: string;
  accountId?: string;
  categoryId?: string;
  type?: string;
  q?: string;
  page?: number;
}): string {
  const qs = new URLSearchParams();
  if (params.month) {
    qs.set('month', params.month);
  } else if (params.year) {
    qs.set('year', params.year);
  }
  if (params.accountId) qs.set('accountId', params.accountId);
  if (params.categoryId) qs.set('categoryId', params.categoryId);
  if (params.type) qs.set('type', params.type);
  if (params.q) qs.set('q', params.q);
  if (params.page && params.page > 1) qs.set('page', String(params.page));
  const serialized = qs.toString();
  return serialized ? `?${serialized}` : '';
}

function LedgerSkeleton() {
  return (
    <div className="min-h-screen bg-[#fafaf9] text-zinc-950">
      <AppHeader
        activePage="transactions"
        showSignOut={false}
        rightSlot={
          <div
            aria-hidden="true"
            className="h-9 w-28 animate-pulse rounded-sm bg-zinc-200"
          />
        }
      />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <div className="h-7 w-28 animate-pulse rounded-sm bg-zinc-200" />
            <div className="h-4 w-56 animate-pulse rounded-sm bg-zinc-200/60" />
          </div>
          <div className="h-9 w-32 animate-pulse rounded-sm bg-zinc-200/70" />
        </div>

        <div className="mt-6 grid grid-cols-1 gap-3 rounded-md border border-zinc-200/90 bg-white px-4 py-4 shadow-[0_1px_2px_rgba(9,9,11,0.03)] sm:grid-cols-2 sm:px-5 lg:grid-cols-12">
          <div className="h-9 min-w-0 animate-pulse rounded-sm border border-zinc-200 bg-zinc-50 lg:col-span-3" />
          <div className="h-9 min-w-0 animate-pulse rounded-sm border border-zinc-200 bg-zinc-50 lg:col-span-2" />
          <div className="h-9 min-w-0 animate-pulse rounded-sm border border-zinc-200 bg-zinc-50 lg:col-span-2" />
          <div className="h-9 min-w-0 animate-pulse rounded-sm border border-zinc-200 bg-zinc-50 lg:col-span-2" />
          <div className="h-9 min-w-0 animate-pulse rounded-sm border border-zinc-200 bg-zinc-50 lg:col-span-2" />
          <div className="h-9 min-w-0 animate-pulse rounded-sm border border-zinc-200 bg-zinc-50 lg:col-span-1" />
        </div>

        <div
          aria-busy="true"
          aria-label="Loading ledger transactions"
          className="mt-6 divide-y divide-zinc-200/80 overflow-hidden rounded-md border border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)]"
        >
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="flex items-center justify-between gap-4 px-4 py-3.5"
            >
              <div className="flex min-w-0 flex-1 items-center gap-4">
                <div className="h-4 w-24 shrink-0 animate-pulse rounded-sm bg-zinc-200" />
                <div className="h-4 w-44 animate-pulse rounded-sm bg-zinc-100" />
                <div className="hidden h-4 w-28 animate-pulse rounded-sm bg-zinc-100 md:block" />
              </div>
              <div className="h-4 w-24 shrink-0 animate-pulse rounded-sm bg-zinc-200" />
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}

async function LedgerWorkspace({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const [raw, supabase] = await Promise.all([searchParams, createClient()]);

  const { data: claimsData, error: claimsError } =
    await supabase.auth.getClaims();
  const userId =
    typeof claimsData?.claims?.sub === 'string' ? claimsData.claims.sub : null;

  if (claimsError || !userId) {
    redirect('/login');
  }

  const rawMonth = firstParam(raw.month);
  const rawMonthNum = firstParam(raw.monthNum);
  const rawYear = firstParam(raw.year);

  const rawAccountId = firstParam(raw.accountId) || firstParam(raw.wallet);
  const parsedAccountId = rawAccountId
    ? uuidSchema.safeParse(rawAccountId)
    : null;
  const accountId = parsedAccountId?.success ? parsedAccountId.data : '';

  const rawCategoryId = firstParam(raw.categoryId);
  const parsedCategoryId = rawCategoryId
    ? uuidSchema.safeParse(rawCategoryId)
    : null;
  const categoryId = parsedCategoryId?.success ? parsedCategoryId.data : '';

  const rawType = firstParam(raw.type);
  const parsedType = rawType ? transactionTypeSchema.safeParse(rawType) : null;
  const typeFilter: TransactionType | '' = parsedType?.success
    ? parsedType.data
    : '';

  const q = firstParam(raw.q).slice(0, 200);

  const rawPage = Number.parseInt(firstParam(raw.page), 10);
  const currentPage =
    Number.isFinite(rawPage) && rawPage >= 1
      ? Math.min(Math.floor(rawPage), 1_000_000)
      : 1;

  // Fetch active wallets via RPC and ONLY archived wallets from accounts table (no redundant active wallet fetch)
  const [profileRes, activeWalletsRes, archivedWalletsRes, categoriesRes] =
    await Promise.all([
      supabase
        .from('profiles')
        .select('currency_code, timezone')
        .eq('id', userId)
        .maybeSingle(),
      supabase.rpc('get_account_balances'),
      supabase
        .from('accounts')
        .select('id, name, type, is_archived')
        .eq('user_id', userId)
        .eq('is_archived', true)
        .order('created_at', { ascending: true }),
      supabase
        .from('categories')
        .select('id, name, type')
        .order('type', { ascending: true })
        .order('name', { ascending: true }),
    ]);

  const currencyCode = resolveSafeCurrencyCode(profileRes.data?.currency_code);
  const timeZone = resolveSafeTimeZone(profileRes.data?.timezone);
  const currentYear = Number.parseInt(
    getCurrentMonthInTimeZone(timeZone).slice(0, 4),
    10
  );

  let month = '';
  let year = '';
  if (rawMonth) {
    const parsedMonth = monthSchema.safeParse(rawMonth);
    if (parsedMonth.success) {
      month = parsedMonth.data;
    }
  } else if (MONTH_NUM_REGEX.test(rawMonthNum) && YEAR_REGEX.test(rawYear)) {
    const combined = `${rawYear}-${rawMonthNum}`;
    const parsedCombined = monthSchema.safeParse(combined);
    if (parsedCombined.success) {
      month = parsedCombined.data;
    }
  } else if (MONTH_NUM_REGEX.test(rawMonthNum)) {
    const combined = `${currentYear}-${rawMonthNum}`;
    const parsedCombined = monthSchema.safeParse(combined);
    if (parsedCombined.success) {
      month = parsedCombined.data;
    }
  } else if (YEAR_REGEX.test(rawYear)) {
    year = rawYear;
  }

  const activeWallets: Pick<
    AccountBalanceRow,
    'id' | 'name' | 'type' | 'balance_minor'
  >[] = (activeWalletsRes.data ?? []).map((w) => ({
    id: w.id,
    name: w.name,
    type: w.type,
    balance_minor: w.balance_minor,
  }));

  const archivedWallets = archivedWalletsRes.data ?? [];
  const allWallets = [
    ...activeWallets.map((w) => ({
      id: w.id,
      name: w.name,
      type: w.type,
      is_archived: false,
    })),
    ...archivedWallets,
  ];

  const categories: Pick<CategoryRow, 'id' | 'name' | 'type'>[] =
    categoriesRes.data ?? [];

  const walletById = new Map<
    string,
    { name: string; type: AccountType; is_archived: boolean }
  >(
    allWallets.map((w) => [
      w.id,
      { name: w.name, type: w.type, is_archived: w.is_archived },
    ])
  );

  const categoryNameById = new Map<string, string>(
    categories.map((c) => [c.id, c.name])
  );

  const activeFilters: TransactionFilters = {
    month: month || undefined,
    year: !month && year ? year : undefined,
    accountId: accountId || undefined,
    categoryId: categoryId || undefined,
    type: typeFilter || undefined,
    q: q || undefined,
  };

  const rangeFrom = (currentPage - 1) * PAGE_SIZE;
  const rangeTo = rangeFrom + PAGE_SIZE - 1;
  const txRes = await applyTransactionSort(
    applyTransactionFilters(
      supabase
        .from('transactions')
        .select(
          'id, account_id, category_id, type, amount_minor, occurred_at, transfer_group_id, note',
          { count: 'exact' }
        ),
      { userId, filters: activeFilters, timeZone }
    )
  ).range(rangeFrom, rangeTo);

  if (txRes.error?.code === 'PGRST103' && currentPage > 1) {
    let exactCount = typeof txRes.count === 'number' ? txRes.count : null;
    if (exactCount === null) {
      const countRes = await applyTransactionFilters(
        supabase
          .from('transactions')
          .select('id', { count: 'exact', head: true }),
        { userId, filters: activeFilters, timeZone }
      );
      exactCount = countRes.count ?? 0;
    }
    const lastValidPage = Math.max(1, Math.ceil(exactCount / PAGE_SIZE));
    const clampedPage = Math.min(lastValidPage, currentPage - 1);
    redirect(
      `/transactions${buildFilterQueryString({
        ...activeFilters,
        page: clampedPage,
      })}`
    );
  }

  const rawRows = txRes.data ?? [];
  const totalCount = txRes.count ?? rawRows.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  if (!txRes.error && currentPage > totalPages && totalCount > 0) {
    redirect(
      `/transactions${buildFilterQueryString({
        ...activeFilters,
        page: totalPages,
      })}`
    );
  }

  const failedSections: string[] = [];
  if (profileRes.error) {
    console.error('[transactions] Profile preferences:', profileRes.error);
    failedSections.push('Profile preferences');
  }
  if (activeWalletsRes.error || archivedWalletsRes.error) {
    console.error(
      '[transactions] Wallets:',
      activeWalletsRes.error ?? archivedWalletsRes.error
    );
    failedSections.push('Wallets');
  }
  if (categoriesRes.error) {
    console.error('[transactions] Categories:', categoriesRes.error);
    failedSections.push('Categories');
  }
  if (txRes.error) {
    console.error('[transactions] Ledger entries:', txRes.error);
    failedSections.push('Ledger entries');
  }

  // First index transfer legs already in rawRows; fetch only groups missing their counterpart leg
  const transferLegsByGroup = buildTransferLegsByGroup(rawRows);
  const missingTransferGroupIds = Array.from(transferLegsByGroup.entries())
    .filter(([, legs]) => legs.length < 2)
    .map(([groupId]) => groupId);

  if (missingTransferGroupIds.length > 0 && !txRes.error) {
    const { data: extraTransferLegs, error: transferLegsError } = await supabase
      .from('transactions')
      .select('id, account_id, transfer_group_id')
      .eq('user_id', userId)
      .in('transfer_group_id', missingTransferGroupIds);

    if (transferLegsError) {
      console.error('[transactions] Transfer details:', transferLegsError);
      failedSections.push('Transfer details');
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

  const ledgerItems: LedgerTransactionItem[] = rawRows.map((row) => {
    const wallet = walletById.get(row.account_id);
    const peer = findTransferCounterpart(row, transferLegsByGroup);
    const counterpartAccountId = peer?.account_id ?? null;
    const counterpartAccountName = counterpartAccountId
      ? (walletById.get(counterpartAccountId)?.name ?? null)
      : null;

    const isInflow = row.type === 'income';
    const transferFromAccountId = row.transfer_group_id
      ? isInflow
        ? counterpartAccountId
        : row.account_id
      : null;
    const transferToAccountId = row.transfer_group_id
      ? isInflow
        ? row.account_id
        : counterpartAccountId
      : null;
    const transferFromAccountName = transferFromAccountId
      ? (walletById.get(transferFromAccountId)?.name ?? null)
      : null;
    const transferToAccountName = transferToAccountId
      ? (walletById.get(transferToAccountId)?.name ?? null)
      : null;

    return {
      id: row.id,
      account_id: row.account_id,
      account_name: wallet?.name ?? 'Unknown wallet',
      account_type: wallet?.type ?? null,
      category_id: row.category_id,
      category_name: row.category_id
        ? (categoryNameById.get(row.category_id) ?? 'Uncategorized')
        : null,
      type: row.type,
      amount_minor: row.amount_minor,
      occurred_at: row.occurred_at,
      transfer_group_id: row.transfer_group_id,
      counterpart_account_name: counterpartAccountName,
      transfer_from_account_id: transferFromAccountId,
      transfer_to_account_id: transferToAccountId,
      transfer_from_account_name: transferFromAccountName,
      transfer_to_account_name: transferToAccountName,
      note: row.note,
    };
  });

  const hasActiveFilters = Boolean(
    month || year || accountId || categoryId || typeFilter || q
  );
  const exportHref = `/api/transactions/export${buildFilterQueryString(activeFilters)}`;
  const currentHref = `/transactions${buildFilterQueryString({
    ...activeFilters,
    page: currentPage,
  })}`;

  const expenseCategories = categories.filter((c) => c.type === 'expense');
  const incomeCategories = categories.filter((c) => c.type === 'income');

  const showingStart = totalCount === 0 ? 0 : rangeFrom + 1;
  const showingEnd = Math.min(rangeFrom + ledgerItems.length, totalCount);

  const selectedMonthNum = month ? month.slice(5, 7) : '';
  const selectedYearValue = month ? month.slice(0, 4) : year;
  const parsedSelectedYear = selectedYearValue
    ? Number.parseInt(selectedYearValue, 10)
    : currentYear;
  const minYear = Math.min(2020, currentYear - 5, parsedSelectedYear);
  const maxYear = Math.max(currentYear + 2, parsedSelectedYear);
  const yearOptions = Array.from(
    { length: maxYear - minYear + 1 },
    (_, idx) => String(maxYear - idx)
  );

  return (
    <div className="min-h-screen bg-[#fafaf9] text-zinc-950">
      <AppHeader
        activePage="transactions"
        month={month || undefined}
        rightSlot={
          <QuickAddModal
            wallets={activeWallets}
            categories={categories}
            currencyCode={currencyCode}
            timeZone={timeZone}
            triggerLabel="Quick add"
          />
        }
      />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
              Ledger
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-zinc-600 tabular-nums">
              <p>
                {month
                  ? `${formatMonthDisplay(month, 'long')} · `
                  : year
                    ? `${year} · `
                    : 'All periods · '}
                {txRes.error
                  ? 'Unavailable'
                  : totalCount === 1
                    ? '1 entry'
                    : `${totalCount} entries`}
              </p>
              <span className="inline-flex items-center rounded-xs border border-zinc-200/90 bg-white px-1.5 py-0.5 font-mono text-[11px] leading-none text-zinc-600">
                {timeZone}
              </span>
              {hasActiveFilters && (
                <>
                  <span aria-hidden="true" className="text-zinc-300">
                    ·
                  </span>
                  <Link
                    href="/transactions"
                    className="rounded-xs font-medium text-emerald-900 underline decoration-emerald-800/40 underline-offset-2 transition-colors duration-150 hover:text-emerald-800 hover:decoration-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
                  >
                    Clear filters
                  </Link>
                </>
              )}
            </div>
          </div>

          <ExportCsvButton
            exportHref={exportHref}
            label={hasActiveFilters ? `Export CSV (${totalCount})` : 'Export CSV'}
            disabled={totalCount === 0 || Boolean(txRes.error)}
          />
        </div>

        {/* Crisp white hairline filter bar with cross-browser Month + Year selects */}
        <form
          key={currentHref}
          method="get"
          action="/transactions"
          aria-label="Filter transactions"
          className="mt-6 rounded-md border border-zinc-200/90 bg-white px-4 py-4 shadow-[0_1px_2px_rgba(9,9,11,0.03)] sm:px-5"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-3">
              <span className="block text-xs font-medium text-zinc-700">
                Period
              </span>
              <div className="mt-1 grid grid-cols-2 gap-1.5">
                <label htmlFor="filter-month-num" className="sr-only">
                  Month
                </label>
                <select
                  id="filter-month-num"
                  name="monthNum"
                  defaultValue={selectedMonthNum}
                  aria-label="Filter by month"
                  className="block h-9 w-full min-w-0 rounded-sm border border-zinc-300 bg-white px-2 py-1.5 text-base text-zinc-950 sm:text-sm focus:border-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
                >
                  <option value="">All months</option>
                  {MONTH_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                <label htmlFor="filter-year" className="sr-only">
                  Year
                </label>
                <select
                  id="filter-year"
                  name="year"
                  defaultValue={selectedYearValue}
                  aria-label="Filter by year"
                  className="block h-9 w-full min-w-0 rounded-sm border border-zinc-300 bg-white px-2 py-1.5 text-base tabular-nums text-zinc-950 sm:text-sm focus:border-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
                >
                  <option value="">All years</option>
                  {yearOptions.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="min-w-0 lg:col-span-2">
              <label
                htmlFor="filter-wallet"
                className="block text-xs font-medium text-zinc-700"
              >
                Wallet
              </label>
              <select
                id="filter-wallet"
                name="accountId"
                defaultValue={accountId}
                className="mt-1 block h-9 w-full min-w-0 rounded-sm border border-zinc-300 bg-white px-2.5 py-1.5 text-base text-zinc-950 sm:text-sm focus:border-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
              >
                <option value="">All wallets</option>
                {allWallets.map((wallet) => (
                  <option key={wallet.id} value={wallet.id}>
                    {wallet.name}
                    {wallet.is_archived ? ' (Archived)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-0 lg:col-span-2">
              <label
                htmlFor="filter-category"
                className="block text-xs font-medium text-zinc-700"
              >
                Category
              </label>
              <select
                id="filter-category"
                name="categoryId"
                defaultValue={categoryId}
                className="mt-1 block h-9 w-full min-w-0 rounded-sm border border-zinc-300 bg-white px-2.5 py-1.5 text-base text-zinc-950 sm:text-sm focus:border-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
              >
                <option value="">All categories</option>
                {expenseCategories.length > 0 && (
                  <optgroup label="Expense">
                    {expenseCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {incomeCategories.length > 0 && (
                  <optgroup label="Income">
                    {incomeCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>

            <div className="min-w-0 lg:col-span-2">
              <label
                htmlFor="filter-type"
                className="block text-xs font-medium text-zinc-700"
              >
                Type
              </label>
              <select
                id="filter-type"
                name="type"
                defaultValue={typeFilter}
                className="mt-1 block h-9 w-full min-w-0 rounded-sm border border-zinc-300 bg-white px-2.5 py-1.5 text-base text-zinc-950 sm:text-sm focus:border-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
              >
                <option value="">All types</option>
                <option value="expense">Expense</option>
                <option value="income">Income</option>
                <option value="transfer">Transfer</option>
              </select>
            </div>

            <div className="min-w-0 lg:col-span-2">
              <label
                htmlFor="filter-q"
                className="block text-xs font-medium text-zinc-700"
              >
                Note search
              </label>
              <input
                id="filter-q"
                name="q"
                type="search"
                defaultValue={q}
                placeholder="Search notes…"
                className="mt-1 block h-9 w-full min-w-0 rounded-sm border border-zinc-300 bg-white px-2.5 py-1.5 text-base text-zinc-950 placeholder:text-zinc-500 sm:text-sm focus:border-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
              />
            </div>

            <div className="flex min-w-0 items-end lg:col-span-1">
              <button
                type="submit"
                className="inline-flex h-9 w-full items-center justify-center whitespace-nowrap rounded-sm bg-emerald-900 px-2.5 py-1.5 text-sm font-medium text-white shadow-[0_1px_2px_rgba(6,78,59,0.2)] transition-all duration-150 hover:bg-emerald-800 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
              >
                Filter
              </button>
            </div>
          </div>
        </form>

        {failedSections.length > 0 && (
          <div
            role="alert"
            className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-sm border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
          >
            <div className="flex min-w-0 items-start gap-2">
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
                <circle cx="12" cy="12" r="9" />
                <path d="M12 8v4" />
                <path d="M12 16h.01" />
              </svg>
              <div className="min-w-0">
                <p className="font-medium">
                  Some ledger data could not be loaded. Check your connection
                  and retry.
                </p>
                <p className="mt-0.5 text-xs text-red-800">
                  Affected sections: {failedSections.join(' · ')}
                  {failedSections.includes('Transfer details')
                    ? ' (transfer counterpart names and editing are temporarily unavailable)'
                    : ''}
                </p>
              </div>
            </div>
            <Link
              href={currentHref}
              className="shrink-0 rounded-sm border border-red-300 bg-white px-2.5 py-1 text-xs font-medium text-red-900 transition-colors duration-150 hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:ring-offset-2"
            >
              Retry
            </Link>
          </div>
        )}

        <div className="mt-6">
          {txRes.error ? (
            <div className="rounded-md border border-zinc-200/90 bg-white px-4 py-8 text-center text-sm text-zinc-600 shadow-[0_1px_2px_rgba(9,9,11,0.03)]">
              Ledger entries could not be loaded. Use Retry above to try again.
            </div>
          ) : (
            <LedgerTable
              transactions={ledgerItems}
              activeWallets={activeWallets}
              categories={categories}
              currencyCode={currencyCode}
              timeZone={timeZone}
              hasActiveFilters={hasActiveFilters}
              clearFiltersHref="/transactions"
            />
          )}
        </div>

        {/* Pagination footer */}
        {!txRes.error && totalCount > 0 && (
          <nav
            aria-label="Ledger pagination"
            className="mt-4 flex flex-wrap items-center justify-between gap-3 py-2 text-sm text-zinc-600"
          >
            <p className="tabular-nums">
              Showing{' '}
              <span className="font-medium text-zinc-950">
                {showingStart}–{showingEnd}
              </span>{' '}
              of <span className="font-medium text-zinc-950">{totalCount}</span>{' '}
              entries
            </p>

            <div className="flex items-center gap-2">
              {currentPage > 1 ? (
                <Link
                  href={`/transactions${buildFilterQueryString({
                    ...activeFilters,
                    page: currentPage - 1,
                  })}`}
                  className="inline-flex items-center gap-1 rounded-sm border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-900 shadow-[0_1px_2px_rgba(9,9,11,0.03)] transition-all duration-150 hover:bg-zinc-50 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
                >
                  Previous
                </Link>
              ) : (
                <span
                  aria-disabled="true"
                  className="inline-flex cursor-not-allowed items-center gap-1 rounded-sm border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-sm font-medium text-zinc-400"
                >
                  Previous
                </span>
              )}

              <span className="px-2 text-xs font-medium text-zinc-700 tabular-nums">
                Page {currentPage} of {totalPages}
              </span>

              {currentPage < totalPages ? (
                <Link
                  href={`/transactions${buildFilterQueryString({
                    ...activeFilters,
                    page: currentPage + 1,
                  })}`}
                  className="inline-flex items-center gap-1 rounded-sm border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-900 shadow-[0_1px_2px_rgba(9,9,11,0.03)] transition-all duration-150 hover:bg-zinc-50 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
                >
                  Next
                </Link>
              ) : (
                <span
                  aria-disabled="true"
                  className="inline-flex cursor-not-allowed items-center gap-1 rounded-sm border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-sm font-medium text-zinc-400"
                >
                  Next
                </span>
              )}
            </div>
          </nav>
        )}
      </main>
    </div>
  );
}

export default function TransactionsPage({
  searchParams,
}: TransactionsPageProps) {
  return (
    <Suspense fallback={<LedgerSkeleton />}>
      <LedgerWorkspace searchParams={searchParams} />
    </Suspense>
  );
}
