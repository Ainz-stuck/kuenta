const CONTROL_CHAR_PATTERN = /[\u0000-\u001f\u007f]/;
const BASE_ORIGIN = 'https://kuenta.invalid';

export function resolveSafeNextPath(nextParam: string | null): string {
  if (
    !nextParam ||
    !nextParam.startsWith('/') ||
    nextParam.startsWith('//') ||
    nextParam.includes('\\') ||
    CONTROL_CHAR_PATTERN.test(nextParam)
  ) {
    return '/dashboard';
  }

  try {
    const parsed = new URL(nextParam, BASE_ORIGIN);
    if (parsed.origin !== BASE_ORIGIN) {
      return '/dashboard';
    }
  } catch {
    return '/dashboard';
  }

  return nextParam;
}
