import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockCreateClient = vi.fn();
const mockRevalidatePath = vi.fn();

vi.mock('@/src/lib/supabase/server', () => ({
  createClient: (...args: unknown[]) => mockCreateClient(...args),
}));

vi.mock('next/cache', () => ({
  revalidatePath: (...args: unknown[]) => mockRevalidatePath(...args),
}));

import {
  archiveAccount,
  createAccount,
  renameAccount,
} from '@/src/actions/accounts';
import { deleteBudget, upsertBudget } from '@/src/actions/budgets';
import {
  createCategory,
  deleteCategory,
  updateCategory,
} from '@/src/actions/categories';
import { updateProfile } from '@/src/actions/profile';
import {
  createTransaction,
  createTransfer,
  deleteTransaction,
  deleteTransfer,
  updateTransaction,
  updateTransfer,
} from '@/src/actions/transactions';

const USER_ID = '00000000-0000-4000-8000-000000000001';
const WALLET_A = '11111111-1111-4111-8111-111111111111';
const WALLET_B = '22222222-2222-4222-8222-222222222222';
const CAT_EXPENSE = '33333333-3333-4333-8333-333333333333';
const TX_ID = '44444444-4444-4444-8444-444444444444';
const GROUP_ID = '55555555-5555-4555-8555-555555555555';
const BUDGET_ID = '66666666-6666-4666-8666-666666666666';
const ISO_NOW = '2026-04-15T04:30:00.000Z';

type QueryResult = { data: unknown; error: { code?: string; message: string } | null };

interface MockQueryPlan {
  table: string;
  result: QueryResult;
}

