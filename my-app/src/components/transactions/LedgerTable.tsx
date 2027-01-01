'use client';

import {
  useEffect,
  useMemo,
  useState,
  useTransition,
  type KeyboardEvent,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  deleteTransaction,
  deleteTransfer,
} from '@/src/actions/transactions';
import {
  TransactionEntryDialog,
  type EditableTransactionEntry,
} from '@/src/components/transactions/QuickAddModal';
import {
  EmptyState,
  MoneyDisplay,
  TransactionTypeBadge,
  WALLET_TYPE_LABELS,
} from '@/src/components/ui/FinanceChrome';
import { useToast } from '@/src/components/ui/ToastProvider';
import { formatMoney } from '@/src/lib/money';
import { resolveTransferTitle } from '@/src/lib/transfer-helpers';
import type {
  AccountBalanceRow,
  AccountType,
  CategoryRow,
  TransactionType,
} from '@/src/types/database.types';

export interface LedgerTransactionItem {
  id: string;
  account_id: string;
  account_name: string;
  account_type: AccountType | null;
  category_id: string | null;
  category_name: string | null;
  type: TransactionType;
  amount_minor: number;
  occurred_at: string;
  transfer_group_id: string | null;
  counterpart_account_name: string | null;
  transfer_from_account_id?: string | null;
  transfer_to_account_id?: string | null;
  transfer_from_account_name?: string | null;
  transfer_to_account_name?: string | null;
  note: string | null;
}

export interface LedgerTableProps {
  transactions: LedgerTransactionItem[];
  activeWallets: Pick<
    AccountBalanceRow,
    'id' | 'name' | 'type' | 'balance_minor'
  >[];
  categories: Pick<CategoryRow, 'id' | 'name' | 'type'>[];
  currencyCode?: string;
  timeZone?: string;
  hasActiveFilters?: boolean;
  clearFiltersHref?: string;
}

interface DatePartFormatters {
  dateFormatter: Intl.DateTimeFormat;
  timeFormatter: Intl.DateTimeFormat;
}

function formatDateParts(
  iso: string,
  formatters: DatePartFormatters | null
): { date: string; time: string } {
  const dateObj = new Date(iso);
  if (Number.isNaN(dateObj.getTime())) {
    return { date: iso, time: '' };
  }
  if (!formatters) {
    return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
  }
  try {
    return {
      date: formatters.dateFormatter.format(dateObj),
      time: formatters.timeFormatter.format(dateObj),
    };
  } catch {
    return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
  }
}

function buildEditableEntry(
  tx: LedgerTransactionItem
): EditableTransactionEntry | null {
  if (tx.transfer_group_id) {
    if (!tx.transfer_from_account_id || !tx.transfer_to_account_id) {
      return null;
    }
    return {
      kind: 'transfer',
      transfer_group_id: tx.transfer_group_id,
      from_account_id: tx.transfer_from_account_id,
      to_account_id: tx.transfer_to_account_id,
      from_account_name: tx.transfer_from_account_name ?? undefined,
      to_account_name: tx.transfer_to_account_name ?? undefined,
      amount_minor: tx.amount_minor,
      occurred_at: tx.occurred_at,
      note: tx.note,
    };
  }

  if (tx.type !== 'expense' && tx.type !== 'income') {
    return null;
  }

  return {
    kind: 'transaction',
    id: tx.id,
    account_id: tx.account_id,
    account_name: tx.account_name,
    account_type: tx.account_type,
    category_id: tx.category_id,
    type: tx.type,
    amount_minor: tx.amount_minor,
    occurred_at: tx.occurred_at,
    note: tx.note,
  };
}

