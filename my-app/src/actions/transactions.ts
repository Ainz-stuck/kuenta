'use server';

import { revalidatePath } from 'next/cache';
import { mapDbError } from '@/src/lib/db-errors';
import { createClient } from '@/src/lib/supabase/server';
import {
  createTransactionSchema,
  createTransferSchema,
  deleteTransactionSchema,
  deleteTransferSchema,
  toFieldErrors,
  updateTransactionSchema,
  updateTransferSchema,
  type CreateTransactionInput,
  type CreateTransferInput,
  type DeleteTransactionInput,
  type DeleteTransferInput,
  type UpdateTransactionInput,
  type UpdateTransferInput,
} from '@/src/lib/validators/finance';
import type {
  ActionResult,
  Database,
  TransactionRow,
} from '@/src/types/database.types';

function revalidateTransactionPaths(): void {
  revalidatePath('/dashboard');
  revalidatePath('/transactions');
  revalidatePath('/budgets');
}

export async function createTransaction(
  input: CreateTransactionInput
): Promise<ActionResult<TransactionRow>> {
  const parsed = createTransactionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: 'Validation failed',
      fieldErrors: toFieldErrors(parsed.error.flatten().fieldErrors),
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (!user || authError) {
    return { success: false, error: 'Unauthorized' };
  }

  const { data: activeAccount, error: accountError } = await supabase
    .from('accounts')
    .select('id')
    .eq('id', parsed.data.account_id)
    .eq('user_id', user.id)
    .eq('is_archived', false)
    .maybeSingle();

  if (accountError) {
    return {
      success: false,
      error: mapDbError(accountError, 'Failed to verify wallet'),
    };
  }
  if (!activeAccount) {
    return {
      success: false,
      error: 'Selected wallet is archived or not found',
    };
  }

  if (parsed.data.category_id != null) {
    const { data: matchingCategory, error: categoryError } = await supabase
      .from('categories')
      .select('id')
      .eq('id', parsed.data.category_id)
      .eq('type', parsed.data.type)
      .maybeSingle();

    if (categoryError) {
      return {
        success: false,
        error: mapDbError(categoryError, 'Failed to verify category'),
      };
    }
    if (!matchingCategory) {
      return {
        success: false,
        error: 'Selected category does not match transaction type',
      };
    }
  }

  const payload: Database['public']['Tables']['transactions']['Insert'] = {
    user_id: user.id,
    account_id: parsed.data.account_id,
    category_id: parsed.data.category_id ?? null,
    type: parsed.data.type,
    amount_minor: parsed.data.amount_minor,
    note: parsed.data.note || null,
    ...(parsed.data.occurred_at !== undefined
      ? { occurred_at: parsed.data.occurred_at }
      : {}),
  };

  const { data, error } = await supabase
    .from('transactions')
    .insert(payload)
    .select()
    .single();

  if (error || !data) {
    return {
      success: false,
      error: mapDbError(error, 'Failed to create transaction'),
    };
  }

  revalidateTransactionPaths();

  return { success: true, data };
}

export async function updateTransaction(
  input: UpdateTransactionInput
): Promise<ActionResult<TransactionRow>> {
  const parsed = updateTransactionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: 'Validation failed',
      fieldErrors: toFieldErrors(parsed.error.flatten().fieldErrors),
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (!user || authError) {
    return { success: false, error: 'Unauthorized' };
  }

  const { data: existingTx, error: fetchError } = await supabase
    .from('transactions')
    .select('id, account_id')
    .eq('id', parsed.data.id)
    .eq('user_id', user.id)
    .is('transfer_group_id', null)
    .maybeSingle();

  if (fetchError) {
    return {
      success: false,
      error: mapDbError(fetchError, 'Failed to load transaction'),
    };
  }
  if (!existingTx) {
    return {
      success: false,
      error:
        'Transaction not found or transfer entries must be edited as a transfer',
    };
  }

  // Allow keeping the same wallet even if it was later archived,
  // but block switching to a different archived (or unowned) wallet.
  if (parsed.data.account_id !== existingTx.account_id) {
    const { data: activeAccount, error: accountError } = await supabase
      .from('accounts')
      .select('id')
      .eq('id', parsed.data.account_id)
      .eq('user_id', user.id)
      .eq('is_archived', false)
      .maybeSingle();

    if (accountError) {
      return {
        success: false,
        error: mapDbError(accountError, 'Failed to verify wallet'),
      };
    }
    if (!activeAccount) {
      return {
        success: false,
        error: 'Selected wallet is archived or not found',
      };
    }
  }

  if (parsed.data.category_id != null) {
    const { data: matchingCategory, error: categoryError } = await supabase
      .from('categories')
      .select('id')
      .eq('id', parsed.data.category_id)
      .eq('type', parsed.data.type)
      .maybeSingle();

    if (categoryError) {
      return {
        success: false,
        error: mapDbError(categoryError, 'Failed to verify category'),
      };
    }
    if (!matchingCategory) {
      return {
        success: false,
        error: 'Selected category does not match transaction type',
      };
    }
  }

  const payload: Database['public']['Tables']['transactions']['Update'] = {
    account_id: parsed.data.account_id,
    category_id: parsed.data.category_id ?? null,
    type: parsed.data.type,
    amount_minor: parsed.data.amount_minor,
    note: parsed.data.note || null,
    ...(parsed.data.occurred_at !== undefined
      ? { occurred_at: parsed.data.occurred_at }
      : {}),
  };

  const { data, error } = await supabase
    .from('transactions')
    .update(payload)
    .eq('id', parsed.data.id)
    .eq('user_id', user.id)
    .is('transfer_group_id', null)
    .select()
    .maybeSingle();

  if (error) {
    return {
      success: false,
      error: mapDbError(error, 'Failed to update transaction'),
    };
  }
  if (!data) {
    return { success: false, error: 'Transaction not found' };
  }

  revalidateTransactionPaths();

  return { success: true, data };
}

