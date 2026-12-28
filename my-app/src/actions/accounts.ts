'use server';

import { revalidatePath } from 'next/cache';
import { mapDbError } from '@/src/lib/db-errors';
import { createClient } from '@/src/lib/supabase/server';
import {
  archiveAccountSchema,
  createAccountSchema,
  renameAccountSchema,
  toFieldErrors,
  type ArchiveAccountInput,
  type CreateAccountInput,
  type RenameAccountInput,
} from '@/src/lib/validators/finance';
import type { AccountRow, ActionResult } from '@/src/types/database.types';

export async function createAccount(
  input: CreateAccountInput
): Promise<ActionResult<AccountRow>> {
  const parsed = createAccountSchema.safeParse(input);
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
    .from('accounts')
    .insert({
      user_id: user.id,
      name: parsed.data.name,
      type: parsed.data.type,
      initial_balance_minor: parsed.data.initial_balance_minor,
    })
    .select()
    .single();

  if (error || !data) {
    return {
      success: false,
      error: mapDbError(error, 'Failed to create wallet'),
    };
  }

  revalidatePath('/dashboard');
  revalidatePath('/transactions');
  revalidatePath('/budgets');

  return { success: true, data };
}

export async function renameAccount(
  input: RenameAccountInput
): Promise<ActionResult<AccountRow>> {
  const parsed = renameAccountSchema.safeParse(input);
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
    .from('accounts')
    .update({ name: parsed.data.name })
    .eq('id', parsed.data.id)
    .eq('user_id', user.id)
    .select()
    .maybeSingle();

  if (error) {
    return {
      success: false,
      error: mapDbError(error, 'Failed to rename wallet'),
    };
  }
  if (!data) {
    return { success: false, error: 'Wallet not found' };
  }

  revalidatePath('/dashboard');
  revalidatePath('/transactions');
  revalidatePath('/budgets');

  return { success: true, data };
}

export async function archiveAccount(
  input: ArchiveAccountInput
): Promise<ActionResult<AccountRow>> {
  const parsed = archiveAccountSchema.safeParse(input);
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
    .from('accounts')
    .update({ is_archived: parsed.data.is_archived })
    .eq('id', parsed.data.id)
    .eq('user_id', user.id)
    .select()
    .maybeSingle();

  if (error) {
    return {
      success: false,
      error: mapDbError(error, 'Failed to update wallet'),
    };
  }
  if (!data) {
    return { success: false, error: 'Wallet not found' };
  }

  revalidatePath('/dashboard');
  revalidatePath('/transactions');
  revalidatePath('/budgets');

  return { success: true, data };
}
