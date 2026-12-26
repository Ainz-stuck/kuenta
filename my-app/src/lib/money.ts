import type { BudgetStatus } from '@/src/types/database.types';

const MONEY_INPUT_REGEX = /^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/;
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

export interface ParseMoneyOptions {
  allowZero?: boolean;
  allowNegative?: boolean;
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

  if (minorBigInt > MAX_SAFE_BIGINT || minorBigInt < -MAX_SAFE_BIGINT) {
    throw new Error('Amount exceeds maximum safe integer');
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

  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: currencyCode,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(decimal);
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
  const thresholdScaled = BigInt(Math.trunc(limitMinor)) * BigInt(Math.trunc(alertThresholdPct));
  return spentScaled >= thresholdScaled ? 'warning' : 'ok';
}
