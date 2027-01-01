import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockExchangeCodeForSession = vi.fn();
const mockVerifyOtp = vi.fn();

vi.mock('@/src/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      exchangeCodeForSession: mockExchangeCodeForSession,
      verifyOtp: mockVerifyOtp,
    },
  })),
}));

import { GET as authCallbackGet } from '@/src/app/auth/callback/route';
import { resolveSafeNextPath } from '@/src/lib/auth-redirect';
import { formatCsvRow, sanitizeCsvCell } from '@/src/lib/csv';
import {
  COMMON_TIMEZONES,
  DEFAULT_CURRENCY,
  DEFAULT_TIMEZONE,
  escapeIlikePattern,
  formatDateTimeLocalInTimeZone,
  formatLedgerShortDate,
  formatMonthDisplay,
  formatOccurredAtLocal,
  getCurrentMonthInTimeZone,
  getMonthBoundsUtcIso,
  resolveSafeTimeZone,
  shiftMonth,
  zonedDateTimeLocalToUtcIso,
  zonedMonthStartToUtcIso,
} from '@/src/lib/dates';
import { mapDbError } from '@/src/lib/db-errors';
import {
  formatMinorDecimal,
  formatMoney,
  getBudgetPercent,
  getBudgetStatus,
  getCurrencySymbol,
  MAX_MONETARY_MINOR,
  parseMoneyToMinor,
  resolveSafeCurrencyCode,
  SUPPORTED_CURRENCIES,
} from '@/src/lib/money';
import {
  applyTransactionFilters,
  applyTransactionSort,
  buildKeysetCursorOr,
} from '@/src/lib/transaction-filters';
import {
  buildTransferLegsByGroup,
  findTransferCounterpart,
  resolveTransferTitle,
} from '@/src/lib/transfer-helpers';
import {
  buildSelectableWallets,
  pickAlternativeWalletId,
} from '@/src/lib/wallet-select-helpers';
import {
  createAccountSchema,
  createCategorySchema,
  createTransactionSchema,
  createTransferSchema,
  monthSchema,
  renameAccountSchema,
  toFieldErrors,
  updateCategorySchema,
  updateProfileSchema,
  updateTransactionSchema,
  updateTransferSchema,
  upsertBudgetSchema,
} from '@/src/lib/validators/finance';

const UUID_A = '11111111-1111-4111-8111-111111111111';
const UUID_B = '22222222-2222-4222-8222-222222222222';
const UUID_CAT = '33333333-3333-4333-8333-333333333333';
const UUID_TX = '44444444-4444-4444-8444-444444444444';
const UUID_GROUP = '55555555-5555-4555-8555-555555555555';

afterEach(() => {
  vi.restoreAllMocks();
  mockExchangeCodeForSession.mockReset();
  mockVerifyOtp.mockReset();
});

describe('parseMoneyToMinor & MAX_MONETARY_MINOR', () => {
  it('parses valid decimal currency strings including comma-grouped thousands into exact integer minor units', () => {
    expect(parseMoneyToMinor('0.1')).toBe(10);
    expect(parseMoneyToMinor('19.99')).toBe(1999);
    expect(parseMoneyToMinor('150.50')).toBe(15050);
    expect(parseMoneyToMinor('100')).toBe(10000);
    expect(parseMoneyToMinor('  42.05  ')).toBe(4205);
    expect(parseMoneyToMinor('0.01')).toBe(1);
    expect(parseMoneyToMinor('1,500.00')).toBe(150000);
    expect(parseMoneyToMinor('1,000,000.5')).toBe(100000050);
    expect(parseMoneyToMinor('1000.50')).toBe(100050);
  });

  it('supports zero only when allowZero is true', () => {
    expect(parseMoneyToMinor('0', { allowZero: true })).toBe(0);
    expect(parseMoneyToMinor('0.0', { allowZero: true })).toBe(0);
    expect(parseMoneyToMinor('0.00', { allowZero: true })).toBe(0);

    expect(() => parseMoneyToMinor('0')).toThrow(/greater than zero/);
    expect(() => parseMoneyToMinor('0.00')).toThrow(/greater than zero/);
    expect(() => parseMoneyToMinor('0', { allowZero: false })).toThrow(
      /greater than zero/
    );
  });

  it('supports negative values only when allowNegative is true and enforces MAX_MONETARY_MINOR ceiling', () => {
    expect(MAX_MONETARY_MINOR).toBe(1_000_000_000_000);
    expect(parseMoneyToMinor('-10', { allowNegative: true })).toBe(-1000);
    expect(parseMoneyToMinor('-0.01', { allowNegative: true })).toBe(-1);
    expect(parseMoneyToMinor('-8,320.25', { allowNegative: true })).toBe(
      -832025
    );
    expect(parseMoneyToMinor('10000000000.00')).toBe(MAX_MONETARY_MINOR);
    expect(
      parseMoneyToMinor('-10000000000.00', { allowNegative: true })
    ).toBe(-MAX_MONETARY_MINOR);

    expect(() => parseMoneyToMinor('-10')).toThrow(/greater than zero/);
    expect(() => parseMoneyToMinor('-0.01')).toThrow(/greater than zero/);
    expect(() => parseMoneyToMinor('-10', { allowZero: true })).toThrow(
      /cannot be negative/
    );
    expect(() => parseMoneyToMinor('10000000000.01')).toThrow();
    expect(() =>
      parseMoneyToMinor('-10000000000.01', { allowNegative: true })
    ).toThrow();
    expect(() => parseMoneyToMinor('99999999999999999.99')).toThrow();
  });

  it('rejects invalid formats, malformed commas, and >2 decimals', () => {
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
      expect(() => parseMoneyToMinor(invalid)).toThrow(/valid decimal/);
    }
  });
});

