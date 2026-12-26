'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/src/lib/supabase/server';
import {
  createTransactionSchema,
  createTransferSchema,
  deleteTransactionSchema,
  deleteTransferSchema,
  toFieldErrors,
  type CreateTransactionInput,
  type CreateTransferInput,
  type DeleteTransactionInput,
  type DeleteTransferInput,
} from '@/src/lib/validators/finance';
import type {
  ActionResult,
  Database,
  TransactionRow,
} from '@/src/types/database.types';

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
    return { success: false, error: accountError.message };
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
      return { success: false, error: categoryError.message };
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
    note: parsed.data.note ?? null,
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
      error: error?.message ?? 'Failed to create transaction',
    };
  }

  revalidatePath('/dashboard');
  revalidatePath('/transactions');
  revalidatePath('/budgets');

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
    return { success: false, error: error.message };
  }
  if (!data) {
    return {
      success: false,
      error:
        'Transaction not found or transfer entries must be deleted as a transfer',
    };
  }

  revalidatePath('/dashboard');
  revalidatePath('/transactions');
  revalidatePath('/budgets');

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
    ...(parsed.data.note !== undefined ? { p_note: parsed.data.note } : {}),
  });

  if (error || !data) {
    return {
      success: false,
      error: error?.message ?? 'Failed to create transfer',
    };
  }

  revalidatePath('/dashboard');
  revalidatePath('/transactions');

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

  const { data, error } = await supabase
    .from('transactions')
    .delete()
    .eq('transfer_group_id', parsed.data.transfer_group_id)
    .eq('user_id', user.id)
    .select('id');

  if (error) {
    return { success: false, error: error.message };
  }
  if (!data || data.length === 0) {
    return { success: false, error: 'Transfer not found' };
  }

  revalidatePath('/dashboard');
  revalidatePath('/transactions');

  return {
    success: true,
    data: { transfer_group_id: parsed.data.transfer_group_id },
  };
}
