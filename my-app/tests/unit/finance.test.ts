import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type * as AuthCallbackRouteModule from '../../src/app/auth/callback/route';
import type * as AuthRedirectModule from '../../src/lib/auth-redirect';
import type * as CsvModule from '../../src/lib/csv';
import type * as DatesModule from '../../src/lib/dates';
import type * as MoneyModule from '../../src/lib/money';
import type * as TransactionFiltersModule from '../../src/lib/transaction-filters';
import type * as ValidatorsModule from '../../src/lib/validators/finance';

const APP_ROOT_URL = new URL('../../', import.meta.url);

type ResolveHook = (
  specifier: string,
  context: Record<string, unknown>,
  nextResolve: (
    specifier: string,
    context?: Record<string, unknown>
  ) => { url: string }
) => { url: string };

const registerHooks = (
  nodeModule as unknown as {
    registerHooks?: (hooks: { resolve: ResolveHook }) => void;
  }
).registerHooks;

registerHooks?.({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const targetUrl = new URL(specifier.slice(2), APP_ROOT_URL);
      const targetPath = fileURLToPath(targetUrl);
      if (existsSync(`${targetPath}.ts`)) {
        return nextResolve(pathToFileURL(`${targetPath}.ts`).href, context);
      }
      if (existsSync(targetPath)) {
        return nextResolve(targetUrl.href, context);
      }
    }
    if (specifier === 'next/server' || specifier === 'next/headers') {
      return nextResolve(`${specifier}.js`, context);
    }
    return nextResolve(specifier, context);
  },
});

const { NextRequest } = (await import('next/server')) as typeof import('next/server');

const {
  parseMoneyToMinor,
  getCurrencySymbol,
  formatMinorDecimal,
  formatMoney,
  getBudgetPercent,
  getBudgetStatus,
} = (await import(
  new URL('../../src/lib/money.ts', import.meta.url).href
)) as typeof MoneyModule;

const {
  applyTransactionFilters,
  applyTransactionSort,
  buildKeysetCursorOr,
} = (await import(
  new URL('../../src/lib/transaction-filters.ts', import.meta.url).href
)) as typeof TransactionFiltersModule;

const { GET: authCallbackGet } = (await import(
  new URL('../../src/app/auth/callback/route.ts', import.meta.url).href
)) as typeof AuthCallbackRouteModule;

const {
  monthSchema,
  createAccountSchema,
  createTransactionSchema,
  createTransferSchema,
  upsertBudgetSchema,
  toFieldErrors,
} = (await import(
  new URL('../../src/lib/validators/finance.ts', import.meta.url).href
)) as typeof ValidatorsModule;

const { sanitizeCsvCell, formatCsvRow } = (await import(
  new URL('../../src/lib/csv.ts', import.meta.url).href
)) as typeof CsvModule;

const {
  DEFAULT_TIMEZONE,
  DEFAULT_CURRENCY,
  resolveSafeTimeZone,
  getCurrentMonthInTimeZone,
  shiftMonth,
  formatMonthDisplay,
  zonedMonthStartToUtcIso,
  getMonthBoundsUtcIso,
  formatOccurredAtLocal,
  formatLedgerShortDate,
  escapeIlikePattern,
} = (await import(
  new URL('../../src/lib/dates.ts', import.meta.url).href
)) as typeof DatesModule;

const { resolveSafeNextPath } = (await import(
  new URL('../../src/lib/auth-redirect.ts', import.meta.url).href
)) as typeof AuthRedirectModule;

const UUID_A = '11111111-1111-4111-8111-111111111111';
const UUID_B = '22222222-2222-4222-8222-222222222222';
const UUID_CAT = '33333333-3333-4333-8333-333333333333';