describe('resolveSafeCurrencyCode & formatMoney', () => {
  it('resolves supported currency codes case-insensitively and falls back to PHP', () => {
    expect(SUPPORTED_CURRENCIES.length).toBe(10);
    expect(resolveSafeCurrencyCode('PHP')).toBe('PHP');
    expect(resolveSafeCurrencyCode('  usd  ')).toBe('USD');
    expect(resolveSafeCurrencyCode('sgd')).toBe('SGD');
    expect(resolveSafeCurrencyCode('EUR')).toBe('EUR');
    expect(resolveSafeCurrencyCode(null)).toBe('PHP');
    expect(resolveSafeCurrencyCode(undefined)).toBe('PHP');
    expect(resolveSafeCurrencyCode('')).toBe('PHP');
    expect(resolveSafeCurrencyCode('JPY')).toBe('PHP');
    expect(resolveSafeCurrencyCode('INVALID')).toBe('PHP');
    expect(resolveSafeCurrencyCode('123')).toBe('PHP');
  });

  it('formats PHP currency with ₱ symbol for positive, zero, negative, and BigInt values', () => {
    expect(formatMoney(15050)).toBe('₱150.50');
    expect(formatMoney(1999)).toBe('₱19.99');
    expect(formatMoney(0)).toBe('₱0.00');
    expect(formatMoney(-25075)).toBe('-₱250.75');
    expect(formatMoney(BigInt('123456789012345678'))).toBe(
      '₱1,234,567,890,123,456.78'
    );
    expect(formatMoney(BigInt(-100))).toBe('-₱1.00');
  });

  it('falls back safely to PHP when formatMoney receives an invalid currency code', () => {
    expect(formatMoney(15050, 'INVALID')).toBe('₱150.50');
    expect(formatMoney(15050, '   ')).toBe('₱150.50');
    expect(formatMoney(15050, '123')).toBe('₱150.50');
  });

  it('rejects non-safe-integer number inputs', () => {
    expect(() => formatMoney(12.34)).toThrow(/safe integer/);
    expect(() => formatMoney(Number.NaN)).toThrow(/safe integer/);
    expect(() => formatMoney(Number.MAX_SAFE_INTEGER + 1)).toThrow(
      /safe integer/
    );
  });
});

describe('getBudgetPercent & getBudgetStatus', () => {
  it('computes rounded utilization percentages including boundary and zero-limit cases', () => {
    expect(getBudgetPercent(0, 10000)).toBe(0);
    expect(getBudgetPercent(7999, 10000)).toBe(79.99);
    expect(getBudgetPercent(8000, 10000)).toBe(80);
    expect(getBudgetPercent(9999, 10000)).toBe(99.99);
    expect(getBudgetPercent(10000, 10000)).toBe(100);
    expect(getBudgetPercent(12000, 10000)).toBe(120);
    expect(getBudgetPercent(0, 0)).toBe(0);
    expect(getBudgetPercent(500, 0)).toBe(100);
    expect(getBudgetPercent(-100, 10000)).toBe(0);
  });

  it('evaluates budget statuses accurately at default 80%, custom threshold, and zero limit', () => {
    expect(getBudgetStatus(0, 10000)).toBe('ok');
    expect(getBudgetStatus(7999, 10000)).toBe('ok');
    expect(getBudgetStatus(8000, 10000)).toBe('warning');
    expect(getBudgetStatus(9999, 10000)).toBe('warning');
    expect(getBudgetStatus(10000, 10000)).toBe('exceeded');
    expect(getBudgetStatus(12000, 10000)).toBe('exceeded');

    expect(getBudgetStatus(4999, 10000, 50)).toBe('ok');
    expect(getBudgetStatus(5000, 10000, 50)).toBe('warning');
    expect(getBudgetStatus(9499, 10000, 95)).toBe('ok');
    expect(getBudgetStatus(9500, 10000, 95)).toBe('warning');
    expect(getBudgetStatus(10000, 10000, 95)).toBe('exceeded');

    expect(getBudgetStatus(0, 0)).toBe('ok');
    expect(getBudgetStatus(1, 0)).toBe('exceeded');
  });
});

