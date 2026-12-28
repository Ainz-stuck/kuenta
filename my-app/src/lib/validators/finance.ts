import { z } from 'zod';
import {
  MAX_MONETARY_MINOR,
  SUPPORTED_CURRENCIES,
  type SupportedCurrencyCode,
} from '@/src/lib/money';

const uuidSchema = z.uuid('Must be a valid UUID');
const isoDatetimeSchema = z.iso.datetime({ offset: true });
const positiveMinorAmountSchema = z
  .number()
  .int('Amount must be an integer in minor units')
  .positive('Amount must be greater than zero')
  .max(
    MAX_MONETARY_MINOR,
    'Amount exceeds the maximum supported limit of 10,000,000,000.00'
  );
const safeMinorBalanceSchema = z
  .number()
  .int('Balance must be an integer in minor units')
  .min(
    -MAX_MONETARY_MINOR,
    'Balance is below the minimum supported limit of -10,000,000,000.00'
  )
  .max(
    MAX_MONETARY_MINOR,
    'Balance exceeds the maximum supported limit of 10,000,000,000.00'
  );
const optionalNoteSchema = z
  .string()
  .trim()
  .max(500, 'Note must be at most 500 characters')
  .nullable()
  .optional();

const SUPPORTED_CURRENCY_CODES = new Set<string>(
  SUPPORTED_CURRENCIES.map((c) => c.code)
);

function isNearWhiteHex(hex: string): boolean {
  const r = Number.parseInt(hex.slice(1, 3), 16);
  const g = Number.parseInt(hex.slice(3, 5), 16);
  const b = Number.parseInt(hex.slice(5, 7), 16);
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance >= 240;
}

export const monthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Month must be in YYYY-MM format');

export const accountTypeSchema = z.enum([
  'cash',
  'bank',
  'e_wallet',
  'credit_card',
]);
export const transactionTypeSchema = z.enum(['expense', 'income', 'transfer']);

const entryTransactionTypeSchema = z.enum(['expense', 'income']);

export const categoryColorSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^#[0-9a-f]{6}$/, 'Color must be a 6-digit hex code (e.g. #065f46)')
  .refine(
    (hex) => !isNearWhiteHex(hex),
    'Choose a darker color for better contrast on white backgrounds'
  );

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
  account_id: uuidSchema,
  category_id: uuidSchema.nullable().optional(),
  type: entryTransactionTypeSchema,
  amount_minor: positiveMinorAmountSchema,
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
    message: 'Source and destination wallets must be different',
    path: ['to_account_id'],
  });

export const updateTransferSchema = z
  .object({
    transfer_group_id: uuidSchema,
    from_account_id: uuidSchema,
    to_account_id: uuidSchema,
    amount_minor: positiveMinorAmountSchema,
    occurred_at: isoDatetimeSchema.optional(),
    note: optionalNoteSchema,
  })
  .refine((data) => data.from_account_id !== data.to_account_id, {
    message: 'Source and destination wallets must be different',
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

export const createCategorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Category name is required')
    .max(60, 'Category name must be at most 60 characters'),
  type: entryTransactionTypeSchema,
  color: categoryColorSchema.default('#065f46'),
});

export const updateCategorySchema = z.object({
  id: uuidSchema,
  name: z
    .string()
    .trim()
    .min(1, 'Category name is required')
    .max(60, 'Category name must be at most 60 characters'),
  color: categoryColorSchema,
});

export const deleteCategorySchema = z.object({
  id: uuidSchema,
});

export const updateProfileSchema = z.object({
  currency_code: z
    .string()
    .trim()
    .toUpperCase()
    .refine(
      (code): code is SupportedCurrencyCode => SUPPORTED_CURRENCY_CODES.has(code),
      'Please select a supported currency'
    ),
  timezone: z
    .string()
    .trim()
    .min(1, 'Timezone is required')
    .max(100, 'Timezone is invalid')
    .refine((tz) => {
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date());
        return true;
      } catch {
        return false;
      }
    }, 'Please select a valid IANA timezone'),
});

export type CreateAccountInput = z.input<typeof createAccountSchema>;
export type RenameAccountInput = z.input<typeof renameAccountSchema>;
export type ArchiveAccountInput = z.input<typeof archiveAccountSchema>;
export type CreateTransactionInput = z.input<typeof createTransactionSchema>;
export type UpdateTransactionInput = z.input<typeof updateTransactionSchema>;
export type DeleteTransactionInput = z.input<typeof deleteTransactionSchema>;
export type CreateTransferInput = z.input<typeof createTransferSchema>;
export type UpdateTransferInput = z.input<typeof updateTransferSchema>;
export type DeleteTransferInput = z.input<typeof deleteTransferSchema>;
export type UpsertBudgetInput = z.input<typeof upsertBudgetSchema>;
export type DeleteBudgetInput = z.input<typeof deleteBudgetSchema>;
export type CreateCategoryInput = z.input<typeof createCategorySchema>;
export type UpdateCategoryInput = z.input<typeof updateCategorySchema>;
export type DeleteCategoryInput = z.input<typeof deleteCategorySchema>;
export type UpdateProfileInput = z.input<typeof updateProfileSchema>;

export function toFieldErrors(
  raw: Record<string, string[] | undefined>
): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(raw).filter((entry): entry is [string, string[]] =>
      Array.isArray(entry[1])
    )
  );
}