describe('parseMoneyToMinor', () => {
  it('parses valid decimal currency strings including comma-grouped thousands into exact integer minor units', () => {
    assert.equal(parseMoneyToMinor('0.1'), 10);
    assert.equal(parseMoneyToMinor('19.99'), 1999);
    assert.equal(parseMoneyToMinor('150.50'), 15050);
    assert.equal(parseMoneyToMinor('100'), 10000);
    assert.equal(parseMoneyToMinor('  42.05  '), 4205);
    assert.equal(parseMoneyToMinor('0.01'), 1);
    assert.equal(parseMoneyToMinor('1,500.00'), 150000);
    assert.equal(parseMoneyToMinor('1,000,000.5'), 100000050);
    assert.equal(parseMoneyToMinor('1000.50'), 100050);
  });

  it('supports zero only when allowZero is true', () => {
    assert.equal(parseMoneyToMinor('0', { allowZero: true }), 0);
    assert.equal(parseMoneyToMinor('0.0', { allowZero: true }), 0);
    assert.equal(parseMoneyToMinor('0.00', { allowZero: true }), 0);

    assert.throws(() => parseMoneyToMinor('0'), /greater than zero/);
    assert.throws(() => parseMoneyToMinor('0.00'), /greater than zero/);
    assert.throws(
      () => parseMoneyToMinor('0', { allowZero: false }),
      /greater than zero/
    );
  });

  it('supports negative values only when allowNegative is true', () => {
    assert.equal(parseMoneyToMinor('-10', { allowNegative: true }), -1000);
    assert.equal(parseMoneyToMinor('-0.01', { allowNegative: true }), -1);
    assert.equal(
      parseMoneyToMinor('-8,320.25', { allowNegative: true }),
      -832025
    );
    assert.equal(
      parseMoneyToMinor('-90071992547409.91', { allowNegative: true }),
      -Number.MAX_SAFE_INTEGER
    );

    assert.throws(() => parseMoneyToMinor('-10'), /greater than zero/);
    assert.throws(() => parseMoneyToMinor('-0.01'), /greater than zero/);
    assert.throws(
      () => parseMoneyToMinor('-10', { allowZero: true }),
      /cannot be negative/
    );
    assert.throws(
      () => parseMoneyToMinor('-90071992547409.92', { allowNegative: true }),
      /maximum safe integer/
    );
  });

  it('rejects invalid formats, malformed commas, >2 decimals, and unsafe integer overflows', () => {
    for (const invalid of [
      '',
      '   ',
      'abc',
      '12.345',
      '0.001',
      '+10',
      '1,2.00',
      '1,00,000',
      ',100',
      '1000,000',
      '1,000,',
      '.50',
      '10.',
      'NaN',
      'Infinity',
    ]) {
      assert.throws(
        () => parseMoneyToMinor(invalid),
        /valid decimal/,
        `expected "${invalid}" to throw`
      );
    }

    // Number.MAX_SAFE_INTEGER = 9007199254740991 -> 90071992547409.91 is max safe
    assert.equal(parseMoneyToMinor('90071992547409.91'), Number.MAX_SAFE_INTEGER);
    assert.throws(
      () => parseMoneyToMinor('90071992547409.92'),
      /maximum safe integer/
    );
    assert.throws(
      () => parseMoneyToMinor('99999999999999999.99'),
      /maximum safe integer/
    );
  });
});

describe('formatMoney', () => {
  it('formats PHP currency with ₱ symbol for positive, zero, negative, and BigInt values', () => {
    assert.equal(formatMoney(15050), '₱150.50');
    assert.equal(formatMoney(1999), '₱19.99');
    assert.equal(formatMoney(0), '₱0.00');
    assert.equal(formatMoney(-25075), '-₱250.75');
    assert.equal(
      formatMoney(BigInt('123456789012345678')),
      '₱1,234,567,890,123,456.78'
    );
    assert.equal(formatMoney(BigInt(-100)), '-₱1.00');
  });

  it('rejects non-safe-integer number inputs', () => {
    assert.throws(() => formatMoney(12.34), /safe integer/);
    assert.throws(() => formatMoney(Number.NaN), /safe integer/);
    assert.throws(
      () => formatMoney(Number.MAX_SAFE_INTEGER + 1),
      /safe integer/
    );
  });
});