describe('finance.ts Zod schemas', () => {
  it('validates monthSchema YYYY-MM format', () => {
    expect(monthSchema.safeParse('2026-01').success).toBe(true);
    expect(monthSchema.safeParse('2026-12').success).toBe(true);
    expect(monthSchema.safeParse('2026-00').success).toBe(false);
    expect(monthSchema.safeParse('2026-13').success).toBe(false);
    expect(monthSchema.safeParse('2026-1').success).toBe(false);
    expect(monthSchema.safeParse('26-04').success).toBe(false);
    expect(monthSchema.safeParse('2026-04-01').success).toBe(false);
  });

  it('validates createAccountSchema including MAX_MONETARY_MINOR bounds', () => {
    const valid = createAccountSchema.safeParse({
      name: '  GCash  ',
      type: 'e_wallet',
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.name).toBe('GCash');
      expect(valid.data.initial_balance_minor).toBe(0);
    }

    expect(
      createAccountSchema.safeParse({
        name: 'Credit Card',
        type: 'credit_card',
        initial_balance_minor: -50000,
      }).success
    ).toBe(true);

    expect(
      createAccountSchema.safeParse({
        name: 'Vault',
        type: 'bank',
        initial_balance_minor: MAX_MONETARY_MINOR + 1,
      }).success
    ).toBe(false);

    expect(
      createAccountSchema.safeParse({
        name: 'Overdrawn',
        type: 'credit_card',
        initial_balance_minor: -MAX_MONETARY_MINOR - 1,
      }).success
    ).toBe(false);

    const blankCreate = createAccountSchema.safeParse({
      name: '   ',
      type: 'cash',
    });
    expect(blankCreate.success).toBe(false);
    if (!blankCreate.success) {
      expect(blankCreate.error.issues[0]?.message).toBe(
        'Wallet name is required'
      );
    }

    const blankRename = renameAccountSchema.safeParse({
      id: UUID_A,
      name: '   ',
    });
    expect(blankRename.success).toBe(false);
    if (!blankRename.success) {
      expect(blankRename.error.issues[0]?.message).toBe(
        'Wallet name is required'
      );
    }
    expect(
      createAccountSchema.safeParse({ name: 'Crypto', type: 'crypto' }).success
    ).toBe(false);
    expect(
      createAccountSchema.safeParse({
        name: 'Bank',
        type: 'bank',
        initial_balance_minor: 12.5,
      }).success
    ).toBe(false);
  });

  it('validates createTransactionSchema & updateTransactionSchema', () => {
    expect(
      createTransactionSchema.safeParse({
        account_id: UUID_A,
        category_id: UUID_CAT,
        type: 'expense',
        amount_minor: 15050,
        occurred_at: '2026-04-15T12:00:00+08:00',
        note: 'Lunch',
      }).success
    ).toBe(true);

    expect(
      createTransactionSchema.safeParse({
        account_id: UUID_A,
        type: 'transfer',
        amount_minor: 1000,
      }).success
    ).toBe(false);
    expect(
      createTransactionSchema.safeParse({
        account_id: UUID_A,
        type: 'expense',
        amount_minor: 0,
      }).success
    ).toBe(false);
    expect(
      createTransactionSchema.safeParse({
        account_id: UUID_A,
        type: 'income',
        amount_minor: -100,
      }).success
    ).toBe(false);
    expect(
      createTransactionSchema.safeParse({
        account_id: UUID_A,
        type: 'expense',
        amount_minor: MAX_MONETARY_MINOR + 1,
      }).success
    ).toBe(false);
    expect(
      createTransactionSchema.safeParse({
        account_id: 'not-a-uuid',
        type: 'expense',
        amount_minor: 100,
      }).success
    ).toBe(false);

    expect(
      updateTransactionSchema.safeParse({
        id: UUID_TX,
        account_id: UUID_A,
        category_id: null,
        type: 'income',
        amount_minor: 5000,
        occurred_at: '2026-04-15T12:00:00.000Z',
        note: 'Refund',
      }).success
    ).toBe(true);

    expect(
      updateTransactionSchema.safeParse({
        id: 'bad-id',
        account_id: UUID_A,
        type: 'expense',
        amount_minor: 5000,
        occurred_at: '2026-04-15T12:00:00.000Z',
      }).success
    ).toBe(false);

    expect(
      updateTransactionSchema.safeParse({
        id: UUID_TX,
        account_id: UUID_A,
        type: 'transfer',
        amount_minor: 5000,
        occurred_at: '2026-04-15T12:00:00.000Z',
      }).success
    ).toBe(false);
  });

  it('validates createTransferSchema & updateTransferSchema and rejects same-account transfers', () => {
    expect(
      createTransferSchema.safeParse({
        from_account_id: UUID_A,
        to_account_id: UUID_B,
        amount_minor: 25000,
        note: 'Top up GCash',
      }).success
    ).toBe(true);

    const sameAccount = createTransferSchema.safeParse({
      from_account_id: UUID_A,
      to_account_id: UUID_A,
      amount_minor: 25000,
    });
    expect(sameAccount.success).toBe(false);
    if (!sameAccount.success) {
      expect(sameAccount.error.issues[0]?.message ?? '').toMatch(
        /must be different/
      );
      expect(sameAccount.error.issues[0]?.path).toEqual(['to_account_id']);
    }

    expect(
      createTransferSchema.safeParse({
        from_account_id: UUID_A,
        to_account_id: UUID_B,
        amount_minor: 0,
      }).success
    ).toBe(false);

    expect(
      updateTransferSchema.safeParse({
        transfer_group_id: UUID_GROUP,
        from_account_id: UUID_A,
        to_account_id: UUID_B,
        amount_minor: 30000,
        occurred_at: '2026-04-15T12:00:00.000Z',
        note: 'Adjusted transfer',
      }).success
    ).toBe(true);

    const sameUpdate = updateTransferSchema.safeParse({
      transfer_group_id: UUID_GROUP,
      from_account_id: UUID_A,
      to_account_id: UUID_A,
      amount_minor: 30000,
      occurred_at: '2026-04-15T12:00:00.000Z',
    });
    expect(sameUpdate.success).toBe(false);
    if (!sameUpdate.success) {
      expect(sameUpdate.error.issues[0]?.path).toEqual(['to_account_id']);
    }
  });

  it('validates upsertBudgetSchema bounds and defaults', () => {
    const withDefault = upsertBudgetSchema.safeParse({
      category_id: UUID_CAT,
      month: '2026-04',
      limit_minor: 500000,
    });
    expect(withDefault.success).toBe(true);
    if (withDefault.success) {
      expect(withDefault.data.alert_threshold_pct).toBe(80);
    }

    expect(
      upsertBudgetSchema.safeParse({
        category_id: UUID_CAT,
        month: '2026-04',
        limit_minor: 1,
        alert_threshold_pct: 1,
      }).success
    ).toBe(true);
    expect(
      upsertBudgetSchema.safeParse({
        category_id: UUID_CAT,
        month: '2026-04',
        limit_minor: 1,
        alert_threshold_pct: 100,
      }).success
    ).toBe(true);

    expect(
      upsertBudgetSchema.safeParse({
        category_id: UUID_CAT,
        month: '2026-04',
        limit_minor: 500000,
        alert_threshold_pct: 0,
      }).success
    ).toBe(false);
    expect(
      upsertBudgetSchema.safeParse({
        category_id: UUID_CAT,
        month: '2026-04',
        limit_minor: 500000,
        alert_threshold_pct: 101,
      }).success
    ).toBe(false);
    expect(
      upsertBudgetSchema.safeParse({
        category_id: UUID_CAT,
        month: '2026-04',
        limit_minor: 0,
        alert_threshold_pct: 80,
      }).success
    ).toBe(false);
  });

  it('validates createCategorySchema, updateCategorySchema, and updateProfileSchema', () => {
    expect(
      createCategorySchema.safeParse({
        name: '  Coffee  ',
        type: 'expense',
        color: '#064e3b',
      }).success
    ).toBe(true);

    expect(
      createCategorySchema.safeParse({
        name: 'White Cat',
        type: 'expense',
        color: '#ffffff',
      }).success
    ).toBe(false);

    expect(
      createCategorySchema.safeParse({
        name: 'Near White',
        type: 'expense',
        color: '#fafafa',
      }).success
    ).toBe(false);

    expect(
      createCategorySchema.safeParse({
        name: 'Invalid Hex',
        type: 'income',
        color: 'emerald',
      }).success
    ).toBe(false);

    expect(
      createCategorySchema.safeParse({
        name: '   ',
        type: 'expense',
        color: '#0f766e',
      }).success
    ).toBe(false);

    expect(
      updateCategorySchema.safeParse({
        id: UUID_CAT,
        name: 'Specialty Coffee',
        color: '#1d4ed8',
      }).success
    ).toBe(true);

    expect(
      updateCategorySchema.safeParse({
        id: UUID_CAT,
        name: 'Too Light',
        color: '#fefefe',
      }).success
    ).toBe(false);

    expect(
      updateProfileSchema.safeParse({
        currency_code: 'USD',
        timezone: 'Asia/Manila',
      }).success
    ).toBe(true);

    expect(
      updateProfileSchema.safeParse({
        currency_code: 'JPY',
        timezone: 'Asia/Manila',
      }).success
    ).toBe(false);

    expect(
      updateProfileSchema.safeParse({
        currency_code: 'PHP',
        timezone: 'Mars/Olympus_Mons',
      }).success
    ).toBe(false);
  });
});

