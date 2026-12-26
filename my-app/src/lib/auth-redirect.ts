export function resolveSafeNextPath(nextParam: string | null): string {
  if (
    nextParam &&
    nextParam.startsWith('/') &&
    !nextParam.startsWith('//') &&
    !nextParam.includes('\\')
  ) {
    return nextParam;
  }
  return '/dashboard';
}