function createMockSupabase(opts: {
  user?: { id: string } | null;
  authError?: { message: string } | null;
  fromQueue?: MockQueryPlan[];
  rpcImpl?: (fn: string, params?: Record<string, unknown>) => Promise<QueryResult>;
}) {
  const queue = [...(opts.fromQueue ?? [])];
  const recordedCalls: Array<{
    table: string;
    ops: Array<[string, ...unknown[]]>;
  }> = [];

  const rpcMock = vi.fn(
    opts.rpcImpl ??
      (async () => ({ data: null, error: null }))
  );

  const client = {
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: opts.user === undefined ? { id: USER_ID } : opts.user },
        error: opts.authError ?? null,
      })),
    },
    from: vi.fn((table: string) => {
      const nextPlan = queue.shift();
      if (!nextPlan) {
        throw new Error(`Unexpected supabase.from("${table}") call`);
      }
      expect(table).toBe(nextPlan.table);

      const ops: Array<[string, ...unknown[]]> = [];
      recordedCalls.push({ table, ops });

      const builder: Record<string, unknown> = {};
      for (const method of [
        'select',
        'insert',
        'update',
        'upsert',
        'delete',
        'eq',
        'is',
      ]) {
        builder[method] = (...args: unknown[]) => {
          ops.push([method, ...args]);
          return builder;
        };
      }
      builder.single = async () => nextPlan.result;
      builder.maybeSingle = async () => nextPlan.result;
      builder.then = (
        resolve: (value: QueryResult) => unknown,
        reject?: (reason: unknown) => unknown
      ) => Promise.resolve(nextPlan.result).then(resolve, reject);

      return builder;
    }),
    rpc: rpcMock,
  };

  return { client, recordedCalls, rpcMock };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('Server Actions auth & validation guards', () => {
  it('returns Unauthorized when getUser returns null across write actions', async () => {
    const { client } = createMockSupabase({ user: null });
    mockCreateClient.mockResolvedValue(client);

    const results = await Promise.all([
      createAccount({ name: 'Cash', type: 'cash' }),
      renameAccount({ id: WALLET_A, name: 'Main Cash' }),
      archiveAccount({ id: WALLET_A, is_archived: true }),
      createTransaction({
        account_id: WALLET_A,
        type: 'expense',
        amount_minor: 500,
      }),
      updateTransaction({
        id: TX_ID,
        account_id: WALLET_A,
        type: 'expense',
        amount_minor: 500,
        occurred_at: ISO_NOW,
      }),
      deleteTransaction({ id: TX_ID }),
      createTransfer({
        from_account_id: WALLET_A,
        to_account_id: WALLET_B,
        amount_minor: 500,
      }),
      updateTransfer({
        transfer_group_id: GROUP_ID,
        from_account_id: WALLET_A,
        to_account_id: WALLET_B,
        amount_minor: 500,
        occurred_at: ISO_NOW,
      }),
      deleteTransfer({ transfer_group_id: GROUP_ID }),
      upsertBudget({
        category_id: CAT_EXPENSE,
        month: '2026-04',
        limit_minor: 10000,
      }),
      deleteBudget({ id: BUDGET_ID }),
      createCategory({ name: 'Pets', type: 'expense', color: '#0f766e' }),
      updateCategory({ id: CAT_EXPENSE, name: 'Pets', color: '#0f766e' }),
      deleteCategory({ id: CAT_EXPENSE }),
      updateProfile({ currency_code: 'PHP', timezone: 'Asia/Manila' }),
    ]);

    for (const res of results) {
      expect(res).toEqual({ success: false, error: 'Unauthorized' });
    }
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it('returns Zod fieldErrors before calling Supabase on invalid inputs', async () => {
    const resTx = await createTransaction({
      account_id: 'bad-uuid',
      type: 'expense',
      amount_minor: 0,
    });
    expect(resTx.success).toBe(false);
    if (!resTx.success) {
      expect(resTx.error).toBe('Validation failed');
      expect(resTx.fieldErrors?.account_id).toBeDefined();
      expect(resTx.fieldErrors?.amount_minor).toBeDefined();
    }

    const resProfile = await updateProfile({
      currency_code: 'JPY' as 'PHP',
      timezone: 'Mars/Invalid',
    });
    expect(resProfile.success).toBe(false);
    if (!resProfile.success) {
      expect(resProfile.fieldErrors?.currency_code).toBeDefined();
      expect(resProfile.fieldErrors?.timezone).toBeDefined();
    }

    expect(mockCreateClient).not.toHaveBeenCalled();
  });
});

describe('transactions Server Actions', () => {
  it('createTransaction validates active wallet & category type and revalidates workspace', async () => {
    const createdRow = {
      id: TX_ID,
      user_id: USER_ID,
      account_id: WALLET_A,
      category_id: CAT_EXPENSE,
      type: 'expense',
      amount_minor: 15000,
      occurred_at: ISO_NOW,
      transfer_group_id: null,
      note: 'Lunch',
      created_at: ISO_NOW,
    };

    const { client } = createMockSupabase({
      fromQueue: [
        { table: 'accounts', result: { data: { id: WALLET_A }, error: null } },
        { table: 'categories', result: { data: { id: CAT_EXPENSE }, error: null } },
        { table: 'transactions', result: { data: createdRow, error: null } },
      ],
    });
    mockCreateClient.mockResolvedValueOnce(client);

    const res = await createTransaction({
      account_id: WALLET_A,
      category_id: CAT_EXPENSE,
      type: 'expense',
      amount_minor: 15000,
      occurred_at: ISO_NOW,
      note: 'Lunch',
    });

    expect(res).toEqual({ success: true, data: createdRow });
    expect(mockRevalidatePath).toHaveBeenCalledWith('/dashboard');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/transactions');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/budgets');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/settings');
  });

  it('updateTransaction allows keeping an already-archived wallet unchanged', async () => {
    const updatedRow = {
      id: TX_ID,
      user_id: USER_ID,
      account_id: WALLET_A,
      category_id: null,
      type: 'expense',
      amount_minor: 25000,
      occurred_at: ISO_NOW,
      transfer_group_id: null,
      note: 'Updated on archived wallet',
      created_at: ISO_NOW,
    };

    // Note: accounts table is NOT queried when account_id stays WALLET_A
    const { client } = createMockSupabase({
      fromQueue: [
        {
          table: 'transactions',
          result: { data: { id: TX_ID, account_id: WALLET_A }, error: null },
        },
        {
          table: 'transactions',
          result: { data: updatedRow, error: null },
        },
      ],
    });
    mockCreateClient.mockResolvedValueOnce(client);

    const res = await updateTransaction({
      id: TX_ID,
      account_id: WALLET_A,
      category_id: null,
      type: 'expense',
      amount_minor: 25000,
      occurred_at: ISO_NOW,
      note: 'Updated on archived wallet',
    });

    expect(res).toEqual({ success: true, data: updatedRow });
    expect(mockRevalidatePath).toHaveBeenCalledWith('/transactions');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/settings');
  });

  it('updateTransaction preserves note when omitted and clears note when explicitly null', async () => {
    const baseRow = {
      id: TX_ID,
      user_id: USER_ID,
      account_id: WALLET_A,
      category_id: null,
      type: 'expense',
      amount_minor: 12000,
      occurred_at: ISO_NOW,
      transfer_group_id: null,
      note: 'Original note',
      created_at: ISO_NOW,
    };

    const omitMock = createMockSupabase({
      fromQueue: [
        {
          table: 'transactions',
          result: { data: { id: TX_ID, account_id: WALLET_A }, error: null },
        },
        {
          table: 'transactions',
          result: { data: baseRow, error: null },
        },
      ],
    });
    mockCreateClient.mockResolvedValueOnce(omitMock.client);

    const omittedRes = await updateTransaction({
      id: TX_ID,
      account_id: WALLET_A,
      category_id: null,
      type: 'expense',
      amount_minor: 12000,
      occurred_at: ISO_NOW,
    });
    expect(omittedRes.success).toBe(true);
    const omitUpdateOp = omitMock.recordedCalls[1]?.ops.find(
      ([op]) => op === 'update'
    );
    expect(omitUpdateOp?.[1]).not.toHaveProperty('note');

    const clearMock = createMockSupabase({
      fromQueue: [
        {
          table: 'transactions',
          result: { data: { id: TX_ID, account_id: WALLET_A }, error: null },
        },
        {
          table: 'transactions',
          result: { data: { ...baseRow, note: null }, error: null },
        },
      ],
    });
    mockCreateClient.mockResolvedValueOnce(clearMock.client);

    const clearedRes = await updateTransaction({
      id: TX_ID,
      account_id: WALLET_A,
      category_id: null,
      type: 'expense',
      amount_minor: 12000,
      occurred_at: ISO_NOW,
      note: null,
    });
    expect(clearedRes.success).toBe(true);
    const clearUpdateOp = clearMock.recordedCalls[1]?.ops.find(
      ([op]) => op === 'update'
    );
    expect(clearUpdateOp?.[1]).toMatchObject({ note: null });
  });

  it('updateTransaction rejects switching to a different archived wallet', async () => {
    const { client } = createMockSupabase({
      fromQueue: [
        {
          table: 'transactions',
          result: { data: { id: TX_ID, account_id: WALLET_A }, error: null },
        },
        {
          table: 'accounts',
          result: { data: null, error: null },
        },
      ],
    });
    mockCreateClient.mockResolvedValueOnce(client);

    const res = await updateTransaction({
      id: TX_ID,
      account_id: WALLET_B,
      category_id: null,
      type: 'expense',
      amount_minor: 25000,
      occurred_at: ISO_NOW,
      note: 'Attempt switch to archived wallet',
    });

    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.error.toLowerCase()).toContain('archived');
    }
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it('deleteTransaction rejects deleting an individual transfer leg', async () => {
    const { client, recordedCalls } = createMockSupabase({
      fromQueue: [
        { table: 'transactions', result: { data: null, error: null } },
      ],
    });
    mockCreateClient.mockResolvedValueOnce(client);

    const res = await deleteTransaction({ id: TX_ID });

    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.error.toLowerCase()).toContain('transfer');
    }
    expect(recordedCalls[0]?.ops).toContainEqual([
      'is',
      'transfer_group_id',
      null,
    ]);
    expect(mockRevalidatePath).not.toHaveBeenCalled();
  });

  it('createTransfer, updateTransfer, and deleteTransfer invoke atomic RPCs and revalidate', async () => {
    const createMock = createMockSupabase({
      rpcImpl: async () => ({ data: GROUP_ID, error: null }),
    });
    mockCreateClient.mockResolvedValueOnce(createMock.client);

    const created = await createTransfer({
      from_account_id: WALLET_A,
      to_account_id: WALLET_B,
      amount_minor: 50000,
      occurred_at: ISO_NOW,
      note: 'Top up',
    });
    expect(created).toEqual({
      success: true,
      data: { transfer_group_id: GROUP_ID },
    });
    expect(createMock.rpcMock).toHaveBeenCalledWith('create_transfer', {
      p_from_account: WALLET_A,
      p_to_account: WALLET_B,
      p_amount_minor: 50000,
      p_occurred_at: ISO_NOW,
      p_note: 'Top up',
    });

    const updateMock = createMockSupabase({
      rpcImpl: async () => ({ data: GROUP_ID, error: null }),
    });
    mockCreateClient.mockResolvedValueOnce(updateMock.client);

    const updated = await updateTransfer({
      transfer_group_id: GROUP_ID,
      from_account_id: WALLET_B,
      to_account_id: WALLET_A,
      amount_minor: 75000,
      occurred_at: ISO_NOW,
      note: 'Edited transfer',
    });
    expect(updated).toEqual({
      success: true,
      data: { transfer_group_id: GROUP_ID },
    });
    expect(updateMock.rpcMock).toHaveBeenCalledWith('update_transfer', {
      p_transfer_group_id: GROUP_ID,
      p_from_account: WALLET_B,
      p_to_account: WALLET_A,
      p_amount_minor: 75000,
      p_occurred_at: ISO_NOW,
      p_update_note: true,
      p_note: 'Edited transfer',
    });
    expect(mockRevalidatePath).toHaveBeenCalledWith('/settings');

    const omitNoteMock = createMockSupabase({
      rpcImpl: async () => ({ data: GROUP_ID, error: null }),
    });
    mockCreateClient.mockResolvedValueOnce(omitNoteMock.client);

    const omittedNote = await updateTransfer({
      transfer_group_id: GROUP_ID,
      from_account_id: WALLET_B,
      to_account_id: WALLET_A,
      amount_minor: 75000,
      occurred_at: ISO_NOW,
    });
    expect(omittedNote).toEqual({
      success: true,
      data: { transfer_group_id: GROUP_ID },
    });
    expect(omitNoteMock.rpcMock).toHaveBeenCalledWith('update_transfer', {
      p_transfer_group_id: GROUP_ID,
      p_from_account: WALLET_B,
      p_to_account: WALLET_A,
      p_amount_minor: 75000,
      p_occurred_at: ISO_NOW,
      p_update_note: false,
      p_note: null,
    });

    const clearNoteMock = createMockSupabase({
      rpcImpl: async () => ({ data: GROUP_ID, error: null }),
    });
    mockCreateClient.mockResolvedValueOnce(clearNoteMock.client);

    const clearedNote = await updateTransfer({
      transfer_group_id: GROUP_ID,
      from_account_id: WALLET_B,
      to_account_id: WALLET_A,
      amount_minor: 75000,
      occurred_at: ISO_NOW,
      note: null,
    });
    expect(clearedNote).toEqual({
      success: true,
      data: { transfer_group_id: GROUP_ID },
    });
    expect(clearNoteMock.rpcMock).toHaveBeenCalledWith('update_transfer', {
      p_transfer_group_id: GROUP_ID,
      p_from_account: WALLET_B,
      p_to_account: WALLET_A,
      p_amount_minor: 75000,
      p_occurred_at: ISO_NOW,
      p_update_note: true,
      p_note: null,
    });

    const deleteMock = createMockSupabase({
      rpcImpl: async () => ({ data: 2, error: null }),
    });
    mockCreateClient.mockResolvedValueOnce(deleteMock.client);

    const deleted = await deleteTransfer({ transfer_group_id: GROUP_ID });
    expect(deleted).toEqual({
      success: true,
      data: { transfer_group_id: GROUP_ID },
    });
    expect(deleteMock.rpcMock).toHaveBeenCalledWith('delete_transfer', {
      p_transfer_group_id: GROUP_ID,
    });
  });
});

