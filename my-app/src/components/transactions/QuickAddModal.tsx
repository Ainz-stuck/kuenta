'use client';

import React, { useEffect, useId, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createTransaction, createTransfer } from '@/src/actions/transactions';
import { WALLET_TYPE_LABELS } from '@/src/components/ui/FinanceChrome';
import {
  formatMoney,
  getCurrencySymbol,
  parseMoneyToMinor,
} from '@/src/lib/money';
import type {
  AccountBalanceRow,
  CategoryRow,
} from '@/src/types/database.types';

export interface QuickAddModalProps {
  wallets: Pick<AccountBalanceRow, 'id' | 'name' | 'type' | 'balance_minor'>[];
  categories: Pick<CategoryRow, 'id' | 'name' | 'type'>[];
  currencyCode?: string;
  triggerLabel?: string;
}

type ModalTab = 'expense' | 'income' | 'transfer';

const TABS: { id: ModalTab; label: string }[] = [
  { id: 'expense', label: 'Expense' },
  { id: 'income', label: 'Income' },
  { id: 'transfer', label: 'Transfer' },
];

function getCurrentLocalDateTimeInput(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

function localDateTimeToIsoWithOffset(localValue: string): string | undefined {
  const trimmed = localValue.trim();
  if (!trimmed) {
    return undefined;
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return undefined;
  }

  const offsetMinutes = -parsed.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absOffset = Math.abs(offsetMinutes);
  const offsetHours = String(Math.floor(absOffset / 60)).padStart(2, '0');
  const offsetMins = String(absOffset % 60).padStart(2, '0');

  const year = parsed.getFullYear();
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  const hours = String(parsed.getHours()).padStart(2, '0');
  const minutes = String(parsed.getMinutes()).padStart(2, '0');
  const seconds = String(parsed.getSeconds()).padStart(2, '0');

  return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}${sign}${offsetHours}:${offsetMins}`;
}

export function QuickAddModal({
  wallets,
  categories,
  currencyCode = 'PHP',
  triggerLabel = 'Quick add',
}: QuickAddModalProps): React.JSX.Element {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerButtonRef = useRef<HTMLButtonElement>(null);
  const shouldRestoreFocusRef = useRef(true);
  const amountInputRef = useRef<HTMLInputElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const idPrefix = useId();

  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<ModalTab>('expense');
  const [amountInput, setAmountInput] = useState('');
  const [accountId, setAccountId] = useState<string>(wallets[0]?.id ?? '');
  const [fromAccountId, setFromAccountId] = useState<string>(wallets[0]?.id ?? '');
  const [toAccountId, setToAccountId] = useState<string>(wallets[1]?.id ?? '');
  const [categoryId, setCategoryId] = useState<string>('');
  const [occurredAt, setOccurredAt] = useState<string>('');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [isPending, startTransition] = useTransition();

  const currencySymbol = useMemo(
    () => getCurrencySymbol(currencyCode),
    [currencyCode]
  );

  const filteredCategories = useMemo(() => {
    if (activeTab === 'transfer') {
      return [];
    }
    return categories.filter((category) => category.type === activeTab);
  }, [activeTab, categories]);

  const missingWalletsForMode =
    activeTab === 'transfer' ? wallets.length < 2 : wallets.length < 1;

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
    amountInputRef.current?.focus();
  }, [isOpen]);

  function resetFormForTab(nextTab: ModalTab) {
    const firstWalletId = wallets[0]?.id ?? '';
    const resolvedFromId = wallets.some((w) => w.id === fromAccountId)
      ? fromAccountId
      : firstWalletId;
    const resolvedToId =
      wallets.some((w) => w.id === toAccountId) && toAccountId !== resolvedFromId
        ? toAccountId
        : (wallets.find((w) => w.id !== resolvedFromId)?.id ?? '');
    const matchingCategories =
      nextTab === 'transfer'
        ? []
        : categories.filter((cat) => cat.type === nextTab);

    setActiveTab(nextTab);
    setAccountId((prev) =>
      wallets.some((w) => w.id === prev) ? prev : firstWalletId
    );
    setFromAccountId(resolvedFromId);
    setToAccountId(resolvedToId);
    setCategoryId(matchingCategories[0]?.id ?? '');
    setFormError(null);
    setFieldErrors({});
  }

  function clearFieldError(...fields: string[]) {
    setFormError(null);
    setFieldErrors((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const field of fields) {
        if (field in next) {
          delete next[field];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }

  function openModal() {
    shouldRestoreFocusRef.current = true;
    resetFormForTab('expense');
    setAmountInput('');
    setNote('');
    setOccurredAt(getCurrentLocalDateTimeInput());
    setIsOpen(true);
  }

  function closeModal(restoreFocus = true) {
    if (isPending) {
      return;
    }
    shouldRestoreFocusRef.current = restoreFocus;
    const dialog = dialogRef.current;
    if (dialog?.open) {
      dialog.close();
      return;
    }
    setIsOpen(false);
    setFormError(null);
    setFieldErrors({});
    if (restoreFocus) {
      requestAnimationFrame(() => {
        triggerButtonRef.current?.focus();
      });
    }
  }

  function handleTabChange(nextTab: ModalTab) {
    if (isPending || nextTab === activeTab) {
      return;
    }
    resetFormForTab(nextTab);
  }

  function handleTabKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number
  ) {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % TABS.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + TABS.length) % TABS.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = TABS.length - 1;
    }

    if (nextIndex === null) {
      return;
    }

    event.preventDefault();
    handleTabChange(TABS[nextIndex].id);
    tabRefs.current[nextIndex]?.focus();
  }

  function handleFromWalletChange(nextFromId: string) {
    setFromAccountId(nextFromId);
    clearFieldError('from_account_id', 'to_account_id');
    if (nextFromId === toAccountId) {
      const alternative = wallets.find((w) => w.id !== nextFromId);
      if (alternative) {
        setToAccountId(alternative.id);
      }
    }
  }

  function handleToWalletChange(nextToId: string) {
    setToAccountId(nextToId);
    clearFieldError('to_account_id', 'from_account_id');
    if (nextToId === fromAccountId) {
      const alternative = wallets.find((w) => w.id !== nextToId);
      if (alternative) {
        setFromAccountId(alternative.id);
      }
    }
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending || missingWalletsForMode) {
      return;
    }

    setFormError(null);
    setFieldErrors({});

    let amountMinor: number;
    try {
      amountMinor = parseMoneyToMinor(amountInput);
    } catch (error) {
      const baseMessage =
        error instanceof Error
          ? error.message
          : 'Enter a valid amount greater than zero';
      const message = baseMessage.includes('e.g.')
        ? baseMessage
        : `${baseMessage} (e.g. 150.50 or 1,500.00).`;
      setFieldErrors({ amount_minor: [message] });
      setFormError('Fix the highlighted fields before saving.');
      amountInputRef.current?.focus();
      return;
    }

    const isoOccurredAt = localDateTimeToIsoWithOffset(occurredAt);
    const trimmedNote = note.trim();

    if (activeTab === 'transfer') {
      if (!fromAccountId || !toAccountId) {
        setFormError('Select both source and destination wallets.');
        return;
      }
      if (fromAccountId === toAccountId) {
        setFieldErrors({
          to_account_id: ['Source and destination wallets must be different.'],
        });
        setFormError('Choose two different wallets for a transfer.');
        return;
      }

      startTransition(async () => {
        try {
          const result = await createTransfer({
            from_account_id: fromAccountId,
            to_account_id: toAccountId,
            amount_minor: amountMinor,
            ...(isoOccurredAt ? { occurred_at: isoOccurredAt } : {}),
            ...(trimmedNote ? { note: trimmedNote } : {}),
          });

          if (!result.success) {
            setFormError(result.error);
            if (result.fieldErrors) {
              setFieldErrors(result.fieldErrors);
            }
            return;
          }

          const dialog = dialogRef.current;
          if (dialog?.open) {
            dialog.close();
          }
          setIsOpen(false);
          setAmountInput('');
          setNote('');
          router.refresh();
        } catch {
          setFormError(
            'Could not record transfer. Check your connection and try again.'
          );
        }
      });
      return;
    }

    if (!accountId) {
      setFieldErrors({ account_id: ['Select a wallet for this entry.'] });
      setFormError('Select a wallet before saving.');
      return;
    }

    startTransition(async () => {
      try {
        const result = await createTransaction({
          account_id: accountId,
          category_id: categoryId ? categoryId : null,
          type: activeTab,
          amount_minor: amountMinor,
          ...(isoOccurredAt ? { occurred_at: isoOccurredAt } : {}),
          ...(trimmedNote ? { note: trimmedNote } : {}),
        });

        if (!result.success) {
          setFormError(result.error);
          if (result.fieldErrors) {
            setFieldErrors(result.fieldErrors);
          }
          return;
        }

        const dialog = dialogRef.current;
        if (dialog?.open) {
          dialog.close();
        }
        setIsOpen(false);
        setAmountInput('');
        setNote('');
        router.refresh();
      } catch {
        setFormError(
          'Could not save transaction. Check your connection and try again.'
        );
      }
    });
  }

  const titleId = `${idPrefix}-title`;
  const tabPanelId = `${idPrefix}-tabpanel`;
  const amountId = `${idPrefix}-amount`;
  const walletId = `${idPrefix}-wallet`;
  const fromWalletId = `${idPrefix}-from-wallet`;
  const toWalletId = `${idPrefix}-to-wallet`;
  const categorySelectId = `${idPrefix}-category`;
  const occurredAtId = `${idPrefix}-occurred-at`;
  const noteId = `${idPrefix}-note`;

  const modeCue =
    activeTab === 'transfer'
      ? 'Internal transfer'
      : activeTab === 'income'
        ? 'Inflow'
        : 'Outflow';

  const amountError = fieldErrors.amount_minor?.[0];
  const accountError = fieldErrors.account_id?.[0];
  const fromWalletError = fieldErrors.from_account_id?.[0];
  const toWalletError = fieldErrors.to_account_id?.[0];
  const categoryError = fieldErrors.category_id?.[0];
  const occurredAtError = fieldErrors.occurred_at?.[0];
  const noteError = fieldErrors.note?.[0];

  const submitLabel = isPending
    ? 'Saving...'
    : activeTab === 'transfer'
      ? 'Record transfer'
      : activeTab === 'income'
        ? 'Save income'
        : 'Save expense';

  return (
    <>
      <button
        ref={triggerButtonRef}
        type="button"
        onClick={openModal}
        className="inline-flex h-9 items-center justify-center gap-1.5 rounded-sm bg-emerald-900 px-3.5 text-sm font-medium text-white transition-colors duration-150 hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 active:bg-emerald-950"
      >
        <svg
          className="h-4 w-4 shrink-0"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 5v14" />
          <path d="M5 12h14" />
        </svg>
        <span>{triggerLabel}</span>
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && isPending) {
            event.preventDefault();
          }
        }}
        onCancel={(event) => {
          if (isPending) {
            event.preventDefault();
          }
        }}
        onClose={() => {
          setIsOpen(false);
          setFormError(null);
          setFieldErrors({});
          if (shouldRestoreFocusRef.current) {
            requestAnimationFrame(() => {
              triggerButtonRef.current?.focus();
            });
          }
          shouldRestoreFocusRef.current = true;
        }}
        onClick={(event) => {
          if (event.target === dialogRef.current && !isPending) {
            closeModal();
          }
        }}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-md border border-zinc-200 bg-white p-0 text-zinc-950 shadow-xl backdrop:bg-zinc-950/40"
      >
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
          <h2 id={titleId} className="text-base font-semibold tracking-tight text-zinc-950">
            Quick entry
          </h2>
          <button
            type="button"
            onClick={() => closeModal()}
            disabled={isPending}
            aria-label="Close dialog"
            className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-zinc-600 transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:opacity-50"
          >
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.75}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M18 6 6 18" />
              <path d="m6 6 12 12" />
            </svg>
          </button>
        </div>

        <div className="px-5 pt-4">
          <div
            role="tablist"
            aria-label="Entry type"
            className="grid grid-cols-3 rounded-sm border border-zinc-200 bg-zinc-50 p-0.5"
          >
            {TABS.map((tab, index) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`${idPrefix}-tab-${tab.id}`}
                  ref={(el) => {
                    tabRefs.current[index] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={tabPanelId}
                  tabIndex={selected ? 0 : -1}
                  disabled={isPending}
                  onClick={() => handleTabChange(tab.id)}
                  onKeyDown={(event) => handleTabKeyDown(event, index)}
                  className={`rounded-xs px-3 py-1.5 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:opacity-50 ${
                    selected
                      ? 'bg-white text-zinc-950 ring-1 ring-zinc-200'
                      : 'text-zinc-600 hover:text-zinc-950'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        <div
          id={tabPanelId}
          role="tabpanel"
          aria-labelledby={`${idPrefix}-tab-${activeTab}`}
        >
        {missingWalletsForMode ? (
          <div className="space-y-4 px-5 py-5">
            <div
              role="alert"
              className="rounded-sm border border-amber-300 bg-amber-50 px-3.5 py-3 text-sm text-amber-950"
            >
              {activeTab === 'transfer' ? (
                <p>
                  You need at least <strong>two active wallets</strong> to record a
                  wallet-to-wallet transfer. Add another wallet on Overview first.
                </p>
              ) : (
                <p>
                  You need at least <strong>one active wallet</strong> before
                  recording a transaction. Create a wallet on Overview first.
                </p>
              )}
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-zinc-200 pt-4">
              <button
                type="button"
                onClick={() => closeModal()}
                className="rounded-sm border border-zinc-300 bg-white px-3.5 py-2 text-sm font-medium text-zinc-800 transition-colors duration-150 hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
              >
                Cancel
              </button>
              <Link
                href="/dashboard"
                onClick={() => closeModal(false)}
                className="rounded-sm bg-emerald-900 px-3.5 py-2 text-sm font-medium text-white transition-colors duration-150 hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
              >
                Go to Wallets
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-4 px-5 py-4">
            {formError ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-sm border border-red-300 bg-red-50 px-3 py-2.5 text-sm text-red-900"
              >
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
                  <circle cx="12" cy="12" r="10" />
                  <path d="M12 8v4" />
                  <path d="M12 16h.01" />
                </svg>
                <span>{formError}</span>
              </div>
            ) : null}

            <div>
              <div className="mb-1.5 flex items-baseline justify-between gap-2">
                <label
                  htmlFor={amountId}
                  className="text-xs font-medium text-zinc-700"
                >
                  Amount ({currencyCode})
                </label>
                <span className="rounded-xs border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-[11px] font-medium leading-none text-zinc-700">
                  {modeCue}
                </span>
              </div>
              <div className="relative flex items-center">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 text-sm font-medium text-zinc-600"
                >
                  {currencySymbol}
                </span>
                <input
                  ref={amountInputRef}
                  id={amountId}
                  name="amount"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  required
                  disabled={isPending}
                  placeholder="150.50"
                  value={amountInput}
                  onChange={(event) => {
                    setAmountInput(event.target.value);
                    clearFieldError('amount_minor');
                  }}
                  aria-invalid={Boolean(amountError)}
                  aria-describedby={
                    amountError ? `${amountId}-error` : `${amountId}-hint`
                  }
                  className={`w-full rounded-sm border bg-white py-2 pr-3 pl-8 text-right text-base font-medium tabular-nums text-zinc-950 placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:bg-zinc-50 disabled:text-zinc-500 ${
                    amountError ? 'border-red-600' : 'border-zinc-300'
                  }`}
                />
              </div>
              {amountError ? (
                <p
                  id={`${amountId}-error`}
                  role="alert"
                  className="mt-1 text-xs text-red-700"
                >
                  {amountError}
                </p>
              ) : (
                <p id={`${amountId}-hint`} className="mt-1 text-xs text-zinc-600">
                  Enter {currencyCode} decimal amount (e.g. 150.50 or 1,500.00).
                </p>
              )}
            </div>

            {activeTab === 'transfer' ? (
              <div className="space-y-3">
                <div>
                  <label
                    htmlFor={fromWalletId}
                    className="mb-1.5 block text-xs font-medium text-zinc-700"
                  >
                    From wallet
                  </label>
                  <select
                    id={fromWalletId}
                    name="from_account_id"
                    required
                    disabled={isPending}
                    value={fromAccountId}
                    onChange={(event) => handleFromWalletChange(event.target.value)}
                    aria-invalid={Boolean(fromWalletError)}
                    className={`w-full rounded-sm border bg-white px-3 py-2 text-base text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:bg-zinc-50 sm:text-sm ${
                      fromWalletError ? 'border-red-600' : 'border-zinc-300'
                    }`}
                  >
                    {wallets.map((wallet) => (
                      <option key={wallet.id} value={wallet.id}>
                        {wallet.name} ({WALLET_TYPE_LABELS[wallet.type]}) —{' '}
                        {formatMoney(wallet.balance_minor, currencyCode)}
                      </option>
                    ))}
                  </select>
                  {fromWalletError ? (
                    <p role="alert" className="mt-1 text-xs text-red-700">
                      {fromWalletError}
                    </p>
                  ) : null}
                </div>

                <div>
                  <label
                    htmlFor={toWalletId}
                    className="mb-1.5 block text-xs font-medium text-zinc-700"
                  >
                    To wallet
                  </label>
                  <select
                    id={toWalletId}
                    name="to_account_id"
                    required
                    disabled={isPending}
                    value={toAccountId}
                    onChange={(event) => handleToWalletChange(event.target.value)}
                    aria-invalid={Boolean(toWalletError)}
                    className={`w-full rounded-sm border bg-white px-3 py-2 text-base text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:bg-zinc-50 sm:text-sm ${
                      toWalletError ? 'border-red-600' : 'border-zinc-300'
                    }`}
                  >
                    {wallets.map((wallet) => (
                      <option key={wallet.id} value={wallet.id}>
                        {wallet.name} ({WALLET_TYPE_LABELS[wallet.type]}) —{' '}
                        {formatMoney(wallet.balance_minor, currencyCode)}
                      </option>
                    ))}
                  </select>
                  {toWalletError ? (
                    <p role="alert" className="mt-1 text-xs text-red-700">
                      {toWalletError}
                    </p>
                  ) : null}
                </div>

                <p className="text-xs text-zinc-600">
                  Transfers move balances between wallets and are excluded from
                  spending totals and monthly budgets.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="min-w-0">
                  <label
                    htmlFor={walletId}
                    className="mb-1.5 block text-xs font-medium text-zinc-700"
                  >
                    Wallet
                  </label>
                  <select
                    id={walletId}
                    name="account_id"
                    required
                    disabled={isPending}
                    value={accountId}
                    onChange={(event) => {
                      setAccountId(event.target.value);
                      clearFieldError('account_id');
                    }}
                    aria-invalid={Boolean(accountError)}
                    className={`w-full rounded-sm border bg-white px-3 py-2 text-base text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:bg-zinc-50 sm:text-sm ${
                      accountError ? 'border-red-600' : 'border-zinc-300'
                    }`}
                  >
                    {wallets.map((wallet) => (
                      <option key={wallet.id} value={wallet.id}>
                        {wallet.name} ({formatMoney(wallet.balance_minor, currencyCode)})
                      </option>
                    ))}
                  </select>
                  {accountError ? (
                    <p role="alert" className="mt-1 text-xs text-red-700">
                      {accountError}
                    </p>
                  ) : null}
                </div>

                <div className="min-w-0">
                  <label
                    htmlFor={categorySelectId}
                    className="mb-1.5 block text-xs font-medium text-zinc-700"
                  >
                    Category
                  </label>
                  <select
                    id={categorySelectId}
                    name="category_id"
                    disabled={isPending}
                    value={categoryId}
                    onChange={(event) => {
                      setCategoryId(event.target.value);
                      clearFieldError('category_id');
                    }}
                    aria-invalid={Boolean(categoryError)}
                    className={`w-full rounded-sm border bg-white px-3 py-2 text-base text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:bg-zinc-50 sm:text-sm ${
                      categoryError ? 'border-red-600' : 'border-zinc-300'
                    }`}
                  >
                    <option value="">Uncategorized</option>
                    {filteredCategories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                  {categoryError ? (
                    <p role="alert" className="mt-1 text-xs text-red-700">
                      {categoryError}
                    </p>
                  ) : null}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0">
                <label
                  htmlFor={occurredAtId}
                  className="mb-1.5 block text-xs font-medium text-zinc-700"
                >
                  Date &amp; time
                </label>
                <input
                  id={occurredAtId}
                  name="occurred_at"
                  type="datetime-local"
                  disabled={isPending}
                  value={occurredAt}
                  onChange={(event) => {
                    setOccurredAt(event.target.value);
                    clearFieldError('occurred_at');
                  }}
                  aria-invalid={Boolean(occurredAtError)}
                  className={`w-full rounded-sm border bg-white px-3 py-2 text-base tabular-nums text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:bg-zinc-50 sm:text-sm ${
                    occurredAtError ? 'border-red-600' : 'border-zinc-300'
                  }`}
                />
                {occurredAtError ? (
                  <p role="alert" className="mt-1 text-xs text-red-700">
                    {occurredAtError}
                  </p>
                ) : null}
              </div>

              <div className="min-w-0">
                <label
                  htmlFor={noteId}
                  className="mb-1.5 block text-xs font-medium text-zinc-700"
                >
                  Note (optional)
                </label>
                <input
                  id={noteId}
                  name="note"
                  type="text"
                  maxLength={500}
                  disabled={isPending}
                  placeholder="Merchant or memo"
                  value={note}
                  onChange={(event) => {
                    setNote(event.target.value);
                    clearFieldError('note');
                  }}
                  aria-invalid={Boolean(noteError)}
                  className={`w-full rounded-sm border bg-white px-3 py-2 text-base text-zinc-950 placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:bg-zinc-50 sm:text-sm ${
                    noteError ? 'border-red-600' : 'border-zinc-300'
                  }`}
                />
                {noteError ? (
                  <p role="alert" className="mt-1 text-xs text-red-700">
                    {noteError}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-zinc-200 pt-4">
              <button
                type="button"
                onClick={() => closeModal()}
                disabled={isPending}
                className="rounded-sm border border-zinc-300 bg-white px-3.5 py-2 text-sm font-medium text-zinc-800 transition-colors duration-150 hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="rounded-sm bg-emerald-900 px-4 py-2 text-sm font-medium text-white transition-colors duration-150 hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitLabel}
              </button>
            </div>
          </form>
        )}
        </div>
      </dialog>
    </>
  );
}
