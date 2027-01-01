import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/src/lib/supabase/server';
import { formatCsvRow } from '@/src/lib/csv';
import {
  formatOccurredAtLocal,
  resolveSafeTimeZone,
} from '@/src/lib/dates';
import { formatMinorDecimal, resolveSafeCurrencyCode } from '@/src/lib/money';
import {
  applyTransactionFilters,
  applyTransactionSort,
  buildKeysetCursorOr,
  type TransactionFilters,
} from '@/src/lib/transaction-filters';
import {
  buildTransferLegsByGroup,
  findTransferCounterpart,
  type TransferLegRef,
} from '@/src/lib/transfer-helpers';
import {
  monthSchema,
  transactionTypeSchema,
} from '@/src/lib/validators/finance';
import type { TransactionType } from '@/src/types/database.types';

const uuidSchema = z.uuid();
const YEAR_KEY_REGEX = /^\d{4}$/;
const EXPORT_BATCH_SIZE = 1000;
const MAX_EXPORT_ROWS = 50_000;
const TRANSFER_GROUP_CHUNK_SIZE = 100;

interface ExportTransactionRow {
  id: string;
  account_id: string;
  category_id: string | null;
  type: TransactionType;
  amount_minor: number;
  occurred_at: string;
  created_at: string;
  transfer_group_id: string | null;
  note: string | null;
}

