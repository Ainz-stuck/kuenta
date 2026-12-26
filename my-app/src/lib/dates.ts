export const DEFAULT_TIMEZONE = 'Asia/Manila';
export const DEFAULT_CURRENCY = 'PHP';

const MONTH_KEY_REGEX = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function resolveSafeTimeZone(
  rawTimeZone: string | null | undefined
): string {
  const candidate = rawTimeZone?.trim();
  if (!candidate) {
    return DEFAULT_TIMEZONE;
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate }).format(
      new Date()
    );
    return candidate;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

export function getCurrentMonthInTimeZone(timeZone: string): string {
  const safeTimeZone = resolveSafeTimeZone(timeZone);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTimeZone,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());

  const year = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  return `${year}-${month}`;
}

export function shiftMonth(monthKey: string, deltaMonths: number): string {
  const match = MONTH_KEY_REGEX.exec(monthKey);
  if (!match) {
    return monthKey;
  }
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1 + deltaMonths, 1)
  );
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function formatMonthDisplay(
  monthKey: string,
  style: 'long' | 'short' = 'long',
  includeYear = true
): string {
  const match = MONTH_KEY_REGEX.exec(monthKey);
  if (!match) {
    return monthKey;
  }
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 15));
  return new Intl.DateTimeFormat('en-PH', {
    month: style,
    ...(includeYear ? { year: 'numeric' as const } : {}),
    timeZone: 'UTC',
  }).format(date);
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
    hour: lookup('hour') % 24,
    minute: lookup('minute'),
    second: lookup('second'),
  };
}

/**
 * Converts a wall-clock YYYY-MM-01 00:00:00 in an IANA timezone to its exact UTC ISO timestamp.
 */
export function zonedMonthStartToUtcIso(
  year: number,
  month1To12: number,
  timeZone: string
): string {
  const safeTimeZone = resolveSafeTimeZone(timeZone);
  const utcGuess = Date.UTC(year, month1To12 - 1, 1, 0, 0, 0);

  const p1 = getZonedDateParts(utcGuess, safeTimeZone);
  const asUtc1 = Date.UTC(
    p1.year,
    p1.month - 1,
    p1.day,
    p1.hour,
    p1.minute,
    p1.second
  );
  const candidate = utcGuess - (asUtc1 - utcGuess);

  const p2 = getZonedDateParts(candidate, safeTimeZone);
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

export function getMonthBoundsUtcIso(
  monthKey: string,
  timeZone: string
): { startIso: string; endIso: string } {
  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number.parseInt(yearStr, 10);
  const monthNum = Number.parseInt(monthStr, 10);
  const nextYear = monthNum === 12 ? year + 1 : year;
  const nextMonth = monthNum === 12 ? 1 : monthNum + 1;

  return {
    startIso: zonedMonthStartToUtcIso(year, monthNum, timeZone),
    endIso: zonedMonthStartToUtcIso(nextYear, nextMonth, timeZone),
  };
}

export function formatOccurredAtLocal(
  isoTimestamp: string,
  timeZone: string
): string {
  const instantMs = Date.parse(isoTimestamp);
  if (Number.isNaN(instantMs)) {
    return isoTimestamp;
  }
  const safeTimeZone = resolveSafeTimeZone(timeZone);
  const p = getZonedDateParts(instantMs, safeTimeZone);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${p.year}-${pad(p.month)}-${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)}`;
}

export function formatLedgerShortDate(
  isoTimestamp: string,
  timeZone: string
): string {
  const instantMs = Date.parse(isoTimestamp);
  if (Number.isNaN(instantMs)) {
    return isoTimestamp;
  }
  const safeTimeZone = resolveSafeTimeZone(timeZone);
  return new Intl.DateTimeFormat('en-PH', {
    month: 'short',
    day: 'numeric',
    timeZone: safeTimeZone,
  }).format(new Date(instantMs));
}

export function escapeIlikePattern(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}