describe('csv.ts sanitization and RFC-4180 formatting', () => {
  it('leaves safe plain cells untouched', () => {
    expect(sanitizeCsvCell('Groceries')).toBe('Groceries');
    expect(sanitizeCsvCell('150.50')).toBe('150.50');
    expect(sanitizeCsvCell('')).toBe('');
  });

  it('applies RFC-4180 quoting for commas, double quotes, LF, and CRLF', () => {
    expect(sanitizeCsvCell('Food, Dining')).toBe('"Food, Dining"');
    expect(sanitizeCsvCell('He said "hi"')).toBe('"He said ""hi"""');
    expect(sanitizeCsvCell('Line 1\nLine 2')).toBe('"Line 1\nLine 2"');
    expect(sanitizeCsvCell('Line 1\r\nLine 2')).toBe('"Line 1\r\nLine 2"');
  });

  it('neutralizes spreadsheet formula-injection prefixes (=, +, -, @, \\t, \\r)', () => {
    expect(sanitizeCsvCell('=SUM(A1:A10)')).toBe("'=SUM(A1:A10)");
    expect(sanitizeCsvCell('+1+2')).toBe("'+1+2");
    expect(sanitizeCsvCell('-100.00')).toBe("'-100.00");
    expect(sanitizeCsvCell('@cmd')).toBe("'@cmd");
    expect(sanitizeCsvCell('\tindented')).toBe("'\tindented");
    expect(sanitizeCsvCell('\rleading-cr')).toBe("\"'\rleading-cr\"");
    expect(
      sanitizeCsvCell('=HYPERLINK("https://evil.test","click")')
    ).toBe("\"'=HYPERLINK(\"\"https://evil.test\"\",\"\"click\"\")\"");
  });

  it('formats complete CSV rows consistently', () => {
    expect(
      formatCsvRow([
        '2026-04-15 12:00',
        'expense',
        'GCash',
        'Food, Dining',
        '150.50',
        '=CMD()',
      ])
    ).toBe('2026-04-15 12:00,expense,GCash,"Food, Dining",150.50,\'=CMD()');
  });
});