export async function deleteTransaction(
  input: DeleteTransactionInput
): Promise<ActionResult<{ id: string }>> {
  const parsed = deleteTransactionSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: 'Validation failed',
      fieldErrors: toFieldErrors(parsed.error.flatten().fieldErrors),
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (!user || authError) {
    return { success: false, error: 'Unauthorized' };
  }

  const { data, error } = await supabase
    .from('transactions')
    .delete()
    .eq('id', parsed.data.id)
    .eq('user_id', user.id)
    .is('transfer_group_id', null)
    .select('id')
    .maybeSingle();

  if (error) {
    return {
      success: false,
      error: mapDbError(error, 'Failed to delete transaction'),
    };
  }
  if (!data) {
    return {
      success: false,
      error:
        'Transaction not found or transfer entries must be deleted as a transfer',
    };
  }

  revalidateTransactionPaths();

  return { success: true, data: { id: data.id } };
}

export async function createTransfer(
  input: CreateTransferInput
): Promise<ActionResult<{ transfer_group_id: string }>> {
  const parsed = createTransferSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: 'Validation failed',
      fieldErrors: toFieldErrors(parsed.error.flatten().fieldErrors),
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (!user || authError) {
    return { success: false, error: 'Unauthorized' };
  }

  const { data, error } = await supabase.rpc('create_transfer', {
    p_from_account: parsed.data.from_account_id,
    p_to_account: parsed.data.to_account_id,
    p_amount_minor: parsed.data.amount_minor,
    ...(parsed.data.occurred_at !== undefined
      ? { p_occurred_at: parsed.data.occurred_at }
      : {}),
    ...(parsed.data.note !== undefined
      ? { p_note: parsed.data.note || null }
      : {}),
  });

  if (error || !data) {
    return {
      success: false,
      error: mapDbError(error, 'Failed to create transfer'),
    };
  }

  revalidateTransactionPaths();

  return { success: true, data: { transfer_group_id: data } };
}

export async function updateTransfer(
  input: UpdateTransferInput
): Promise<ActionResult<{ transfer_group_id: string }>> {
  const parsed = updateTransferSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: 'Validation failed',
      fieldErrors: toFieldErrors(parsed.error.flatten().fieldErrors),
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (!user || authError) {
    return { success: false, error: 'Unauthorized' };
  }

  const { data, error } = await supabase.rpc('update_transfer', {
    p_transfer_group_id: parsed.data.transfer_group_id,
    p_from_account: parsed.data.from_account_id,
    p_to_account: parsed.data.to_account_id,
    p_amount_minor: parsed.data.amount_minor,
    p_occurred_at: parsed.data.occurred_at ?? (null as unknown as string),
    p_note: parsed.data.note || null,
  });

  if (error || !data) {
    return {
      success: false,
      error: mapDbError(error, 'Failed to update transfer'),
    };
  }

  revalidateTransactionPaths();

  return { success: true, data: { transfer_group_id: data } };
}

export async function deleteTransfer(
  input: DeleteTransferInput
): Promise<ActionResult<{ transfer_group_id: string }>> {
  const parsed = deleteTransferSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      error: 'Validation failed',
      fieldErrors: toFieldErrors(parsed.error.flatten().fieldErrors),
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (!user || authError) {
    return { success: false, error: 'Unauthorized' };
  }

  const { data, error } = await supabase.rpc('delete_transfer', {
    p_transfer_group_id: parsed.data.transfer_group_id,
  });

  if (error) {
    return {
      success: false,
      error: mapDbError(error, 'Failed to delete transfer'),
    };
  }
  if (!data || data === 0) {
    return { success: false, error: 'Transfer not found' };
  }

  revalidateTransactionPaths();

  return {
    success: true,
    data: { transfer_group_id: parsed.data.transfer_group_id },
  };
}
