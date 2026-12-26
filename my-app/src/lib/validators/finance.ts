import { z } from 'zod';

const uuidSchema = z.uuid('Must be a valid UUID');
const isoDatetimeSchema = z.iso.datetime({ offset: true });
const positiveMinorAmountSchema = z
  .number()
  .int('Amount must be an integer in minor units')
  .positive('Amount must be greater than zero')
  .max(Number.MAX_SAFE_INTEGER, 'Amount exceeds maximum safe integer');
const safeMinorBalanceSchema = z
  .number()
  .int('Balance must be an integer in minor units')
  .min(Number.MIN_SAFE_INTEGER, 'Balance below minimum safe integer')
  .max(Number.MAX_SAFE_INTEGER, 'Balance exceeds maximum safe integer');
const optionalNoteSchema = z
  .string()
  .trim()
  .max(500, 'Note must be at most 500 characters')
  .nullable()
  .optional();

export const monthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Month must be in YYYY-MM format');

export const accountTypeSchema = z.enum(['cash', 'bank', 'e_wallet', 'credit_card']);
export const transactionTypeSchema = z.enum(['expense', 'income', 'transfer']);

const entryTransactionTypeSchema = z.enum(['expense', 'income']);

export const createAccountSchema = z.object({
  name: z.string().trim().min(1, 'Account name is required').max(100),
  type: accountTypeSchema,
  initial_balance_minor: safeMinorBalanceSchema.default(0),
});

export const renameAccountSchema = z.object({
  id: uuidSchema,
  name: z.string().trim().min(1, 'Account name is required').max(100),
});

export const archiveAccountSchema = z.object({
  id: uuidSchema,
  is_archived: z.boolean().default(true),
});

export const createTransactionSchema = z.object({
  account_id: uuidSchema,
  category_id: uuidSchema.nullable().optional(),
  type: entryTransactionTypeSchema,
  amount_minor: positiveMinorAmountSchema,
  occurred_at: isoDatetimeSchema.optional(),
  note: optionalNoteSchema,
});

export const updateTransactionSchema = z.object({
  id: uuidSchema,
  account_id: uuidSchema.optional(),
  category_id: uuidSchema.nullable().optional(),
  type: entryTransactionTypeSchema.optional(),
  amount_minor: positiveMinorAmountSchema.optional(),
  occurred_at: isoDatetimeSchema.optional(),
  note: optionalNoteSchema,
});

export const deleteTransactionSchema = z.object({
  id: uuidSchema,
});

export const createTransferSchema = z
  .object({
    from_account_id: uuidSchema,
    to_account_id: uuidSchema,
    amount_minor: positiveMinorAmountSchema,
    occurred_at: isoDatetimeSchema.optional(),
    note: optionalNoteSchema,
  })
  .refine((data) => data.from_account_id !== data.to_account_id, {
    message: 'Source and destination accounts must be different',
    path: ['to_account_id'],
  });

export const deleteTransferSchema = z.object({
  transfer_group_id: uuidSchema,
});

export const upsertBudgetSchema = z.object({
  category_id: uuidSchema,
  month: monthSchema,
  limit_minor: positiveMinorAmountSchema,
  alert_threshold_pct: z.number().int().min(1).max(100).default(80),
});

export const deleteBudgetSchema = z.object({
  id: uuidSchema,
});

export type CreateAccountInput = z.input<typeof createAccountSchema>;
export type RenameAccountInput = z.input<typeof renameAccountSchema>;
export type ArchiveAccountInput = z.input<typeof archiveAccountSchema>;
export type CreateTransactionInput = z.input<typeof createTransactionSchema>;
export type UpdateTransactionInput = z.input<typeof updateTransactionSchema>;
export type DeleteTransactionInput = z.input<typeof deleteTransactionSchema>;
export type CreateTransferInput = z.input<typeof createTransferSchema>;
export type DeleteTransferInput = z.input<typeof deleteTransferSchema>;
export type UpsertBudgetInput = z.input<typeof upsertBudgetSchema>;
export type DeleteBudgetInput = z.input<typeof deleteBudgetSchema>;
