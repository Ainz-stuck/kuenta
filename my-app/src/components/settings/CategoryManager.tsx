'use client';

import React, { useId, useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  createCategory,
  deleteCategory,
  updateCategory,
} from '@/src/actions/categories';
import { useToast } from '@/src/components/ui/ToastProvider';
import type { CategoryType } from '@/src/types/database.types';

export interface CustomCategoryItem {
  id: string;
  name: string;
  type: CategoryType;
  color: string;
  transactionCount: number | null;
  budgetCount: number | null;
}

export interface PresetCategoryItem {
  id: string;
  name: string;
  type: CategoryType;
  color: string;
}

export interface CategoryManagerProps {
  customCategories: CustomCategoryItem[];
  presetCategories: PresetCategoryItem[];
}

const COLOR_SWATCHES: ReadonlyArray<{ hex: string; label: string }> = [
  { hex: '#065f46', label: 'Deep jade' },
  { hex: '#0f766e', label: 'Teal' },
  { hex: '#1d4ed8', label: 'Cobalt' },
  { hex: '#4338ca', label: 'Indigo' },
  { hex: '#7c3aed', label: 'Violet' },
  { hex: '#be185d', label: 'Berry' },
  { hex: '#b91c1c', label: 'Crimson' },
  { hex: '#c2410c', label: 'Rust' },
  { hex: '#b45309', label: 'Amber' },
  { hex: '#4d7c0f', label: 'Olive' },
  { hex: '#334155', label: 'Slate' },
  { hex: '#18181b', label: 'Ink' },
];

