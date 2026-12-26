import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { signOut } from '@/src/actions/auth';
import { createClient } from '@/src/lib/supabase/server';
import {
  monthSchema,
  transactionTypeSchema,
} from '@/src/lib/validators/finance';
import {
  LedgerTable,
  type LedgerTransactionItem,
} from '@/src/components/transactions/LedgerTable';
import { QuickAddModal } from '@/src/components/transactions/QuickAddModal';
import type {
  AccountBalanceRow,
  AccountType,
  CategoryRow,
  TransactionType,
} from '@/src/types/database.types';

const PAGE_SIZE = 25;
const DEFAULT_TIMEZONE = 'Asia/Manila';
const DEFAULT_CURRENCY = 'PHP';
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

function resolveSafeTimeZone(timeZone: string | null | undefined): string {
  const candidate = timeZone?.trim();
  if (!candidate) {
    return DEFAULT_TIMEZONE;
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate });
    return candidate;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

function getZonedDateParts(
  instantMs: number,
  timeZone: string
): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const parts = formatter.formatToParts(new Date(instantMs));
  const lookup = (type: Intl.DateTimeFormatPartTypes): number => {
    const part = parts.find((p) => p.type === type)?.value;
    return part ? Number.parseInt(part, 10) : 0;
  };

  return {
    year: lookup('year'),
    month: lookup('month'),
    day: lookup('day'),
    hour: lookup('hour'),
    minute: lookup('minute'),
    second: lookup('second'),
  };
}

function zonedMonthStartToUtcIso(
  year: number,
  month1To12: number,
  timeZone: string
): string {
  const utcGuess = Date.UTC(year, month1To12 - 1, 1, 0, 0, 0);

  const p1 = getZonedDateParts(utcGuess, timeZone);
  const asUtc1 = Date.UTC(
    p1.year,
    p1.month - 1,
    p1.day,
    p1.hour,
    p1.minute,
    p1.second
  );
  const candidate = utcGuess - (asUtc1 - utcGuess);

  const p2 = getZonedDateParts(candidate, timeZone);
  const asUtc2 = Date.UTC(
    p2.year,
    p2.month - 1,
    p2.day,
    p2.hour,
    p2.minute,
    p2.second
  );

  return new Date(utcGuess - (asUtc2 - candidate)).toISOString();
}

function getMonthBoundsUtcIso(
  month: string,
  timeZone: string
): { startIso: string; endIso: string } {
  const [yearStr, monthStr] = month.split('-');
  const year = Number.parseInt(yearStr, 10);
  const monthNum = Number.parseInt(monthStr, 10);
  const nextYear = monthNum === 12 ? year + 1 : year;
  const nextMonth = monthNum === 12 ? 1 : monthNum + 1;

  return {
    startIso: zonedMonthStartToUtcIso(year, monthNum, timeZone),
    endIso: zonedMonthStartToUtcIso(nextYear, nextMonth, timeZone),
  };
}

