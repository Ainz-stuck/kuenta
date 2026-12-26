'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  deleteTransaction,
  deleteTransfer,
} from '@/src/actions/transactions';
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

const WALLET_TYPE_LABELS: Record<AccountType, string> = {
  cash: 'Cash',
  bank: 'Bank',
  e_wallet: 'E-Wallet',
  credit_card: 'Credit Card',
};

function formatDateParts(
  iso: string,
  timeZone: string
): { date: string; time: string } {
  const dateObj = new Date(iso);
  if (Number.isNaN(dateObj.getTime())) {
    return { date: iso, time: '' };
  }
  try {
    const date = new Intl.DateTimeFormat('en-PH', {
      timeZone,
      month: 'short',
      day: '2-digit',
      year: 'numeric',
    }).format(dateObj);
    const time = new Intl.DateTimeFormat('en-PH', {
      timeZone,
      hour: 'numeric',
      minute: '2-digit',
    }).format(dateObj);
    return { date, time };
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
      <span className="inline-flex items-center gap-1 rounded border border-zinc-300 bg-zinc-100 px-1.5 py-0.5 text-xs font-medium text-zinc-800">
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
          <path d="M8 7h12m0 0-3.5-3.5M20 7l-3.5 3.5" />
          <path d="M16 17H4m0 0 3.5 3.5M4 17l3.5-3.5" />
        </svg>
        <span>Transfer</span>
      </span>
    );
  }

  if (type === 'income') {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-xs font-medium text-emerald-900">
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
    <span className="inline-flex items-center gap-1 rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-xs font-medium text-zinc-700">
      <svg
        className="h-3.5 w-3.5 shrink-0 text-zinc-500"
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
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function getRowActionKey(tx: LedgerTransactionItem): string {
    return tx.transfer_group_id ? `transfer:${tx.transfer_group_id}` : `tx:${tx.id}`;
  }

  function handleConfirmDelete(tx: LedgerTransactionItem) {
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

        setConfirmKey(null);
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
      <section
        aria-label="Ledger entries"
        className="border-y border-zinc-200 bg-white px-4 py-14 text-center"
      >
        <div className="mx-auto flex max-w-md flex-col items-center">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded border border-zinc-200 bg-zinc-50 text-zinc-600">
            <svg
              className="h-5 w-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.75}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M4 6h16" />
              <path d="M4 12h16" />
              <path d="M4 18h10" />
            </svg>
          </div>
          <h2 className="text-base font-semibold text-zinc-950">
            {hasActiveFilters
              ? 'No transactions match these filters'
              : 'No transactions recorded yet'}
          </h2>
          <p className="mt-1.5 text-sm text-zinc-600">
            {hasActiveFilters
              ? 'Try widening your month, wallet, category, type, or search note — or reset filters to see your full ledger.'
              : 'Log your first expense, income, or wallet-to-wallet transfer with Quick add to start tracking your balances.'}
          </p>
          {hasActiveFilters && (
            <Link
              href={clearFiltersHref}
              className="mt-4 inline-flex items-center rounded border border-zinc-300 bg-white px-3.5 py-1.5 text-sm font-medium text-zinc-900 transition-colors duration-150 hover:bg-zinc-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900"
            >
              Reset filters
            </Link>
          )}
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Ledger entries" className="bg-white text-zinc-950">
      {errorMessage && (
        <div
          role="alert"
          className="mb-4 flex items-start justify-between gap-3 rounded border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-900"
        >
          <div className="flex items-start gap-2">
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
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="shrink-0 rounded px-1.5 py-0.5 text-xs font-medium text-red-800 hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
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
              const isConfirming = confirmKey === actionKey;
              const isDeleting = isPending && deletingKey === actionKey;
              const { date, time } = formatDateParts(tx.occurred_at, timeZone);
              const formattedAmount = formatMoney(tx.amount_minor, currencyCode);
              const signedAmount = isInflow
                ? `+${formattedAmount}`
                : `-${formattedAmount}`;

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
                    isConfirming
                      ? 'bg-red-50/50'
                      : 'hover:bg-zinc-50/80'
                  }`}
                >
                  <td className="whitespace-nowrap px-4 py-3 align-top">
                    <div className="font-medium text-zinc-900 tabular-nums">
                      {date}
                    </div>
                    {time && (
                      <div className="text-xs text-zinc-500 tabular-nums">
                        {time}
                      </div>
                    )}
                  </td>

                  <td className="px-4 py-3 align-top">
                    <div className="font-medium text-zinc-950">
                      {primaryTitle}
                    </div>
                    {tx.note && (
                      <p className="mt-0.5 max-w-prose text-xs text-zinc-600">
                        {tx.note}
                      </p>
                    )}
                    {isTransfer && (
                      <p className="mt-0.5 text-xs text-zinc-500">
                        Excluded from spending &amp; budgets
                      </p>
                    )}
                  </td>

                  <td className="px-4 py-3 align-top">
                    <div className="font-medium text-zinc-900">
                      {tx.account_name}
                    </div>
                    {tx.account_type && (
                      <div className="text-xs text-zinc-500">
                        {WALLET_TYPE_LABELS[tx.account_type]}
                      </div>
                    )}
                  </td>

                  <td className="whitespace-nowrap px-4 py-3 align-top">
                    <TypeBadge isTransfer={isTransfer} type={tx.type} />
                  </td>

                  <td
                    className={`whitespace-nowrap px-4 py-3 text-right align-top font-semibold tabular-nums ${
                      isTransfer
                        ? 'text-zinc-600'
                        : isIncome
                          ? 'text-emerald-800'
                          : 'text-zinc-950'
                    }`}
                  >
                    {signedAmount}
                  </td>

                  <td className="whitespace-nowrap px-4 py-3 text-right align-top">
                    {isConfirming ? (
                      <div className="inline-flex flex-col items-end gap-1.5">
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
                            className="rounded border border-red-300 bg-red-700 px-2 py-1 text-xs font-medium text-white transition-colors duration-150 hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
                          >
                            {isDeleting ? 'Deleting…' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => setConfirmKey(null)}
                            className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs font-medium text-zinc-700 transition-colors duration-150 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => {
                          setErrorMessage(null);
                          setConfirmKey(actionKey);
                        }}
                        aria-label={
                          tx.transfer_group_id
                            ? `Delete paired transfer of ${formattedAmount}`
                            : `Delete ${primaryTitle} of ${formattedAmount}`
                        }
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-zinc-600 transition-colors duration-150 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900"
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
          const isConfirming = confirmKey === actionKey;
          const isDeleting = isPending && deletingKey === actionKey;
          const { date, time } = formatDateParts(tx.occurred_at, timeZone);
          const formattedAmount = formatMoney(tx.amount_minor, currencyCode);
          const signedAmount = isInflow
            ? `+${formattedAmount}`
            : `-${formattedAmount}`;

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
              className={`px-3 py-3 transition-colors duration-150 ${
                isConfirming ? 'bg-red-50/50' : 'bg-white'
              }`}
            >
              {/* Line 1: primary label + type cue + right-aligned tabular amount */}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-sm font-medium text-zinc-950">
                      {primaryTitle}
                    </span>
                    <TypeBadge isTransfer={isTransfer} type={tx.type} />
                  </div>
                </div>
                <span
                  className={`shrink-0 text-right text-sm font-semibold tabular-nums ${
                    isTransfer
                      ? 'text-zinc-600'
                      : isIncome
                        ? 'text-emerald-800'
                        : 'text-zinc-950'
                  }`}
                >
                  {signedAmount}
                </span>
              </div>

              {/* Line 2: wallet, timestamp, note/exclusion, and inline delete action */}
              <div className="mt-1.5 flex items-end justify-between gap-3">
                <div className="min-w-0 text-xs text-zinc-600">
                  <p className="truncate">
                    <span className="font-medium text-zinc-800">
                      {tx.account_name}
                    </span>
                    <span aria-hidden="true"> · </span>
                    <span className="tabular-nums">
                      {date}
                      {time ? `, ${time}` : ''}
                    </span>
                  </p>
                  {tx.note && (
                    <p className="mt-0.5 truncate text-zinc-600">{tx.note}</p>
                  )}
                  {isTransfer && (
                    <p className="mt-0.5 text-zinc-500">
                      Excluded from spending &amp; budgets
                    </p>
                  )}
                </div>

                {!isConfirming && (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => {
                      setErrorMessage(null);
                      setConfirmKey(actionKey);
                    }}
                    aria-label={
                      tx.transfer_group_id
                        ? `Delete paired transfer of ${formattedAmount}`
                        : `Delete ${primaryTitle} of ${formattedAmount}`
                    }
                    className="shrink-0 rounded px-2 py-1 text-xs font-medium text-zinc-600 transition-colors duration-150 hover:bg-red-50 hover:text-red-700 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900"
                  >
                    Delete
                  </button>
                )}
              </div>

              {isConfirming && (
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-red-200/80 pt-2">
                  <span className="text-xs font-medium text-red-800">
                    {tx.transfer_group_id
                      ? 'Deletes both legs of this transfer.'
                      : 'Remove this transaction?'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleConfirmDelete(tx)}
                      className="rounded border border-red-300 bg-red-700 px-2.5 py-1 text-xs font-medium text-white transition-colors duration-150 hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
                    >
                      {isDeleting ? 'Deleting…' : 'Confirm'}
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => setConfirmKey(null)}
                      className="rounded border border-zinc-300 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors duration-150 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900"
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