describe('toFieldErrors', () => {
  it('filters out undefined entries and preserves string arrays', () => {
    expect(
      toFieldErrors({
        name: ['Account name is required'],
        note: undefined,
        amount_minor: ['Amount must be greater than zero'],
      })
    ).toEqual({
      name: ['Account name is required'],
      amount_minor: ['Amount must be greater than zero'],
    });
  });
});

describe('dates.ts timezone, month, and datetime-local utilities', () => {
  it('exposes defaults, COMMON_TIMEZONES, and resolves safe timezones', () => {
    expect(DEFAULT_TIMEZONE).toBe('Asia/Manila');
    expect(DEFAULT_CURRENCY).toBe('PHP');
    expect(COMMON_TIMEZONES[0]).toBe('Asia/Manila');
    expect(COMMON_TIMEZONES).toContain('UTC');
    expect(resolveSafeTimeZone('Asia/Manila')).toBe('Asia/Manila');
    expect(resolveSafeTimeZone('  UTC  ')).toBe('UTC');
    expect(resolveSafeTimeZone('America/New_York')).toBe('America/New_York');
    expect(resolveSafeTimeZone(null)).toBe('Asia/Manila');
    expect(resolveSafeTimeZone(undefined)).toBe('Asia/Manila');
    expect(resolveSafeTimeZone('   ')).toBe('Asia/Manila');
    expect(resolveSafeTimeZone('Mars/Olympus_Mons')).toBe('Asia/Manila');
  });

  it('returns YYYY-MM for getCurrentMonthInTimeZone', () => {
    expect(getCurrentMonthInTimeZone('Asia/Manila')).toMatch(
      /^\d{4}-(0[1-9]|1[0-2])$/
    );
    expect(getCurrentMonthInTimeZone('Invalid/Zone')).toMatch(
      /^\d{4}-(0[1-9]|1[0-2])$/
    );
  });

  it('shifts months accurately across year boundaries', () => {
    expect(shiftMonth('2026-04', -1)).toBe('2026-03');
    expect(shiftMonth('2026-04', 1)).toBe('2026-05');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-04', -5)).toBe('2025-11');
  });

  it('formats month labels in long, short, and yearless short styles', () => {
    expect(formatMonthDisplay('2026-04')).toBe('April 2026');
    expect(formatMonthDisplay('2026-04', 'long')).toBe('April 2026');
    expect(formatMonthDisplay('2026-04', 'short')).toBe('Apr 2026');
    expect(formatMonthDisplay('2026-04', 'short', false)).toBe('Apr');
  });

  it('computes exact UTC bounds for Asia/Manila, leap-year Feb 2024, and Dec->Jan rollover', () => {
    expect(zonedMonthStartToUtcIso(2026, 4, 'Asia/Manila')).toBe(
      '2026-03-31T16:00:00.000Z'
    );
    expect(getMonthBoundsUtcIso('2026-04', 'Asia/Manila')).toEqual({
      startIso: '2026-03-31T16:00:00.000Z',
      endIso: '2026-04-30T16:00:00.000Z',
    });
    expect(getMonthBoundsUtcIso('2024-02', 'Asia/Manila')).toEqual({
      startIso: '2024-01-31T16:00:00.000Z',
      endIso: '2024-02-29T16:00:00.000Z',
    });
    expect(getMonthBoundsUtcIso('2026-12', 'Asia/Manila')).toEqual({
      startIso: '2026-11-30T16:00:00.000Z',
      endIso: '2026-12-31T16:00:00.000Z',
    });
  });

  it('formats datetime-local strings in target timezone including Manila midnight boundary', () => {
    expect(
      formatDateTimeLocalInTimeZone('2026-04-30T16:00:00.000Z', 'Asia/Manila')
    ).toBe('2026-05-01T00:00');
    expect(
      formatDateTimeLocalInTimeZone(
        new Date('2026-04-15T04:30:00.000Z'),
        'Asia/Manila'
      )
    ).toBe('2026-04-15T12:30');
    expect(
      formatDateTimeLocalInTimeZone('2026-04-15T04:30:00.000Z', 'UTC')
    ).toBe('2026-04-15T04:30');
  });

  it('converts zoned datetime-local values to UTC ISO across Manila midnight, DST, and rejects invalid inputs', () => {
    expect(
      zonedDateTimeLocalToUtcIso('2026-04-01T00:00', 'Asia/Manila')
    ).toBe('2026-03-31T16:00:00.000Z');
    expect(
      zonedDateTimeLocalToUtcIso('2026-04-15T12:30:45', 'Asia/Manila')
    ).toBe('2026-04-15T04:30:45.000Z');
    expect(
      zonedDateTimeLocalToUtcIso('2026-07-15T10:00', 'America/New_York')
    ).toBe('2026-07-15T14:00:00.000Z');
    expect(
      zonedDateTimeLocalToUtcIso('2026-01-15T10:00', 'America/New_York')
    ).toBe('2026-01-15T15:00:00.000Z');

    for (const bad of [
      '',
      '   ',
      'not-a-date',
      '2026-13-01T00:00',
      '2026-02-30T10:00',
      '2026-04-15T25:00',
      '2026-04-15',
    ]) {
      expect(zonedDateTimeLocalToUtcIso(bad, 'Asia/Manila')).toBeNull();
    }
  });

  it('formats timestamps in local timezone and escapes ILIKE wildcards', () => {
    expect(
      formatOccurredAtLocal('2026-04-15T04:30:00.000Z', 'Asia/Manila')
    ).toBe('2026-04-15 12:30');
    expect(
      formatLedgerShortDate('2026-04-15T04:30:00.000Z', 'Asia/Manila')
    ).toBe('Apr 15');
    expect(escapeIlikePattern('100%_off\\deal')).toBe('100\\%\\_off\\\\deal');
  });
});

