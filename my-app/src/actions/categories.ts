'use server';

import { revalidatePath } from 'next/cache';
import { mapDbError } from '@/src/lib/db-errors';
import { createClient } from '@/src/lib/supabase/server';
import {
  createCategorySchema,
  deleteCategorySchema,
  toFieldErrors,
  updateCategorySchema,
  type CreateCategoryInput,
  type DeleteCategoryInput,
  type UpdateCategoryInput,
} from '@/src/lib/validators/finance';
import type { ActionResult, CategoryRow } from '@/src/types/database.types';

function revalidateCategoryPaths(): void {
  revalidatePath('/dashboard');
  revalidatePath('/transactions');
  revalidatePath('/budgets');
  revalidatePath('/settings');
}

export async function createCategory(
  input: CreateCategoryInput
): Promise<ActionResult<CategoryRow>> {
  const parsed = createCategorySchema.safeParse(input);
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
    .from('categories')
    .insert({
      user_id: user.id,
      name: parsed.data.name,
      type: parsed.data.type,
      color: parsed.data.color,
    })
    .select()
    .single();

  if (error || !data) {
    return {
      success: false,
      error: mapDbError(error, 'Failed to create category'),
    };
  }

  revalidateCategoryPaths();

  return { success: true, data };
}

export async function updateCategory(
  input: UpdateCategoryInput
): Promise<ActionResult<CategoryRow>> {
  const parsed = updateCategorySchema.safeParse(input);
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
    .from('categories')
    .update({
      name: parsed.data.name,
      color: parsed.data.color,
    })
    .eq('id', parsed.data.id)
    .eq('user_id', user.id)
    .select()
    .maybeSingle();

  if (error) {
    return {
      success: false,
      error: mapDbError(error, 'Failed to update category'),
    };
  }
  if (!data) {
    return { success: false, error: 'Category not found or cannot be edited' };
  }

  revalidateCategoryPaths();

  return { success: true, data };
}

export async function deleteCategory(
  input: DeleteCategoryInput
): Promise<ActionResult<{ id: string }>> {
  const parsed = deleteCategorySchema.safeParse(input);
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
    .from('categories')
    .delete()
    .eq('id', parsed.data.id)
    .eq('user_id', user.id)
    .select('id')
    .maybeSingle();

  if (error) {
    return {
      success: false,
      error: mapDbError(error, 'Failed to delete category'),
    };
  }
  if (!data) {
    return {
      success: false,
      error: 'Category not found or cannot be deleted',
    };
  }

  revalidateCategoryPaths();

  return { success: true, data: { id: data.id } };
}