describe('getBudgetPercent & getBudgetStatus', () => {
  it('computes rounded utilization percentages including boundary and zero-limit cases', () => {
    assert.equal(getBudgetPercent(0, 10000), 0);
    assert.equal(getBudgetPercent(7999, 10000), 79.99);
    assert.equal(getBudgetPercent(8000, 10000), 80);
    assert.equal(getBudgetPercent(9999, 10000), 99.99);
    assert.equal(getBudgetPercent(10000, 10000), 100);
    assert.equal(getBudgetPercent(12000, 10000), 120);
    assert.equal(getBudgetPercent(0, 0), 0);
    assert.equal(getBudgetPercent(500, 0), 100);
    assert.equal(getBudgetPercent(-100, 10000), 0);
  });

  it('evaluates budget statuses accurately at default 80%, custom threshold, and zero limit', () => {
    assert.equal(getBudgetStatus(0, 10000), 'ok');
    assert.equal(getBudgetStatus(7999, 10000), 'ok');
    assert.equal(getBudgetStatus(8000, 10000), 'warning');
    assert.equal(getBudgetStatus(9999, 10000), 'warning');
    assert.equal(getBudgetStatus(10000, 10000), 'exceeded');
    assert.equal(getBudgetStatus(12000, 10000), 'exceeded');

    // Custom threshold (e.g. 50% and 95%)
    assert.equal(getBudgetStatus(4999, 10000, 50), 'ok');
    assert.equal(getBudgetStatus(5000, 10000, 50), 'warning');
    assert.equal(getBudgetStatus(9499, 10000, 95), 'ok');
    assert.equal(getBudgetStatus(9500, 10000, 95), 'warning');
    assert.equal(getBudgetStatus(10000, 10000, 95), 'exceeded');

    // Zero limit
    assert.equal(getBudgetStatus(0, 0), 'ok');
    assert.equal(getBudgetStatus(1, 0), 'exceeded');
  });
});

describe('finance.ts Zod schemas', () => {
  it('validates monthSchema YYYY-MM format', () => {
    assert.equal(monthSchema.safeParse('2026-01').success, true);
    assert.equal(monthSchema.safeParse('2026-12').success, true);
    assert.equal(monthSchema.safeParse('2026-00').success, false);
    assert.equal(monthSchema.safeParse('2026-13').success, false);
    assert.equal(monthSchema.safeParse('2026-1').success, false);
    assert.equal(monthSchema.safeParse('26-04').success, false);
    assert.equal(monthSchema.safeParse('2026-04-01').success, false);
  });

  it('validates createAccountSchema', () => {
    const valid = createAccountSchema.safeParse({
      name: '  GCash  ',
      type: 'e_wallet',
    });
    assert.equal(valid.success, true);
    if (valid.success) {
      assert.equal(valid.data.name, 'GCash');
      assert.equal(valid.data.initial_balance_minor, 0);
    }

    assert.equal(
      createAccountSchema.safeParse({
        name: 'Credit Card',
        type: 'credit_card',
        initial_balance_minor: -50000,
      }).success,
      true
    );

    assert.equal(
      createAccountSchema.safeParse({ name: '   ', type: 'cash' }).success,
      false
    );
    assert.equal(
      createAccountSchema.safeParse({ name: 'Crypto', type: 'crypto' }).success,
      false
    );
    assert.equal(
      createAccountSchema.safeParse({
        name: 'Bank',
        type: 'bank',
        initial_balance_minor: 12.5,
      }).success,
      false
    );
  });

  it('validates createTransactionSchema', () => {
    const valid = createTransactionSchema.safeParse({
      account_id: UUID_A,
      category_id: UUID_CAT,
      type: 'expense',
      amount_minor: 15050,
      occurred_at: '2026-04-15T12:00:00+08:00',
      note: 'Lunch',
    });
    assert.equal(valid.success, true);

    // Rejects transfer type (must use createTransferSchema), zero/negative amount, invalid UUID
    assert.equal(
      createTransactionSchema.safeParse({
        account_id: UUID_A,
        type: 'transfer',
        amount_minor: 1000,
      }).success,
      false
    );
    assert.equal(
      createTransactionSchema.safeParse({
        account_id: UUID_A,
        type: 'expense',
        amount_minor: 0,
      }).success,
      false
    );
    assert.equal(
      createTransactionSchema.safeParse({
        account_id: UUID_A,
        type: 'income',
        amount_minor: -100,
      }).success,
      false
    );
    assert.equal(
      createTransactionSchema.safeParse({
        account_id: 'not-a-uuid',
        type: 'expense',
        amount_minor: 100,
      }).success,
      false
    );
  });

  it('validates createTransferSchema and rejects same-account transfers', () => {
    const valid = createTransferSchema.safeParse({
      from_account_id: UUID_A,
      to_account_id: UUID_B,
      amount_minor: 25000,
      note: 'Top up GCash',
    });
    assert.equal(valid.success, true);

    const sameAccount = createTransferSchema.safeParse({
      from_account_id: UUID_A,
      to_account_id: UUID_A,
      amount_minor: 25000,
    });
    assert.equal(sameAccount.success, false);
    if (!sameAccount.success) {
      assert.match(
        sameAccount.error.issues[0]?.message ?? '',
        /must be different/
      );
      assert.deepEqual(sameAccount.error.issues[0]?.path, ['to_account_id']);
    }

    assert.equal(
      createTransferSchema.safeParse({
        from_account_id: UUID_A,
        to_account_id: UUID_B,
        amount_minor: 0,
      }).success,
      false
    );
  });

  it('validates upsertBudgetSchema bounds and defaults', () => {
    const withDefault = upsertBudgetSchema.safeParse({
      category_id: UUID_CAT,
      month: '2026-04',
      limit_minor: 500000,
    });
    assert.equal(withDefault.success, true);
    if (withDefault.success) {
      assert.equal(withDefault.data.alert_threshold_pct, 80);
    }

    assert.equal(
      upsertBudgetSchema.safeParse({
        category_id: UUID_CAT,
        month: '2026-04',
        limit_minor: 1,
        alert_threshold_pct: 1,
      }).success,
      true
    );
    assert.equal(
      upsertBudgetSchema.safeParse({
        category_id: UUID_CAT,
        month: '2026-04',
        limit_minor: 1,
        alert_threshold_pct: 100,
      }).success,
      true
    );

    assert.equal(
      upsertBudgetSchema.safeParse({
        category_id: UUID_CAT,
        month: '2026-04',
        limit_minor: 500000,
        alert_threshold_pct: 0,
      }).success,
      false
    );
    assert.equal(
      upsertBudgetSchema.safeParse({
        category_id: UUID_CAT,
        month: '2026-04',
        limit_minor: 500000,
        alert_threshold_pct: 101,
      }).success,
      false
    );
    assert.equal(
      upsertBudgetSchema.safeParse({
        category_id: UUID_CAT,
        month: '2026-04',
        limit_minor: 0,
        alert_threshold_pct: 80,
      }).success,
      false
    );
  });
});

