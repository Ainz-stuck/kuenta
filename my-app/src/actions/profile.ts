'use server';

import { mapDbError } from '@/src/lib/db-errors';
import { revalidateWorkspacePaths } from '@/src/lib/revalidate';
import { createClient } from '@/src/lib/supabase/server';
import {
  toFieldErrors,
  updateProfileSchema,
  type UpdateProfileInput,
} from '@/src/lib/validators/finance';
import type { ActionResult, Database } from '@/src/types/database.types';

type ProfileRow = Database['public']['Tables']['profiles']['Row'];

export async function updateProfile(
  input: UpdateProfileInput
): Promise<ActionResult<ProfileRow>> {
  const parsed = updateProfileSchema.safeParse(input);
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
    .from('profiles')
    .update({
      currency_code: parsed.data.currency_code,
      timezone: parsed.data.timezone,
    })
    .eq('id', user.id)
    .select()
    .maybeSingle();

  if (error) {
    return {
      success: false,
      error: mapDbError(error, 'Failed to update profile settings'),
    };
  }
  if (!data) {
    return { success: false, error: 'Profile not found' };
  }

  revalidateWorkspacePaths();

  return { success: true, data };
}
