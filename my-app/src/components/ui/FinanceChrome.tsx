import React from 'react';
import Link from 'next/link';
import { signOut } from '@/src/actions/auth';
import {
  MonthStepperClient,
  type MonthStepperProps,
} from '@/src/components/ui/ToastProvider';
import { formatMoney } from '@/src/lib/money';
import type {
  AccountType,
  BudgetStatus,
  TransactionType,
} from '@/src/types/database.types';

export interface MoneyDisplayProps {
  amountMinor: number | bigint;
  currencyCode?: string;
  signMode?: 'auto' | 'signed' | 'inflow' | 'outflow';
  tone?: 'default' | 'positive' | 'negative' | 'muted';
  className?: string;
}

const MONEY_TONE_CLASSES: Record<NonNullable<MoneyDisplayProps['tone']>, string> = {
  default: 'text-zinc-950',
  positive: 'text-emerald-900',
  negative: 'text-red-700',
  muted: 'text-zinc-600',
};

export function MoneyDisplay({
  amountMinor,
  currencyCode = 'PHP',
  signMode = 'auto',
  tone = 'default',
  className = '',
}: MoneyDisplayProps): React.JSX.Element {
  const minorBigInt =
    typeof amountMinor === 'bigint'
      ? amountMinor
      : BigInt(Math.trunc(amountMinor));

  let formatted: string;
  if (signMode === 'inflow') {
    const absMinor = minorBigInt < BigInt(0) ? -minorBigInt : minorBigInt;
    formatted = `+${formatMoney(absMinor, currencyCode)}`;
  } else if (signMode === 'outflow') {
    const absMinor = minorBigInt < BigInt(0) ? -minorBigInt : minorBigInt;
    formatted = `-${formatMoney(absMinor, currencyCode)}`;
  } else if (signMode === 'signed' && minorBigInt > BigInt(0)) {
    formatted = `+${formatMoney(minorBigInt, currencyCode)}`;
  } else {
    formatted = formatMoney(minorBigInt, currencyCode);
  }

  return (
    <span className={`tabular-nums ${MONEY_TONE_CLASSES[tone]} ${className}`.trim()}>
      {formatted}
    </span>
  );
}

export interface StatCardProps {
  label: string;
  value: React.ReactNode;
  caption?: React.ReactNode;
  className?: string;
}

export function StatCard({
  label,
  value,
  caption,
  className = '',
}: StatCardProps): React.JSX.Element {
  return (
    <div className={className || undefined}>
      <dt className="text-xs font-medium text-zinc-600">{label}</dt>
      <dd className="mt-1.5">{value}</dd>
      {caption ? (
        <dd className="mt-1 text-xs tabular-nums text-zinc-600">{caption}</dd>
      ) : null}
    </div>
  );
}

export interface EmptyStateProps {
  title: string;
  description: string;
  action?: React.ReactNode;
  compact?: boolean;
}