describe('accounts Server Actions', () => {
  it('createAccount supports negative credit-card opening balance, enforces wallet validation copy, and revalidates /settings', async () => {
    const invalid = await createAccount({
      name: '   ',
      type: 'credit_card',
      initial_balance_minor: -50000,
    });
    expect(invalid.success).toBe(false);
    if (!invalid.success) {
      expect(invalid.fieldErrors?.name).toEqual(['Wallet name is required']);
    }
    expect(mockCreateClient).not.toHaveBeenCalled();

    const accountRow = {
      id: WALLET_A,
      user_id: USER_ID,
      name: 'BPI Visa',
      type: 'credit_card',
      initial_balance_minor: -50000,
      is_archived: false,
      created_at: ISO_NOW,
    };
    const { client, recordedCalls } = createMockSupabase({
      fromQueue: [{ table: 'accounts', result: { data: accountRow, error: null } }],
    });
    mockCreateClient.mockResolvedValueOnce(client);

    const created = await createAccount({
      name: '  BPI Visa  ',
      type: 'credit_card',
      initial_balance_minor: -50000,
    });
    expect(created).toEqual({ success: true, data: accountRow });
    expect(recordedCalls[0]?.ops).toContainEqual([
      'insert',
      {
        user_id: USER_ID,
        name: 'BPI Visa',
        type: 'credit_card',
        initial_balance_minor: -50000,
      },
    ]);
    expect(mockRevalidatePath).toHaveBeenCalledWith('/dashboard');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/transactions');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/budgets');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/settings');
  });

  it('renameAccount updates owned wallet and returns Wallet not found when absent', async () => {
    const missingMock = createMockSupabase({
      fromQueue: [{ table: 'accounts', result: { data: null, error: null } }],
    });
    mockCreateClient.mockResolvedValueOnce(missingMock.client);

    const missing = await renameAccount({ id: WALLET_A, name: 'Main GCash' });
    expect(missing).toEqual({ success: false, error: 'Wallet not found' });

    const renamedRow = {
      id: WALLET_A,
      user_id: USER_ID,
      name: 'Main GCash',
      type: 'e_wallet',
      initial_balance_minor: 0,
      is_archived: false,
      created_at: ISO_NOW,
    };
    const okMock = createMockSupabase({
      fromQueue: [{ table: 'accounts', result: { data: renamedRow, error: null } }],
    });
    mockCreateClient.mockResolvedValueOnce(okMock.client);

    const renamed = await renameAccount({ id: WALLET_A, name: 'Main GCash' });
    expect(renamed).toEqual({ success: true, data: renamedRow });
    expect(okMock.recordedCalls[0]?.ops).toContainEqual(['eq', 'user_id', USER_ID]);
    expect(mockRevalidatePath).toHaveBeenCalledWith('/settings');
  });

  it('archiveAccount archives and restores owned wallets and revalidates /settings', async () => {
    const archivedRow = {
      id: WALLET_A,
      user_id: USER_ID,
      name: 'Old Wallet',
      type: 'bank',
      initial_balance_minor: 0,
      is_archived: true,
      created_at: ISO_NOW,
    };
    const archiveMock = createMockSupabase({
      fromQueue: [{ table: 'accounts', result: { data: archivedRow, error: null } }],
    });
    mockCreateClient.mockResolvedValueOnce(archiveMock.client);

    const archived = await archiveAccount({ id: WALLET_A, is_archived: true });
    expect(archived).toEqual({ success: true, data: archivedRow });
    expect(archiveMock.recordedCalls[0]?.ops).toContainEqual([
      'update',
      { is_archived: true },
    ]);
    expect(mockRevalidatePath).toHaveBeenCalledWith('/settings');

    mockRevalidatePath.mockClear();
    const restoredRow = { ...archivedRow, is_archived: false };
    const restoreMock = createMockSupabase({
      fromQueue: [{ table: 'accounts', result: { data: restoredRow, error: null } }],
    });
    mockCreateClient.mockResolvedValueOnce(restoreMock.client);

    const restored = await archiveAccount({ id: WALLET_A, is_archived: false });
    expect(restored).toEqual({ success: true, data: restoredRow });
    expect(restoreMock.recordedCalls[0]?.ops).toContainEqual([
      'update',
      { is_archived: false },
    ]);
    expect(mockRevalidatePath).toHaveBeenCalledWith('/settings');
  });
});

