import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { createClient } from '@/src/lib/supabase/server';
import {
  DEFAULT_CURRENCY,
  formatMonthDisplay,
  resolveSafeTimeZone,
} from '@/src/lib/dates';
import {
  applyTransactionFilters,
  applyTransactionSort,
  type TransactionFilters,
} from '@/src/lib/transaction-filters';
import {
  monthSchema,
  transactionTypeSchema,
} from '@/src/lib/validators/finance';
import {
  LedgerTable,
  type LedgerTransactionItem,
} from '@/src/components/transactions/LedgerTable';
import { QuickAddModal } from '@/src/components/transactions/QuickAddModal';
import { AppHeader } from '@/src/components/ui/FinanceChrome';
import type {
  AccountBalanceRow,
  AccountType,
  CategoryRow,
  TransactionType,
} from '@/src/types/database.types';

const PAGE_SIZE = 25;
const uuidSchema = z.uuid();

interface RawSearchParams {
  month?: string | string[];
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
  accountId?: string;
  categoryId?: string;
  type?: string;
  q?: string;
  page?: number;
}): string {
  const qs = new URLSearchParams();
  if (params.month) qs.set('month', params.month);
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
    <div className="min-h-screen bg-white text-zinc-950">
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
            <div className="h-4 w-56 animate-pulse rounded-sm bg-zinc-100" />
          </div>
          <div className="h-9 w-32 animate-pulse rounded-sm bg-zinc-100" />
        </div>

        <div className="mt-6 grid grid-cols-1 gap-3 border-y border-zinc-200 bg-zinc-50/70 px-4 py-4 sm:grid-cols-2 sm:px-5 lg:grid-cols-12">
          <div className="h-9 min-w-0 animate-pulse rounded-sm border border-zinc-200 bg-white lg:col-span-2" />
          <div className="h-9 min-w-0 animate-pulse rounded-sm border border-zinc-200 bg-white lg:col-span-2" />
          <div className="h-9 min-w-0 animate-pulse rounded-sm border border-zinc-200 bg-white lg:col-span-2" />
          <div className="h-9 min-w-0 animate-pulse rounded-sm border border-zinc-200 bg-white lg:col-span-2" />
          <div className="h-9 min-w-0 animate-pulse rounded-sm border border-zinc-200 bg-white lg:col-span-3" />
          <div className="h-9 min-w-0 animate-pulse rounded-sm border border-zinc-200 bg-white lg:col-span-1" />
        </div>

        <div
          aria-busy="true"
          aria-label="Loading ledger transactions"
          className="mt-6 divide-y divide-zinc-200 border-y border-zinc-200"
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
  const raw = await searchParams;

  const rawMonth = firstParam(raw.month);
  const parsedMonth = rawMonth ? monthSchema.safeParse(rawMonth) : null;
  const month = parsedMonth?.success ? parsedMonth.data : '';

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

  const supabase = await createClient();
  const { data: claimsData, error: claimsError } =
    await supabase.auth.getClaims();
  const userId =
    typeof claimsData?.claims?.sub === 'string' ? claimsData.claims.sub : null;

  if (claimsError || !userId) {
    redirect('/login');
  }

  const [profileRes, activeWalletsRes, allWalletsRes, categoriesRes] =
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
        .order('is_archived', { ascending: true })
        .order('created_at', { ascending: true }),
      supabase
        .from('categories')
        .select('id, name, type')
        .order('type', { ascending: true })
        .order('name', { ascending: true }),
    ]);

  const currencyCode =
    profileRes.data?.currency_code?.trim() || DEFAULT_CURRENCY;
  const timeZone = resolveSafeTimeZone(profileRes.data?.timezone);

  const activeWallets: Pick<
    AccountBalanceRow,
    'id' | 'name' | 'type' | 'balance_minor'
  >[] = (activeWalletsRes.data ?? []).map((w) => ({
    id: w.id,
    name: w.name,
    type: w.type,
    balance_minor: w.balance_minor,
  }));

  const allWallets = allWalletsRes.data ?? [];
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

  const queryError =
    profileRes.error?.message ??
    activeWalletsRes.error?.message ??
    allWalletsRes.error?.message ??
    categoriesRes.error?.message ??
    txRes.error?.message ??
    null;

  // Resolve counterpart wallet names for any atomic transfers shown on this page
  const transferGroupIds = Array.from(
    new Set(
      rawRows
        .map((row) => row.transfer_group_id)
        .filter((id): id is string => typeof id === 'string')
    )
  );

  const transferLegsByGroup = new Map<
    string,
    Array<{ id: string; account_id: string }>
  >();

  if (transferGroupIds.length > 0 && !txRes.error) {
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

  const ledgerItems: LedgerTransactionItem[] = rawRows.map((row) => {
    const wallet = walletById.get(row.account_id);
    let counterpartAccountName: string | null = null;

    if (row.transfer_group_id) {
      const legs = transferLegsByGroup.get(row.transfer_group_id) ?? [];
      const peer = legs.find((leg) => leg.id !== row.id);
      if (peer) {
        counterpartAccountName = walletById.get(peer.account_id)?.name ?? null;
      }
    }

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
      note: row.note,
    };
  });

  const hasActiveFilters = Boolean(
    month || accountId || categoryId || typeFilter || q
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

  return (
    <div className="min-h-screen bg-white text-zinc-950">
      <AppHeader
        activePage="transactions"
        month={month || undefined}
        rightSlot={
          <QuickAddModal
            wallets={activeWallets}
            categories={categories}
            currencyCode={currencyCode}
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
                {month ? `${formatMonthDisplay(month, 'long')} · ` : 'All periods · '}
                {totalCount === 1 ? '1 entry' : `${totalCount} entries`}
                {` · ${timeZone}`}
              </p>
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

          {totalCount === 0 ? (
            <span
              aria-disabled="true"
              className="inline-flex shrink-0 cursor-not-allowed items-center gap-2 whitespace-nowrap rounded-sm border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-sm font-medium text-zinc-400"
            >
              <svg
                className="h-4 w-4 shrink-0 text-zinc-400"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.75}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 3v12" />
                <path d="m7 10 5 5 5-5" />
                <path d="M4 19h16" />
              </svg>
              <span>Export CSV</span>
            </span>
          ) : (
            <a
              href={exportHref}
              download
              className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-sm border border-zinc-300 bg-white px-3.5 py-2 text-sm font-medium text-zinc-900 tabular-nums transition-colors duration-150 hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
            >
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
                <path d="M12 3v12" />
                <path d="m7 10 5 5 5-5" />
                <path d="M4 19h16" />
              </svg>
              <span>
                {hasActiveFilters ? `Export CSV (${totalCount})` : 'Export CSV'}
              </span>
            </a>
          )}
        </div>

        {/* Flat hairline filter bar */}
        <form
          key={currentHref}
          method="get"
          action="/transactions"
          aria-label="Filter transactions"
          className="mt-6 border-y border-zinc-200 bg-zinc-50/70 px-4 py-4 sm:px-5"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-2">
              <label
                htmlFor="filter-month"
                className="block text-xs font-medium text-zinc-700"
              >
                Month
              </label>
              <input
                id="filter-month"
                name="month"
                type="month"
                defaultValue={month}
                className="mt-1 block h-9 w-full min-w-0 rounded-sm border border-zinc-300 bg-white px-2.5 py-1.5 text-base text-zinc-950 tabular-nums sm:text-sm focus:border-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
              />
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

            <div className="min-w-0 lg:col-span-3">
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
                className="inline-flex h-9 w-full items-center justify-center whitespace-nowrap rounded-sm bg-emerald-900 px-2.5 py-1.5 text-sm font-medium text-white transition-colors duration-150 hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
              >
                Filter
              </button>
            </div>
          </div>
        </form>

        {queryError && (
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
              <span className="break-words">
                Unable to load ledger entries ({queryError}). Check your
                connection and retry.
              </span>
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
          <LedgerTable
            transactions={ledgerItems}
            currencyCode={currencyCode}
            timeZone={timeZone}
            hasActiveFilters={hasActiveFilters}
            clearFiltersHref="/transactions"
          />
        </div>

        {/* Pagination footer */}
        {totalCount > 0 && (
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
                  className="inline-flex items-center gap-1 rounded-sm border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-900 transition-colors duration-150 hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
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
                  className="inline-flex items-center gap-1 rounded-sm border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-900 transition-colors duration-150 hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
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
