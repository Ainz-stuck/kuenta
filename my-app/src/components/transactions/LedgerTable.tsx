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
  EmptyState,
  MoneyDisplay,
  WALLET_TYPE_LABELS,
} from '@/src/components/ui/FinanceChrome';
import { formatMoney } from '@/src/lib/money';
import type {
  AccountType,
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
  note: string | null;
}

export interface LedgerTableProps {
  transactions: LedgerTransactionItem[];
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

function TypeBadge({
  isTransfer,
  type,
}: {
  isTransfer: boolean;
  type: TransactionType;
}) {
  if (isTransfer) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-xs border border-zinc-300 bg-zinc-100 px-1.5 py-0.5 text-xs font-medium text-zinc-800">
        <svg
          className="h-3.5 w-3.5 shrink-0 text-zinc-700"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M8 7h12m0 0-3.5-3.5M20 7l-3.5 3.5" />
          <path d="M16 17H4m0 0 3.5 3.5M4 17l3.5-3.5" />
        </svg>
        <span>Transfer</span>
      </span>
    );
  }

  if (type === 'income') {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-xs border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-xs font-medium text-emerald-900">
        <svg
          className="h-3.5 w-3.5 shrink-0 text-emerald-800"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M7 17 17 7" />
          <path d="M8 7h9v9" />
        </svg>
        <span>Income</span>
      </span>
    );
  }

  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-xs border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-xs font-medium text-zinc-800">
      <svg
        className="h-3.5 w-3.5 shrink-0 text-zinc-600"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M17 7 7 17" />
        <path d="M16 17H7V8" />
      </svg>
      <span>Expense</span>
    </span>
  );
}

export function LedgerTable({
  transactions,
  currencyCode = 'PHP',
  timeZone = 'Asia/Manila',
  hasActiveFilters = false,
  clearFiltersHref = '/transactions',
}: LedgerTableProps) {
  const router = useRouter();
  const [confirmTxId, setConfirmTxId] = useState<string | null>(null);
  const [confirmGroupId, setConfirmGroupId] = useState<string | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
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
    return tx.transfer_group_id ? `transfer:${tx.transfer_group_id}` : `tx:${tx.id}`;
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
        router.refresh();
      } catch {
        setErrorMessage(
          'Network error while removing this entry. Check your connection and try again.'
        );
        setDeletingKey(null);
      }
    });
  }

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
                className="inline-flex items-center rounded-sm border border-zinc-300 bg-white px-3.5 py-1.5 text-sm font-medium text-zinc-900 transition-colors duration-150 hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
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
    <section aria-label="Ledger entries" className="bg-white text-zinc-950">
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
      <div className="hidden overflow-x-auto border-y border-zinc-200 md:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-zinc-200 bg-zinc-50 text-xs font-medium text-zinc-600">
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
                className="w-44 whitespace-nowrap px-4 py-2.5 text-right"
              >
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200">
            {transactions.map((tx) => {
              const isTransfer =
                tx.transfer_group_id !== null || tx.type === 'transfer';
              const isIncome = !isTransfer && tx.type === 'income';
              const isInflow = tx.type === 'income';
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
                ? tx.counterpart_account_name
                  ? isInflow
                    ? `Transfer from ${tx.counterpart_account_name}`
                    : `Transfer to ${tx.counterpart_account_name}`
                  : isInflow
                    ? 'Transfer in'
                    : 'Transfer out'
                : tx.category_name || 'Uncategorized';

              return (
                <tr
                  key={tx.id}
                  className={`transition-colors duration-150 ${
                    isHighlighted
                      ? 'bg-red-50/50'
                      : 'hover:bg-zinc-50/80'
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
                    <TypeBadge isTransfer={isTransfer} type={tx.type} />
                  </td>

                  <td className="whitespace-nowrap px-4 py-3 text-right align-top">
                    <MoneyDisplay
                      amountMinor={tx.amount_minor}
                      currencyCode={currencyCode}
                      signMode={isInflow ? 'inflow' : 'outflow'}
                      tone={isTransfer ? 'muted' : isIncome ? 'positive' : 'default'}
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
                            className="rounded-sm border border-red-300 bg-red-700 px-2 py-1 text-xs font-medium text-white transition-colors duration-150 hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:ring-offset-2"
                          >
                            {isDeleting ? 'Deleting…' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={clearConfirm}
                            className="rounded-sm border border-zinc-300 bg-white px-2 py-1 text-xs font-medium text-zinc-700 transition-colors duration-150 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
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
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => startConfirm(tx)}
                        aria-label={
                          tx.transfer_group_id
                            ? `Delete paired transfer of ${formattedAmount}`
                            : `Delete ${primaryTitle} of ${formattedAmount}`
                        }
                        className="inline-flex items-center gap-1 rounded-sm px-2 py-1 text-xs font-medium text-zinc-600 transition-colors duration-150 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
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
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile scannable two-line hairline rows */}
      <ul className="divide-y divide-zinc-200 border-y border-zinc-200 md:hidden">
        {transactions.map((tx) => {
          const isTransfer =
            tx.transfer_group_id !== null || tx.type === 'transfer';
          const isIncome = !isTransfer && tx.type === 'income';
          const isInflow = tx.type === 'income';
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
            ? tx.counterpart_account_name
              ? isInflow
                ? `Transfer from ${tx.counterpart_account_name}`
                : `Transfer to ${tx.counterpart_account_name}`
              : isInflow
                ? 'Transfer in'
                : 'Transfer out'
            : tx.category_name || 'Uncategorized';

          return (
            <li
              key={tx.id}
              className={`min-w-0 px-3 py-3 transition-colors duration-150 ${
                isHighlighted ? 'bg-red-50/50' : 'bg-white'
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
                  tone={isTransfer ? 'muted' : isIncome ? 'positive' : 'default'}
                  className="shrink-0 text-right text-sm font-semibold"
                />
              </div>

              {/* Line 2: type cue, wallet, timestamp, note/exclusion, and inline delete action */}
              <div className="mt-1.5 flex min-w-0 items-start justify-between gap-3">
                <div className="min-w-0 flex-1 text-xs text-zinc-600">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <TypeBadge isTransfer={isTransfer} type={tx.type} />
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
                    <p className="mt-1 break-words text-zinc-600">
                      {tx.note}
                    </p>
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
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => startConfirm(tx)}
                      aria-label={
                        tx.transfer_group_id
                          ? `Delete paired transfer of ${formattedAmount}`
                          : `Delete ${primaryTitle} of ${formattedAmount}`
                      }
                      className="shrink-0 rounded-sm px-2 py-1 text-xs font-medium text-zinc-600 transition-colors duration-150 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
                    >
                      Delete
                    </button>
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
    </section>
  );
}
