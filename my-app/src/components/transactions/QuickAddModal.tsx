'use client';

import React, { useEffect, useId, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  createTransaction,
  createTransfer,
  updateTransaction,
  updateTransfer,
} from '@/src/actions/transactions';
import { WALLET_TYPE_LABELS } from '@/src/components/ui/FinanceChrome';
import { useToast } from '@/src/components/ui/ToastProvider';
import {
  DEFAULT_TIMEZONE,
  formatDateTimeLocalInTimeZone,
  resolveSafeTimeZone,
  zonedDateTimeLocalToUtcIso,
} from '@/src/lib/dates';
import {
  formatMinorDecimal,
  formatMoney,
  getCurrencySymbol,
  parseMoneyToMinor,
} from '@/src/lib/money';
import type {
  AccountBalanceRow,
  AccountType,
  CategoryRow,
} from '@/src/types/database.types';

export interface QuickAddModalProps {
  wallets: Pick<AccountBalanceRow, 'id' | 'name' | 'type' | 'balance_minor'>[];
  categories: Pick<CategoryRow, 'id' | 'name' | 'type'>[];
  currencyCode?: string;
  timeZone?: string;
  triggerLabel?: string;
}

export type EditableTransactionEntry =
  | {
      kind: 'transaction';
      id: string;
      account_id: string;
      account_name?: string;
      account_type?: AccountType | null;
      category_id: string | null;
      type: 'expense' | 'income';
      amount_minor: number;
      occurred_at: string;
      note: string | null;
    }
  | {
      kind: 'transfer';
      transfer_group_id: string;
      from_account_id: string;
      to_account_id: string;
      from_account_name?: string;
      from_account_type?: AccountType | null;
      to_account_name?: string;
      to_account_type?: AccountType | null;
      amount_minor: number;
      occurred_at: string;
      note: string | null;
    };

export interface TransactionEntryDialogProps {
  mode: 'create' | 'edit';
  open: boolean;
  onClose: () => void;
  wallets: Pick<AccountBalanceRow, 'id' | 'name' | 'type' | 'balance_minor'>[];
  categories: Pick<CategoryRow, 'id' | 'name' | 'type'>[];
  currencyCode?: string;
  timeZone?: string;
  initialEntry?: EditableTransactionEntry;
  returnFocusTo?: React.RefObject<HTMLElement | null>;
}

type ModalTab = 'expense' | 'income' | 'transfer';

interface SelectableWallet {
  id: string;
  name: string;
  type: AccountType | null;
  balance_minor: number | null;
  isArchived: boolean;
}

const CREATE_TABS: { id: ModalTab; label: string }[] = [
  { id: 'expense', label: 'Expense' },
  { id: 'income', label: 'Income' },
  { id: 'transfer', label: 'Transfer' },
];

const EDIT_TRANSACTION_TABS: { id: 'expense' | 'income'; label: string }[] = [
  { id: 'expense', label: 'Expense' },
  { id: 'income', label: 'Income' },
];

export function TransactionEntryDialog(
  props: TransactionEntryDialogProps
): React.JSX.Element | null {
  if (!props.open) {
    return null;
  }

  const entryKey =
    props.mode === 'edit' && props.initialEntry
      ? props.initialEntry.kind === 'transfer'
        ? `edit-transfer-${props.initialEntry.transfer_group_id}`
        : `edit-tx-${props.initialEntry.id}`
      : 'create';

  return <TransactionEntryDialogContent key={entryKey} {...props} />;
}

