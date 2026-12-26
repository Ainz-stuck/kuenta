import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/src/lib/supabase/server';
import { formatCsvRow } from '@/src/lib/csv';
import {
  monthSchema,
  transactionTypeSchema,
} from '@/src/lib/validators/finance';

const uuidSchema = z.uuid();
const DEFAULT_TIMEZONE = 'Asia/Manila';
const DEFAULT_CURRENCY = 'PHP';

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

/**
 * Converts a wall-clock YYYY-MM-01 00:00:00 in an IANA timezone to its exact UTC ISO timestamp.
 */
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
  const offset1 = asUtc1 - utcGuess;
  const candidate = utcGuess - offset1;

  const p2 = getZonedDateParts(candidate, timeZone);
  const asUtc2 = Date.UTC(
    p2.year,
    p2.month - 1,
    p2.day,
    p2.hour,
    p2.minute,
    p2.second
  );
  const offset2 = asUtc2 - candidate;

  return new Date(utcGuess - offset2).toISOString();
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

function formatOccurredAtLocal(isoTimestamp: string, timeZone: string): string {
  const instantMs = Date.parse(isoTimestamp);
  if (Number.isNaN(instantMs)) {
    return isoTimestamp;
  }
  const p = getZonedDateParts(instantMs, timeZone);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)}`;
}

function formatMinorPlainDecimal(amountMinor: number): string {
  const minor = BigInt(Math.trunc(amountMinor));
  const negative = minor < BigInt(0);
  const abs = negative ? -minor : minor;
  const whole = abs / BigInt(100);
  const frac = (abs % BigInt(100)).toString().padStart(2, '0');
  return `${negative ? '-' : ''}${whole}.${frac}`;
}

function escapeIlikePattern(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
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

  const currencyCode = profile?.currency_code?.trim() || DEFAULT_CURRENCY;
  const timeZone = resolveSafeTimeZone(profile?.timezone);

  let txQuery = supabase
    .from('transactions')
    .select(
      'id, account_id, category_id, type, amount_minor, occurred_at, transfer_group_id, note'
    )
    .eq('user_id', user.id)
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

  if (rawQuery) {
    txQuery = txQuery.ilike('note', `%${escapeIlikePattern(rawQuery)}%`);
  }

  const [txResult, accountsResult, categoriesResult] = await Promise.all([
    txQuery,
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
