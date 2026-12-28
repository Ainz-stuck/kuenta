'use server';

import { revalidatePath } from 'next/cache';
import { mapDbError } from '@/src/lib/db-errors';
import { createClient } from '@/src/lib/supabase/server';
import {
  deleteBudgetSchema,
  toFieldErrors,
  upsertBudgetSchema,
  type DeleteBudgetInput,
  type UpsertBudgetInput,
} from '@/src/lib/validators/finance';
import type { ActionResult, BudgetRow } from '@/src/types/database.types';

export async function upsertBudget(
  input: UpsertBudgetInput
): Promise<ActionResult<BudgetRow>> {
  const parsed = upsertBudgetSchema.safeParse(input);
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

  const { data: expenseCategory, error: categoryError } = await supabase
    .from('categories')
    .select('id')
    .eq('id', parsed.data.category_id)
    .eq('type', 'expense')
    .maybeSingle();

  if (categoryError) {
    return {
      success: false,
      error: mapDbError(categoryError, 'Failed to verify category'),
    };
  }
  if (!expenseCategory) {
    return {
      success: false,
      error: 'Budgets can only be set on expense categories',
    };
  }

  const { data, error } = await supabase
    .from('budgets')
    .upsert(
      {
        user_id: user.id,
        category_id: parsed.data.category_id,
        month: parsed.data.month,
        limit_minor: parsed.data.limit_minor,
        alert_threshold_pct: parsed.data.alert_threshold_pct,
      },
      { onConflict: 'user_id,category_id,month' }
    )
    .select()
    .single();

  if (error || !data) {
    return {
      success: false,
      error: mapDbError(error, 'Failed to save budget'),
    };
  }

  revalidatePath('/dashboard');
  revalidatePath('/budgets');

  return { success: true, data };
}

export async function deleteBudget(
  input: DeleteBudgetInput
): Promise<ActionResult<{ id: string }>> {
  const parsed = deleteBudgetSchema.safeParse(input);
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
    .from('budgets')
    .delete()
    .eq('id', parsed.data.id)
    .eq('user_id', user.id)
    .select('id')
    .maybeSingle();

  if (error) {
    return {
      success: false,
      error: mapDbError(error, 'Failed to delete budget'),
    };
  }
  if (!data) {
    return { success: false, error: 'Budget not found' };
  }

  revalidatePath('/dashboard');
  revalidatePath('/budgets');

  return { success: true, data: { id: data.id } };
}
