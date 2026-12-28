import type { BudgetStatus } from '@/src/types/database.types';

export const MAX_MONETARY_MINOR = 1_000_000_000_000;

export const SUPPORTED_CURRENCIES = [
  { code: 'PHP', label: 'PHP — Philippine Peso (₱)' },
  { code: 'USD', label: 'USD — US Dollar ($)' },
  { code: 'SGD', label: 'SGD — Singapore Dollar (S$)' },
  { code: 'EUR', label: 'EUR — Euro (€)' },
  { code: 'GBP', label: 'GBP — British Pound (£)' },
  { code: 'AUD', label: 'AUD — Australian Dollar (A$)' },
  { code: 'CAD', label: 'CAD — Canadian Dollar (C$)' },
  { code: 'HKD', label: 'HKD — Hong Kong Dollar (HK$)' },
  { code: 'MYR', label: 'MYR — Malaysian Ringgit (RM)' },
  { code: 'AED', label: 'AED — UAE Dirham (AED)' },
] as const;

export type SupportedCurrencyCode = (typeof SUPPORTED_CURRENCIES)[number]['code'];

const SUPPORTED_CURRENCY_SET = new Set<string>(
  SUPPORTED_CURRENCIES.map((currency) => currency.code)
);

const MONEY_INPUT_REGEX = /^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/;
const MAX_MONETARY_BIGINT = BigInt(MAX_MONETARY_MINOR);

export interface ParseMoneyOptions {
  allowZero?: boolean;
  allowNegative?: boolean;
}

/**
 * Resolves a raw currency code to one of Kuenta's supported 2-decimal ISO-4217 codes,
 * falling back to 'PHP' if missing or unsupported.
 */
export function resolveSafeCurrencyCode(
  raw: string | null | undefined
): SupportedCurrencyCode {
  const normalized = raw?.trim().toUpperCase();
  if (normalized && SUPPORTED_CURRENCY_SET.has(normalized)) {
    return normalized as SupportedCurrencyCode;
  }
  return 'PHP';
}

/**
 * Parses a decimal currency string (e.g. "150.50", "1,500.00", "-8,320.25", "100")
 * into integer minor units using string splitting and BigInt math to avoid
 * IEEE-754 floating-point rounding bugs.
 */
export function parseMoneyToMinor(
  input: string,
  options?: ParseMoneyOptions
): number {
  const normalized = input.trim();
  if (!MONEY_INPUT_REGEX.test(normalized)) {
    throw new Error('Amount must be a valid decimal with up to 2 decimal places');
  }

  const isNegative = normalized.startsWith('-');
  const unsigned = (isNegative ? normalized.slice(1) : normalized).replace(
    /,/g,
    ''
  );
  const [wholePart, fracPart = ''] = unsigned.split('.');
  const minorPart = fracPart.padEnd(2, '0');
  const absMinorBigInt = BigInt(wholePart) * BigInt(100) + BigInt(minorPart);
  const minorBigInt = isNegative ? -absMinorBigInt : absMinorBigInt;

  if (
    minorBigInt > MAX_MONETARY_BIGINT ||
    minorBigInt < -MAX_MONETARY_BIGINT
  ) {
    throw new Error(
      'Amount exceeds the maximum supported limit of 10,000,000,000.00'
    );
  }

  const minor = Number(minorBigInt);
  if (!options?.allowNegative && minor < 0) {
    throw new Error(
      options?.allowZero
        ? 'Amount cannot be negative'
        : 'Amount must be greater than zero'
    );
  }
  if (!options?.allowZero && minor === 0) {
    throw new Error('Amount must be greater than zero');
  }

  return minor;
}

/**
 * Resolves the narrow currency symbol (e.g. "₱", "$") for an ISO-4217 code,
 * falling back to the currency code itself if Intl lookup fails.
 */
export function getCurrencySymbol(
  currencyCode = 'PHP',
  locale = 'en-PH'
): string {
  try {
    const parts = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: currencyCode,
      currencyDisplay: 'narrowSymbol',
    }).formatToParts(0);
    return (
      parts.find((part) => part.type === 'currency')?.value ?? currencyCode
    );
  } catch {
    return currencyCode;
  }
}

/**
 * Formats an integer minor-unit amount as a plain decimal string (e.g. "150.50", "-8320.25", "0.00")
 * using exact BigInt arithmetic without floating-point drift.
 */
export function formatMinorDecimal(amountMinor: number | bigint): string {
  if (typeof amountMinor === 'number' && !Number.isSafeInteger(amountMinor)) {
    throw new Error('amountMinor must be a safe integer');
  }

  const minor =
    typeof amountMinor === 'bigint' ? amountMinor : BigInt(amountMinor);
  const negative = minor < BigInt(0);
  const abs = negative ? -minor : minor;
  const whole = abs / BigInt(100);
  const frac = (abs % BigInt(100)).toString().padStart(2, '0');
  return `${negative ? '-' : ''}${whole}.${frac}`;
}

/**
 * Formats an integer minor-unit amount as a localized currency string without float drift.
 */
export function formatMoney(
  amountMinor: number | bigint,
  currencyCode = 'PHP',
  locale = 'en-PH'
): string {
  const decimal = formatMinorDecimal(
    amountMinor
  ) as Intl.StringNumericLiteral;
  const safeCurrency = resolveSafeCurrencyCode(currencyCode);

  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: safeCurrency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(decimal);
  } catch {
    return new Intl.NumberFormat('en-PH', {
      style: 'currency',
      currency: 'PHP',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(decimal);
  }
}

/**
 * Computes budget utilization percentage rounded to 2 decimal places.
 */
export function getBudgetPercent(spentMinor: number, limitMinor: number): number {
  if (limitMinor <= 0) {
    return spentMinor > 0 ? 100 : 0;
  }
  if (spentMinor <= 0) {
    return 0;
  }
  return Math.round((spentMinor / limitMinor) * 10000) / 100;
}

/**
 * Evaluates budget threshold status using exact integer cross-multiplication.
 */
export function getBudgetStatus(
  spentMinor: number,
  limitMinor: number,
  alertThresholdPct = 80
): BudgetStatus {
  if (limitMinor <= 0) {
    return spentMinor > 0 ? 'exceeded' : 'ok';
  }
  if (spentMinor <= 0) {
    return 'ok';
  }
  if (spentMinor >= limitMinor) {
    return 'exceeded';
  }

  const spentScaled = BigInt(Math.trunc(spentMinor)) * BigInt(100);
  const thresholdScaled =
    BigInt(Math.trunc(limitMinor)) * BigInt(Math.trunc(alertThresholdPct));
  return spentScaled >= thresholdScaled ? 'warning' : 'ok';
}