describe('csv.ts sanitization and RFC-4180 formatting', () => {
  it('leaves safe plain cells untouched', () => {
    assert.equal(sanitizeCsvCell('Groceries'), 'Groceries');
    assert.equal(sanitizeCsvCell('150.50'), '150.50');
    assert.equal(sanitizeCsvCell(''), '');
  });

  it('applies RFC-4180 quoting for commas, double quotes, LF, and CRLF', () => {
    assert.equal(sanitizeCsvCell('Food, Dining'), '"Food, Dining"');
    assert.equal(sanitizeCsvCell('He said "hi"'), '"He said ""hi"""');
    assert.equal(sanitizeCsvCell('Line 1\nLine 2'), '"Line 1\nLine 2"');
    assert.equal(sanitizeCsvCell('Line 1\r\nLine 2'), '"Line 1\r\nLine 2"');
  });

  it('neutralizes spreadsheet formula-injection prefixes (=, +, -, @, \\t, \\r)', () => {
    assert.equal(sanitizeCsvCell('=SUM(A1:A10)'), "'=SUM(A1:A10)");
    assert.equal(sanitizeCsvCell('+1+2'), "'+1+2");
    assert.equal(sanitizeCsvCell('-100.00'), "'-100.00");
    assert.equal(sanitizeCsvCell('@cmd'), "'@cmd");
    assert.equal(sanitizeCsvCell('\tindented'), "'\tindented");
    assert.equal(sanitizeCsvCell('\rleading-cr'), "\"'\rleading-cr\"");
    assert.equal(
      sanitizeCsvCell('=HYPERLINK("https://evil.test","click")'),
      "\"'=HYPERLINK(\"\"https://evil.test\"\",\"\"click\"\")\""
    );
  });

  it('formats complete CSV rows consistently', () => {
    assert.equal(
      formatCsvRow([
        '2026-04-15 12:00',
        'expense',
        'GCash',
        'Food, Dining',
        '150.50',
        '=CMD()',
      ]),
      '2026-04-15 12:00,expense,GCash,"Food, Dining",150.50,\'=CMD()'
    );
  });
});

describe('toFieldErrors', () => {
  it('filters out undefined entries and preserves string arrays', () => {
    assert.deepEqual(
      toFieldErrors({
        name: ['Account name is required'],
        note: undefined,
        amount_minor: ['Amount must be greater than zero'],
      }),
      {
        name: ['Account name is required'],
        amount_minor: ['Amount must be greater than zero'],
      }
    );
  });
});

