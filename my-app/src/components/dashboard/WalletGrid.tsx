'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  archiveAccount,
  createAccount,
  renameAccount,
} from '@/src/actions/accounts';
import { formatMoney, parseMoneyToMinor } from '@/src/lib/money';
import type { AccountBalanceRow, AccountType } from '@/src/types/database.types';

export interface WalletGridProps {
  wallets: AccountBalanceRow[];
  currencyCode?: string;
}

const WALLET_TYPE_LABELS: Record<AccountType, string> = {
  cash: 'Cash',
  bank: 'Bank',
  e_wallet: 'E-Wallet',
  credit_card: 'Credit Card',
};

const WALLET_TYPE_OPTIONS: { value: AccountType; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'bank', label: 'Bank' },
  { value: 'e_wallet', label: 'E-Wallet' },
  { value: 'credit_card', label: 'Credit Card' },
];

function normalizeWalletCopy(message: string): string {
  return message
    .replace(/\bAccounts\b/g, 'Wallets')
    .replace(/\bAccount\b/g, 'Wallet')
    .replace(/\baccounts\b/g, 'wallets')
    .replace(/\baccount\b/g, 'wallet');
}

function WalletTypeIcon({ type }: { type: AccountType }) {
  switch (type) {
    case 'cash':
      return (
        <svg
          className="h-4 w-4 shrink-0 text-zinc-600"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="2" y="6" width="20" height="12" rx="2" />
          <circle cx="12" cy="12" r="2.5" />
          <path d="M6 12h.01M18 12h.01" />
        </svg>
      );
    case 'bank':
      return (
        <svg
          className="h-4 w-4 shrink-0 text-zinc-600"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 10h18M5 10v8M9 10v8M15 10v8M19 10v8M2 18h20M12 3l9 5H3l9-5Z" />
        </svg>
      );
    case 'e_wallet':
      return (
        <svg
          className="h-4 w-4 shrink-0 text-zinc-600"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="6" y="2.5" width="12" height="19" rx="2" />
          <path d="M10 17.5h4" />
        </svg>
      );
    case 'credit_card':
      return (
        <svg
          className="h-4 w-4 shrink-0 text-zinc-600"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="2" y="5" width="20" height="14" rx="2" />
          <path d="M2 10h20M6 15h4" />
        </svg>
      );
  }
}

