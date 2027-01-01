'use client';

import React, { useId, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { deleteBudget, upsertBudget } from '@/src/actions/budgets';
import {
  BudgetRunwayBar,
  BudgetStatusBadge,
  EmptyState,
  MoneyDisplay,
} from '@/src/components/ui/FinanceChrome';
import { useToast } from '@/src/components/ui/ToastProvider';
import { formatMonthDisplay } from '@/src/lib/dates';
import {
  formatMinorDecimal,
  getBudgetPercent,
  getBudgetStatus,
  parseMoneyToMinor,
} from '@/src/lib/money';
import type {
  CategoryRow,
  MonthlyBudgetSummaryRow,
} from '@/src/types/database.types';

export interface BudgetListProps {
  budgets: MonthlyBudgetSummaryRow[];
  categories: Pick<CategoryRow, 'id' | 'name' | 'type'>[];
  month: string;
  currencyCode?: string;
  compact?: boolean;
}

export function BudgetList({
  budgets,
  categories,
  month,
  currencyCode = 'PHP',
  compact = false,
}: BudgetListProps): React.JSX.Element {
  const router = useRouter();
  const { toast } = useToast();
  const idPrefix = useId();
  const formSectionRef = useRef<HTMLElement>(null);
  const limitInputRef = useRef<HTMLInputElement>(null);

  const expenseCategories = useMemo(
    () => categories.filter((category) => category.type === 'expense'),
    [categories]
  );

  const budgetedCategoryIds = useMemo(
    () => new Set(budgets.map((budget) => budget.category_id)),
    [budgets]
  );

  const defaultCategoryId = useMemo(() => {
    const unbudgeted = expenseCategories.find(
      (cat) => !budgetedCategoryIds.has(cat.id)
    );
    return unbudgeted?.id ?? expenseCategories[0]?.id ?? '';
  }, [budgetedCategoryIds, expenseCategories]);

  const initialDefaultBudget = useMemo(
    () => budgets.find((b) => b.category_id === defaultCategoryId) ?? null,
    [budgets, defaultCategoryId]
  );

  const [selectedCategoryId, setSelectedCategoryId] =
    useState<string>(defaultCategoryId);
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(
    null
  );
  const [limitInput, setLimitInput] = useState(() =>
    initialDefaultBudget
      ? formatMinorDecimal(initialDefaultBudget.limit_minor)
      : ''
  );
  const [thresholdInput, setThresholdInput] = useState(() =>
    initialDefaultBudget
      ? String(initialDefaultBudget.alert_threshold_pct)
      : '80'
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [isSaving, startSaveTransition] = useTransition();
  const [isDeleting, startDeleteTransition] = useTransition();

  const isBusy = isSaving || isDeleting;

  const activeCategoryId = expenseCategories.some(
    (category) => category.id === selectedCategoryId
  )
    ? selectedCategoryId
    : defaultCategoryId;

  const isUpdatingExisting = budgetedCategoryIds.has(activeCategoryId);
  const isEditing = editingCategoryId !== null;
  const monthLabel = useMemo(() => formatMonthDisplay(month, 'long'), [month]);

  function clearFieldError(field: string) {
    setFormError(null);
    setFieldErrors((prev) => {
      if (!(field in prev)) {
        return prev;
      }
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function handleSelectForEdit(budget: MonthlyBudgetSummaryRow) {
    if (isBusy) {
      return;
    }
    setConfirmDeleteId(null);
    setEditingCategoryId(budget.category_id);
    setSelectedCategoryId(budget.category_id);
    setLimitInput(formatMinorDecimal(budget.limit_minor));
    setThresholdInput(String(budget.alert_threshold_pct));
    setFormError(null);
    setFieldErrors({});
    setActionError(null);

    requestAnimationFrame(() => {
      formSectionRef.current?.scrollIntoView({ block: 'nearest' });
      limitInputRef.current?.focus();
      limitInputRef.current?.select();
    });
  }

  function handleCancelEdit() {
    setEditingCategoryId(null);
    setSelectedCategoryId(defaultCategoryId);
    const fallbackBudget = budgets.find(
      (b) => b.category_id === defaultCategoryId
    );
    setLimitInput(
      fallbackBudget ? formatMinorDecimal(fallbackBudget.limit_minor) : ''
    );
    setThresholdInput(
      fallbackBudget ? String(fallbackBudget.alert_threshold_pct) : '80'
    );
    setFormError(null);
    setFieldErrors({});
  }

  function handleCategoryChange(nextCategoryId: string) {
    setSelectedCategoryId(nextCategoryId);
    if (editingCategoryId && editingCategoryId !== nextCategoryId) {
      setEditingCategoryId(null);
    }

    const existing = budgets.find((b) => b.category_id === nextCategoryId);
    if (existing) {
      setLimitInput(formatMinorDecimal(existing.limit_minor));
      setThresholdInput(String(existing.alert_threshold_pct));
    } else {
      setLimitInput('');
      setThresholdInput('80');
    }

    setFormError(null);
    setFieldErrors({});
  }

  function handleSaveBudget(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isBusy || !activeCategoryId) {
      return;
    }

    setFormError(null);
    setFieldErrors({});
    setActionError(null);

    let limitMinor: number;
    try {
      limitMinor = parseMoneyToMinor(limitInput);
    } catch (error) {
      const baseMessage =
        error instanceof Error
          ? error.message
          : 'Enter a valid monthly limit greater than zero';
      const message = baseMessage.includes('e.g.')
        ? baseMessage
        : `${baseMessage} (e.g. 5,000.00).`;
      setFieldErrors({ limit_minor: [message] });
      setFormError('Enter a valid monthly limit (e.g. 5,000.00).');
      limitInputRef.current?.focus();
      return;
    }

    const parsedThreshold =
      thresholdInput.trim() === '' ? 80 : Number(thresholdInput.trim());
    if (
      !Number.isInteger(parsedThreshold) ||
      parsedThreshold < 1 ||
      parsedThreshold > 100
    ) {
      setFieldErrors({
        alert_threshold_pct: [
          'Alert threshold must be a whole number from 1 to 100.',
        ],
      });
      setFormError('Check the alert threshold percentage.');
      return;
    }

    const wasUpdating = isUpdatingExisting;

    startSaveTransition(async () => {
      try {
        const result = await upsertBudget({
          category_id: activeCategoryId,
          month,
          limit_minor: limitMinor,
          alert_threshold_pct: parsedThreshold,
        });

        if (!result.success) {
          setFormError(result.error);
          if (result.fieldErrors) {
            setFieldErrors(result.fieldErrors);
          }
          return;
        }

        setEditingCategoryId(null);
        if (!wasUpdating) {
          const nextUnbudgeted = expenseCategories.find(
            (cat) =>
              cat.id !== activeCategoryId && !budgetedCategoryIds.has(cat.id)
          );
          if (nextUnbudgeted) {
            setSelectedCategoryId(nextUnbudgeted.id);
            setLimitInput('');
            setThresholdInput('80');
          } else {
            setSelectedCategoryId(activeCategoryId);
            setLimitInput(formatMinorDecimal(limitMinor));
            setThresholdInput(String(parsedThreshold));
          }
        } else {
          setLimitInput(formatMinorDecimal(limitMinor));
          setThresholdInput(String(parsedThreshold));
        }
        toast({
          message: wasUpdating ? 'Budget updated' : 'Budget saved',
          tone: 'success',
        });
        router.refresh();
      } catch {
        setFormError(
          'Could not save budget. Check your connection and try again.'
        );
      }
    });
  }

  function handleDeleteBudget(budgetId: string, categoryId: string) {
    if (isBusy) {
      return;
    }

    setActionError(null);
    setDeletingId(budgetId);

    startDeleteTransition(async () => {
      try {
        const result = await deleteBudget({ id: budgetId });

        if (!result.success) {
          setActionError(result.error);
          return;
        }

        setConfirmDeleteId(null);
        if (editingCategoryId === categoryId) {
          handleCancelEdit();
        }
        toast({ message: 'Budget deleted', tone: 'success' });
        router.refresh();
      } catch {
        setActionError(
          'Could not delete budget. Check your connection and try again.'
        );
      } finally {
        setDeletingId(null);
      }
    });
  }

  const categoryFieldId = `${idPrefix}-category`;
  const limitFieldId = `${idPrefix}-limit`;
  const thresholdFieldId = `${idPrefix}-threshold`;

  const limitError = fieldErrors.limit_minor?.[0];
  const thresholdError = fieldErrors.alert_threshold_pct?.[0];

  return (
    <div className="space-y-6">
      {!compact ? (
        <section
          ref={formSectionRef}
          aria-labelledby={`${idPrefix}-form-heading`}
          className="rounded-md border border-zinc-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(9,9,11,0.03)] sm:p-5"
        >
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2
              id={`${idPrefix}-form-heading`}
              className="text-sm font-semibold text-zinc-950"
            >
              {isEditing ? 'Edit monthly budget' : 'Set monthly budget'}
            </h2>
            <span className="text-xs text-zinc-600">{monthLabel}</span>
          </div>

          {expenseCategories.length === 0 ? (
            <p className="text-sm text-zinc-600">
              No expense categories are available yet. Add an expense category
              before setting a monthly budget.
            </p>
          ) : (
            <form
              onSubmit={handleSaveBudget}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && isEditing && !isSaving) {
                  event.preventDefault();
                  handleCancelEdit();
                }
              }}
              noValidate
              className="space-y-3"
            >
              {formError ? (
                <div
                  role="alert"
                  className="rounded-sm border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900"
                >
                  {formError}
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
                <div className="sm:col-span-4">
                  <label
                    htmlFor={categoryFieldId}
                    className="mb-1 block text-xs font-medium text-zinc-700"
                  >
                    Expense category
                  </label>
                  <select
                    id={categoryFieldId}
                    name="category_id"
                    disabled={isSaving}
                    value={activeCategoryId}
                    onChange={(event) =>
                      handleCategoryChange(event.target.value)
                    }
                    className="w-full rounded-sm border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:bg-zinc-100 sm:text-sm"
                  >
                    {expenseCategories.map((category) => {
                      const exists = budgetedCategoryIds.has(category.id);
                      return (
                        <option key={category.id} value={category.id}>
                          {category.name}
                          {exists ? ' (set)' : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <label
                    htmlFor={limitFieldId}
                    className="mb-1 block text-xs font-medium text-zinc-700"
                  >
                    Limit ({currencyCode})
                  </label>
                  <input
                    ref={limitInputRef}
                    id={limitFieldId}
                    name="limit"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    required
                    disabled={isSaving}
                    placeholder="5,000.00"
                    value={limitInput}
                    onChange={(event) => {
                      setLimitInput(event.target.value);
                      clearFieldError('limit_minor');
                    }}
                    aria-invalid={Boolean(limitError)}
                    aria-describedby={
                      limitError
                        ? `${limitFieldId}-error`
                        : `${limitFieldId}-hint`
                    }
                    className={`w-full rounded-sm border bg-white px-3 py-2 text-right text-base tabular-nums text-zinc-950 placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:bg-zinc-100 sm:text-sm ${
                      limitError ? 'border-red-600' : 'border-zinc-300'
                    }`}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor={thresholdFieldId}
                    className="mb-1 block text-xs font-medium text-zinc-700"
                  >
                    Alert %
                  </label>
                  <input
                    id={thresholdFieldId}
                    name="alert_threshold_pct"
                    type="number"
                    min={1}
                    max={100}
                    step={1}
                    disabled={isSaving}
                    value={thresholdInput}
                    onChange={(event) => {
                      setThresholdInput(event.target.value);
                      clearFieldError('alert_threshold_pct');
                    }}
                    aria-invalid={Boolean(thresholdError)}
                    aria-describedby={
                      thresholdError ? `${thresholdFieldId}-error` : undefined
                    }
                    className={`w-full rounded-sm border bg-white px-3 py-2 text-right text-base tabular-nums text-zinc-950 placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:bg-zinc-100 sm:text-sm ${
                      thresholdError ? 'border-red-600' : 'border-zinc-300'
                    }`}
                  />
                </div>

                <div className="flex items-center gap-2 sm:col-span-3">
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="flex-1 rounded-sm bg-emerald-900 px-3.5 py-2 text-sm font-medium text-white shadow-[0_1px_2px_rgba(6,78,59,0.2)] transition-all duration-150 hover:bg-emerald-800 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isSaving
                      ? 'Saving...'
                      : isUpdatingExisting
                        ? 'Update'
                        : 'Save'}
                  </button>
                  {isEditing ? (
                    <button
                      type="button"
                      onClick={handleCancelEdit}
                      disabled={isSaving}
                      className="rounded-sm border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-800 transition-all duration-150 hover:bg-zinc-50 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  ) : null}
                </div>
              </div>

              {limitError || thresholdError ? (
                <div role="alert" className="space-y-0.5 text-xs text-red-700">
                  {limitError ? (
                    <p id={`${limitFieldId}-error`}>{limitError}</p>
                  ) : null}
                  {thresholdError ? (
                    <p id={`${thresholdFieldId}-error`}>{thresholdError}</p>
                  ) : null}
                </div>
              ) : (
                <p id={`${limitFieldId}-hint`} className="text-xs text-zinc-600">
                  Enter monthly limits in {currencyCode} (e.g. 5,000.00).
                  Default alert threshold is 80%.
                </p>
              )}
            </form>
          )}
        </section>
      ) : null}

      {actionError ? (
        <div
          role="alert"
          className="rounded-sm border border-red-300 bg-red-50 px-3.5 py-2.5 text-sm text-red-900"
        >
          {actionError}
        </div>
      ) : null}

      {budgets.length === 0 ? (
        <EmptyState
          compact={compact}
          title={`No monthly budgets set for ${monthLabel}`}
          description={
            compact
              ? 'Set category spending limits to track budget headroom and 80% warning thresholds before overspending.'
              : 'Pick an expense category above and enter a limit (e.g. 5,000.00) to track your monthly spending runway.'
          }
          action={
            compact ? (
              <Link
                href={`/budgets?month=${encodeURIComponent(month)}`}
                className="inline-flex items-center rounded-sm border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-900 transition-all duration-150 hover:bg-zinc-50 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
              >
                Set monthly budgets
              </Link>
            ) : undefined
          }
        />
      ) : (
        <ul className="divide-y divide-zinc-200/80 overflow-hidden rounded-md border border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)]">
          {budgets.map((budget) => {
            const thresholdPct = Math.min(
              Math.max(budget.alert_threshold_pct ?? 80, 1),
              100
            );
            const status = getBudgetStatus(
              budget.spent_minor,
              budget.limit_minor,
              thresholdPct
            );
            const percent = getBudgetPercent(
              budget.spent_minor,
              budget.limit_minor
            );
            const percentDisplay =
              percent % 1 === 0
                ? `${percent.toFixed(0)}%`
                : `${percent.toFixed(1)}%`;
            const isOver = budget.remaining_minor < 0;
            const isRowConfirming =
              !compact && confirmDeleteId === budget.budget_id;
            const isRowDeleting = isDeleting && deletingId === budget.budget_id;
            const isRowEditing =
              !compact && editingCategoryId === budget.category_id;
            const thresholdCaption =
              status === 'exceeded'
                ? `Exceeded 100% limit · alert tick at ${thresholdPct}%`
                : status === 'warning'
                  ? `Reached ${thresholdPct}% alert threshold`
                  : `Alert tick at ${thresholdPct}%`;
            const statusAccentClass =
              status === 'exceeded'
                ? 'border-l-2 border-l-red-700'
                : status === 'warning'
                  ? 'border-l-2 border-l-amber-500'
                  : 'border-l-2 border-l-transparent';

            return (
              <li
                key={budget.budget_id}
                onKeyDown={(event) => {
                  if (event.key === 'Escape' && isRowConfirming && !isBusy) {
                    event.preventDefault();
                    setConfirmDeleteId(null);
                  }
                }}
                className={`px-4 py-3.5 transition-colors duration-150 ${statusAccentClass} ${
                  isRowConfirming
                    ? 'bg-red-50/50'
                    : isRowEditing
                      ? 'bg-zinc-50'
                      : 'hover:bg-zinc-50/60'
                }`}
              >
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1.5">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium text-zinc-950">
                        {budget.category_name}
                      </span>
                      <BudgetStatusBadge status={status} />
                      <span className="text-xs font-medium tabular-nums text-zinc-600">
                        {percentDisplay}
                      </span>
                      {isRowEditing ? (
                        <span className="rounded-xs border border-emerald-900/20 bg-emerald-900/10 px-1.5 py-0.5 text-[11px] font-medium leading-none text-emerald-950">
                          Editing
                        </span>
                      ) : null}
                    </div>

                    <div className="ml-auto flex items-baseline gap-3 text-right tabular-nums">
                      <div className="text-sm">
                        <MoneyDisplay
                          amountMinor={budget.spent_minor}
                          currencyCode={currencyCode}
                          className="font-semibold"
                        />
                        <span className="mx-1 text-zinc-400">/</span>
                        <MoneyDisplay
                          amountMinor={budget.limit_minor}
                          currencyCode={currencyCode}
                          tone="muted"
                        />
                      </div>

                      {!compact ? (
                        <div className="flex items-center gap-1.5">
                          {isRowConfirming ? (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  handleDeleteBudget(
                                    budget.budget_id,
                                    budget.category_id
                                  )
                                }
                                disabled={isBusy}
                                aria-label={`Confirm delete ${budget.category_name} budget`}
                                className="rounded-sm border border-red-300 bg-red-700 px-2 py-0.5 text-xs font-medium text-white transition-all duration-150 hover:bg-red-800 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {isRowDeleting ? 'Deleting...' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                disabled={isBusy}
                                className="rounded-sm border border-zinc-300 bg-white px-2 py-0.5 text-xs font-medium text-zinc-700 transition-all duration-150 hover:bg-zinc-50 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => handleSelectForEdit(budget)}
                                disabled={isBusy}
                                aria-label={`Edit ${budget.category_name} budget`}
                                aria-pressed={isRowEditing}
                                className="rounded-sm px-2 py-0.5 text-xs font-medium text-zinc-700 transition-all duration-150 hover:bg-zinc-100 hover:text-zinc-950 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setActionError(null);
                                  setConfirmDeleteId(budget.budget_id);
                                }}
                                disabled={isBusy}
                                aria-label={`Delete ${budget.category_name} budget`}
                                className="rounded-sm px-2 py-0.5 text-xs font-medium text-red-700 transition-all duration-150 hover:bg-red-50 hover:text-red-900 active:scale-[0.98] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                Delete
                              </button>
                            </>
                          )}
                        </div>
                      ) : null}
                    </div>
                  </div>

                  <BudgetRunwayBar
                    categoryName={budget.category_name}
                    percent={percent}
                    status={status}
                    thresholdPct={thresholdPct}
                    percentLabel={percentDisplay}
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="tabular-nums text-zinc-600">
                      {thresholdCaption}
                    </span>
                    <span className="text-right font-medium tabular-nums">
                      {isOver ? (
                        <span className="text-red-700">
                          Over by{' '}
                          <MoneyDisplay
                            amountMinor={Math.abs(budget.remaining_minor)}
                            currencyCode={currencyCode}
                            tone="negative"
                          />
                        </span>
                      ) : (
                        <span
                          className={
                            status === 'warning'
                              ? 'text-zinc-950'
                              : 'text-zinc-600'
                          }
                        >
                          <MoneyDisplay
                            amountMinor={budget.remaining_minor}
                            currencyCode={currencyCode}
                            tone={status === 'warning' ? 'default' : 'muted'}
                          />{' '}
                          left
                        </span>
                      )}
                    </span>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