describe('dates.ts timezone and month utilities', () => {
  it('exposes defaults and resolves safe timezones', () => {
    assert.equal(DEFAULT_TIMEZONE, 'Asia/Manila');
    assert.equal(DEFAULT_CURRENCY, 'PHP');
    assert.equal(resolveSafeTimeZone('Asia/Manila'), 'Asia/Manila');
    assert.equal(resolveSafeTimeZone('  UTC  '), 'UTC');
    assert.equal(resolveSafeTimeZone('America/New_York'), 'America/New_York');
    assert.equal(resolveSafeTimeZone(null), 'Asia/Manila');
    assert.equal(resolveSafeTimeZone(undefined), 'Asia/Manila');
    assert.equal(resolveSafeTimeZone('   '), 'Asia/Manila');
    assert.equal(resolveSafeTimeZone('Mars/Olympus_Mons'), 'Asia/Manila');
  });

  it('returns YYYY-MM for getCurrentMonthInTimeZone', () => {
    assert.match(getCurrentMonthInTimeZone('Asia/Manila'), /^\d{4}-(0[1-9]|1[0-2])$/);
    assert.match(getCurrentMonthInTimeZone('Invalid/Zone'), /^\d{4}-(0[1-9]|1[0-2])$/);
  });

  it('shifts months accurately across year boundaries', () => {
    assert.equal(shiftMonth('2026-04', -1), '2026-03');
    assert.equal(shiftMonth('2026-04', 1), '2026-05');
    assert.equal(shiftMonth('2026-01', -1), '2025-12');
    assert.equal(shiftMonth('2026-12', 1), '2027-01');
    assert.equal(shiftMonth('2026-04', -5), '2025-11');
  });

  it('formats month labels in long, short, and yearless short styles', () => {
    assert.equal(formatMonthDisplay('2026-04'), 'April 2026');
    assert.equal(formatMonthDisplay('2026-04', 'long'), 'April 2026');
    assert.equal(formatMonthDisplay('2026-04', 'short'), 'Apr 2026');
    assert.equal(formatMonthDisplay('2026-04', 'short', false), 'Apr');
  });

  it('computes exact UTC bounds for Asia/Manila, leap-year Feb 2024, and Dec->Jan rollover', () => {
    assert.equal(
      zonedMonthStartToUtcIso(2026, 4, 'Asia/Manila'),
      '2026-03-31T16:00:00.000Z'
    );
    assert.deepEqual(getMonthBoundsUtcIso('2026-04', 'Asia/Manila'), {
      startIso: '2026-03-31T16:00:00.000Z',
      endIso: '2026-04-30T16:00:00.000Z',
    });
    assert.deepEqual(getMonthBoundsUtcIso('2024-02', 'Asia/Manila'), {
      startIso: '2024-01-31T16:00:00.000Z',
      endIso: '2024-02-29T16:00:00.000Z',
    });
    assert.deepEqual(getMonthBoundsUtcIso('2026-12', 'Asia/Manila'), {
      startIso: '2026-11-30T16:00:00.000Z',
      endIso: '2026-12-31T16:00:00.000Z',
    });
  });

  it('formats timestamps in local timezone and escapes ILIKE wildcards', () => {
    assert.equal(
      formatOccurredAtLocal('2026-04-15T04:30:00.000Z', 'Asia/Manila'),
      '2026-04-15 12:30'
    );
    assert.equal(
      formatLedgerShortDate('2026-04-15T04:30:00.000Z', 'Asia/Manila'),
      'Apr 15'
    );
    assert.equal(
      escapeIlikePattern('100%_off\\deal'),
      '100\\%\\_off\\\\deal'
    );
  });
});

describe('auth-redirect.ts resolveSafeNextPath', () => {
  it('allows safe relative paths', () => {
    assert.equal(resolveSafeNextPath('/dashboard'), '/dashboard');
    assert.equal(
      resolveSafeNextPath('/transactions?month=2026-04'),
      '/transactions?month=2026-04'
    );
    assert.equal(resolveSafeNextPath('/budgets'), '/budgets');
  });

  it('falls back to /dashboard for missing, protocol-relative, external, or backslash paths', () => {
    for (const unsafe of [
      null,
      '',
      'dashboard',
      'https://evil.example/dashboard',
      '//evil.example/dashboard',
      '/\\evil.example',
      '\\/evil.example',
      '/\t/evil.com',
      '/\n/evil.com',
      '/\r/evil.com',
      '/dashboard\n',
      'javascript:alert(1)',
    ]) {
      assert.equal(
        resolveSafeNextPath(unsafe),
        '/dashboard',
        `expected "${String(unsafe)}" to fall back to /dashboard`
      );
    }
  });
});

