import { revalidatePath } from 'next/cache';

const WORKSPACE_PATHS = [
  '/dashboard',
  '/transactions',
  '/budgets',
  '/settings',
] as const;

export function revalidateWorkspacePaths(): void {
  for (const path of WORKSPACE_PATHS) {
    revalidatePath(path);
  }
}
