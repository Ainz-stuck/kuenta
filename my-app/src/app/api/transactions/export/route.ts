import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/src/lib/supabase/server';
import { formatCsvRow } from '@/src/lib/csv';
import {
  DEFAULT_CURRENCY,
  escapeIlikePattern,
  formatOccurredAtLocal,
  getMonthBoundsUtcIso,
  resolveSafeTimeZone,
} from '@/src/lib/dates';
import {
  monthSchema,
  transactionTypeSchema,
} from '@/src/lib/validators/finance';
import type { TransactionType } from '@/src/types/database.types';

const uuidSchema = z.uuid();
const EXPORT_BATCH_SIZE = 1000;
const MAX_EXPORT_ROWS = 50_000;

interface ExportTransactionRow {
  id: string;
  account_id: string;
  category_id: string | null;
  type: TransactionType;
  amount_minor: number;
  occurred_at: string;
  transfer_group_id: string | null;
  note: string | null;
}

function formatMinorPlainDecimal(amountMinor: number): string {
  const minor = BigInt(Math.trunc(amountMinor));
  const negative = minor < BigInt(0);
  const abs = negative ? -minor : minor;
  const whole = abs / BigInt(100);
  const frac = (abs % BigInt(100)).toString().padStart(2, '0');
  return `${negative ? '-' : ''}${whole}.${frac}`;
}

export async function GET(request: NextRequest) {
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

  const { searchParams } = request.nextUrl;
  const rawMonth = (searchParams.get('month') ?? '').trim();
  const rawAccountId = (
    searchParams.get('accountId') ??
    searchParams.get('wallet') ??
    ''
  ).trim();
  const rawCategoryId = (searchParams.get('categoryId') ?? '').trim();
  const rawType = (searchParams.get('type') ?? '').trim();
  const rawQuery = (searchParams.get('q') ?? '').trim().slice(0, 200);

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
  const currencyCode = profile?.currency_code?.trim() || DEFAULT_CURRENCY;
  const timeZone = resolveSafeTimeZone(profile?.timezone);

  const monthBounds = month ? getMonthBoundsUtcIso(month, timeZone) : null;
  const escapedQuery = rawQuery ? escapeIlikePattern(rawQuery) : null;

  async function fetchAllTransactions(): Promise<{
    data: ExportTransactionRow[] | null;
    error: { message: string } | null;
  }> {
    const allRows: ExportTransactionRow[] = [];

    for (
      let offset = 0;
      offset < MAX_EXPORT_ROWS;
      offset += EXPORT_BATCH_SIZE
    ) {
      let txQuery = supabase
        .from('transactions')
        .select(
          'id, account_id, category_id, type, amount_minor, occurred_at, transfer_group_id, note'
        )
        .eq('user_id', userId)
        .order('occurred_at', { ascending: false })
        .order('created_at', { ascending: false })
        .order('id', { ascending: false });

      if (monthBounds) {
        txQuery = txQuery
          .gte('occurred_at', monthBounds.startIso)
          .lt('occurred_at', monthBounds.endIso);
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

      if (escapedQuery) {
        txQuery = txQuery.ilike('note', `%${escapedQuery}%`);
      }

      const { data, error } = await txQuery.range(
        offset,
        offset + EXPORT_BATCH_SIZE - 1
      );

      if (error) {
        if (error.code === 'PGRST103' && offset > 0) {
          break;
        }
        return { data: null, error };
      }

      const batch = (data ?? []) as ExportTransactionRow[];
      allRows.push(...batch);

      if (batch.length < EXPORT_BATCH_SIZE) {
        break;
      }
    }

    return { data: allRows, error: null };
  }

  const [txResult, accountsResult, categoriesResult] = await Promise.all([
    fetchAllTransactions(),
    supabase.from('accounts').select('id, name').eq('user_id', user.id),
    supabase.from('categories').select('id, name'),
  ]);

  if (txResult.error || accountsResult.error || categoriesResult.error) {
    return NextResponse.json(
      { error: 'Failed to export transactions.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }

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
    'Category',
    'Amount',
    'Currency',
    'Budget Impact',
    'Note',
  ]);

  const dataRows = (txResult.data ?? []).map((tx) => {
    const isTransfer =
      tx.transfer_group_id !== null || tx.type === 'transfer';
    const displayType = isTransfer ? 'transfer' : tx.type;
    const direction =
      tx.type === 'income'
        ? 'inflow'
        : tx.type === 'expense'
          ? 'outflow'
          : 'transfer';
    const walletName = walletNameById.get(tx.account_id) ?? 'Unknown wallet';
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
      categoryName,
      formatMinorPlainDecimal(tx.amount_minor),
      currencyCode,
      budgetImpact,
      tx.note ?? '',
    ]);
  });

  const csvBody = `${[headerRow, ...dataRows].join('\r\n')}\r\n`;
  const fileSuffix = month ?? 'all';

  return new Response(csvBody, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="kuenta-transactions-${fileSuffix}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
