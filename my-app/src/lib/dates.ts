export const DEFAULT_TIMEZONE = 'Asia/Manila';
export const DEFAULT_CURRENCY = 'PHP';

export const COMMON_TIMEZONES: readonly string[] = [
  'Asia/Manila',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Asia/Hong_Kong',
  'Asia/Dubai',
  'UTC',
  'Europe/London',
  'Europe/Berlin',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Australia/Sydney',
] as const;

const MONTH_KEY_REGEX = /^(\d{4})-(0[1-9]|1[0-2])$/;
const LOCAL_DATETIME_REGEX =
  /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;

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

function zonedWallClockToUtcIso(
  year: number,
  month1To12: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string
): string {
  const safeTimeZone = resolveSafeTimeZone(timeZone);
  const utcGuess = Date.UTC(year, month1To12 - 1, day, hour, minute, second);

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

/**
 * Converts a wall-clock YYYY-MM-01 00:00:00 in an IANA timezone to its exact UTC ISO timestamp.
 */
export function zonedMonthStartToUtcIso(
  year: number,
  month1To12: number,
  timeZone: string
): string {
  return zonedWallClockToUtcIso(year, month1To12, 1, 0, 0, 0, timeZone);
}

/**
 * Formats an ISO timestamp or Date as 'YYYY-MM-DDTHH:mm' in the specified IANA timezone.
 */
export function formatDateTimeLocalInTimeZone(
  isoOrDate: string | Date,
  timeZone: string
): string {
  const instantMs =
    isoOrDate instanceof Date ? isoOrDate.getTime() : Date.parse(isoOrDate);
  if (!Number.isFinite(instantMs)) {
    return '';
  }
  const safeTimeZone = resolveSafeTimeZone(timeZone);
  const p = getZonedDateParts(instantMs, safeTimeZone);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(p.year).padStart(4, '0')}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/**
 * Parses a local wall-clock string ('YYYY-MM-DDTHH:mm' or 'YYYY-MM-DDTHH:mm:ss')
 * in the specified IANA timezone into its exact UTC ISO timestamp, or null if invalid.
 */
export function zonedDateTimeLocalToUtcIso(
  localDateTime: string,
  timeZone: string
): string | null {
  const match = LOCAL_DATETIME_REGEX.exec(localDateTime.trim());
  if (!match) {
    return null;
  }

  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const hour = Number.parseInt(match[4], 10);
  const minute = Number.parseInt(match[5], 10);
  const second = match[6] ? Number.parseInt(match[6], 10) : 0;

  // Reject impossible calendar dates like 2026-02-30
  const check = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }

  return zonedWallClockToUtcIso(
    year,
    month,
    day,
    hour,
    minute,
    second,
    timeZone
  );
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