describe('getCurrencySymbol & formatMinorDecimal', () => {
  it('resolves narrow currency symbols and falls back safely on invalid codes', () => {
    assert.equal(getCurrencySymbol(), '₱');
    assert.equal(getCurrencySymbol('PHP', 'en-PH'), '₱');
    assert.equal(getCurrencySymbol('USD', 'en-PH'), '$');
    assert.equal(getCurrencySymbol('EUR', 'en-PH'), '€');
    assert.equal(getCurrencySymbol('INVALID'), 'INVALID');
    assert.equal(getCurrencySymbol(''), '');
  });

  it('formats minor units as exact plain decimals for positive, zero, negative, and BigInt inputs', () => {
    assert.equal(formatMinorDecimal(0), '0.00');
    assert.equal(formatMinorDecimal(-0), '0.00');
    assert.equal(formatMinorDecimal(1), '0.01');
    assert.equal(formatMinorDecimal(-1), '-0.01');
    assert.equal(formatMinorDecimal(-50), '-0.50');
    assert.equal(formatMinorDecimal(15050), '150.50');
    assert.equal(formatMinorDecimal(-832025), '-8320.25');
    assert.equal(
      formatMinorDecimal(BigInt('123456789012345678')),
      '1234567890123456.78'
    );
    assert.equal(formatMinorDecimal(BigInt(-100)), '-1.00');
    assert.throws(() => formatMinorDecimal(12.34), /safe integer/);
    assert.throws(
      () => formatMinorDecimal(Number.MAX_SAFE_INTEGER + 1),
      /safe integer/
    );
  });
});

describe('transaction-filters.ts query builders', () => {
  type RecordedCall = [string, ...unknown[]];

  function createQueryRecorder() {
    const calls: RecordedCall[] = [];
    const query = {
      eq(col: string, val: string) {
        calls.push(['eq', col, val]);
        return query;
      },
      gte(col: string, val: string) {
        calls.push(['gte', col, val]);
        return query;
      },
      lt(col: string, val: string) {
        calls.push(['lt', col, val]);
        return query;
      },
      is(col: string, val: null) {
        calls.push(['is', col, val]);
        return query;
      },
      not(col: string, op: string, val: null) {
        calls.push(['not', col, op, val]);
        return query;
      },
      ilike(col: string, pattern: string) {
        calls.push(['ilike', col, pattern]);
        return query;
      },
      order(col: string, opts: { ascending: boolean }) {
        calls.push(['order', col, opts]);
        return query;
      },
    };
    return { calls, query };
  }

  it('applies user_id, timezone-aware month bounds, account, category, type, and escaped note search', () => {
    const { calls, query } = createQueryRecorder();
    applyTransactionFilters(query, {
      userId: UUID_A,
      timeZone: 'Asia/Manila',
      filters: {
        month: '2026-04',
        accountId: UUID_B,
        categoryId: UUID_CAT,
        type: 'expense',
        q: '100%_off\\deal',
      },
    });

    assert.deepEqual(calls, [
      ['eq', 'user_id', UUID_A],
      ['gte', 'occurred_at', '2026-03-31T16:00:00.000Z'],
      ['lt', 'occurred_at', '2026-04-30T16:00:00.000Z'],
      ['eq', 'account_id', UUID_B],
      ['eq', 'category_id', UUID_CAT],
      ['eq', 'type', 'expense'],
      ['is', 'transfer_group_id', null],
      ['ilike', 'note', '%100\\%\\_off\\\\deal%'],
    ]);
  });

  it('handles transfer, income, and empty filters distinctly without .or() collisions', () => {
    const transferRec = createQueryRecorder();
    applyTransactionFilters(transferRec.query, {
      userId: UUID_A,
      timeZone: 'Asia/Manila',
      filters: { type: 'transfer' },
    });
    assert.deepEqual(transferRec.calls, [
      ['eq', 'user_id', UUID_A],
      ['not', 'transfer_group_id', 'is', null],
    ]);

    const incomeRec = createQueryRecorder();
    applyTransactionFilters(incomeRec.query, {
      userId: UUID_A,
      timeZone: 'Asia/Manila',
      filters: { type: 'income' },
    });
    assert.deepEqual(incomeRec.calls, [
      ['eq', 'user_id', UUID_A],
      ['eq', 'type', 'income'],
      ['is', 'transfer_group_id', null],
    ]);

    const emptyRec = createQueryRecorder();
    applyTransactionFilters(emptyRec.query, {
      userId: UUID_A,
      timeZone: 'Asia/Manila',
      filters: {},
    });
    assert.deepEqual(emptyRec.calls, [['eq', 'user_id', UUID_A]]);
  });

  it('chains deterministic 3-column DESC sort and builds PostgREST keyset cursor OR clause', () => {
    const { calls, query } = createQueryRecorder();
    applyTransactionSort(query);
    assert.deepEqual(calls, [
      ['order', 'occurred_at', { ascending: false }],
      ['order', 'created_at', { ascending: false }],
      ['order', 'id', { ascending: false }],
    ]);

    const clause = buildKeysetCursorOr({
      occurred_at: '2026-04-15T04:00:00+00:00',
      created_at: '2026-04-15T04:01:02.123456+00:00',
      id: UUID_A,
    });
    assert.equal(
      clause,
      `occurred_at.lt."2026-04-15T04:00:00+00:00",and(occurred_at.eq."2026-04-15T04:00:00+00:00",created_at.lt."2026-04-15T04:01:02.123456+00:00"),and(occurred_at.eq."2026-04-15T04:00:00+00:00",created_at.eq."2026-04-15T04:01:02.123456+00:00",id.lt."${UUID_A}")`
    );
  });
});

