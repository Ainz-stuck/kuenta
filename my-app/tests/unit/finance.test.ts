import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type * as AuthRedirectModule from '../../src/lib/auth-redirect';
import type * as CsvModule from '../../src/lib/csv';
import type * as DatesModule from '../../src/lib/dates';
import type * as MoneyModule from '../../src/lib/money';
import type * as ValidatorsModule from '../../src/lib/validators/finance';

const {
  parseMoneyToMinor,
  formatMoney,
  getBudgetPercent,
  getBudgetStatus,
} = (await import(
  new URL('../../src/lib/money.ts', import.meta.url).href
)) as typeof MoneyModule;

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