describe('auth-redirect.ts resolveSafeNextPath', () => {
  it('allows safe relative paths', () => {
    expect(resolveSafeNextPath('/dashboard')).toBe('/dashboard');
    expect(resolveSafeNextPath('/transactions?month=2026-04')).toBe(
      '/transactions?month=2026-04'
    );
    expect(resolveSafeNextPath('/budgets')).toBe('/budgets');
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
      expect(resolveSafeNextPath(unsafe)).toBe('/dashboard');
    }
  });
});

describe('getCurrencySymbol & formatMinorDecimal', () => {
  it('resolves narrow currency symbols and falls back safely on invalid codes', () => {
    expect(getCurrencySymbol()).toBe('₱');
    expect(getCurrencySymbol('PHP', 'en-PH')).toBe('₱');
    expect(getCurrencySymbol('USD', 'en-PH')).toBe('$');
    expect(getCurrencySymbol('EUR', 'en-PH')).toBe('€');
    expect(getCurrencySymbol('INVALID')).toBe('INVALID');
    expect(getCurrencySymbol('')).toBe('');
  });

  it('formats minor units as exact plain decimals for positive, zero, negative, and BigInt inputs', () => {
    expect(formatMinorDecimal(0)).toBe('0.00');
    expect(formatMinorDecimal(-0)).toBe('0.00');
    expect(formatMinorDecimal(1)).toBe('0.01');
    expect(formatMinorDecimal(-1)).toBe('-0.01');
    expect(formatMinorDecimal(-50)).toBe('-0.50');
    expect(formatMinorDecimal(15050)).toBe('150.50');
    expect(formatMinorDecimal(-832025)).toBe('-8320.25');
    expect(formatMinorDecimal(BigInt('123456789012345678'))).toBe(
      '1234567890123456.78'
    );
    expect(formatMinorDecimal(BigInt(-100))).toBe('-1.00');
    expect(() => formatMinorDecimal(12.34)).toThrow(/safe integer/);
    expect(() => formatMinorDecimal(Number.MAX_SAFE_INTEGER + 1)).toThrow(
      /safe integer/
    );
  });
});

describe('transfer-helpers.ts', () => {
  it('groups transfer legs, finds counterparts, and builds transfer titles', () => {
    const legsMap = buildTransferLegsByGroup([
      { id: 'leg-out', account_id: UUID_A, transfer_group_id: UUID_GROUP },
      { id: 'leg-in', account_id: UUID_B, transfer_group_id: UUID_GROUP },
      { id: 'non-transfer', account_id: UUID_A, transfer_group_id: null },
    ]);

    expect(legsMap.size).toBe(1);
    expect(
      findTransferCounterpart(
        { id: 'leg-out', transfer_group_id: UUID_GROUP },
        legsMap
      )
    ).toEqual({ id: 'leg-in', account_id: UUID_B });
    expect(
      findTransferCounterpart(
        { id: 'leg-in', transfer_group_id: UUID_GROUP },
        legsMap
      )
    ).toEqual({ id: 'leg-out', account_id: UUID_A });
    expect(
      findTransferCounterpart(
        { id: 'non-transfer', transfer_group_id: null },
        legsMap
      )
    ).toBeNull();

    expect(
      resolveTransferTitle({ isInflow: false, counterpartName: 'GCash' })
    ).toBe('Transfer to GCash');
    expect(
      resolveTransferTitle({ isInflow: true, counterpartName: 'Cash' })
    ).toBe('Transfer from Cash');
    expect(
      resolveTransferTitle({ isInflow: false, counterpartName: null })
    ).toBe('Transfer out');
    expect(
      resolveTransferTitle({ isInflow: true, counterpartName: null })
    ).toBe('Transfer in');
  });
});

describe('db-errors.ts mapDbError', () => {
  it('maps PostgreSQL SQLSTATE codes and account jargon into clean wallet messages without leaking raw details', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(mapDbError(null, 'Fallback error')).toBe('Fallback error');
    expect(
      mapDbError(
        { code: '42501', message: 'permission denied for table accounts' },
        'Fallback'
      )
    ).toMatch(/permission|authorized|sign in/i);

    const dupMsg = mapDbError(
      { code: '23505', message: 'duplicate key value violates unique constraint' },
      'Fallback'
    );
    expect(dupMsg).not.toContain('constraint');
    expect(dupMsg).toMatch(/already exists/i);

    const fkMsg = mapDbError(
      { code: '23503', message: 'violates foreign key constraint accounts_fk' },
      'Fallback'
    );
    expect(fkMsg).not.toContain('accounts_fk');

    const rpcMsg = mapDbError(
      {
        code: '22023',
        message: 'Source and destination accounts must be active and owned by caller',
      },
      'Fallback'
    );
    expect(rpcMsg.toLowerCase()).toContain('wallet');
    expect(rpcMsg.toLowerCase()).not.toContain('caller');

    const presetConflictMsg = mapDbError(
      {
        code: '22023',
        message: 'Category name conflicts with a built-in preset category',
      },
      'Fallback'
    );
    expect(presetConflictMsg).toBe('A category with that name already exists');

    expect(spy).toHaveBeenCalled();
  });
});

