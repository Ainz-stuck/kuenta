import {
  escapeIlikePattern,
  getMonthBoundsUtcIso,
  zonedMonthStartToUtcIso,
} from '@/src/lib/dates';
import type { TransactionType } from '@/src/types/database.types';

const YEAR_KEY_REGEX = /^\d{4}$/;

export interface TransactionFilters {
  month?: string;
  year?: string;
  accountId?: string;
  categoryId?: string;
  type?: TransactionType;
  q?: string;
}

export function applyTransactionFilters<
  T extends {
    eq: (col: string, val: string) => T;
    gte: (col: string, val: string) => T;
    lt: (col: string, val: string) => T;
    is: (col: string, val: null) => T;
    not: (col: string, op: string, val: null) => T;
    ilike: (col: string, pattern: string) => T;
  },
>(
  baseQuery: T,
  opts: { userId: string; filters: TransactionFilters; timeZone: string }
): T {
  const { userId, filters, timeZone } = opts;
  let query = baseQuery.eq('user_id', userId);

  if (filters.month) {
    const { startIso, endIso } = getMonthBoundsUtcIso(filters.month, timeZone);
    query = query.gte('occurred_at', startIso).lt('occurred_at', endIso);
  } else if (filters.year && YEAR_KEY_REGEX.test(filters.year)) {
    const yearNum = Number.parseInt(filters.year, 10);
    const startIso = zonedMonthStartToUtcIso(yearNum, 1, timeZone);
    const endIso = zonedMonthStartToUtcIso(yearNum + 1, 1, timeZone);
    query = query.gte('occurred_at', startIso).lt('occurred_at', endIso);
  }

  if (filters.accountId) {
    query = query.eq('account_id', filters.accountId);
  }

  if (filters.categoryId) {
    query = query.eq('category_id', filters.categoryId);
  }

  if (filters.type === 'transfer') {
    query = query.not('transfer_group_id', 'is', null);
  } else if (filters.type === 'expense') {
    query = query.eq('type', 'expense').is('transfer_group_id', null);
  } else if (filters.type === 'income') {
    query = query.eq('type', 'income').is('transfer_group_id', null);
  }

  if (filters.q) {
    const escaped = escapeIlikePattern(filters.q);
    query = query.ilike('note', `%${escaped}%`);
  }

  return query;
}

export function applyTransactionSort<
  T extends { order: (col: string, opts: { ascending: boolean }) => T },
>(query: T): T {
  return query
    .order('occurred_at', { ascending: false })
    .order('created_at', { ascending: false })
    .order('id', { ascending: false });
}

export function buildKeysetCursorOr(cursor: {
  occurred_at: string;
  created_at: string;
  id: string;
}): string {
  const { occurred_at: o, created_at: c, id } = cursor;
  return `occurred_at.lt."${o}",and(occurred_at.eq."${o}",created_at.lt."${c}"),and(occurred_at.eq."${o}",created_at.eq."${c}",id.lt."${id}")`;
}