export function LedgerTable({
  transactions,
  activeWallets,
  categories,
  currencyCode = 'PHP',
  timeZone = 'Asia/Manila',
  hasActiveFilters = false,
  clearFiltersHref = '/transactions',
}: LedgerTableProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [confirmTxId, setConfirmTxId] = useState<string | null>(null);
  const [confirmGroupId, setConfirmGroupId] = useState<string | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [editingEntry, setEditingEntry] =
    useState<EditableTransactionEntry | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function startConfirm(tx: LedgerTransactionItem) {
    setErrorMessage(null);
    setConfirmTxId(tx.id);
    setConfirmGroupId(tx.transfer_group_id);
  }

  function clearConfirm() {
    setConfirmTxId(null);
    setConfirmGroupId(null);
  }

  function startEdit(tx: LedgerTransactionItem) {
    const entry = buildEditableEntry(tx);
    if (!entry) {
      setErrorMessage('Could not open editor for this entry.');
      return;
    }
    setErrorMessage(null);
    clearConfirm();
    setEditingEntry(entry);
  }

  function handleConfirmKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' && !isPending) {
      event.preventDefault();
      event.stopPropagation();
      clearConfirm();
    }
  }

  useEffect(() => {
    if (!confirmTxId) return;
    function onWindowKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape' && !isPending) {
        clearConfirm();
      }
    }
    window.addEventListener('keydown', onWindowKeyDown);
    return () => window.removeEventListener('keydown', onWindowKeyDown);
  }, [confirmTxId, isPending]);

  const dateFormatters = useMemo<DatePartFormatters | null>(() => {
    try {
      return {
        dateFormatter: new Intl.DateTimeFormat('en-PH', {
          timeZone,
          month: 'short',
          day: '2-digit',
          year: 'numeric',
        }),
        timeFormatter: new Intl.DateTimeFormat('en-PH', {
          timeZone,
          hour: 'numeric',
          minute: '2-digit',
        }),
      };
    } catch {
      return null;
    }
  }, [timeZone]);

  function getRowActionKey(tx: LedgerTransactionItem): string {
    return tx.transfer_group_id
      ? `transfer:${tx.transfer_group_id}`
      : `tx:${tx.id}`;
  }

  function handleConfirmDelete(tx: LedgerTransactionItem) {
    if (isPending) return;
    const actionKey = getRowActionKey(tx);
    setErrorMessage(null);
    setDeletingKey(actionKey);

    startTransition(async () => {
      try {
        const result = tx.transfer_group_id
          ? await deleteTransfer({ transfer_group_id: tx.transfer_group_id })
          : await deleteTransaction({ id: tx.id });

        if (!result.success) {
          setErrorMessage(
            result.error || 'Could not remove this entry. Please try again.'
          );
          setDeletingKey(null);
          return;
        }

        clearConfirm();
        setDeletingKey(null);
        toast({
          message: tx.transfer_group_id
            ? 'Transfer deleted'
            : 'Transaction deleted',
          tone: 'success',
        });
        router.refresh();
      } catch {
        setErrorMessage(
          'Network error while removing this entry. Check your connection and try again.'
        );
        setDeletingKey(null);
      }
    });
  }

  const rows = useMemo(
    () =>
      transactions.map((tx) => {
        const isTransfer = tx.transfer_group_id !== null;
        const isInflow = tx.type === 'income';
        const isIncome = !isTransfer && isInflow;
        const actionKey = getRowActionKey(tx);
        const isConfirming = confirmTxId === tx.id;
        const isLinkedLeg =
          !isConfirming &&
          confirmGroupId !== null &&
          tx.transfer_group_id === confirmGroupId;
        const isHighlighted = isConfirming || isLinkedLeg;
        const isDeleting = isPending && deletingKey === actionKey;
        const { date, time } = formatDateParts(tx.occurred_at, dateFormatters);
        const formattedAmount = formatMoney(tx.amount_minor, currencyCode);
        const primaryTitle = isTransfer
          ? resolveTransferTitle({
              isInflow,
              counterpartName: tx.counterpart_account_name,
            })
          : tx.category_name || 'Uncategorized';
        const canEdit = buildEditableEntry(tx) !== null;

        return {
          tx,
          isTransfer,
          isInflow,
          isIncome,
          isConfirming,
          isLinkedLeg,
          isHighlighted,
          isDeleting,
          date,
          time,
          formattedAmount,
          primaryTitle,
          canEdit,
        };
      }),
    [
      transactions,
      confirmTxId,
      confirmGroupId,
      isPending,
      deletingKey,
      dateFormatters,
      currencyCode,
    ]
  );

  if (transactions.length === 0) {
    return (
      <section aria-label="Ledger entries">
        <EmptyState
          title={
            hasActiveFilters
              ? 'No transactions match these filters'
              : 'No transactions recorded yet'
          }
          description={
            hasActiveFilters
              ? 'Try widening your month, wallet, category, type, or search note — or reset filters to see your full ledger.'
              : 'Log your first expense, income, or wallet-to-wallet transfer with Quick add to start tracking your balances.'
          }
          action={
            hasActiveFilters ? (
              <Link
                href={clearFiltersHref}
                className="inline-flex items-center rounded-sm border border-zinc-300 bg-white px-3.5 py-1.5 text-sm font-medium text-zinc-900 transition-all duration-150 hover:bg-zinc-50 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
              >
                Reset filters
              </Link>
            ) : undefined
          }
        />
      </section>
    );
  }

  return (
    <section aria-label="Ledger entries" className="text-zinc-950">
      {errorMessage && (
        <div
          role="alert"
          className="mb-4 flex items-start justify-between gap-3 rounded-sm border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-900"
        >
          <div className="flex min-w-0 items-start gap-2">
            <svg
              className="mt-0.5 h-4 w-4 shrink-0 text-red-700"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.75}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8v4" />
              <path d="M12 16h.01" />
            </svg>
            <span className="break-words">{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="shrink-0 rounded-sm px-1.5 py-0.5 text-xs font-medium text-red-800 hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:ring-offset-2"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Desktop / laptop aligned tabular ledger */}
      <div className="hidden overflow-x-auto rounded-md border border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)] md:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-zinc-200/90 bg-zinc-50/80 text-xs font-medium text-zinc-600">
              <th scope="col" className="w-36 whitespace-nowrap px-4 py-2.5">
                Date
              </th>
              <th scope="col" className="px-4 py-2.5">
                Details
              </th>
              <th scope="col" className="w-44 px-4 py-2.5">
                Wallet
              </th>
              <th scope="col" className="w-32 px-4 py-2.5">
                Type
              </th>
              <th
                scope="col"
                className="w-40 whitespace-nowrap px-4 py-2.5 text-right"
              >
                Amount
              </th>
              <th
                scope="col"
                className="w-48 whitespace-nowrap px-4 py-2.5 text-right"
              >
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200/80">
            {rows.map((row) => {
              const {
                tx,
                isTransfer,
                isInflow,
                isIncome,
                isConfirming,
                isLinkedLeg,
                isHighlighted,
                isDeleting,
                date,
                time,
                formattedAmount,
                primaryTitle,
                canEdit,
              } = row;

              return (
                <tr
                  key={tx.id}
                  className={`transition-colors duration-150 ${
                    isConfirming
                      ? 'border-l-2 border-l-red-700 bg-red-50/60'
                      : isLinkedLeg
                        ? 'border-l-2 border-l-red-400 bg-red-50/40'
                        : isHighlighted
                          ? 'bg-red-50/50'
                          : 'hover:bg-zinc-50/90'
                  }`}
                >
                  <td className="whitespace-nowrap px-4 py-3 align-top">
                    <div className="font-medium text-zinc-900 tabular-nums">
                      {date}
                    </div>
                    {time && (
                      <div className="text-xs text-zinc-600 tabular-nums">
                        {time}
                      </div>
                    )}
                  </td>

                  <td className="min-w-0 px-4 py-3 align-top">
                    <div className="break-words font-medium text-zinc-950">
                      {primaryTitle}
                    </div>
                    {tx.note && (
                      <p className="mt-0.5 max-w-prose break-words text-xs text-zinc-600">
                        {tx.note}
                      </p>
                    )}
                    {isTransfer && (
                      <p className="mt-0.5 text-xs text-zinc-600">
                        Excluded from spending &amp; budgets
                      </p>
                    )}
                  </td>

                  <td className="min-w-0 px-4 py-3 align-top">
                    <div className="break-words font-medium text-zinc-900">
                      {tx.account_name}
                    </div>
                    {tx.account_type && (
                      <div className="text-xs text-zinc-600">
                        {WALLET_TYPE_LABELS[tx.account_type]}
                      </div>
                    )}
                  </td>

                  <td className="whitespace-nowrap px-4 py-3 align-top">
                    <TransactionTypeBadge
                      isTransfer={isTransfer}
                      type={tx.type}
                    />
                  </td>

                  <td className="whitespace-nowrap px-4 py-3 text-right align-top">
                    <MoneyDisplay
                      amountMinor={tx.amount_minor}
                      currencyCode={currencyCode}
                      signMode={isInflow ? 'inflow' : 'outflow'}
                      tone={
                        isTransfer ? 'muted' : isIncome ? 'positive' : 'default'
                      }
                      className="font-semibold"
                    />
                  </td>

                  <td className="whitespace-nowrap px-4 py-3 text-right align-top">
                    {isConfirming ? (
                      <div
                        onKeyDown={handleConfirmKeyDown}
                        className="inline-flex flex-col items-end gap-1.5"
                      >
                        <span className="text-xs font-medium text-red-800">
                          {tx.transfer_group_id
                            ? 'Removes both transfer legs'
                            : 'Remove entry?'}
                        </span>
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleConfirmDelete(tx)}
                            className="rounded-sm border border-red-300 bg-red-700 px-2 py-1 text-xs font-medium text-white transition-all duration-150 hover:bg-red-800 active:scale-[0.98] motion-reduce:transform-none disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:ring-offset-2"
                          >
                            {isDeleting ? 'Deleting…' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={clearConfirm}
                            className="rounded-sm border border-zinc-300 bg-white px-2 py-1 text-xs font-medium text-zinc-700 transition-all duration-150 hover:bg-zinc-50 active:scale-[0.98] motion-reduce:transform-none disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : isLinkedLeg ? (
                      <span className="inline-block py-1 text-xs font-medium text-red-800/80">
                        Linked leg
                      </span>
                    ) : (
                      <div className="inline-flex items-center justify-end gap-1">
                        {canEdit && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => startEdit(tx)}
                            aria-label={
                              tx.transfer_group_id
                                ? `Edit transfer of ${formattedAmount}`
                                : `Edit ${primaryTitle} of ${formattedAmount}`
                            }
                            className="inline-flex items-center gap-1 rounded-sm px-2 py-1 text-xs font-medium text-zinc-700 transition-all duration-150 hover:bg-zinc-100 hover:text-zinc-950 active:scale-[0.98] motion-reduce:transform-none disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
                          >
                            <span>Edit</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => startConfirm(tx)}
                          aria-label={
                            tx.transfer_group_id
                              ? `Delete paired transfer of ${formattedAmount}`
                              : `Delete ${primaryTitle} of ${formattedAmount}`
                          }
                          className="inline-flex items-center gap-1 rounded-sm px-2 py-1 text-xs font-medium text-zinc-600 transition-all duration-150 hover:bg-red-50 hover:text-red-700 active:scale-[0.98] motion-reduce:transform-none disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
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
                            <path d="M3 6h18" />
                            <path d="M8 6V4h8v2" />
                            <path d="M19 6l-1 14H6L5 6" />
                            <path d="M10 11v6" />
                            <path d="M14 11v6" />
                          </svg>
                          <span>Delete</span>
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile scannable two-line hairline rows */}
      <ul className="divide-y divide-zinc-200/80 overflow-hidden rounded-md border border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)] md:hidden">
        {rows.map((row) => {
          const {
            tx,
            isTransfer,
            isInflow,
            isIncome,
            isConfirming,
            isLinkedLeg,
            isHighlighted,
            isDeleting,
            date,
            time,
            formattedAmount,
            primaryTitle,
            canEdit,
          } = row;

          return (
            <li
              key={tx.id}
              className={`min-w-0 px-3.5 py-3 transition-colors duration-150 ${
                isConfirming
                  ? 'border-l-2 border-l-red-700 bg-red-50/60'
                  : isLinkedLeg
                    ? 'border-l-2 border-l-red-400 bg-red-50/40'
                    : isHighlighted
                      ? 'bg-red-50/50'
                      : 'bg-white hover:bg-zinc-50/70'
              }`}
            >
              {/* Line 1: primary label + right-aligned tabular amount */}
              <div className="flex min-w-0 items-baseline justify-between gap-3">
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-zinc-950">
                  {primaryTitle}
                </span>
                <MoneyDisplay
                  amountMinor={tx.amount_minor}
                  currencyCode={currencyCode}
                  signMode={isInflow ? 'inflow' : 'outflow'}
                  tone={
                    isTransfer ? 'muted' : isIncome ? 'positive' : 'default'
                  }
                  className="shrink-0 text-right text-sm font-semibold"
                />
              </div>

              {/* Line 2: type cue, wallet, timestamp, note/exclusion, and inline actions */}
              <div className="mt-1.5 flex min-w-0 items-start justify-between gap-3">
                <div className="min-w-0 flex-1 text-xs text-zinc-600">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <TransactionTypeBadge
                      isTransfer={isTransfer}
                      type={tx.type}
                    />
                    <p className="min-w-0 truncate">
                      <span className="font-medium text-zinc-800">
                        {tx.account_name}
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span className="tabular-nums">
                        {date}
                        {time ? `, ${time}` : ''}
                      </span>
                    </p>
                  </div>
                  {tx.note && (
                    <p className="mt-1 break-words text-zinc-600">{tx.note}</p>
                  )}
                  {isTransfer && (
                    <p className="mt-0.5 text-zinc-600">
                      Excluded from spending &amp; budgets
                    </p>
                  )}
                </div>

                {isLinkedLeg ? (
                  <span className="shrink-0 py-0.5 text-xs font-medium text-red-800/80">
                    Linked leg
                  </span>
                ) : (
                  !isConfirming && (
                    <div className="flex shrink-0 items-center gap-1">
                      {canEdit && (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => startEdit(tx)}
                          aria-label={
                            tx.transfer_group_id
                              ? `Edit transfer of ${formattedAmount}`
                              : `Edit ${primaryTitle} of ${formattedAmount}`
                          }
                          className="shrink-0 rounded-sm px-2 py-1 text-xs font-medium text-zinc-700 transition-all duration-150 hover:bg-zinc-100 hover:text-zinc-950 active:scale-[0.98] motion-reduce:transform-none disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
                        >
                          Edit
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => startConfirm(tx)}
                        aria-label={
                          tx.transfer_group_id
                            ? `Delete paired transfer of ${formattedAmount}`
                            : `Delete ${primaryTitle} of ${formattedAmount}`
                        }
                        className="shrink-0 rounded-sm px-2 py-1 text-xs font-medium text-zinc-600 transition-all duration-150 hover:bg-red-50 hover:text-red-700 active:scale-[0.98] motion-reduce:transform-none disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
                      >
                        Delete
                      </button>
                    </div>
                  )
                )}
              </div>

              {isConfirming && (
                <div
                  onKeyDown={handleConfirmKeyDown}
                  className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-red-200/80 pt-2"
                >
                  <span className="text-xs font-medium text-red-800">
                    {tx.transfer_group_id
                      ? 'Removes both transfer legs'
                      : 'Remove this transaction?'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleConfirmDelete(tx)}
                      className="rounded-sm border border-red-300 bg-red-700 px-2.5 py-1 text-xs font-medium text-white transition-colors duration-150 hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:ring-offset-2"
                    >
                      {isDeleting ? 'Deleting…' : 'Confirm'}
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={clearConfirm}
                      className="rounded-sm border border-zinc-300 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors duration-150 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <TransactionEntryDialog
        mode="edit"
        open={editingEntry !== null}
        onClose={() => setEditingEntry(null)}
        wallets={activeWallets}
        categories={categories}
        currencyCode={currencyCode}
        timeZone={timeZone}
        initialEntry={editingEntry ?? undefined}
      />
    </section>
  );
}