function TransactionEntryDialogContent({
  mode,
  onClose,
  wallets,
  categories,
  currencyCode = 'PHP',
  timeZone = DEFAULT_TIMEZONE,
  initialEntry,
  returnFocusTo,
}: TransactionEntryDialogProps): React.JSX.Element {
  const router = useRouter();
  const { toast } = useToast();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const shouldRestoreFocusRef = useRef(true);
  const amountInputRef = useRef<HTMLInputElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const idPrefix = useId();

  const safeTimeZone = useMemo(() => resolveSafeTimeZone(timeZone), [timeZone]);
  const isEditMode = mode === 'edit' && Boolean(initialEntry);
  const isEditTransfer = isEditMode && initialEntry?.kind === 'transfer';

  const firstWalletId = wallets[0]?.id ?? '';
  const secondWalletId =
    wallets.find((w) => w.id !== firstWalletId)?.id ?? '';
  const firstExpenseCategoryId =
    categories.find((cat) => cat.type === 'expense')?.id ?? '';

  const [activeTab, setActiveTab] = useState<ModalTab>(() => {
    if (mode === 'edit' && initialEntry) {
      return initialEntry.kind === 'transfer' ? 'transfer' : initialEntry.type;
    }
    return 'expense';
  });
  const [amountInput, setAmountInput] = useState(() =>
    mode === 'edit' && initialEntry
      ? formatMinorDecimal(initialEntry.amount_minor)
      : ''
  );
  const [accountId, setAccountId] = useState<string>(() =>
    mode === 'edit' && initialEntry?.kind === 'transaction'
      ? initialEntry.account_id
      : firstWalletId
  );
  const [fromAccountId, setFromAccountId] = useState<string>(() =>
    mode === 'edit' && initialEntry?.kind === 'transfer'
      ? initialEntry.from_account_id
      : firstWalletId
  );
  const [toAccountId, setToAccountId] = useState<string>(() =>
    mode === 'edit' && initialEntry?.kind === 'transfer'
      ? initialEntry.to_account_id
      : secondWalletId
  );
  const [categoryId, setCategoryId] = useState<string>(() => {
    if (mode === 'edit' && initialEntry) {
      return initialEntry.kind === 'transaction'
        ? (initialEntry.category_id ?? '')
        : '';
    }
    return firstExpenseCategoryId;
  });
  const [occurredAt, setOccurredAt] = useState<string>(() =>
    mode === 'edit' && initialEntry
      ? formatDateTimeLocalInTimeZone(initialEntry.occurred_at, safeTimeZone)
      : formatDateTimeLocalInTimeZone(new Date(), safeTimeZone)
  );
  const [note, setNote] = useState(() =>
    mode === 'edit' && initialEntry ? (initialEntry.note ?? '') : ''
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [isPending, startTransition] = useTransition();

  const currencySymbol = useMemo(
    () => getCurrencySymbol(currencyCode),
    [currencyCode]
  );

  const activeSelectableWallets = useMemo<SelectableWallet[]>(
    () =>
      wallets.map((w) => ({
        id: w.id,
        name: w.name,
        type: w.type,
        balance_minor: w.balance_minor,
        isArchived: false,
      })),
    [wallets]
  );

  // Inject only the edited entry's own archived wallet(s) into their respective select(s)
  const { transactionWallets, fromWallets, toWallets } = useMemo(() => {
    const activeIds = new Set(activeSelectableWallets.map((w) => w.id));

    if (!isEditMode || !initialEntry) {
      return {
        transactionWallets: activeSelectableWallets,
        fromWallets: activeSelectableWallets,
        toWallets: activeSelectableWallets,
      };
    }

    if (initialEntry.kind === 'transaction') {
      const txWallets = activeIds.has(initialEntry.account_id)
        ? activeSelectableWallets
        : [
            {
              id: initialEntry.account_id,
              name: initialEntry.account_name?.trim() || 'Archived wallet',
              type: initialEntry.account_type ?? null,
              balance_minor: null,
              isArchived: true,
            },
            ...activeSelectableWallets,
          ];
      return {
        transactionWallets: txWallets,
        fromWallets: activeSelectableWallets,
        toWallets: activeSelectableWallets,
      };
    }

    const resolvedFromWallets = activeIds.has(initialEntry.from_account_id)
      ? activeSelectableWallets
      : [
          {
            id: initialEntry.from_account_id,
            name: initialEntry.from_account_name?.trim() || 'Archived wallet',
            type: initialEntry.from_account_type ?? null,
            balance_minor: null,
            isArchived: true,
          },
          ...activeSelectableWallets,
        ];

    const resolvedToWallets = activeIds.has(initialEntry.to_account_id)
      ? activeSelectableWallets
      : [
          {
            id: initialEntry.to_account_id,
            name: initialEntry.to_account_name?.trim() || 'Archived wallet',
            type: initialEntry.to_account_type ?? null,
            balance_minor: null,
            isArchived: true,
          },
          ...activeSelectableWallets,
        ];

    return {
      transactionWallets: activeSelectableWallets,
      fromWallets: resolvedFromWallets,
      toWallets: resolvedToWallets,
    };
  }, [activeSelectableWallets, initialEntry, isEditMode]);

  const visibleTabs = useMemo(() => {
    if (!isEditMode) {
      return CREATE_TABS;
    }
    if (isEditTransfer) {
      return [];
    }
    return EDIT_TRANSACTION_TABS;
  }, [isEditMode, isEditTransfer]);

  const filteredCategories = useMemo(() => {
    if (activeTab === 'transfer') {
      return [];
    }
    return categories.filter((category) => category.type === activeTab);
  }, [activeTab, categories]);

  const missingWalletsForMode =
    activeTab === 'transfer'
      ? fromWallets.length < 1 ||
        toWallets.length < 1 ||
        new Set([
          ...fromWallets.map((w) => w.id),
          ...toWallets.map((w) => w.id),
        ]).size < 2
      : transactionWallets.length < 1;

  // Synchronize native <dialog> DOM open state and initial focus on mount
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
    const frameId = requestAnimationFrame(() => {
      amountInputRef.current?.focus();
    });
    return () => {
      cancelAnimationFrame(frameId);
      if (dialog?.open) {
        dialog.close();
      }
    };
  }, []);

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
    setFormError(null);
    setFieldErrors({});
    onClose();
    if (restoreFocus && returnFocusTo?.current) {
      requestAnimationFrame(() => {
        returnFocusTo.current?.focus();
      });
    }
  }

  function handleTabChange(nextTab: ModalTab) {
    if (isPending || nextTab === activeTab) {
      return;
    }
    if (isEditMode && nextTab === 'transfer') {
      return;
    }

    const defaultTxWalletId = transactionWallets[0]?.id ?? '';
    const defaultFromId = fromWallets[0]?.id ?? '';
    const resolvedFromId = fromWallets.some((w) => w.id === fromAccountId)
      ? fromAccountId
      : defaultFromId;
    const resolvedToId =
      toWallets.some((w) => w.id === toAccountId) &&
      toAccountId !== resolvedFromId
        ? toAccountId
        : (toWallets.find((w) => !w.isArchived && w.id !== resolvedFromId)
            ?.id ??
          toWallets.find((w) => w.id !== resolvedFromId)?.id ??
          '');
    const matchingCategories =
      nextTab === 'transfer'
        ? []
        : categories.filter((cat) => cat.type === nextTab);

    setActiveTab(nextTab);
    setAccountId((prev) =>
      transactionWallets.some((w) => w.id === prev) ? prev : defaultTxWalletId
    );
    setFromAccountId(resolvedFromId);
    setToAccountId(resolvedToId);
    setCategoryId(
      isEditMode
        ? (matchingCategories.some((c) => c.id === categoryId) ? categoryId : '')
        : (matchingCategories[0]?.id ?? '')
    );
    setFormError(null);
    setFieldErrors({});
  }

  function handleTabKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number
  ) {
    const count = visibleTabs.length;
    if (count === 0) return;

    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % count;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + count) % count;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = count - 1;
    }

    if (nextIndex === null) {
      return;
    }

    event.preventDefault();
    handleTabChange(visibleTabs[nextIndex].id);
    tabRefs.current[nextIndex]?.focus();
  }

  function handleFromWalletChange(nextFromId: string) {
    setFromAccountId(nextFromId);
    clearFieldError('from_account_id', 'to_account_id');
    if (nextFromId === toAccountId) {
      const alternative =
        toWallets.find((w) => !w.isArchived && w.id !== nextFromId) ??
        toWallets.find((w) => w.id !== nextFromId);
      if (alternative) {
        setToAccountId(alternative.id);
      }
    }
  }

  function handleToWalletChange(nextToId: string) {
    setToAccountId(nextToId);
    clearFieldError('to_account_id', 'from_account_id');
    if (nextToId === fromAccountId) {
      const alternative =
        fromWallets.find((w) => !w.isArchived && w.id !== nextToId) ??
        fromWallets.find((w) => w.id !== nextToId);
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

    const trimmedOccurredAt = occurredAt.trim();
    const utcOccurredAt = trimmedOccurredAt
      ? zonedDateTimeLocalToUtcIso(trimmedOccurredAt, safeTimeZone)
      : null;

    if (!utcOccurredAt) {
      setFieldErrors({
        occurred_at: ['Enter a valid date and time.'],
      });
      setFormError('Fix the highlighted fields before saving.');
      return;
    }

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
          const result =
            isEditMode && initialEntry?.kind === 'transfer'
              ? await updateTransfer({
                  transfer_group_id: initialEntry.transfer_group_id,
                  from_account_id: fromAccountId,
                  to_account_id: toAccountId,
                  amount_minor: amountMinor,
                  occurred_at: utcOccurredAt,
                  note: trimmedNote || null,
                })
              : await createTransfer({
                  from_account_id: fromAccountId,
                  to_account_id: toAccountId,
                  amount_minor: amountMinor,
                  occurred_at: utcOccurredAt,
                  ...(trimmedNote ? { note: trimmedNote } : {}),
                });

          if (!result.success) {
            setFormError(result.error);
            if (result.fieldErrors) {
              setFieldErrors(result.fieldErrors);
            }
            return;
          }

          toast({
            message:
              isEditMode && initialEntry?.kind === 'transfer'
                ? 'Transfer updated'
                : 'Transfer recorded',
            tone: 'success',
          });

          const dialog = dialogRef.current;
          if (dialog?.open) {
            dialog.close();
          } else {
            onClose();
          }
          router.refresh();
        } catch {
          setFormError(
            isEditMode
              ? 'Could not update transfer. Check your connection and try again.'
              : 'Could not record transfer. Check your connection and try again.'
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
        const result =
          isEditMode && initialEntry?.kind === 'transaction'
            ? await updateTransaction({
                id: initialEntry.id,
                account_id: accountId,
                category_id: categoryId ? categoryId : null,
                type: activeTab,
                amount_minor: amountMinor,
                occurred_at: utcOccurredAt,
                note: trimmedNote || null,
              })
            : await createTransaction({
                account_id: accountId,
                category_id: categoryId ? categoryId : null,
                type: activeTab,
                amount_minor: amountMinor,
                occurred_at: utcOccurredAt,
                ...(trimmedNote ? { note: trimmedNote } : {}),
              });

        if (!result.success) {
          setFormError(result.error);
          if (result.fieldErrors) {
            setFieldErrors(result.fieldErrors);
          }
          return;
        }

        toast({
          message:
            isEditMode && initialEntry?.kind === 'transaction'
              ? 'Transaction updated'
              : activeTab === 'income'
                ? 'Income saved'
                : 'Expense saved',
          tone: 'success',
        });

        const dialog = dialogRef.current;
        if (dialog?.open) {
          dialog.close();
        } else {
          onClose();
        }
        router.refresh();
      } catch {
        setFormError(
          isEditMode
            ? 'Could not update transaction. Check your connection and try again.'
            : 'Could not save transaction. Check your connection and try again.'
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

  const dialogTitle = isEditTransfer
    ? 'Edit transfer'
    : isEditMode
      ? 'Edit transaction'
      : 'Quick entry';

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
    : isEditTransfer
      ? 'Update transfer'
      : isEditMode
        ? 'Update transaction'
        : activeTab === 'transfer'
          ? 'Record transfer'
          : activeTab === 'income'
            ? 'Save income'
            : 'Save expense';

  function formatWalletOptionLabel(
    wallet: SelectableWallet,
    includeType: boolean
  ): string {
    if (wallet.isArchived) {
      return `${wallet.name} (Archived)`;
    }
    const formattedBalance =
      wallet.balance_minor !== null
        ? formatMoney(wallet.balance_minor, currencyCode)
        : '';
    if (includeType && wallet.type) {
      return `${wallet.name} (${WALLET_TYPE_LABELS[wallet.type]}) — ${formattedBalance}`;
    }
    return formattedBalance
      ? `${wallet.name} (${formattedBalance})`
      : wallet.name;
  }

  return (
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
        setFormError(null);
        setFieldErrors({});
        onClose();
        if (shouldRestoreFocusRef.current && returnFocusTo?.current) {
          requestAnimationFrame(() => {
            returnFocusTo.current?.focus();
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
      <div className="flex items-center justify-between border-b border-zinc-200/90 bg-zinc-50/60 px-5 py-4">
        <h2
          id={titleId}
          className="text-base font-semibold tracking-tight text-zinc-950"
        >
          {dialogTitle}
        </h2>
        <button
          type="button"
          onClick={() => closeModal()}
          disabled={isPending}
          aria-label="Close dialog"
          className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-zinc-600 transition-all duration-150 hover:bg-zinc-200/70 hover:text-zinc-950 active:scale-[0.96] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:opacity-50"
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

      {visibleTabs.length > 0 ? (
        <div className="px-5 pt-4">
          <div
            role="tablist"
            aria-label="Entry type"
            className={`grid rounded-sm border border-zinc-200/80 bg-zinc-100/90 p-1 ${
              visibleTabs.length === 2 ? 'grid-cols-2' : 'grid-cols-3'
            }`}
          >
            {visibleTabs.map((tab, index) => {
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
                  className={`rounded-xs px-3 py-1.5 text-sm font-medium transition-all duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:opacity-50 ${
                    selected
                      ? 'bg-white text-zinc-950 shadow-[0_1px_2px_rgba(9,9,11,0.06)] ring-1 ring-zinc-200/90'
                      : 'text-zinc-600 hover:text-zinc-950'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div
        id={tabPanelId}
        role={visibleTabs.length > 0 ? 'tabpanel' : undefined}
        aria-labelledby={
          visibleTabs.length > 0 ? `${idPrefix}-tab-${activeTab}` : undefined
        }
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

            <div className="rounded-sm border border-zinc-200/80 bg-zinc-50/50 p-3">
              <div className="mb-1.5 flex items-baseline justify-between gap-2">
                <label
                  htmlFor={amountId}
                  className="text-xs font-medium text-zinc-700"
                >
                  Amount{' '}
                  <span className="font-mono text-[11px] text-zinc-500">
                    ({currencyCode})
                  </span>
                </label>
                <span className="rounded-xs border border-zinc-200 bg-white px-1.5 py-0.5 text-[11px] font-medium leading-none text-zinc-700">
                  {modeCue}
                </span>
              </div>
              <div className="relative flex items-center">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3.5 text-base font-semibold text-zinc-500"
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
                  className={`w-full rounded-sm border bg-white py-2.5 pr-3.5 pl-9 text-right text-xl font-semibold tracking-tight tabular-nums text-zinc-950 placeholder:text-zinc-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:bg-zinc-50 disabled:text-zinc-500 ${
                    amountError ? 'border-red-600' : 'border-zinc-300'
                  }`}
                />
              </div>
              {amountError ? (
                <p
                  id={`${amountId}-error`}
                  role="alert"
                  className="mt-1.5 text-xs text-red-700"
                >
                  {amountError}
                </p>
              ) : (
                <p id={`${amountId}-hint`} className="mt-1.5 text-xs text-zinc-600">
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
                    {fromWallets.map((wallet) => (
                      <option key={wallet.id} value={wallet.id}>
                        {formatWalletOptionLabel(wallet, true)}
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
                    {toWallets.map((wallet) => (
                      <option key={wallet.id} value={wallet.id}>
                        {formatWalletOptionLabel(wallet, true)}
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
                    {transactionWallets.map((wallet) => (
                      <option key={wallet.id} value={wallet.id}>
                        {formatWalletOptionLabel(wallet, false)}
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
                <div className="mb-1.5 flex items-baseline justify-between gap-2">
                  <label
                    htmlFor={occurredAtId}
                    className="shrink-0 text-xs font-medium text-zinc-700"
                  >
                    Date &amp; time
                  </label>
                  <span
                    title={safeTimeZone}
                    className="truncate font-mono text-[11px] text-zinc-500"
                  >
                    {safeTimeZone}
                  </span>
                </div>
                <input
                  id={occurredAtId}
                  name="occurred_at"
                  type="datetime-local"
                  required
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

            <div className="flex items-center justify-end gap-2 border-t border-zinc-200/80 pt-4">
              <button
                type="button"
                onClick={() => closeModal()}
                disabled={isPending}
                className="rounded-sm border border-zinc-300 bg-white px-3.5 py-2 text-sm font-medium text-zinc-800 transition-all duration-150 hover:bg-zinc-50 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="rounded-sm bg-emerald-900 px-4 py-2 text-sm font-medium text-white shadow-[0_1px_2px_rgba(6,78,59,0.2)] transition-all duration-150 hover:bg-emerald-800 active:scale-[0.985] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitLabel}
              </button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}

export function QuickAddModal({
  wallets,
  categories,
  currencyCode = 'PHP',
  timeZone = DEFAULT_TIMEZONE,
  triggerLabel = 'Quick add',
}: QuickAddModalProps): React.JSX.Element {
  const triggerButtonRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <button
        ref={triggerButtonRef}
        type="button"
        onClick={() => setIsOpen(true)}
        className="inline-flex h-9 items-center justify-center gap-1.5 rounded-sm bg-emerald-900 px-3.5 text-sm font-medium text-white shadow-[0_1px_2px_rgba(6,78,59,0.2)] transition-all duration-150 hover:bg-emerald-800 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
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

      <TransactionEntryDialog
        mode="create"
        open={isOpen}
        onClose={() => setIsOpen(false)}
        wallets={wallets}
        categories={categories}
        currencyCode={currencyCode}
        timeZone={timeZone}
        returnFocusTo={triggerButtonRef}
      />
    </>
  );
}
