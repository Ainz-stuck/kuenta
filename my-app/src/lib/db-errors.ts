/**
 * Maps PostgreSQL / PostgREST errors to safe, user-facing messages using
 * consistent "wallet" terminology while logging the raw error server-side.
 */
export function mapDbError(
  error: { code?: string | null; message?: string | null } | null | undefined,
  fallback: string
): string {
  if (!error) {
    return fallback;
  }

  console.error('[db-error]', {
    code: error.code ?? null,
    message: error.message ?? null,
  });

  const code = error.code ?? '';
  const msg = (error.message ?? '').toLowerCase();

  if (code === '42501') {
    if (msg.includes('not authenticated')) {
      return 'You must be signed in to perform this action';
    }
    return 'You do not have permission to perform this action';
  }

  if (code === '23505') {
    if (msg.includes('categories')) {
      return 'A category with that name already exists';
    }
    if (msg.includes('budgets')) {
      return 'A budget for this category and month already exists';
    }
    return 'A duplicate record already exists';
  }

  if (code === '23503') {
    if (msg.includes('account')) {
      return 'Selected wallet was not found';
    }
    if (msg.includes('categor')) {
      return 'Selected category was not found';
    }
    return 'A referenced record was not found';
  }

  if (code === '23514') {
    if (msg.includes('currency_code')) {
      return 'Please select a supported currency';
    }
    if (msg.includes('amount_minor')) {
      return 'Amount must be greater than zero';
    }
    if (msg.includes('alert_threshold_pct')) {
      return 'Alert threshold must be between 1 and 100';
    }
    return fallback;
  }

  if (code === '22023') {
    if (msg.includes('must differ') || msg.includes('must be different')) {
      return 'Source and destination wallets must be different';
    }
    if (msg.includes('source and destination') && msg.includes('required')) {
      return 'Source and destination wallets are required';
    }
    if (msg.includes('transfer not found')) {
      return 'Transfer not found';
    }
    if (
      msg.includes('both accounts must exist') ||
      msg.includes('belong to caller') ||
      msg.includes('must be active')
    ) {
      return 'Selected wallets must exist and be active';
    }
    if (msg.includes('archived account') || msg.includes('archived wallet')) {
      return 'Cannot record a transaction on an archived wallet';
    }
    if (msg.includes('transfer amount must be positive')) {
      return 'Transfer amount must be greater than zero';
    }
    if (msg.includes('direct transfer transaction type')) {
      return 'Use the transfer form to move money between wallets';
    }
    if (msg.includes('must not have a category')) {
      return 'Transfers cannot have a category';
    }
    if (msg.includes('match transaction type')) {
      return 'Selected category does not match transaction type';
    }
    if (msg.includes('preset') || msg.includes('conflicts')) {
      return 'A category with that name already exists';
    }
    if (
      msg.includes('category type') &&
      (msg.includes('cannot') || msg.includes('immutable') || msg.includes('change'))
    ) {
      return 'Category type cannot be changed after creation';
    }
    if (msg.includes('timezone')) {
      return 'Please select a valid timezone';
    }
    if (msg.includes('invalid month format')) {
      return 'Month must be in YYYY-MM format';
    }
    return fallback;
  }

  return fallback;
}
