const FORMULA_INJECTION_PREFIX_RE = /^[=+\-@\t\r]/;

/**
 * Neutralizes spreadsheet formula-injection prefixes (=, +, -, @, \t, \r)
 * and applies RFC-4180 quoting when the cell contains commas, quotes, CR, or LF.
 */
export function sanitizeCsvCell(value: string): string {
  const safe = FORMULA_INJECTION_PREFIX_RE.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

/**
 * Formats an array of raw cell values into a single RFC-4180 CSV row.
 */
export function formatCsvRow(cells: readonly string[]): string {
  return cells.map((cell) => sanitizeCsvCell(cell)).join(',');
}
