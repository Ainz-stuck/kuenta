'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  archiveAccount,
  createAccount,
  renameAccount,
} from '@/src/actions/accounts';
import {
  EmptyState,
  MoneyDisplay,
  WALLET_TYPE_LABELS,
  WalletTypeIcon,
} from '@/src/components/ui/FinanceChrome';
import { useToast } from '@/src/components/ui/ToastProvider';
import { formatMoney, parseMoneyToMinor } from '@/src/lib/money';
import type { AccountBalanceRow, AccountType } from '@/src/types/database.types';

export interface WalletGridProps {
  wallets: AccountBalanceRow[];
  archivedWallets?: AccountBalanceRow[];
  currencyCode?: string;
}

const WALLET_TYPE_OPTIONS: { value: AccountType; label: string }[] = (
  Object.entries(WALLET_TYPE_LABELS) as [AccountType, string][]
).map(([value, label]) => ({ value, label }));

function normalizeWalletCopy(message: string): string {
  return message
    .replace(/\bAccounts\b/g, 'Wallets')
    .replace(/\bAccount\b/g, 'Wallet')
    .replace(/\baccounts\b/g, 'wallets')
    .replace(/\baccount\b/g, 'wallet');
}

export function WalletGrid({
  wallets,
  archivedWallets = [],
  currencyCode = 'PHP',
}: WalletGridProps) {
  const router = useRouter();
  const { toast } = useToast();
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
  const [showArchived, setShowArchived] = useState(false);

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
    if (isPending) return;
    setFormError(null);
    setRowError(null);

    const trimmedName = newName.trim();
    if (!trimmedName) {
      setFormError('Enter a wallet name (for example, GCash, BPI, or Cash).');
      return;
    }

    let initialMinor = 0;
    try {
      initialMinor = parseMoneyToMinor(newBalance.trim() || '0', {
        allowZero: true,
        allowNegative: true,
      });
    } catch {
      setFormError(
        'Opening balance must be a valid amount with up to 2 decimal places (negative amounts allowed for credit cards, e.g. -8320.25).'
      );
      return;
    }

    startTransition(async () => {
      try {
        const result = await createAccount({
          name: trimmedName,
          type: newType,
          initial_balance_minor: initialMinor,
        });

        if (!result.success) {
          const firstFieldError = result.fieldErrors
            ? Object.values(result.fieldErrors).flat()[0]
            : undefined;
          setFormError(normalizeWalletCopy(firstFieldError ?? result.error));
          return;
        }

        resetAddForm();
        setIsAdding(false);
        toast({ message: 'Wallet added', tone: 'success' });
        router.refresh();
      } catch {
        setFormError(
          'Could not save wallet due to a network error. Please try again.'
        );
      }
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
    setRowError(null);
  }

  function handleRenameSubmit(
    event: React.FormEvent<HTMLFormElement>,
    walletId: string
  ) {
    event.preventDefault();
    if (isPending) return;
    setRowError(null);

    const trimmedName = editingName.trim();
    if (!trimmedName) {
      setRowError('Wallet name cannot be empty.');
      return;
    }

    setBusyWalletId(walletId);
    startTransition(async () => {
      try {
        const result = await renameAccount({ id: walletId, name: trimmedName });

        if (!result.success) {
          const firstFieldError = result.fieldErrors
            ? Object.values(result.fieldErrors).flat()[0]
            : undefined;
          setRowError(normalizeWalletCopy(firstFieldError ?? result.error));
          return;
        }

        setEditingId(null);
        setEditingName('');
        toast({ message: 'Wallet renamed', tone: 'success' });
        router.refresh();
      } catch {
        setRowError(
          'Could not rename wallet due to a network error. Please try again.'
        );
      } finally {
        setBusyWalletId(null);
      }
    });
  }

  function handleArchiveConfirm(walletId: string) {
    if (isPending) return;
    setRowError(null);
    setBusyWalletId(walletId);

    startTransition(async () => {
      try {
        const result = await archiveAccount({
          id: walletId,
          is_archived: true,
        });

        if (!result.success) {
          setRowError(normalizeWalletCopy(result.error));
          return;
        }

        setConfirmArchiveId(null);
        if (editingId === walletId) {
          setEditingId(null);
          setEditingName('');
        }
        toast({ message: 'Wallet archived', tone: 'success' });
        router.refresh();
      } catch {
        setRowError(
          'Could not archive wallet due to a network error. Please try again.'
        );
      } finally {
        setBusyWalletId(null);
      }
    });
  }

  function handleRestore(walletId: string) {
    if (isPending) return;
    setRowError(null);
    setBusyWalletId(walletId);

    startTransition(async () => {
      try {
        const result = await archiveAccount({
          id: walletId,
          is_archived: false,
        });

        if (!result.success) {
          setRowError(normalizeWalletCopy(result.error));
          return;
        }

        toast({ message: 'Wallet restored', tone: 'success' });
        router.refresh();
      } catch {
        setRowError(
          'Could not restore wallet due to a network error. Please try again.'
        );
      } finally {
        setBusyWalletId(null);
      }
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
          disabled={isPending}
          className="inline-flex items-center gap-1.5 rounded-sm border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-900 shadow-[0_1px_2px_rgba(9,9,11,0.03)] transition-all duration-150 hover:border-zinc-400/80 hover:bg-zinc-50 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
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
          className="mb-4 rounded-md border border-zinc-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(9,9,11,0.03)]"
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
                onChange={(e) => {
                  setNewName(e.target.value);
                  if (formError) setFormError(null);
                }}
                disabled={isPending}
                placeholder="e.g. GCash, BPI Savings"
                className="w-full rounded-sm border border-zinc-300 bg-white px-2.5 py-1.5 text-base text-zinc-950 placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:bg-zinc-100 sm:text-sm"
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
                onChange={(e) => {
                  setNewType(e.target.value as AccountType);
                  if (formError) setFormError(null);
                }}
                disabled={isPending}
                className="w-full rounded-sm border border-zinc-300 bg-white px-2.5 py-1.5 text-base text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:bg-zinc-100 sm:text-sm"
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
                onChange={(e) => {
                  setNewBalance(e.target.value);
                  if (formError) setFormError(null);
                }}
                disabled={isPending}
                placeholder={newType === 'credit_card' ? '-8320.25' : '0.00'}
                className="w-full rounded-sm border border-zinc-300 bg-white px-2.5 py-1.5 text-right text-base tabular-nums text-zinc-950 placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:bg-zinc-100 sm:text-sm"
              />
            </div>
          </div>

          {formError && (
            <p
              role="alert"
              className="mt-3 rounded-sm border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900"
            >
              {formError}
            </p>
          )}

          <div className="mt-3 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleToggleAdd}
              disabled={isPending}
              className="rounded-sm border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-all duration-150 hover:bg-zinc-50 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="rounded-sm bg-emerald-900 px-3 py-1.5 text-xs font-medium text-white transition-all duration-150 hover:bg-emerald-800 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isPending ? 'Saving...' : 'Save wallet'}
            </button>
          </div>
        </form>
      )}

      {rowError && (
        <div
          role="alert"
          className="mb-3 flex items-center justify-between gap-3 rounded-sm border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900"
        >
          <span>{rowError}</span>
          <button
            type="button"
            onClick={() => setRowError(null)}
            className="shrink-0 rounded-xs font-medium underline underline-offset-2 hover:text-red-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
          >
            Dismiss
          </button>
        </div>
      )}

      {wallets.length === 0 ? (
        <EmptyState
          compact
          title="No active wallets yet"
          description="Add a Cash, Bank, E-Wallet, or Credit Card wallet to track live balances and record transactions."
          action={
            !isAdding ? (
              <button
                type="button"
                onClick={() => setIsAdding(true)}
                className="inline-flex items-center gap-1.5 rounded-sm bg-emerald-900 px-3 py-1.5 text-xs font-medium text-white transition-all duration-150 hover:bg-emerald-800 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
              >
                Add your first wallet
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="overflow-hidden rounded-md border border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)]">
          <ul className="divide-y divide-zinc-200/80">
            {wallets.map((wallet) => {
              const isRowBusy = isPending && busyWalletId === wallet.id;
              const isEditing = editingId === wallet.id;
              const isConfirmingArchive = confirmArchiveId === wallet.id;
              const isNegative = wallet.balance_minor < 0;

              return (
                <li
                  key={wallet.id}
                  className="px-4 py-3 transition-colors duration-150 hover:bg-zinc-50/80"
                >
                  {isEditing ? (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                      <form
                        onSubmit={(e) => handleRenameSubmit(e, wallet.id)}
                        className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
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
                          onChange={(e) => {
                            setEditingName(e.target.value);
                            if (rowError) setRowError(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              e.preventDefault();
                              cancelRename();
                            }
                          }}
                          disabled={isRowBusy}
                          autoFocus
                          className="min-w-0 flex-1 rounded-sm border border-zinc-300 bg-white px-2.5 py-1 text-base text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:bg-zinc-100 sm:max-w-52 sm:text-sm"
                        />
                        <button
                          type="submit"
                          disabled={isRowBusy}
                          className="min-h-9 rounded-sm bg-emerald-900 px-2.5 py-1.5 text-xs font-medium text-white transition-all duration-150 hover:bg-emerald-800 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:opacity-50 sm:min-h-0 sm:py-1"
                        >
                          {isRowBusy ? 'Saving...' : 'Save'}
                        </button>
                        <button
                          type="button"
                          onClick={cancelRename}
                          disabled={isRowBusy}
                          className="min-h-9 rounded-sm border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-all duration-150 hover:bg-zinc-100 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:opacity-50 sm:min-h-0 sm:px-2 sm:py-1"
                        >
                          Cancel
                        </button>
                      </form>

                      <MoneyDisplay
                        amountMinor={wallet.balance_minor}
                        currencyCode={currencyCode}
                        tone={isNegative ? 'negative' : 'default'}
                        className="shrink-0 text-right text-sm font-semibold"
                      />
                    </div>
                  ) : (
                    <div>
                      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                        <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-sm border border-zinc-200/80 bg-zinc-50">
                              <WalletTypeIcon type={wallet.type} />
                            </span>
                            <span className="truncate text-sm font-medium text-zinc-950">
                              {wallet.name}
                            </span>
                            <span className="shrink-0 rounded-xs border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-[11px] font-medium leading-none text-zinc-700">
                              {WALLET_TYPE_LABELS[wallet.type]}
                            </span>
                          </div>

                          <MoneyDisplay
                            amountMinor={wallet.balance_minor}
                            currencyCode={currencyCode}
                            tone={isNegative ? 'negative' : 'default'}
                            className="shrink-0 text-right text-sm font-semibold"
                          />
                        </div>

                        <div className="flex shrink-0 items-center justify-end gap-1">
                          {isConfirmingArchive ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleArchiveConfirm(wallet.id)}
                                disabled={isRowBusy}
                                className="min-h-9 rounded-sm border border-red-300 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-900 transition-all duration-150 hover:bg-red-100 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:opacity-50 sm:min-h-0 sm:px-2 sm:py-1"
                              >
                                {isRowBusy ? 'Archiving...' : 'Confirm archive'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmArchiveId(null)}
                                disabled={isRowBusy}
                                className="min-h-9 rounded-sm border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-all duration-150 hover:bg-zinc-100 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:opacity-50 sm:min-h-0 sm:px-2 sm:py-1"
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
                                className="min-h-9 rounded-sm px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-all duration-150 hover:bg-zinc-100 hover:text-zinc-950 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:opacity-50 sm:min-h-0 sm:px-2 sm:py-1"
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
                                className="min-h-9 rounded-sm px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-all duration-150 hover:bg-red-50 hover:text-red-800 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:opacity-50 sm:min-h-0 sm:px-2 sm:py-1"
                                aria-label={`Archive ${wallet.name}`}
                              >
                                Archive
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {isConfirmingArchive && wallet.balance_minor !== 0 && (
                        <p
                          role="alert"
                          className="mt-2 rounded-sm border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-950 tabular-nums"
                        >
                          Archiving removes{' '}
                          <span className="font-semibold">
                            {formatMoney(wallet.balance_minor, currencyCode)}
                          </span>{' '}
                          from Net worth until restored.
                        </p>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          <div className="flex items-center justify-between border-t border-zinc-200/80 bg-zinc-50/80 px-4 py-2.5 text-xs">
            <span className="font-medium text-zinc-700">
              Total across {wallets.length}{' '}
              {wallets.length === 1 ? 'wallet' : 'wallets'}
            </span>
            <MoneyDisplay
              amountMinor={totalMinor}
              currencyCode={currencyCode}
              tone={totalMinor < BigInt(0) ? 'negative' : 'default'}
              className="text-right text-base font-semibold"
            />
          </div>
        </div>
      )}

      {archivedWallets.length > 0 && (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setShowArchived((prev) => !prev)}
            aria-expanded={showArchived}
            aria-controls="archived-wallets-panel"
            className="inline-flex items-center gap-1.5 rounded-sm px-2 py-1 text-xs font-medium text-zinc-600 transition-colors duration-150 hover:bg-zinc-200/60 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
          >
            <svg
              className={`h-3.5 w-3.5 transition-transform duration-150 motion-reduce:transition-none ${
                showArchived ? 'rotate-90' : ''
              }`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.75}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m9 18 6-6-6-6" />
            </svg>
            <span className="tabular-nums">
              Archived wallets ({archivedWallets.length})
            </span>
          </button>

          {showArchived && (
            <div
              id="archived-wallets-panel"
              className="mt-2 overflow-hidden rounded-md border border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)]"
            >
              <ul className="divide-y divide-zinc-200/80">
                {archivedWallets.map((wallet) => {
                  const isRowBusy = isPending && busyWalletId === wallet.id;
                  const isNegative = wallet.balance_minor < 0;

                  return (
                    <li
                      key={wallet.id}
                      className="flex flex-col gap-1.5 px-4 py-2.5 transition-colors duration-150 hover:bg-zinc-50/70 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                    >
                      <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border border-zinc-200/70 bg-zinc-50 opacity-80">
                            <WalletTypeIcon type={wallet.type} />
                          </span>
                          <span className="truncate text-sm font-medium text-zinc-700">
                            {wallet.name}
                          </span>
                          <span className="shrink-0 rounded-xs border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-[11px] font-medium leading-none text-zinc-600">
                            {WALLET_TYPE_LABELS[wallet.type]}
                          </span>
                        </div>

                        <MoneyDisplay
                          amountMinor={wallet.balance_minor}
                          currencyCode={currencyCode}
                          tone={isNegative ? 'negative' : 'muted'}
                          className="shrink-0 text-right text-sm font-medium"
                        />
                      </div>

                      <div className="flex shrink-0 items-center justify-end">
                        <button
                          type="button"
                          onClick={() => handleRestore(wallet.id)}
                          disabled={isPending}
                          aria-label={`Restore ${wallet.name}`}
                          className="min-h-9 rounded-sm border border-zinc-300 bg-white px-2.5 py-1 text-xs font-medium text-zinc-800 transition-all duration-150 hover:bg-zinc-50 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-0"
                        >
                          {isRowBusy ? 'Restoring...' : 'Restore'}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