describe('auth/callback reverse-proxy redirect origin resolution', () => {
  async function invokeCallback(
    url: string,
    headers: Record<string, string>,
    nodeEnv: string
  ): Promise<string | null> {
    const env = process.env as Record<string, string | undefined>;
    const previousNodeEnv = env.NODE_ENV;
    env.NODE_ENV = nodeEnv;
    try {
      const req = new NextRequest(url, { headers });
      const res = await authCallbackGet(req);
      assert.equal(res.status, 307);
      return res.headers.get('location');
    } finally {
      if (previousNodeEnv === undefined) {
        delete env.NODE_ENV;
      } else {
        env.NODE_ENV = previousNodeEnv;
      }
    }
  }

  it('ignores x-forwarded-host in development and uses request origin', async () => {
    const location = await invokeCallback(
      'http://localhost:3000/auth/callback',
      { 'x-forwarded-host': 'kuenta.example.com', 'x-forwarded-proto': 'https' },
      'development'
    );
    assert.equal(
      location,
      'http://localhost:3000/login?error=auth_callback_failed'
    );
  });

  it('respects x-forwarded-host and defaults x-forwarded-proto to https outside development', async () => {
    const defaultHttps = await invokeCallback(
      'http://127.0.0.1:3000/auth/callback',
      { 'x-forwarded-host': 'kuenta.example.com' },
      'production'
    );
    assert.equal(
      defaultHttps,
      'https://kuenta.example.com/login?error=auth_callback_failed'
    );

    const explicitHttpProxyChain = await invokeCallback(
      'http://127.0.0.1:3000/auth/callback',
      {
        'x-forwarded-host': 'staging.example.com:8443, internal.proxy',
        'x-forwarded-proto': 'http, https',
      },
      'production'
    );
    assert.equal(
      explicitHttpProxyChain,
      'http://staging.example.com:8443/login?error=auth_callback_failed'
    );
  });

  it('falls back to request origin when x-forwarded-host is absent or malformed', async () => {
    const noHeader = await invokeCallback(
      'https://kuenta.example.com/auth/callback',
      {},
      'production'
    );
    assert.equal(
      noHeader,
      'https://kuenta.example.com/login?error=auth_callback_failed'
    );

    for (const badHost of [
      'evil.example/phish',
      'user@evil.example',
      'evil.example?x=1',
      '   ',
    ]) {
      const location = await invokeCallback(
        'https://kuenta.example.com/auth/callback',
        { 'x-forwarded-host': badHost, 'x-forwarded-proto': 'javascript' },
        'production'
      );
      assert.equal(
        location,
        'https://kuenta.example.com/login?error=auth_callback_failed',
        `expected malformed host "${badHost}" to fall back to request origin`
      );
    }
  });
});