export function WalletGrid({
  wallets,
  currencyCode = 'PHP',
}: WalletGridProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [isAdding, setIsAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<AccountType>('e_wallet');
  const [newBalance, setNewBalance] = useState('0.00');
  const [formError, setFormError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [confirmArchiveId, setConfirmArchiveId] = useState<string | null>(null);
  const [busyWalletId, setBusyWalletId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);

  const totalMinor = wallets.reduce(
    (sum, wallet) => sum + BigInt(Math.trunc(wallet.balance_minor)),
    BigInt(0)
  );

  function resetAddForm() {
    setNewName('');
    setNewType('e_wallet');
    setNewBalance('0.00');
    setFormError(null);
  }

  function handleToggleAdd() {
    setRowError(null);
    if (isAdding) {
      resetAddForm();
      setIsAdding(false);
    } else {
      setIsAdding(true);
    }
  }

  function handleCreateSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setRowError(null);

    const trimmedName = newName.trim();
    if (!trimmedName) {
      setFormError('Enter a wallet name (for example, GCash, BPI, or Cash).');
      return;
    }

    const cleanedBalance = newBalance.trim().replace(/,/g, '');
    let initialMinor = 0;
    try {
      initialMinor = parseMoneyToMinor(cleanedBalance || '0', {
        allowZero: true,
      });
    } catch {
      setFormError(
        'Opening balance must be a valid non-negative amount with up to 2 decimal places.'
      );
      return;
    }

    startTransition(async () => {
      const result = await createAccount({
        name: trimmedName,
        type: newType,
        initial_balance_minor: initialMinor,
      });

      if (!result.success) {
        const firstFieldError = result.fieldErrors
          ? Object.values(result.fieldErrors).flat()[0]
          : undefined;
        setFormError(
          normalizeWalletCopy(firstFieldError ?? result.error)
        );
        return;
      }

      resetAddForm();
      setIsAdding(false);
      router.refresh();
    });
  }

  function startRename(wallet: AccountBalanceRow) {
    setRowError(null);
    setConfirmArchiveId(null);
    setEditingId(wallet.id);
    setEditingName(wallet.name);
  }

  function cancelRename() {
    setEditingId(null);
    setEditingName('');
  }

  function handleRenameSubmit(
    event: React.FormEvent<HTMLFormElement>,
    walletId: string
  ) {
    event.preventDefault();
    setRowError(null);

    const trimmedName = editingName.trim();
    if (!trimmedName) {
      setRowError('Wallet name cannot be empty.');
      return;
    }

    setBusyWalletId(walletId);
    startTransition(async () => {
      const result = await renameAccount({ id: walletId, name: trimmedName });
      setBusyWalletId(null);

      if (!result.success) {
        const firstFieldError = result.fieldErrors
          ? Object.values(result.fieldErrors).flat()[0]
          : undefined;
        setRowError(normalizeWalletCopy(firstFieldError ?? result.error));
        return;
      }

      setEditingId(null);
      setEditingName('');
      router.refresh();
    });
  }

  function handleArchiveConfirm(walletId: string) {
    setRowError(null);
    setBusyWalletId(walletId);

    startTransition(async () => {
      const result = await archiveAccount({ id: walletId, is_archived: true });
      setBusyWalletId(null);

      if (!result.success) {
        setRowError(normalizeWalletCopy(result.error));
        return;
      }

      setConfirmArchiveId(null);
      if (editingId === walletId) {
        setEditingId(null);
        setEditingName('');
      }
      router.refresh();
    });
  }

  return (
    <section aria-labelledby="wallets-heading">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-2">
          <h2
            id="wallets-heading"
            className="text-base font-semibold tracking-tight text-zinc-950"
          >
            Wallets
          </h2>
          <span className="text-sm tabular-nums text-zinc-600">
            {wallets.length} active
          </span>
        </div>

        <button
          type="button"
          onClick={handleToggleAdd}
          aria-expanded={isAdding}
          disabled={isPending && !isAdding}
          className="inline-flex items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-900 transition-colors duration-150 hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <svg
            className="h-3.5 w-3.5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.75}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            {isAdding ? (
              <path d="M18 6 6 18M6 6l12 12" />
            ) : (
              <path d="M12 5v14M5 12h14" />
            )}
          </svg>
          {isAdding ? 'Close' : 'Add wallet'}
        </button>
      </div>

      {isAdding && (
        <form
          onSubmit={handleCreateSubmit}
          className="mb-4 border-y border-zinc-200 bg-zinc-50 px-4 py-4"
          noValidate
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <label
                htmlFor="wallet-name-input"
                className="mb-1 block text-xs font-medium text-zinc-700"
              >
                Wallet name
              </label>
              <input
                id="wallet-name-input"
                name="name"
                type="text"
                maxLength={100}
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                disabled={isPending}
                placeholder="e.g. GCash, BPI Savings"
                className="w-full rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-sm text-zinc-950 placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 disabled:bg-zinc-100"
              />
            </div>

            <div className="sm:col-span-3">
              <label
                htmlFor="wallet-type-select"
                className="mb-1 block text-xs font-medium text-zinc-700"
              >
                Type
              </label>
              <select
                id="wallet-type-select"
                name="type"
                value={newType}
                onChange={(e) => setNewType(e.target.value as AccountType)}
                disabled={isPending}
                className="w-full rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-sm text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 disabled:bg-zinc-100"
              >
                {WALLET_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-4">
              <label
                htmlFor="wallet-balance-input"
                className="mb-1 block text-xs font-medium text-zinc-700"
              >
                Opening balance ({currencyCode})
              </label>
              <input
                id="wallet-balance-input"
                name="initial_balance"
                type="text"
                inputMode="decimal"
                value={newBalance}
                onChange={(e) => setNewBalance(e.target.value)}
                disabled={isPending}
                placeholder="0.00"
                className="w-full rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-right text-sm tabular-nums text-zinc-950 placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 disabled:bg-zinc-100"
              />
            </div>
          </div>

          {formError && (
            <p
              role="alert"
              className="mt-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
            >
              {formError}
            </p>
          )}

          <div className="mt-3 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleToggleAdd}
              disabled={isPending}
              className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors duration-150 hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded-md bg-emerald-900 px-3 py-1.5 text-xs font-medium text-white transition-colors duration-150 hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isPending ? 'Saving...' : 'Save wallet'}
            </button>
          </div>
        </form>
      )}

      {rowError && (
        <div
          role="alert"
          className="mb-3 flex items-center justify-between gap-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
        >
          <span>{rowError}</span>
          <button
            type="button"
            onClick={() => setRowError(null)}
            className="shrink-0 font-medium underline underline-offset-2 hover:text-rose-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700"
          >
            Dismiss
          </button>
        </div>
      )}

      {wallets.length === 0 ? (
        <div className="border-y border-zinc-200 px-4 py-8 text-center">
          <p className="text-sm font-medium text-zinc-900">
            No active wallets yet
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs text-zinc-600">
            Add a Cash, Bank, E-Wallet, or Credit Card wallet to track live
            balances and record transactions.
          </p>
          {!isAdding && (
            <button
              type="button"
              onClick={() => setIsAdding(true)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-emerald-900 px-3 py-1.5 text-xs font-medium text-white transition-colors duration-150 hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
            >
              Add your first wallet
            </button>
          )}
        </div>
      ) : (
        <div className="border-y border-zinc-200">
          <ul className="divide-y divide-zinc-200">
            {wallets.map((wallet) => {
              const isRowBusy = isPending && busyWalletId === wallet.id;
              const isEditing = editingId === wallet.id;
              const isConfirmingArchive = confirmArchiveId === wallet.id;
              const isNegative = wallet.balance_minor < 0;

              return (
                <li
                  key={wallet.id}
                  className="flex flex-col gap-2 py-3 transition-colors duration-150 hover:bg-zinc-50/70 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                >
                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <form
                        onSubmit={(e) => handleRenameSubmit(e, wallet.id)}
                        className="flex flex-wrap items-center gap-2"
                      >
                        <label
                          htmlFor={`rename-wallet-${wallet.id}`}
                          className="sr-only"
                        >
                          Rename {wallet.name}
                        </label>
                        <input
                          id={`rename-wallet-${wallet.id}`}
                          type="text"
                          maxLength={100}
                          required
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          disabled={isRowBusy}
                          autoFocus
                          className="w-44 rounded-md border border-zinc-300 bg-white px-2 py-1 text-sm text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 disabled:bg-zinc-100"
                        />
                        <button
                          type="submit"
                          disabled={isRowBusy}
                          className="rounded-md bg-emerald-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 disabled:opacity-50"
                        >
                          {isRowBusy ? 'Saving...' : 'Save'}
                        </button>
                        <button
                          type="button"
                          onClick={cancelRename}
                          disabled={isRowBusy}
                          className="rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 disabled:opacity-50"
                        >
                          Cancel
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-center gap-2.5">
                        <WalletTypeIcon type={wallet.type} />
                        <span className="truncate text-sm font-medium text-zinc-950">
                          {wallet.name}
                        </span>
                        <span className="shrink-0 rounded-sm border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-[11px] font-medium text-zinc-700">
                          {WALLET_TYPE_LABELS[wallet.type]}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-4 sm:justify-end">
                    <span
                      className={`text-right text-sm font-semibold tabular-nums ${
                        isNegative ? 'text-rose-700' : 'text-zinc-950'
                      }`}
                    >
                      {formatMoney(wallet.balance_minor, currencyCode)}
                    </span>

                    {!isEditing && (
                      <div className="flex shrink-0 items-center gap-1.5">
                        {isConfirmingArchive ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleArchiveConfirm(wallet.id)}
                              disabled={isRowBusy}
                              className="rounded-md border border-rose-300 bg-rose-50 px-2 py-1 text-xs font-medium text-rose-800 transition-colors duration-150 hover:bg-rose-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700 disabled:opacity-50"
                            >
                              {isRowBusy ? 'Archiving...' : 'Confirm archive'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmArchiveId(null)}
                              disabled={isRowBusy}
                              className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 disabled:opacity-50"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => startRename(wallet)}
                              disabled={isPending}
                              className="rounded-md px-2 py-1 text-xs font-medium text-zinc-600 transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 disabled:opacity-50"
                              aria-label={`Rename ${wallet.name}`}
                            >
                              Rename
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRowError(null);
                                setEditingId(null);
                                setConfirmArchiveId(wallet.id);
                              }}
                              disabled={isPending}
                              className="rounded-md px-2 py-1 text-xs font-medium text-zinc-600 transition-colors duration-150 hover:bg-rose-50 hover:text-rose-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-700 disabled:opacity-50"
                              aria-label={`Archive ${wallet.name}`}
                            >
                              Archive
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="flex items-center justify-between border-t border-zinc-200 bg-zinc-50 px-2 py-2.5 text-xs">
            <span className="font-medium text-zinc-700">
              Total across {wallets.length}{' '}
              {wallets.length === 1 ? 'wallet' : 'wallets'}
            </span>
            <span className="text-right text-sm font-semibold tabular-nums text-zinc-950">
              {formatMoney(totalMinor, currencyCode)}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