function SwatchPicker({
  selectedColor,
  onSelect,
  disabled,
  label,
}: {
  selectedColor: string;
  onSelect: (hex: string) => void;
  disabled: boolean;
  label: string;
}): React.JSX.Element {
  const normalizedSelected = selectedColor.toLowerCase();
  const hasSelectedInList = COLOR_SWATCHES.some(
    (s) => s.hex.toLowerCase() === normalizedSelected
  );
  const swatches = hasSelectedInList
    ? COLOR_SWATCHES
    : [{ hex: selectedColor, label: selectedColor }, ...COLOR_SWATCHES];

  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      {swatches.map((swatch) => {
        const isSelected = swatch.hex.toLowerCase() === normalizedSelected;
        return (
          <button
            key={swatch.hex}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(swatch.hex)}
            aria-label={`${swatch.label} (${swatch.hex})`}
            aria-pressed={isSelected}
            title={swatch.label}
            className={`inline-flex h-7 w-7 items-center justify-center rounded-sm border transition-all duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${
              isSelected
                ? 'scale-105 border-zinc-950 ring-2 ring-zinc-950/80 ring-offset-1'
                : 'border-zinc-950/15 hover:scale-105 hover:border-zinc-950/40'
            }`}
            style={{ backgroundColor: swatch.hex }}
          >
            {isSelected ? (
              <svg
                className="h-3.5 w-3.5 text-white"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.25}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M20 6 9 17l-5-5" />
              </svg>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

function CategoryTypeTag({ type }: { type: CategoryType }): React.JSX.Element {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-xs border px-1.5 py-0.5 text-[11px] font-medium leading-none ${
        type === 'income'
          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
          : 'border-zinc-200 bg-zinc-50 text-zinc-800'
      }`}
    >
      {type === 'income' ? 'Income' : 'Expense'}
    </span>
  );
}

export function CategoryManager({
  customCategories,
  presetCategories,
}: CategoryManagerProps): React.JSX.Element {
  const router = useRouter();
  const { toast } = useToast();
  const idPrefix = useId();

  // Create form state
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<CategoryType>('expense');
  const [newColor, setNewColor] = useState<string>(COLOR_SWATCHES[0].hex);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createFieldErrors, setCreateFieldErrors] = useState<
    Record<string, string[]>
  >({});

  // Row edit / delete state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const [busyRowId, setBusyRowId] = useState<string | null>(null);

  const [isCreating, startCreateTransition] = useTransition();
  const [isMutating, startMutateTransition] = useTransition();

  const isBusy = isCreating || isMutating;

  function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isBusy) return;

    const trimmedName = newName.trim();
    if (!trimmedName) {
      setCreateFieldErrors({ name: ['Category name is required.'] });
      setCreateError('Enter a category name before saving.');
      return;
    }

    setCreateError(null);
    setCreateFieldErrors({});

    startCreateTransition(async () => {
      try {
        const result = await createCategory({
          name: trimmedName,
          type: newType,
          color: newColor,
        });

        if (!result.success) {
          setCreateError(result.error);
          if (result.fieldErrors) {
            setCreateFieldErrors(result.fieldErrors);
          }
          toast({ message: result.error, tone: 'error' });
          return;
        }

        setNewName('');
        toast({ message: `Category "${result.data.name}" created`, tone: 'success' });
        router.refresh();
      } catch {
        const message =
          'Could not create category. Check your connection and try again.';
        setCreateError(message);
        toast({ message, tone: 'error' });
      }
    });
  }

  function startEdit(category: CustomCategoryItem) {
    if (isBusy) return;
    setConfirmDeleteId(null);
    setRowError(null);
    setEditingId(category.id);
    setEditName(category.name);
    setEditColor(category.color);
  }

  function cancelEdit() {
    setEditingId(null);
    setEditName('');
    setEditColor('');
    setRowError(null);
  }

  function handleUpdateSubmit(event: FormEvent<HTMLFormElement>, categoryId: string) {
    event.preventDefault();
    if (isBusy) return;

    const trimmedName = editName.trim();
    if (!trimmedName) {
      setRowError('Category name is required.');
      return;
    }

    setRowError(null);
    setBusyRowId(categoryId);

    startMutateTransition(async () => {
      try {
        const result = await updateCategory({
          id: categoryId,
          name: trimmedName,
          color: editColor,
        });

        if (!result.success) {
          setRowError(result.error);
          toast({ message: result.error, tone: 'error' });
          return;
        }

        cancelEdit();
        toast({ message: `Category "${result.data.name}" updated`, tone: 'success' });
        router.refresh();
      } catch {
        const message =
          'Could not update category. Check your connection and try again.';
        setRowError(message);
        toast({ message, tone: 'error' });
      } finally {
        setBusyRowId(null);
      }
    });
  }

  function handleConfirmDelete(category: CustomCategoryItem) {
    if (isBusy) return;

    setRowError(null);
    setBusyRowId(category.id);

    startMutateTransition(async () => {
      try {
        const result = await deleteCategory({ id: category.id });

        if (!result.success) {
          setRowError(result.error);
          toast({ message: result.error, tone: 'error' });
          return;
        }

        setConfirmDeleteId(null);
        if (editingId === category.id) {
          cancelEdit();
        }
        toast({ message: `Category "${category.name}" deleted`, tone: 'success' });
        router.refresh();
      } catch {
        const message =
          'Could not delete category. Check your connection and try again.';
        setRowError(message);
        toast({ message, tone: 'error' });
      } finally {
        setBusyRowId(null);
      }
    });
  }

  const presetExpense = presetCategories.filter((c) => c.type === 'expense');
  const presetIncome = presetCategories.filter((c) => c.type === 'income');

  const createNameId = `${idPrefix}-create-name`;
  const createTypeId = `${idPrefix}-create-type`;
  const createNameError = createFieldErrors.name?.[0];

  return (
    <div className="divide-y divide-zinc-200/80 overflow-hidden rounded-md border border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(9,9,11,0.03)]">
      {/* Create custom category bar */}
      <form
        onSubmit={handleCreateSubmit}
        noValidate
        aria-busy={isCreating}
        className="space-y-4 bg-zinc-50/70 p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold text-zinc-950">
            Add custom category
          </h3>
          <span className="text-xs text-zinc-600">
            Category type is locked after creation
          </span>
        </div>

        {createError ? (
          <div
            role="alert"
            className="rounded-sm border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900"
          >
            {createError}
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-5">
            <label
              htmlFor={createNameId}
              className="mb-1 block text-xs font-medium text-zinc-700"
            >
              Category name
            </label>
            <input
              id={createNameId}
              name="name"
              type="text"
              maxLength={60}
              required
              disabled={isBusy}
              value={newName}
              onChange={(event) => {
                setNewName(event.target.value);
                setCreateError(null);
                if (createNameError) {
                  setCreateFieldErrors({});
                }
              }}
              placeholder="e.g. Coffee, Pets, Freelance"
              aria-invalid={Boolean(createNameError)}
              className={`block h-9 w-full rounded-sm border bg-white px-3 text-base text-zinc-950 shadow-[0_1px_2px_rgba(9,9,11,0.02)] placeholder:text-zinc-500 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:bg-zinc-100 sm:text-sm ${
                createNameError
                  ? 'border-red-600'
                  : 'border-zinc-300/90 hover:border-zinc-400'
              }`}
            />
          </div>

          <div className="sm:col-span-4">
            <label
              htmlFor={createTypeId}
              className="mb-1 block text-xs font-medium text-zinc-700"
            >
              Type
            </label>
            <select
              id={createTypeId}
              name="type"
              disabled={isBusy}
              value={newType}
              onChange={(event) =>
                setNewType(event.target.value as CategoryType)
              }
              className="block h-9 w-full rounded-sm border border-zinc-300/90 bg-white px-3 text-base text-zinc-950 shadow-[0_1px_2px_rgba(9,9,11,0.02)] transition-colors duration-150 hover:border-zinc-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:bg-zinc-100 sm:text-sm"
            >
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </select>
          </div>

          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={isBusy}
              className="inline-flex h-9 w-full items-center justify-center rounded-sm bg-emerald-900 px-3.5 text-sm font-medium text-white transition-all duration-150 hover:bg-emerald-800 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 disabled:active:scale-100"
            >
              {isCreating ? 'Adding…' : 'Add category'}
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-zinc-700">
            Swatch color
          </span>
          <SwatchPicker
            selectedColor={newColor}
            onSelect={setNewColor}
            disabled={isBusy}
            label="Select color for new category"
          />
        </div>
      </form>

      {/* Custom categories list */}
      <div className="space-y-3 p-5 sm:p-6">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold text-zinc-950">
            Your custom categories
          </h3>
          <span className="font-mono text-xs tabular-nums text-zinc-600">
            {customCategories.length}{' '}
            {customCategories.length === 1 ? 'category' : 'categories'}
          </span>
        </div>

        {rowError ? (
          <div
            role="alert"
            className="rounded-sm border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-900"
          >
            {rowError}
          </div>
        ) : null}

        {customCategories.length === 0 ? (
          <div className="rounded-sm border border-dashed border-zinc-200 bg-zinc-50/50 px-4 py-8 text-center">
            <p className="text-sm font-medium text-zinc-950">
              No custom categories yet
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-zinc-600">
              Create a custom Expense or Income category above to organize
              spending beyond Kuenta&apos;s built-in presets.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-zinc-200/80 border-t border-zinc-200/80">
            {customCategories.map((category) => {
              const isEditing = editingId === category.id;
              const isConfirming = confirmDeleteId === category.id;
              const isRowBusy = busyRowId === category.id;
              const hasUsageCounts =
                category.transactionCount !== null &&
                category.budgetCount !== null;
              const txLabel =
                category.transactionCount === 1
                  ? '1 transaction'
                  : `${category.transactionCount} transactions`;
              const budgetLabel =
                category.budgetCount === 1
                  ? '1 monthly budget'
                  : `${category.budgetCount} monthly budgets`;

              return (
                <li
                  key={category.id}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape' && !isBusy) {
                      if (isEditing) {
                        event.preventDefault();
                        cancelEdit();
                      } else if (isConfirming) {
                        event.preventDefault();
                        setConfirmDeleteId(null);
                      }
                    }
                  }}
                  className={`px-2 py-3.5 transition-colors duration-150 sm:px-3 ${
                    isConfirming
                      ? 'bg-red-50/50'
                      : isEditing
                        ? 'bg-zinc-50'
                        : 'hover:bg-zinc-50/70'
                  }`}
                >
                  {isEditing ? (
                    <form
                      onSubmit={(event) => handleUpdateSubmit(event, category.id)}
                      className="space-y-3"
                    >
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="min-w-0 flex-1">
                          <label
                            htmlFor={`${idPrefix}-edit-name-${category.id}`}
                            className="sr-only"
                          >
                            Category name
                          </label>
                          <input
                            id={`${idPrefix}-edit-name-${category.id}`}
                            type="text"
                            maxLength={60}
                            required
                            disabled={isBusy}
                            value={editName}
                            onChange={(event) => {
                              setEditName(event.target.value);
                              setRowError(null);
                            }}
                            className="block h-9 w-full rounded-sm border border-zinc-300 bg-white px-3 text-base text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:bg-zinc-100 sm:text-sm"
                          />
                        </div>

                        <div className="flex items-center gap-2">
                          <CategoryTypeTag type={category.type} />
                          <span className="text-xs text-zinc-600">
                            Type locked
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <SwatchPicker
                          selectedColor={editColor}
                          onSelect={setEditColor}
                          disabled={isBusy}
                          label={`Select color for ${category.name}`}
                        />

                        <div className="flex items-center gap-2">
                          <button
                            type="submit"
                            disabled={isBusy}
                            className="inline-flex h-8 items-center justify-center rounded-sm bg-emerald-900 px-3 text-xs font-medium text-white transition-all duration-150 hover:bg-emerald-800 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:opacity-50"
                          >
                            {isRowBusy ? 'Saving…' : 'Save'}
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={cancelEdit}
                            className="inline-flex h-8 items-center justify-center rounded-sm border border-zinc-300/90 bg-white px-3 text-xs font-medium text-zinc-700 transition-all duration-150 hover:border-zinc-400 hover:bg-zinc-50 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:opacity-50"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    </form>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            aria-hidden="true"
                            className="h-3 w-3 shrink-0 rounded-xs border border-zinc-950/15"
                            style={{ backgroundColor: category.color }}
                          />
                          <span className="truncate text-sm font-medium text-zinc-950">
                            {category.name}
                          </span>
                          <CategoryTypeTag type={category.type} />
                          <span className="text-xs tabular-nums text-zinc-600">
                            {hasUsageCounts
                              ? `${txLabel} · ${budgetLabel}`
                              : 'Usage unavailable'}
                          </span>
                        </div>

                        {!isConfirming ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => startEdit(category)}
                              aria-label={`Edit ${category.name}`}
                              className="rounded-sm px-2 py-1 text-xs font-medium text-zinc-700 transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:opacity-50"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setEditingId(null);
                                setRowError(null);
                                setConfirmDeleteId(category.id);
                              }}
                              aria-label={`Delete ${category.name}`}
                              className="rounded-sm px-2 py-1 text-xs font-medium text-red-700 transition-colors duration-150 hover:bg-red-50 hover:text-red-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:opacity-50"
                            >
                              Delete
                            </button>
                          </div>
                        ) : null}
                      </div>

                      {isConfirming ? (
                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-red-200/80 pt-2.5">
                          <p className="text-xs font-medium text-red-900 tabular-nums">
                            {hasUsageCounts
                              ? `${txLabel} will become Uncategorized and ${budgetLabel} will be removed.`
                              : 'Existing transactions will become Uncategorized and any monthly budgets using this category will be removed.'}
                          </p>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleConfirmDelete(category)}
                              className="inline-flex h-8 items-center justify-center rounded-sm border border-red-300 bg-red-700 px-3 text-xs font-medium text-white transition-all duration-150 hover:bg-red-800 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:ring-offset-2 disabled:opacity-50"
                            >
                              {isRowBusy ? 'Deleting…' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId(null)}
                              className="inline-flex h-8 items-center justify-center rounded-sm border border-zinc-300/90 bg-white px-3 text-xs font-medium text-zinc-700 transition-all duration-150 hover:border-zinc-400 hover:bg-zinc-50 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 disabled:opacity-50"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Built-in preset categories (read-only) */}
      <div className="space-y-4 p-5 sm:p-6">
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold text-zinc-950">
            Built-in preset categories
          </h3>
          <span className="font-mono text-[11px] text-zinc-600">Read-only</span>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="space-y-2">
            <p className="text-xs font-medium text-zinc-600">
              Expense ({presetExpense.length})
            </p>
            <ul className="flex flex-wrap gap-2">
              {presetExpense.map((cat) => (
                <li
                  key={cat.id}
                  className="inline-flex items-center gap-1.5 rounded-xs border border-zinc-200 bg-zinc-50 px-2 py-1 text-xs font-medium text-zinc-800"
                >
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-xs"
                    style={{ backgroundColor: cat.color }}
                  />
                  <span>{cat.name}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-zinc-600">
              Income ({presetIncome.length})
            </p>
            <ul className="flex flex-wrap gap-2">
              {presetIncome.map((cat) => (
                <li
                  key={cat.id}
                  className="inline-flex items-center gap-1.5 rounded-xs border border-zinc-200 bg-zinc-50 px-2 py-1 text-xs font-medium text-zinc-800"
                >
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-xs"
                    style={{ backgroundColor: cat.color }}
                  />
                  <span>{cat.name}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
