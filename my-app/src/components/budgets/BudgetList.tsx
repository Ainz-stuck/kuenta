'use client';

import React, { useId, useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { deleteBudget, upsertBudget } from '@/src/actions/budgets';
import {
  formatMoney,
  getBudgetPercent,
  getBudgetStatus,
  parseMoneyToMinor,
} from '@/src/lib/money';
import type {
  BudgetStatus,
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

const STATUS_META: Record<
  BudgetStatus,
  {
    label: string;
    badgeClass: string;
    barClass: string;
    remainingClass: string;
  }
> = {
  ok: {
    label: 'OK',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    barClass: 'bg-emerald-800',
    remainingClass: 'text-zinc-600',
  },
  warning: {
    label: 'Warning',
    badgeClass: 'border-amber-300 bg-amber-50 text-amber-950',
    barClass: 'bg-amber-600',
    remainingClass: 'text-amber-900',
  },
  exceeded: {
    label: 'Exceeded',
    badgeClass: 'border-red-300 bg-red-50 text-red-900',
    barClass: 'bg-red-700',
    remainingClass: 'text-red-800',
  },
};

function StatusIcon({ status }: { status: BudgetStatus }): React.JSX.Element {
  if (status === 'ok') {
    return (
      <svg
        className="h-3 w-3 shrink-0"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M20 6 9 17l-5-5" />
      </svg>
    );
  }
  if (status === 'warning') {
    return (
      <svg
        className="h-3 w-3 shrink-0"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
        <path d="M12 9v4" />
        <path d="M12 17h.01" />
      </svg>
    );
  }
  return (
    <svg
      className="h-3 w-3 shrink-0"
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
  );
}

function formatMonthLabel(month: string): string {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!match) {
    return month;
  }
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));
  return new Intl.DateTimeFormat('en-PH', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function formatMinorToDecimalInput(minor: number): string {
  const whole = Math.floor(minor / 100);
  const frac = Math.abs(minor % 100)
    .toString()
    .padStart(2, '0');
  return `${whole}.${frac}`;
}

export function BudgetList({
  budgets,
  categories,
  month,
  currencyCode = 'PHP',
  compact = false,
}: BudgetListProps): React.JSX.Element {
  const router = useRouter();
  const idPrefix = useId();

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

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(defaultCategoryId);
  const [limitInput, setLimitInput] = useState('');
  const [thresholdInput, setThresholdInput] = useState('80');
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [actionError, setActionError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [isSaving, startSaveTransition] = useTransition();
  const [isDeleting, startDeleteTransition] = useTransition();

  const activeCategoryId = expenseCategories.some(
    (category) => category.id === selectedCategoryId
  )
    ? selectedCategoryId
    : defaultCategoryId;

  const isUpdatingExisting = budgetedCategoryIds.has(activeCategoryId);
  const monthLabel = useMemo(() => formatMonthLabel(month), [month]);

  function handleSelectForEdit(budget: MonthlyBudgetSummaryRow) {
    setSelectedCategoryId(budget.category_id);
    setLimitInput(formatMinorToDecimalInput(budget.limit_minor));
    setThresholdInput(String(budget.alert_threshold_pct));
    setFormError(null);
    setFieldErrors({});
  }

  function handleSaveBudget(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSaving || !activeCategoryId) {
      return;
    }

    setFormError(null);
    setFieldErrors({});
    setActionError(null);

    let limitMinor: number;
    try {
      limitMinor = parseMoneyToMinor(limitInput);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Enter a valid monthly limit greater than zero.';
      setFieldErrors({ limit_minor: [message] });
      setFormError('Enter a valid monthly limit.');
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
        alert_threshold_pct: ['Alert threshold must be a whole number from 1 to 100.'],
      });
      setFormError('Check the alert threshold percentage.');
      return;
    }

    startSaveTransition(async () => {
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

      setLimitInput('');
      setThresholdInput('80');
      router.refresh();
    });
  }

  function handleDeleteBudget(budgetId: string) {
    if (isDeleting) {
      return;
    }

    setActionError(null);
    setDeletingId(budgetId);

    startDeleteTransition(async () => {
      const result = await deleteBudget({ id: budgetId });
      setDeletingId(null);

      if (!result.success) {
        setActionError(result.error);
        return;
      }

      router.refresh();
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
          aria-labelledby={`${idPrefix}-form-heading`}
          className="border-y border-zinc-200 bg-zinc-50/60 px-4 py-4 sm:px-5"
        >
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2
              id={`${idPrefix}-form-heading`}
              className="text-sm font-semibold text-zinc-950"
            >
              Set monthly budget
            </h2>
            <span className="text-xs text-zinc-600">{monthLabel}</span>
          </div>

          {expenseCategories.length === 0 ? (
            <p className="text-sm text-zinc-600">
              No expense categories are available yet. Add an expense category before
              setting a monthly budget.
            </p>
          ) : (
            <form onSubmit={handleSaveBudget} noValidate className="space-y-3">
              {formError ? (
                <div
                  role="alert"
                  className="rounded-sm border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900"
                >
                  {formError}
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
                <div className="sm:col-span-5">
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
                    onChange={(event) => setSelectedCategoryId(event.target.value)}
                    className="w-full rounded-sm border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-1 disabled:bg-zinc-100"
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
                    id={limitFieldId}
                    name="limit"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    required
                    disabled={isSaving}
                    placeholder="5000.00"
                    value={limitInput}
                    onChange={(event) => setLimitInput(event.target.value)}
                    aria-invalid={Boolean(limitError)}
                    className={`w-full rounded-sm border bg-white px-3 py-2 text-right text-sm tabular-nums text-zinc-950 placeholder:text-zinc-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-1 disabled:bg-zinc-100 ${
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
                    onChange={(event) => setThresholdInput(event.target.value)}
                    aria-invalid={Boolean(thresholdError)}
                    className={`w-full rounded-sm border bg-white px-3 py-2 text-right text-sm tabular-nums text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-1 disabled:bg-zinc-100 ${
                      thresholdError ? 'border-red-600' : 'border-zinc-300'
                    }`}
                  />
                </div>

                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="w-full rounded-sm bg-emerald-900 px-3.5 py-2 text-sm font-medium text-white transition-colors duration-150 hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isSaving
                      ? 'Saving...'
                      : isUpdatingExisting
                        ? 'Update'
                        : 'Save'}
                  </button>
                </div>
              </div>

              {limitError || thresholdError ? (
                <div className="space-y-0.5 text-xs text-red-700">
                  {limitError ? <p>{limitError}</p> : null}
                  {thresholdError ? <p>{thresholdError}</p> : null}
                </div>
              ) : null}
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
        <div className="border-y border-zinc-200 py-8 text-center">
          <p className="text-sm font-medium text-zinc-900">
            No monthly budgets set for {monthLabel}
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm text-zinc-600">
            {compact
              ? 'Set category spending limits to track budget headroom and 80% warning thresholds before overspending.'
              : 'Pick an expense category above and enter a peso limit to track your monthly spending runway.'}
          </p>
          {compact ? (
            <div className="mt-4">
              <Link
                href={`/budgets?month=${encodeURIComponent(month)}`}
                className="inline-flex items-center rounded-sm border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium text-zinc-900 transition-colors duration-150 hover:bg-zinc-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
              >
                Set monthly budgets
              </Link>
            </div>
          ) : null}
        </div>
      ) : (
        <ul className="divide-y divide-zinc-200 border-y border-zinc-200">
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
            const fillWidthPct = Math.min(Math.max(percent, 0), 100);
            const percentDisplay =
              percent % 1 === 0 ? `${percent.toFixed(0)}%` : `${percent.toFixed(1)}%`;
            const meta = STATUS_META[status];
            const isOver = budget.remaining_minor < 0;
            const remainingLabel = isOver
              ? `Over by ${formatMoney(Math.abs(budget.remaining_minor), currencyCode)}`
              : `${formatMoney(budget.remaining_minor, currencyCode)} left`;
            const isRowDeleting = isDeleting && deletingId === budget.budget_id;

            return (
              <li
                key={budget.budget_id}
                className={`py-3.5 ${compact ? 'px-0' : 'px-1 sm:px-2'}`}
              >
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1.5">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium text-zinc-950">
                        {budget.category_name}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-xs border px-1.5 py-0.5 text-[11px] font-medium leading-none ${meta.badgeClass}`}
                      >
                        <StatusIcon status={status} />
                        <span>{meta.label}</span>
                      </span>
                      <span className="text-xs font-medium tabular-nums text-zinc-600">
                        {percentDisplay}
                      </span>
                    </div>

                    <div className="flex items-baseline gap-3 text-right tabular-nums">
                      <div className="text-sm">
                        <span className="font-semibold text-zinc-950">
                          {formatMoney(budget.spent_minor, currencyCode)}
                        </span>
                        <span className="mx-1 text-zinc-400">/</span>
                        <span className="text-zinc-600">
                          {formatMoney(budget.limit_minor, currencyCode)}
                        </span>
                      </div>

                      {!compact ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleSelectForEdit(budget)}
                            disabled={isSaving || isRowDeleting}
                            aria-label={`Edit ${budget.category_name} budget`}
                            className="rounded-xs px-1.5 py-0.5 text-xs font-medium text-zinc-600 transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 disabled:opacity-50"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteBudget(budget.budget_id)}
                            disabled={isRowDeleting}
                            aria-label={`Delete ${budget.category_name} budget`}
                            className="rounded-xs px-1.5 py-0.5 text-xs font-medium text-red-700 transition-colors duration-150 hover:bg-red-50 hover:text-red-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700 disabled:opacity-50"
                          >
                            {isRowDeleting ? 'Deleting...' : 'Delete'}
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </div>

                  {/* Signature Move: Inline Budget Runway Bar with explicit threshold tick */}
                  <div className="flex items-center gap-3">
                    <div
                      role="progressbar"
                      aria-valuenow={Math.round(percent)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`${budget.category_name} monthly budget: ${percentDisplay} used (${meta.label}), alert threshold at ${thresholdPct}%`}
                      className="relative h-2 flex-1 rounded-xs bg-zinc-100 ring-1 ring-inset ring-zinc-200/80"
                    >
                      <div
                        className={`h-full rounded-xs transition-[width] duration-200 ${meta.barClass}`}
                        style={{ width: `${fillWidthPct}%` }}
                      />
                      <span
                        aria-hidden="true"
                        title={`Alert threshold: ${thresholdPct}%`}
                        className="pointer-events-none absolute -top-1 -bottom-1 w-0.5 -translate-x-1/2 bg-zinc-700"
                        style={{ left: `${thresholdPct}%` }}
                      />
                      {status === 'exceeded' ? (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute -top-0.5 -bottom-0.5 right-0 w-1 rounded-r-xs bg-red-900"
                        />
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="tabular-nums text-zinc-600">
                      Alert tick at {thresholdPct}%
                    </span>
                    <span className={`font-medium tabular-nums text-right ${meta.remainingClass}`}>
                      {remainingLabel}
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