describe('wallet-select-helpers.ts', () => {
  const activeWallets = [
    { id: UUID_A, name: 'Cash', type: 'cash' as const, balance_minor: 50000 },
    { id: UUID_B, name: 'GCash', type: 'e_wallet' as const, balance_minor: 120000 },
  ];
  const ARCHIVED_ID = '77777777-7777-4777-8777-777777777777';

  it('returns active wallets unchanged in create mode', () => {
    const res = buildSelectableWallets(activeWallets, false);
    expect(res.transactionWallets.map((w) => w.id)).toEqual([UUID_A, UUID_B]);
    expect(res.fromWallets.map((w) => w.id)).toEqual([UUID_A, UUID_B]);
    expect(res.toWallets.map((w) => w.id)).toEqual([UUID_A, UUID_B]);
    expect(res.transactionWallets.every((w) => !w.isArchived)).toBe(true);
  });

  it('prepends archived wallet only to transactionWallets when editing an archived-wallet transaction', () => {
    const res = buildSelectableWallets(activeWallets, true, {
      kind: 'transaction',
      account_id: ARCHIVED_ID,
      account_name: 'Old BDO',
      account_type: 'bank',
    });

    expect(res.transactionWallets[0]).toEqual({
      id: ARCHIVED_ID,
      name: 'Old BDO',
      type: 'bank',
      balance_minor: null,
      isArchived: true,
    });
    expect(res.transactionWallets.map((w) => w.id)).toEqual([
      ARCHIVED_ID,
      UUID_A,
      UUID_B,
    ]);
    expect(res.fromWallets.map((w) => w.id)).toEqual([UUID_A, UUID_B]);
    expect(res.toWallets.map((w) => w.id)).toEqual([UUID_A, UUID_B]);
  });

  it('isolates an archived transfer source wallet to fromWallets without leaking it into toWallets', () => {
    const res = buildSelectableWallets(activeWallets, true, {
      kind: 'transfer',
      from_account_id: ARCHIVED_ID,
      from_account_name: 'Closed Maya',
      from_account_type: 'e_wallet',
      to_account_id: UUID_B,
      to_account_name: 'GCash',
      to_account_type: 'e_wallet',
    });

    expect(res.fromWallets.map((w) => w.id)).toEqual([
      ARCHIVED_ID,
      UUID_A,
      UUID_B,
    ]);
    expect(res.fromWallets[0]?.isArchived).toBe(true);
    expect(res.toWallets.map((w) => w.id)).toEqual([UUID_A, UUID_B]);
    expect(res.toWallets.some((w) => w.id === ARCHIVED_ID)).toBe(false);
  });

  it('pickAlternativeWalletId prefers active non-excluded wallets before archived ones', () => {
    const res = buildSelectableWallets(activeWallets, true, {
      kind: 'transfer',
      from_account_id: ARCHIVED_ID,
      from_account_name: 'Closed Maya',
      to_account_id: UUID_B,
    });

    expect(pickAlternativeWalletId(res.fromWallets, UUID_A)).toBe(UUID_B);
    expect(pickAlternativeWalletId(res.fromWallets, ARCHIVED_ID)).toBe(UUID_A);
    expect(
      pickAlternativeWalletId(
        [
          {
            id: ARCHIVED_ID,
            name: 'Closed Maya',
            type: 'e_wallet',
            balance_minor: null,
            isArchived: true,
          },
          {
            id: UUID_A,
            name: 'Cash',
            type: 'cash',
            balance_minor: 50000,
            isArchived: false,
          },
        ],
        UUID_A
      )
    ).toBe(ARCHIVED_ID);
    expect(pickAlternativeWalletId([], UUID_A)).toBeUndefined();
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

    expect(calls).toEqual([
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
    expect(transferRec.calls).toEqual([
      ['eq', 'user_id', UUID_A],
      ['not', 'transfer_group_id', 'is', null],
    ]);

    const incomeRec = createQueryRecorder();
    applyTransactionFilters(incomeRec.query, {
      userId: UUID_A,
      timeZone: 'Asia/Manila',
      filters: { type: 'income' },
    });
    expect(incomeRec.calls).toEqual([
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
    expect(emptyRec.calls).toEqual([['eq', 'user_id', UUID_A]]);
  });

  it('applies timezone-aware year bounds when month is unset and gives month precedence over year', () => {
    const yearRec = createQueryRecorder();
    applyTransactionFilters(yearRec.query, {
      userId: UUID_A,
      timeZone: 'Asia/Manila',
      filters: { year: '2025' },
    });
    expect(yearRec.calls).toEqual([
      ['eq', 'user_id', UUID_A],
      ['gte', 'occurred_at', '2024-12-31T16:00:00.000Z'],
      ['lt', 'occurred_at', '2025-12-31T16:00:00.000Z'],
    ]);

    const monthOverYearRec = createQueryRecorder();
    applyTransactionFilters(monthOverYearRec.query, {
      userId: UUID_A,
      timeZone: 'Asia/Manila',
      filters: { month: '2026-04', year: '2025' },
    });
    expect(monthOverYearRec.calls).toEqual([
      ['eq', 'user_id', UUID_A],
      ['gte', 'occurred_at', '2026-03-31T16:00:00.000Z'],
      ['lt', 'occurred_at', '2026-04-30T16:00:00.000Z'],
    ]);
  });

  it('chains deterministic 3-column DESC sort and builds PostgREST keyset cursor OR clause', () => {
    const { calls, query } = createQueryRecorder();
    applyTransactionSort(query);
    expect(calls).toEqual([
      ['order', 'occurred_at', { ascending: false }],
      ['order', 'created_at', { ascending: false }],
      ['order', 'id', { ascending: false }],
    ]);

    const clause = buildKeysetCursorOr({
      occurred_at: '2026-04-15T04:00:00+00:00',
      created_at: '2026-04-15T04:01:02.123456+00:00',
      id: UUID_A,
    });
    expect(clause).toBe(
      `occurred_at.lt."2026-04-15T04:00:00+00:00",and(occurred_at.eq."2026-04-15T04:00:00+00:00",created_at.lt."2026-04-15T04:01:02.123456+00:00"),and(occurred_at.eq."2026-04-15T04:00:00+00:00",created_at.eq."2026-04-15T04:01:02.123456+00:00",id.lt."${UUID_A}")`
    );
  });
});

describe('auth/callback strict origin allowlist & recovery redirect', () => {
  async function invokeCallback(
    url: string,
    headers: Record<string, string>,
    envOverrides: Record<string, string | undefined>
  ): Promise<string | null> {
    const env = process.env as Record<string, string | undefined>;
    const keys = [
      'NODE_ENV',
      'NEXT_PUBLIC_SITE_URL',
      'VERCEL_URL',
      'VERCEL_PROJECT_PRODUCTION_URL',
      'ALLOWED_REDIRECT_HOSTS',
    ];
    const previous: Record<string, string | undefined> = {};
    for (const key of keys) {
      previous[key] = env[key];
      delete env[key];
    }
    for (const [key, val] of Object.entries(envOverrides)) {
      if (val !== undefined) {
        env[key] = val;
      }
    }

    try {
      const req = new NextRequest(url, { headers });
      const res = await authCallbackGet(req);
      expect(res.status).toBe(307);
      return res.headers.get('location');
    } finally {
      for (const key of keys) {
        if (previous[key] === undefined) {
          delete env[key];
        } else {
          env[key] = previous[key];
        }
      }
    }
  }

  it('rejects arbitrary client x-forwarded-host in production and falls back to request origin', async () => {
    const location = await invokeCallback(
      'https://kuenta.app/auth/callback',
      { 'x-forwarded-host': 'evil.example', 'x-forwarded-proto': 'https' },
      { NODE_ENV: 'production' }
    );
    expect(location).toBe('https://kuenta.app/login?error=auth_callback_failed');
  });

  it('prefers configured NEXT_PUBLIC_SITE_URL over x-forwarded-host', async () => {
    const location = await invokeCallback(
      'http://127.0.0.1:3000/auth/callback',
      { 'x-forwarded-host': 'evil.example', 'x-forwarded-proto': 'https' },
      {
        NODE_ENV: 'production',
        NEXT_PUBLIC_SITE_URL: 'https://kuenta.vercel.app',
      }
    );
    expect(location).toBe(
      'https://kuenta.vercel.app/login?error=auth_callback_failed'
    );
  });

  it('accepts x-forwarded-host in production only when allowlisted via Vercel or ALLOWED_REDIRECT_HOSTS', async () => {
    const vercelAllowed = await invokeCallback(
      'http://127.0.0.1:3000/auth/callback',
      { 'x-forwarded-host': 'kuenta-prod.vercel.app' },
      {
        NODE_ENV: 'production',
        VERCEL_PROJECT_PRODUCTION_URL: 'kuenta-prod.vercel.app',
      }
    );
    expect(vercelAllowed).toBe(
      'https://kuenta-prod.vercel.app/login?error=auth_callback_failed'
    );

    const customAllowed = await invokeCallback(
      'http://127.0.0.1:3000/auth/callback',
      {
        'x-forwarded-host': 'staging.example.com:8443, internal.proxy',
        'x-forwarded-proto': 'http, https',
      },
      {
        NODE_ENV: 'production',
        ALLOWED_REDIRECT_HOSTS: 'kuenta.app, staging.example.com:8443',
      }
    );
    expect(customAllowed).toBe(
      'http://staging.example.com:8443/login?error=auth_callback_failed'
    );
  });

  it('ignores x-forwarded-host in development and rejects malformed hosts', async () => {
    const devLocation = await invokeCallback(
      'http://localhost:3000/auth/callback',
      { 'x-forwarded-host': 'kuenta.example.com', 'x-forwarded-proto': 'https' },
      { NODE_ENV: 'development' }
    );
    expect(devLocation).toBe(
      'http://localhost:3000/login?error=auth_callback_failed'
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
        { NODE_ENV: 'production', ALLOWED_REDIRECT_HOSTS: badHost }
      );
      expect(location).toBe(
        'https://kuenta.example.com/login?error=auth_callback_failed'
      );
    }
  });

  it('defaults recovery OTP callback without next param to /reset-password', async () => {
    mockVerifyOtp.mockResolvedValueOnce({ error: null });
    const location = await invokeCallback(
      'https://kuenta.app/auth/callback?token_hash=tok123&type=recovery',
      {},
      { NODE_ENV: 'production', NEXT_PUBLIC_SITE_URL: 'https://kuenta.app' }
    );
    expect(location).toBe('https://kuenta.app/reset-password');
  });
});
