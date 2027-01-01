import type { AccountBalanceRow, AccountType } from '@/src/types/database.types';

export interface SelectableWallet {
  id: string;
  name: string;
  type: AccountType | null;
  balance_minor: number | null;
  isArchived: boolean;
}

export type EditableWalletEntryRef =
  | {
      kind: 'transaction';
      account_id: string;
      account_name?: string;
      account_type?: AccountType | null;
    }
  | {
      kind: 'transfer';
      from_account_id: string;
      to_account_id: string;
      from_account_name?: string;
      from_account_type?: AccountType | null;
      to_account_name?: string;
      to_account_type?: AccountType | null;
    };

export interface SelectableWalletsResult {
  transactionWallets: SelectableWallet[];
  fromWallets: SelectableWallet[];
  toWallets: SelectableWallet[];
}

export function buildSelectableWallets(
  activeWallets: ReadonlyArray<
    Pick<AccountBalanceRow, 'id' | 'name' | 'type' | 'balance_minor'>
  >,
  isEditMode: boolean,
  initialEntry?: EditableWalletEntryRef
): SelectableWalletsResult {
  const active: SelectableWallet[] = activeWallets.map((w) => ({
    id: w.id,
    name: w.name,
    type: w.type,
    balance_minor: w.balance_minor,
    isArchived: false,
  }));

  if (!isEditMode || !initialEntry) {
    return {
      transactionWallets: active,
      fromWallets: active,
      toWallets: active,
    };
  }

  const activeIds = new Set(active.map((w) => w.id));

  if (initialEntry.kind === 'transaction') {
    const transactionWallets = activeIds.has(initialEntry.account_id)
      ? active
      : [
          {
            id: initialEntry.account_id,
            name: initialEntry.account_name?.trim() || 'Archived wallet',
            type: initialEntry.account_type ?? null,
            balance_minor: null,
            isArchived: true,
          },
          ...active,
        ];

    return {
      transactionWallets,
      fromWallets: active,
      toWallets: active,
    };
  }

  const fromWallets = activeIds.has(initialEntry.from_account_id)
    ? active
    : [
        {
          id: initialEntry.from_account_id,
          name: initialEntry.from_account_name?.trim() || 'Archived wallet',
          type: initialEntry.from_account_type ?? null,
          balance_minor: null,
          isArchived: true,
        },
        ...active,
      ];

  const toWallets = activeIds.has(initialEntry.to_account_id)
    ? active
    : [
        {
          id: initialEntry.to_account_id,
          name: initialEntry.to_account_name?.trim() || 'Archived wallet',
          type: initialEntry.to_account_type ?? null,
          balance_minor: null,
          isArchived: true,
        },
        ...active,
      ];

  return {
    transactionWallets: active,
    fromWallets,
    toWallets,
  };
}

export function pickAlternativeWalletId(
  wallets: ReadonlyArray<SelectableWallet>,
  excludeId: string
): string | undefined {
  return (
    wallets.find((w) => !w.isArchived && w.id !== excludeId)?.id ??
    wallets.find((w) => w.id !== excludeId)?.id
  );
}