function escapeIlikePattern(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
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

function formatMonthLabel(month: string): string {
  const [yearStr, monthStr] = month.split('-');
  const year = Number.parseInt(yearStr, 10);
  const monthNum = Number.parseInt(monthStr, 10);
  const date = new Date(Date.UTC(year, monthNum - 1, 15));
  return new Intl.DateTimeFormat('en-PH', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function TopNavBar({
  rightSlot,
}: {
  rightSlot: React.ReactNode;
}) {
  return (
    <header className="border-b border-zinc-200 bg-zinc-50">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-6">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 text-base font-semibold tracking-tight text-zinc-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900"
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
              <path d="M3 10h18" />
              <path d="M8 15h3" />
            </svg>
            <span>Kuenta</span>
          </Link>

          <nav aria-label="Primary" className="flex items-center gap-1 sm:gap-2">
            <Link
              href="/dashboard"
              className="rounded px-2.5 py-1.5 text-sm font-medium text-zinc-600 transition-colors duration-150 hover:bg-zinc-200/60 hover:text-zinc-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900"
            >
              Overview
            </Link>
            <Link
              href="/transactions"
              aria-current="page"
              className="rounded border border-emerald-900/15 bg-emerald-900/10 px-2.5 py-1.5 text-sm font-semibold text-emerald-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900"
            >
              Ledger
            </Link>
            <Link
              href="/budgets"
              className="rounded px-2.5 py-1.5 text-sm font-medium text-zinc-600 transition-colors duration-150 hover:bg-zinc-200/60 hover:text-zinc-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900"
            >
              Budgets
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-2">{rightSlot}</div>
      </div>
    </header>
  );
}

function LedgerSkeleton() {
  return (
    <div className="min-h-screen bg-white text-zinc-950">
      <TopNavBar
        rightSlot={
          <div
            aria-hidden="true"
            className="h-9 w-28 animate-pulse rounded bg-zinc-200"
          />
        }
      />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <div className="h-7 w-28 animate-pulse rounded bg-zinc-200" />
            <div className="h-4 w-56 animate-pulse rounded bg-zinc-100" />
          </div>
          <div className="h-9 w-32 animate-pulse rounded bg-zinc-100" />
        </div>

        <div className="mt-6 grid grid-cols-1 gap-3 border-y border-zinc-200 bg-zinc-50/70 py-4 sm:grid-cols-2 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-9 animate-pulse rounded border border-zinc-200 bg-white"
            />
          ))}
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
              <div className="flex flex-1 items-center gap-4">
                <div className="h-4 w-24 animate-pulse rounded bg-zinc-200" />
                <div className="h-4 w-44 animate-pulse rounded bg-zinc-100" />
                <div className="hidden h-4 w-28 animate-pulse rounded bg-zinc-100 md:block" />
              </div>
              <div className="h-4 w-24 animate-pulse rounded bg-zinc-200" />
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
    Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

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

  let txQuery = supabase
    .from('transactions')
    .select(
      'id, account_id, category_id, type, amount_minor, occurred_at, transfer_group_id, note',
      { count: 'exact' }
    )
    .eq('user_id', userId)
    .order('occurred_at', { ascending: false })
    .order('created_at', { ascending: false });

  if (month) {
    const { startIso, endIso } = getMonthBoundsUtcIso(month, timeZone);
    txQuery = txQuery.gte('occurred_at', startIso).lt('occurred_at', endIso);
  }

  if (accountId) {
    txQuery = txQuery.eq('account_id', accountId);
  }

  if (categoryId) {
    txQuery = txQuery.eq('category_id', categoryId);
  }

  if (typeFilter === 'transfer') {
    txQuery = txQuery.or('transfer_group_id.not.is.null,type.eq.transfer');
  } else if (typeFilter === 'expense') {
    txQuery = txQuery.eq('type', 'expense').is('transfer_group_id', null);
  } else if (typeFilter === 'income') {
    txQuery = txQuery.eq('type', 'income').is('transfer_group_id', null);
  }

  if (q) {
    txQuery = txQuery.ilike('note', `%${escapeIlikePattern(q)}%`);
  }

  const rangeFrom = (currentPage - 1) * PAGE_SIZE;
  const rangeTo = rangeFrom + PAGE_SIZE - 1;
  const txRes = await txQuery.range(rangeFrom, rangeTo);

  const queryError =
    profileRes.error?.message ??
    activeWalletsRes.error?.message ??
    allWalletsRes.error?.message ??
    categoriesRes.error?.message ??
    txRes.error?.message ??
    null;

  const rawRows = txRes.data ?? [];
  const totalCount = txRes.count ?? rawRows.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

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

  const activeFilters = {
    month: month || undefined,
    accountId: accountId || undefined,
    categoryId: categoryId || undefined,
    type: typeFilter || undefined,
    q: q || undefined,
  };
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
      <TopNavBar
        rightSlot={
          <>
            <QuickAddModal
              wallets={activeWallets}
              categories={categories}
              currencyCode={currencyCode}
              triggerLabel="Quick add"
            />
            <form action={signOut}>
              <button
                type="submit"
                className="inline-flex items-center justify-center rounded-sm border border-zinc-200 bg-white px-3 py-2 text-sm font-medium text-zinc-700 transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
              >
                Sign out
              </button>
            </form>
          </>
        }
      />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
              Ledger
            </h1>
            <p className="mt-1 text-sm text-zinc-600 tabular-nums">
              {month ? `${formatMonthLabel(month)} · ` : 'All periods · '}
              {totalCount === 1 ? '1 entry' : `${totalCount} entries`}
              {` · ${timeZone}`}
            </p>
          </div>

          <a
            href={exportHref}
            download
            className="inline-flex items-center gap-2 rounded border border-zinc-300 bg-white px-3.5 py-2 text-sm font-medium text-zinc-900 transition-colors duration-150 hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900"
          >
            <svg
              className="h-4 w-4 text-zinc-600"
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
          </a>
        </div>

        {/* Flat hairline filter bar */}
        <form
          method="get"
          action="/transactions"
          aria-label="Filter transactions"
          className="mt-6 border-y border-zinc-200 bg-zinc-50/70 py-4"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
            <div className="lg:col-span-2">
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
                className="mt-1 block w-full rounded border border-zinc-300 bg-white px-2.5 py-1.5 text-sm text-zinc-950 tabular-nums focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20"
              />
            </div>

            <div className="lg:col-span-2">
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
                className="mt-1 block w-full rounded border border-zinc-300 bg-white px-2.5 py-1.5 text-sm text-zinc-950 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20"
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

            <div className="lg:col-span-2">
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
                className="mt-1 block w-full rounded border border-zinc-300 bg-white px-2.5 py-1.5 text-sm text-zinc-950 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20"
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

            <div className="lg:col-span-2">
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
                className="mt-1 block w-full rounded border border-zinc-300 bg-white px-2.5 py-1.5 text-sm text-zinc-950 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20"
              >
                <option value="">All types</option>
                <option value="expense">Expense</option>
                <option value="income">Income</option>
                <option value="transfer">Transfer</option>
              </select>
            </div>

            <div className="sm:col-span-2 lg:col-span-2">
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
                className="mt-1 block w-full rounded border border-zinc-300 bg-white px-2.5 py-1.5 text-sm text-zinc-950 placeholder:text-zinc-500 focus:border-emerald-900 focus:outline-none focus:ring-2 focus:ring-emerald-900/20"
              />
            </div>

            <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-2">
              <button
                type="submit"
                className="inline-flex flex-1 items-center justify-center rounded bg-emerald-900 px-3 py-1.5 text-sm font-medium text-white transition-colors duration-150 hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900"
              >
                Filter
              </button>
              {hasActiveFilters && (
                <Link
                  href="/transactions"
                  className="inline-flex items-center justify-center rounded border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-700 transition-colors duration-150 hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900"
                >
                  Clear
                </Link>
              )}
            </div>
          </div>
        </form>

        {queryError && (
          <div
            role="alert"
            className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
          >
            <div className="flex items-start gap-2">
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
              <span>
                Unable to load ledger entries ({queryError}). Check your
                connection and retry.
              </span>
            </div>
            <Link
              href={currentHref}
              className="rounded border border-red-300 bg-white px-2.5 py-1 text-xs font-medium text-red-900 transition-colors duration-150 hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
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
                  className="inline-flex items-center gap-1 rounded border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-900 transition-colors duration-150 hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900"
                >
                  Previous
                </Link>
              ) : (
                <span
                  aria-disabled="true"
                  className="inline-flex cursor-not-allowed items-center gap-1 rounded border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-sm font-medium text-zinc-400"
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
                  className="inline-flex items-center gap-1 rounded border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-900 transition-colors duration-150 hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900"
                >
                  Next
                </Link>
              ) : (
                <span
                  aria-disabled="true"
                  className="inline-flex cursor-not-allowed items-center gap-1 rounded border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-sm font-medium text-zinc-400"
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