export function EmptyState({
  title,
  description,
  action,
  compact = false,
}: EmptyStateProps): React.JSX.Element {
  return (
    <div
      className={`rounded-md border border-zinc-200/90 bg-white px-4 text-center shadow-[0_1px_2px_rgba(9,9,11,0.03)] ${
        compact ? 'py-8' : 'py-12'
      }`}
    >
      <p className="text-sm font-medium text-zinc-950">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-zinc-600">
        {description}
      </p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export const WALLET_TYPE_LABELS: Record<AccountType, string> = {
  cash: 'Cash',
  bank: 'Bank',
  e_wallet: 'E-Wallet',
  credit_card: 'Credit Card',
};

export const BUDGET_STATUS_META: Record<
  BudgetStatus,
  {
    label: string;
    badgeClass: string;
    barClass: string;
    noteClass: string;
  }
> = {
  ok: {
    label: 'OK',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    barClass: 'bg-emerald-800',
    noteClass: 'text-zinc-600',
  },
  warning: {
    label: 'Warning',
    badgeClass: 'border-amber-300 bg-amber-50 text-amber-950',
    barClass: 'bg-amber-600',
    noteClass: 'text-amber-900',
  },
  exceeded: {
    label: 'Exceeded',
    badgeClass: 'border-red-300 bg-red-50 text-red-900',
    barClass: 'bg-red-700',
    noteClass: 'text-red-800',
  },
};

export function BrandMark(): React.JSX.Element {
  return (
    <svg
      className="h-5 w-5 shrink-0 text-emerald-900"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 10h18M9 10v10" />
    </svg>
  );
}

export function WalletTypeIcon({
  type,
}: {
  type: AccountType;
}): React.JSX.Element {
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

export function BudgetStatusIcon({
  status,
}: {
  status: BudgetStatus;
}): React.JSX.Element {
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

export function BudgetStatusBadge({
  status,
}: {
  status: BudgetStatus;
}): React.JSX.Element {
  const meta = BUDGET_STATUS_META[status];

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-xs border px-1.5 py-0.5 text-[11px] font-medium leading-none ${meta.badgeClass}`}
    >
      <BudgetStatusIcon status={status} />
      <span>{meta.label}</span>
    </span>
  );
}

export function TransactionTypeBadge({
  isTransfer,
  type,
  size = 'md',
}: {
  isTransfer: boolean;
  type: TransactionType;
  size?: 'sm' | 'md';
}): React.JSX.Element {
  const textClass =
    size === 'sm' ? 'text-[11px] leading-none' : 'text-xs';
  const iconClass =
    size === 'sm' ? 'h-3 w-3 shrink-0' : 'h-3.5 w-3.5 shrink-0';

  if (isTransfer) {
    return (
      <span
        className={`inline-flex shrink-0 items-center gap-1 rounded-xs border border-zinc-300 bg-zinc-100 px-1.5 py-0.5 font-medium text-zinc-800 ${textClass}`}
      >
        <svg
          className={`${iconClass} text-zinc-700`}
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
      <span
        className={`inline-flex shrink-0 items-center gap-1 rounded-xs border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-900 ${textClass}`}
      >
        <svg
          className={`${iconClass} text-emerald-800`}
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
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-xs border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-medium text-zinc-800 ${textClass}`}
    >
      <svg
        className={`${iconClass} text-zinc-600`}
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

export function BudgetRunwayBar({
  categoryName,
  percent,
  status,
  thresholdPct,
  percentLabel,
}: {
  categoryName: string;
  percent: number;
  status: BudgetStatus;
  thresholdPct: number;
  percentLabel: string;
}): React.JSX.Element {
  const clampedThreshold = Math.min(Math.max(thresholdPct, 1), 100);
  const fillWidthPct = Math.min(Math.max(percent, 0), 100);
  const meta = BUDGET_STATUS_META[status];

  return (
    <div
      role="progressbar"
      aria-valuenow={Math.min(Math.round(percent), 100)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuetext={`${percentLabel} used (${meta.label})`}
      aria-label={`${categoryName} monthly budget: ${percentLabel} used (${meta.label}), alert threshold at ${clampedThreshold}%`}
      className="relative h-2 w-full rounded-xs bg-zinc-100 ring-1 ring-inset ring-zinc-200/80"
    >
      <div
        className={`h-full rounded-xs transition-[width] duration-300 ease-out motion-reduce:transition-none ${meta.barClass}`}
        style={{ width: `${fillWidthPct}%` }}
      />
      {!(clampedThreshold === 100 && status === 'exceeded') ? (
        <span
          aria-hidden="true"
          title={`Alert threshold: ${clampedThreshold}%`}
          className="pointer-events-none absolute -top-1 -bottom-1 w-0.5 -translate-x-1/2 bg-zinc-700"
          style={{ left: `${clampedThreshold}%` }}
        />
      ) : null}
      {status === 'exceeded' ? (
        <span
          aria-hidden="true"
          title="Budget limit exceeded"
          className="pointer-events-none absolute -top-0.5 -bottom-0.5 right-0 w-1 rounded-r-xs bg-red-900"
        />
      ) : null}
    </div>
  );
}

export function MonthStepper({
  basePath,
  selectedMonth,
  prevMonth,
  nextMonth,
}: MonthStepperProps): React.JSX.Element {
  return (
    <MonthStepperClient
      key={selectedMonth}
      basePath={basePath}
      selectedMonth={selectedMonth}
      prevMonth={prevMonth}
      nextMonth={nextMonth}
    />
  );
}

export interface AppHeaderProps {
  activePage: 'dashboard' | 'transactions' | 'budgets' | 'settings';
  month?: string;
  rightSlot?: React.ReactNode;
  showSignOut?: boolean;
}

const NAV_ITEMS: ReadonlyArray<{
  key: AppHeaderProps['activePage'];
  label: string;
  href: string;
  preserveMonth: boolean;
}> = [
  { key: 'dashboard', label: 'Overview', href: '/dashboard', preserveMonth: true },
  { key: 'transactions', label: 'Ledger', href: '/transactions', preserveMonth: true },
  { key: 'budgets', label: 'Budgets', href: '/budgets', preserveMonth: true },
  { key: 'settings', label: 'Settings', href: '/settings', preserveMonth: false },
];

export function AppHeader({
  activePage,
  month,
  rightSlot,
  showSignOut = true,
}: AppHeaderProps): React.JSX.Element {
  const monthSuffix = month ? `?month=${encodeURIComponent(month)}` : '';

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:gap-x-6">
          <Link
            href={`/dashboard${monthSuffix}`}
            className="inline-flex h-9 items-center gap-2 rounded-xs text-base font-semibold tracking-tight text-zinc-950 transition-opacity duration-150 hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
          >
            <BrandMark />
            <span>Kuenta</span>
          </Link>

          <nav
            aria-label="Primary"
            className="flex flex-wrap items-center gap-1 sm:gap-1.5"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = item.key === activePage;
              return (
                <Link
                  key={item.key}
                  href={item.preserveMonth ? `${item.href}${monthSuffix}` : item.href}
                  aria-current={isActive ? 'page' : undefined}
                  className={
                    isActive
                      ? 'inline-flex h-9 items-center rounded-sm border border-emerald-900/15 bg-emerald-900/[0.08] px-2.5 text-sm font-semibold text-emerald-950 transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2'
                      : 'inline-flex h-9 items-center rounded-sm border border-transparent px-2.5 text-sm font-medium text-zinc-600 transition-all duration-150 hover:bg-zinc-100 hover:text-zinc-950 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2'
                  }
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        {rightSlot || showSignOut ? (
          <div className="flex flex-wrap items-center gap-2">
            {rightSlot}
            {showSignOut ? (
              <form action={signOut} className="flex">
                <button
                  type="submit"
                  className="inline-flex h-9 items-center justify-center whitespace-nowrap rounded-sm border border-zinc-300/90 bg-white px-3 text-sm font-medium text-zinc-700 transition-all duration-150 hover:border-zinc-400 hover:bg-zinc-50 hover:text-zinc-950 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
                >
                  Sign out
                </button>
              </form>
            ) : null}
          </div>
        ) : null}
      </div>
    </header>
  );
}