export async function GET(request: NextRequest) {
  // Access dynamic request searchParams before createClient() so Next.js 16
  // cacheComponents bails out of static prerendering cleanly without env vars.
  const { searchParams } = request.nextUrl;
  const rawMonth = (searchParams.get('month') ?? '').trim();
  const rawYear = (searchParams.get('year') ?? '').trim();
  const rawAccountId = (
    searchParams.get('accountId') ??
    searchParams.get('wallet') ??
    ''
  ).trim();
  const rawCategoryId = (searchParams.get('categoryId') ?? '').trim();
  const rawType = (searchParams.get('type') ?? '').trim();
  const rawQuery = (searchParams.get('q') ?? '').trim().slice(0, 200);

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let month: string | null = null;
  if (rawMonth) {
    const parsedMonth = monthSchema.safeParse(rawMonth);
    if (!parsedMonth.success) {
      return NextResponse.json(
        { error: 'Invalid month parameter. Expected YYYY-MM.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    month = parsedMonth.data;
  }

  let year: string | null = null;
  if (!month && rawYear) {
    if (!YEAR_KEY_REGEX.test(rawYear)) {
      return NextResponse.json(
        { error: 'Invalid year parameter. Expected YYYY.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    year = rawYear;
  }

  let accountId: string | null = null;
  if (rawAccountId) {
    const parsedAccount = uuidSchema.safeParse(rawAccountId);
    if (!parsedAccount.success) {
      return NextResponse.json(
        { error: 'Invalid accountId parameter.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    accountId = parsedAccount.data;
  }

  let categoryId: string | null = null;
  if (rawCategoryId) {
    const parsedCategory = uuidSchema.safeParse(rawCategoryId);
    if (!parsedCategory.success) {
      return NextResponse.json(
        { error: 'Invalid categoryId parameter.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    categoryId = parsedCategory.data;
  }

  let typeFilter: 'expense' | 'income' | 'transfer' | null = null;
  if (rawType) {
    const parsedType = transactionTypeSchema.safeParse(rawType);
    if (!parsedType.success) {
      return NextResponse.json(
        { error: 'Invalid type parameter. Expected expense, income, or transfer.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    typeFilter = parsedType.data;
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('currency_code, timezone')
    .eq('id', user.id)
    .maybeSingle();

  if (profileError) {
    return NextResponse.json(
      { error: 'Failed to load profile settings.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const userId = user.id;
  const currencyCode = resolveSafeCurrencyCode(profile?.currency_code);
  const timeZone = resolveSafeTimeZone(profile?.timezone);

  const filters: TransactionFilters = {
    month: month ?? undefined,
    year: year ?? undefined,
    accountId: accountId ?? undefined,
    categoryId: categoryId ?? undefined,
    type: typeFilter ?? undefined,
    q: rawQuery || undefined,
  };

  async function fetchAllTransactions(): Promise<{
    data: ExportTransactionRow[] | null;
    error: { message: string } | null;
    exceededLimit?: boolean;
  }> {
    // shortcut: buffers up to 50,000 rows in memory and rejects larger exports with 413; stream CSV if users exceed 50k rows per filter
    const allRows: ExportTransactionRow[] = [];
    let cursor: {
      occurred_at: string;
      created_at: string;
      id: string;
    } | null = null;

    while (true) {
      const remaining = MAX_EXPORT_ROWS - allRows.length;
      const isOverflowCheck = remaining === 0;
      const batchLimit = isOverflowCheck
        ? 1
        : Math.min(EXPORT_BATCH_SIZE, remaining);

      let txQuery = applyTransactionFilters(
        supabase
          .from('transactions')
          .select(
            'id, account_id, category_id, type, amount_minor, occurred_at, created_at, transfer_group_id, note'
          ),
        { userId, filters, timeZone }
      );

      if (cursor) {
        txQuery = txQuery.or(buildKeysetCursorOr(cursor));
      }

      const { data, error } = await applyTransactionSort(txQuery).limit(
        batchLimit
      );

      if (error) {
        return { data: null, error };
      }

      const batch = (data ?? []) as ExportTransactionRow[];
      if (isOverflowCheck) {
        if (batch.length > 0) {
          return { data: null, error: null, exceededLimit: true };
        }
        break;
      }

      allRows.push(...batch);

      if (batch.length < batchLimit) {
        break;
      }

      const last = batch[batch.length - 1];
      cursor = {
        occurred_at: last.occurred_at,
        created_at: last.created_at,
        id: last.id,
      };
    }

    return { data: allRows, error: null };
  }

  const [txResult, accountsResult, categoriesResult] = await Promise.all([
    fetchAllTransactions(),
    supabase.from('accounts').select('id, name').eq('user_id', user.id),
    supabase.from('categories').select('id, name'),
  ]);

  if (txResult.exceededLimit) {
    return NextResponse.json(
      {
        error:
          'Export exceeds the 50,000-row limit. Narrow your filters (for example by month or wallet) and try again.',
      },
      { status: 413, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (txResult.error || accountsResult.error || categoriesResult.error) {
    return NextResponse.json(
      { error: 'Failed to export transactions.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const exportedRows = txResult.data ?? [];
  const initialLegsByGroup = buildTransferLegsByGroup(exportedRows);
  const missingTransferGroupIds = Array.from(initialLegsByGroup.entries())
    .filter(([, legs]) => legs.length < 2)
    .map(([groupId]) => groupId);

  const legById = new Map<string, TransferLegRef>();
  for (const tx of exportedRows) {
    if (tx.transfer_group_id) {
      legById.set(tx.id, {
        id: tx.id,
        account_id: tx.account_id,
        transfer_group_id: tx.transfer_group_id,
      });
    }
  }

  for (
    let i = 0;
    i < missingTransferGroupIds.length;
    i += TRANSFER_GROUP_CHUNK_SIZE
  ) {
    const chunk = missingTransferGroupIds.slice(
      i,
      i + TRANSFER_GROUP_CHUNK_SIZE
    );
    const { data: legChunk, error: legError } = await supabase
      .from('transactions')
      .select('id, account_id, transfer_group_id')
      .eq('user_id', user.id)
      .in('transfer_group_id', chunk);

    if (legError) {
      return NextResponse.json(
        { error: 'Failed to export transactions.' },
        { status: 500, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    for (const leg of legChunk ?? []) {
      legById.set(leg.id, leg);
    }
  }

  const transferLegsByGroup = buildTransferLegsByGroup(
    Array.from(legById.values())
  );

  const walletNameById = new Map<string, string>(
    (accountsResult.data ?? []).map((wallet) => [wallet.id, wallet.name])
  );
  const categoryNameById = new Map<string, string>(
    (categoriesResult.data ?? []).map((cat) => [cat.id, cat.name])
  );

  const headerRow = formatCsvRow([
    'Date',
    'Type',
    'Direction',
    'Wallet',
    'Counterpart Wallet',
    'Category',
    'Amount',
    'Currency',
    'Budget Impact',
    'Note',
  ]);

  const dataRows = exportedRows.map((tx) => {
    const isTransfer = tx.transfer_group_id !== null;
    const displayType = isTransfer ? 'transfer' : tx.type;
    const direction = tx.type === 'income' ? 'inflow' : 'outflow';
    const walletName = walletNameById.get(tx.account_id) ?? 'Unknown wallet';
    const peer = isTransfer
      ? findTransferCounterpart(tx, transferLegsByGroup)
      : null;
    const counterpartWalletName = peer
      ? (walletNameById.get(peer.account_id) ?? 'Unknown wallet')
      : '';
    const categoryName = isTransfer
      ? 'Transfer'
      : tx.category_id
        ? (categoryNameById.get(tx.category_id) ?? 'Uncategorized')
        : 'Uncategorized';
    const budgetImpact = isTransfer
      ? 'Excluded'
      : tx.type === 'expense'
        ? 'Included'
        : 'N/A';

    return formatCsvRow([
      formatOccurredAtLocal(tx.occurred_at, timeZone),
      displayType,
      direction,
      walletName,
      counterpartWalletName,
      categoryName,
      formatMinorDecimal(tx.amount_minor),
      currencyCode,
      budgetImpact,
      tx.note ?? '',
    ]);
  });

  const csvBody = `${[headerRow, ...dataRows].join('\r\n')}\r\n`;
  const fileSuffix = month ?? year ?? 'all';

  return new Response(csvBody, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="kuenta-transactions-${fileSuffix}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