describe('budgets, categories, and profile Server Actions', () => {
  it('upsertBudget rejects non-expense categories and saves valid expense budgets', async () => {
    const rejectMock = createMockSupabase({
      fromQueue: [{ table: 'categories', result: { data: null, error: null } }],
    });
    mockCreateClient.mockResolvedValueOnce(rejectMock.client);

    const rejected = await upsertBudget({
      category_id: CAT_EXPENSE,
      month: '2026-04',
      limit_minor: 500000,
    });
    expect(rejected.success).toBe(false);

    const budgetRow = {
      id: '66666666-6666-4666-8666-666666666666',
      user_id: USER_ID,
      category_id: CAT_EXPENSE,
      month: '2026-04',
      limit_minor: 500000,
      alert_threshold_pct: 80,
      created_at: ISO_NOW,
    };
    const okMock = createMockSupabase({
      fromQueue: [
        { table: 'categories', result: { data: { id: CAT_EXPENSE }, error: null } },
        { table: 'budgets', result: { data: budgetRow, error: null } },
      ],
    });
    mockCreateClient.mockResolvedValueOnce(okMock.client);

    const saved = await upsertBudget({
      category_id: CAT_EXPENSE,
      month: '2026-04',
      limit_minor: 500000,
      alert_threshold_pct: 80,
    });
    expect(saved).toEqual({ success: true, data: budgetRow });
    expect(mockRevalidatePath).toHaveBeenCalledWith('/budgets');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/settings');
  });

  it('deleteBudget handles not-found and deletes owned budget with /settings revalidation', async () => {
    const missingMock = createMockSupabase({
      fromQueue: [{ table: 'budgets', result: { data: null, error: null } }],
    });
    mockCreateClient.mockResolvedValueOnce(missingMock.client);

    const missing = await deleteBudget({ id: BUDGET_ID });
    expect(missing).toEqual({ success: false, error: 'Budget not found' });
    expect(mockRevalidatePath).not.toHaveBeenCalled();

    const okMock = createMockSupabase({
      fromQueue: [
        { table: 'budgets', result: { data: { id: BUDGET_ID }, error: null } },
      ],
    });
    mockCreateClient.mockResolvedValueOnce(okMock.client);

    const deleted = await deleteBudget({ id: BUDGET_ID });
    expect(deleted).toEqual({ success: true, data: { id: BUDGET_ID } });
    expect(okMock.recordedCalls[0]?.ops).toContainEqual(['eq', 'user_id', USER_ID]);
    expect(mockRevalidatePath).toHaveBeenCalledWith('/dashboard');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/budgets');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/settings');
  });

  it('createCategory, updateCategory, and deleteCategory enforce ownership and map duplicate errors', async () => {
    const categoryRow = {
      id: CAT_EXPENSE,
      user_id: USER_ID,
      name: 'Coffee',
      type: 'expense',
      icon: 'tag',
      color: '#064e3b',
      created_at: ISO_NOW,
    };

    const createDupMock = createMockSupabase({
      fromQueue: [
        {
          table: 'categories',
          result: {
            data: null,
            error: { code: '23505', message: 'duplicate key value' },
          },
        },
      ],
    });
    mockCreateClient.mockResolvedValueOnce(createDupMock.client);

    const dup = await createCategory({
      name: 'Coffee',
      type: 'expense',
      color: '#064e3b',
    });
    expect(dup.success).toBe(false);
    if (!dup.success) {
      expect(dup.error.toLowerCase()).toContain('already exists');
    }

    const presetConflictMock = createMockSupabase({
      fromQueue: [
        {
          table: 'categories',
          result: {
            data: null,
            error: {
              code: '22023',
              message:
                'Category name conflicts with a built-in preset category',
            },
          },
        },
      ],
    });
    mockCreateClient.mockResolvedValueOnce(presetConflictMock.client);

    const presetConflict = await createCategory({
      name: 'Food & Dining',
      type: 'expense',
      color: '#064e3b',
    });
    expect(presetConflict).toEqual({
      success: false,
      error: 'A category with that name already exists',
    });

    const createOkMock = createMockSupabase({
      fromQueue: [
        { table: 'categories', result: { data: categoryRow, error: null } },
      ],
    });
    mockCreateClient.mockResolvedValueOnce(createOkMock.client);

    const created = await createCategory({
      name: 'Coffee',
      type: 'expense',
      color: '#064e3b',
    });
    expect(created).toEqual({ success: true, data: categoryRow });
    expect(mockRevalidatePath).toHaveBeenCalledWith('/settings');

    const updateOkMock = createMockSupabase({
      fromQueue: [
        {
          table: 'categories',
          result: {
            data: { ...categoryRow, name: 'Espresso', color: '#1d4ed8' },
            error: null,
          },
        },
      ],
    });
    mockCreateClient.mockResolvedValueOnce(updateOkMock.client);

    const updated = await updateCategory({
      id: CAT_EXPENSE,
      name: 'Espresso',
      color: '#1d4ed8',
    });
    expect(updated.success).toBe(true);
    expect(updateOkMock.recordedCalls[0]?.ops).toContainEqual([
      'eq',
      'user_id',
      USER_ID,
    ]);

    const deleteOkMock = createMockSupabase({
      fromQueue: [
        { table: 'categories', result: { data: { id: CAT_EXPENSE }, error: null } },
      ],
    });
    mockCreateClient.mockResolvedValueOnce(deleteOkMock.client);

    const deleted = await deleteCategory({ id: CAT_EXPENSE });
    expect(deleted).toEqual({ success: true, data: { id: CAT_EXPENSE } });
    expect(deleteOkMock.recordedCalls[0]?.ops).toContainEqual([
      'eq',
      'user_id',
      USER_ID,
    ]);
  });

  it('updateProfile updates currency_code and timezone and revalidates workspace routes', async () => {
    const profileRow = {
      id: USER_ID,
      currency_code: 'SGD',
      timezone: 'Asia/Singapore',
      created_at: ISO_NOW,
    };
    const { client, recordedCalls } = createMockSupabase({
      fromQueue: [
        { table: 'profiles', result: { data: profileRow, error: null } },
      ],
    });
    mockCreateClient.mockResolvedValueOnce(client);

    const res = await updateProfile({
      currency_code: 'SGD',
      timezone: 'Asia/Singapore',
    });

    expect(res).toEqual({ success: true, data: profileRow });
    expect(recordedCalls[0]?.ops).toContainEqual(['eq', 'id', USER_ID]);
    expect(mockRevalidatePath).toHaveBeenCalledWith('/dashboard');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/transactions');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/budgets');
    expect(mockRevalidatePath).toHaveBeenCalledWith('/settings');
  });
});
