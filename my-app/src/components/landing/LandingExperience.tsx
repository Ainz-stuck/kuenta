'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  BUDGET_STATUS_META,
  BudgetRunwayBar,
  BudgetStatusBadge,
  MoneyDisplay,
  WALLET_TYPE_LABELS,
  WalletTypeIcon,
} from '@/src/components/ui/FinanceChrome';
import {
  formatMoney,
  getBudgetPercent,
  getBudgetStatus,
} from '@/src/lib/money';
import {
  PREVIEW_CURRENCY,
  SAMPLE_BUDGETS,
  SAMPLE_NET_WORTH_MINOR,
  SAMPLE_TRANSFER_MINOR,
  SAMPLE_WALLETS,
  type SampleBudget,
  type SampleWallet,
} from '@/src/lib/sample-ledger';

const EXPENSE_STEP_MINOR = 48000;
const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2';

interface ActionFeedback {
  kind: 'idle' | 'expense' | 'transfer' | 'reset';
  message: string;
  dirty: boolean;
}

const INITIAL_FEEDBACK: ActionFeedback = {
  kind: 'idle',
  message:
    'Log a ₱480 GCash meal to watch Dining Out cross its 80% alert tick, or transfer ₱5,000 from BPI to GCash with zero budget impact.',
  dirty: false,
};

export function LandingWorkbench(): React.JSX.Element {
  const [wallets, setWallets] = useState<SampleWallet[]>(() =>
    SAMPLE_WALLETS.map((w) => ({ ...w }))
  );
  const [budgets, setBudgets] = useState<SampleBudget[]>(() =>
    SAMPLE_BUDGETS.map((b) => ({ ...b }))
  );
  const [feedback, setFeedback] = useState<ActionFeedback>(INITIAL_FEEDBACK);

  const netWorthMinor = wallets.reduce(
    (sum, wallet) => sum + BigInt(wallet.balanceMinor),
    BigInt(0)
  );
  const bpiBalance = wallets.find((w) => w.id === 'bpi')?.balanceMinor ?? 0;
  const canTransferBpi = bpiBalance >= SAMPLE_TRANSFER_MINOR;

  function handleLogDiningExpense(): void {
    const nextBudgets = budgets.map((b) =>
      b.id === 'dining' ? { ...b, spentMinor: b.spentMinor + EXPENSE_STEP_MINOR } : b
    );
    const dining = nextBudgets.find((b) => b.id === 'dining');
    const pct = dining ? Math.round(getBudgetPercent(dining.spentMinor, dining.limitMinor)) : 0;
    const status = dining
      ? getBudgetStatus(dining.spentMinor, dining.limitMinor, dining.thresholdPct)
      : 'ok';

    setWallets((prev) =>
      prev.map((w) =>
        w.id === 'gcash' ? { ...w, balanceMinor: w.balanceMinor - EXPENSE_STEP_MINOR } : w
      )
    );
    setBudgets(nextBudgets);
    setFeedback({
      kind: 'expense',
      dirty: true,
      message: `Logged -${formatMoney(EXPENSE_STEP_MINOR, PREVIEW_CURRENCY)} Dining Out on GCash · Dining Out now at ${pct}% (${BUDGET_STATUS_META[status].label}).`,
    });
  }

  function handleTransferBpiToGcash(): void {
    if (!canTransferBpi) return;
    setWallets((prev) =>
      prev.map((w) => {
        if (w.id === 'bpi') return { ...w, balanceMinor: w.balanceMinor - SAMPLE_TRANSFER_MINOR };
        if (w.id === 'gcash') return { ...w, balanceMinor: w.balanceMinor + SAMPLE_TRANSFER_MINOR };
        return w;
      })
    );
    setFeedback({
      kind: 'transfer',
      dirty: true,
      message: `Transferred ${formatMoney(SAMPLE_TRANSFER_MINOR, PREVIEW_CURRENCY)} from BPI Savings to GCash in one linked transfer_group_id · Net worth and monthly budgets unchanged.`,
    });
  }

  function handleResetSample(): void {
    setWallets(SAMPLE_WALLETS.map((w) => ({ ...w })));
    setBudgets(SAMPLE_BUDGETS.map((b) => ({ ...b })));
    setFeedback({
      kind: 'reset',
      dirty: false,
      message: 'Sample balances and monthly budgets restored to initial PHP figures.',
    });
  }

  return (
    <div
      aria-label="Interactive PHP sample workbench"
      className="mx-auto mt-12 max-w-5xl overflow-hidden rounded-md border border-zinc-200 bg-white shadow-[0_8px_30px_rgba(9,9,11,0.06)] sm:mt-14"
    >
      <div className="flex flex-col gap-3 border-b border-zinc-200 bg-zinc-50/90 px-4 py-3.5 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="text-xs font-semibold text-zinc-900">Interactive PHP sample</span>
          <span className="text-zinc-300" aria-hidden="true">/</span>
          <span className="text-xs text-zinc-600">PHP · Asia/Manila</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleLogDiningExpense}
            className={`inline-flex items-center justify-center rounded-sm bg-emerald-900 px-3 py-1.5 text-xs font-medium text-white transition-all duration-150 hover:bg-emerald-800 active:scale-[0.98] motion-reduce:transition-none ${FOCUS_RING}`}
          >
            + Log ₱480 Dining Out (GCash)
          </button>

          <button
            type="button"
            onClick={handleTransferBpiToGcash}
            disabled={!canTransferBpi}
            className={`inline-flex items-center justify-center gap-1.5 rounded-sm border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-900 transition-all duration-150 hover:bg-zinc-100 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none ${FOCUS_RING}`}
          >
            <svg className="h-3.5 w-3.5 shrink-0 text-zinc-700" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M8 7h12m0 0-3.5-3.5M20 7l-3.5 3.5" />
              <path d="M16 17H4m0 0 3.5 3.5M4 17l3.5-3.5" />
            </svg>
            <span>Transfer ₱5,000 BPI → GCash</span>
          </button>

          <button
            type="button"
            onClick={handleResetSample}
            disabled={!feedback.dirty}
            className={`inline-flex items-center justify-center rounded-sm border border-transparent px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-colors duration-150 hover:bg-zinc-200/70 hover:text-zinc-950 disabled:cursor-not-allowed disabled:opacity-45 ${FOCUS_RING}`}
          >
            Reset sample
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 divide-y divide-zinc-200 lg:grid-cols-12 lg:divide-x lg:divide-y-0">
        <div className="px-4 py-5 sm:px-6 lg:col-span-6">
          <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-zinc-200 pb-4">
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-zinc-950">Wallets</h2>
              <p className="mt-0.5 text-xs text-zinc-600">4 Philippine account types · exact centavos</p>
            </div>
            <div className="text-right">
              <div className="text-[11px] font-medium text-zinc-600">Net worth</div>
              <div className="mt-0.5 text-xl font-semibold tracking-[-0.02em] tabular-nums text-zinc-950 sm:text-2xl">
                {formatMoney(netWorthMinor, PREVIEW_CURRENCY)}
              </div>
            </div>
          </div>

          <ul className="divide-y divide-zinc-200">
            {wallets.map((wallet) => {
              const highlighted =
                (feedback.kind === 'expense' && wallet.id === 'gcash') ||
                (feedback.kind === 'transfer' && (wallet.id === 'bpi' || wallet.id === 'gcash'));
              return (
                <li
                  key={wallet.id}
                  className={`-mx-2 flex items-center justify-between gap-3 rounded-xs px-2 py-2.5 text-sm transition-colors duration-200 motion-reduce:transition-none ${highlighted ? 'bg-emerald-50/70' : ''}`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border border-zinc-200/80 bg-zinc-50">
                      <WalletTypeIcon type={wallet.type} />
                    </span>
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="truncate font-medium text-zinc-950">{wallet.name}</span>
                      <span className="shrink-0 rounded-xs border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-[11px] font-medium text-zinc-600">
                        {WALLET_TYPE_LABELS[wallet.type]}
                      </span>
                    </div>
                  </div>
                  <MoneyDisplay
                    amountMinor={wallet.balanceMinor}
                    currencyCode={PREVIEW_CURRENCY}
                    tone={wallet.balanceMinor < 0 ? 'negative' : 'default'}
                    className="shrink-0 text-right font-semibold"
                  />
                </li>
              );
            })}
          </ul>
        </div>

        <div className="px-4 py-5 sm:px-6 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-4">
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-zinc-950">Monthly budgets</h2>
              <p className="mt-0.5 text-xs text-zinc-600">80% warning tick · transfers never inflate spending</p>
            </div>
            <span
              className={`inline-flex items-center rounded-xs border px-2 py-0.5 text-[11px] font-medium transition-colors duration-200 motion-reduce:transition-none ${
                feedback.kind === 'transfer'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  : 'border-zinc-200 bg-zinc-50 text-zinc-600'
              }`}
            >
              Excluded from budgets
            </span>
          </div>

          <ul className="divide-y divide-zinc-200">
            {budgets.map((budget) => {
              const status = getBudgetStatus(budget.spentMinor, budget.limitMinor, budget.thresholdPct);
              const percent = getBudgetPercent(budget.spentMinor, budget.limitMinor);
              const percentLabel = `${Math.round(percent)}%`;
              const remainingMinor = budget.limitMinor - budget.spentMinor;
              const remainingText =
                remainingMinor < 0
                  ? `Over by ${formatMoney(Math.abs(remainingMinor), PREVIEW_CURRENCY)}`
                  : `${formatMoney(remainingMinor, PREVIEW_CURRENCY)} left`;
              return (
                <li
                  key={budget.id}
                  className={`-mx-2 space-y-2 rounded-xs px-2 py-3 transition-colors duration-200 motion-reduce:transition-none ${
                    feedback.kind === 'expense' && budget.id === 'dining' ? 'bg-amber-50/50' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-zinc-950">{budget.category}</span>
                      <BudgetStatusBadge status={status} />
                      <span className="text-xs font-medium tabular-nums text-zinc-600">{percentLabel}</span>
                    </div>
                    <div className="text-right text-xs tabular-nums">
                      <span className="font-semibold text-zinc-950">{formatMoney(budget.spentMinor, PREVIEW_CURRENCY)}</span>
                      <span className="mx-1 text-zinc-400">/</span>
                      <span className="text-zinc-600">{formatMoney(budget.limitMinor, PREVIEW_CURRENCY)}</span>
                    </div>
                  </div>
                  <BudgetRunwayBar
                    categoryName={budget.category}
                    percent={percent}
                    status={status}
                    thresholdPct={budget.thresholdPct}
                    percentLabel={percentLabel}
                  />
                  <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                    <span className="text-zinc-600">Alert at {budget.thresholdPct}%</span>
                    <span className={`font-medium ${BUDGET_STATUS_META[status].noteClass}`}>{remainingText}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      <div
        aria-live="polite"
        className={`flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 px-4 py-3 text-xs transition-colors duration-200 sm:px-6 motion-reduce:transition-none ${
          feedback.kind === 'transfer' ? 'bg-emerald-50/70 text-emerald-950' : 'bg-zinc-50/80 text-zinc-700'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              feedback.kind === 'expense'
                ? 'bg-amber-600'
                : feedback.kind === 'transfer'
                  ? 'bg-emerald-800'
                  : 'bg-zinc-400'
            }`}
            aria-hidden="true"
          />
          <p className="leading-5">{feedback.message}</p>
        </div>
        {feedback.kind === 'transfer' ? (
          <span className="shrink-0 rounded-xs border border-emerald-200 bg-white px-2 py-0.5 font-mono text-[11px] text-emerald-900">
            transfer_group_id
          </span>
        ) : null}
      </div>
    </div>
  );
}

const BPI_INITIAL = SAMPLE_WALLETS.find((w) => w.id === 'bpi')?.balanceMinor ?? 6420000;
const GCASH_INITIAL = SAMPLE_WALLETS.find((w) => w.id === 'gcash')?.balanceMinor ?? 1245075;

const TRANSFER_STAGES = [
  {
    id: 'outflow',
    title: 'Outflow leg on BPI Savings',
    shortLabel: 'Outflow leg · BPI Savings',
    subtitle: 'BPI Savings · Bank',
    amountLabel: `-${formatMoney(SAMPLE_TRANSFER_MINOR, PREVIEW_CURRENCY)}`,
    amountTone: 'text-white',
    description:
      'Debits the source wallet with type transfer and records the shared transfer_group_id so both legs stay permanently linked.',
    tag: 'transfer_group_id: trf_8f2a9c',
    balanceTransition: `${formatMoney(BPI_INITIAL, PREVIEW_CURRENCY)} → ${formatMoney(BPI_INITIAL - SAMPLE_TRANSFER_MINOR, PREVIEW_CURRENCY)}`,
  },
  {
    id: 'inflow',
    title: 'Inflow leg on GCash',
    shortLabel: 'Inflow leg · GCash',
    subtitle: 'GCash · E-Wallet',
    amountLabel: `+${formatMoney(SAMPLE_TRANSFER_MINOR, PREVIEW_CURRENCY)}`,
    amountTone: 'text-emerald-200',
    description:
      'Credits the destination e-wallet inside the exact same PostgreSQL transaction — no half-recorded transfers and no orphan legs.',
    tag: 'create_transfer() · atomic transaction',
    balanceTransition: `${formatMoney(GCASH_INITIAL, PREVIEW_CURRENCY)} → ${formatMoney(GCASH_INITIAL + SAMPLE_TRANSFER_MINOR, PREVIEW_CURRENCY)}`,
  },
  {
    id: 'budget',
    title: 'Monthly Budget & Cashflow',
    shortLabel: 'Budget & Cashflow · ₱0.00 impact',
    subtitle: 'Monthly guardrails · Excluded from spending',
    amountLabel: formatMoney(0, PREVIEW_CURRENCY),
    amountTone: 'text-emerald-200',
    description:
      'Expense totals, income totals, net worth, and every monthly runway bar stay completely untouched. Edit or delete either leg and both update together.',
    tag: 'Budget expense delta · ₱0.00',
    balanceTransition: `Net worth unchanged · ${formatMoney(SAMPLE_NET_WORTH_MINOR, PREVIEW_CURRENCY)}`,
  },
] as const;

export function TransferWalkthrough(): React.JSX.Element {
  const [activeStage, setActiveStage] = useState<number>(0);
  const stageRefs = useRef<Array<HTMLElement | null>>([]);

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      typeof IntersectionObserver === 'undefined' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const idx = Number((entry.target as HTMLElement).dataset.stageIdx);
          if (!Number.isNaN(idx)) setActiveStage(idx);
        }
      },
      { rootMargin: '-30% 0px -45% 0px', threshold: 0.1 }
    );

    stageRefs.current.forEach((el) => {
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, []);

  return (
    <section
      aria-labelledby="transfer-walkthrough-heading"
      className="border-y border-emerald-950 bg-[#042f2e] text-white"
    >
      <div className="mx-auto max-w-6xl px-4 py-24 sm:px-6 lg:py-32">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:sticky lg:top-28 lg:col-span-5 lg:self-start">
            <h2
              id="transfer-walkthrough-heading"
              className="text-balance text-3xl font-semibold leading-[1.12] tracking-[-0.03em] text-white lg:text-[2.125rem] xl:text-4xl"
            >
              Transfers should never look like spending.
            </h2>
            <p className="mt-5 text-base leading-7 text-emerald-100/85">
              Cashing in from BPI to GCash or paying a credit card creates two linked ledger rows in one atomic PostgreSQL call — joined by a shared{' '}
              <code className="rounded-xs bg-white/10 px-1.5 py-0.5 font-mono text-xs text-emerald-200">
                transfer_group_id
              </code>{' '}
              and excluded from monthly expenses and budgets.
            </p>
            <ol className="mt-8 space-y-2.5 border-t border-emerald-200/15 pt-6">
              {TRANSFER_STAGES.map((stage, index) => (
                <li
                  key={stage.id}
                  className={`flex items-center gap-3 text-sm transition-colors duration-200 motion-reduce:transition-none ${
                    activeStage === index ? 'text-white' : 'text-emerald-100/75'
                  }`}
                >
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full transition-colors duration-200 ${
                      activeStage === index ? 'bg-emerald-300' : 'bg-emerald-200/35'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="font-medium">{stage.shortLabel}</span>
                </li>
              ))}
            </ol>
          </div>

          <div className="space-y-6 lg:col-span-7 lg:space-y-8">
            {TRANSFER_STAGES.map((stage, index) => (
              <article
                key={stage.id}
                data-stage-idx={index}
                ref={(el) => {
                  stageRefs.current[index] = el;
                }}
                className={`rounded-md border p-6 transition-[border-color,background-color,transform] duration-300 sm:p-7 motion-reduce:transform-none motion-reduce:transition-none ${
                  activeStage === index
                    ? 'border-emerald-300/45 bg-white/[0.07] lg:scale-100'
                    : 'border-emerald-200/20 bg-white/[0.04] lg:scale-[0.985]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h3 className="text-lg font-semibold tracking-tight text-white">{stage.title}</h3>
                    <p className="mt-1 text-xs text-emerald-200">{stage.subtitle}</p>
                  </div>
                  <span className={`shrink-0 text-right text-xl font-semibold tabular-nums sm:text-2xl ${stage.amountTone}`}>
                    {stage.amountLabel}
                  </span>
                </div>

                <p className="mt-4 text-sm leading-6 text-emerald-100/85">{stage.description}</p>

                {stage.id === 'budget' ? (
                  <div className="mt-5 rounded-sm border border-emerald-200/15 bg-black/20 p-3.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-white">Dining Out budget runway</span>
                      <span className="text-xs font-medium tabular-nums text-emerald-200">76% · unchanged</span>
                    </div>
                    <div className="relative mt-2 h-2 w-full rounded-xs bg-white/15">
                      <div className="h-full rounded-xs bg-emerald-300" style={{ width: '76%' }} />
                      <span aria-hidden="true" className="absolute -top-1 -bottom-1 w-0.5 -translate-x-1/2 bg-white" style={{ left: '80%' }} />
                    </div>
                  </div>
                ) : null}

                <div className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-emerald-200/15 pt-4 text-xs">
                  {stage.id === 'budget' ? (
                    <span className="font-medium tabular-nums text-emerald-200">{stage.tag}</span>
                  ) : (
                    <code className="break-words font-mono text-emerald-200">{stage.tag}</code>
                  )}
                  <span className="font-medium tabular-nums text-emerald-100/90">{stage.balanceTransition}</span>
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

const WORKFLOW_SLICES = [
  {
    id: 'mobile',
    title: 'Quick add on mobile',
    summary: 'Record an expense, income, or wallet transfer in seconds against your Asia/Manila clock.',
    detail: 'One keyboard-friendly modal switches cleanly across Expense, Income, and Transfer without hunting through nested menus.',
    collapsedHint: 'Expense, income, or transfer',
  },
  {
    id: 'export',
    title: 'Filter & export on laptop',
    summary: 'Slice your paginated ledger by wallet, category, or date and download a formula-safe RFC-4180 CSV.',
    detail: 'Every transfer leg includes its Counterpart Wallet column, and cells starting with spreadsheet formula characters are neutralized on export.',
    collapsedHint: 'Filtered ledger & CSV export',
  },
  {
    id: 'runway',
    title: 'Catch pressure at 80%',
    summary: 'Inline Budget Runway Bars flag OK, Warning, and Exceeded categories before the month slips away.',
    detail: 'Color always pairs with numeric percentage, an explicit threshold tick mark, and a non-color status badge so pressure reads cleanly in daylight.',
    collapsedHint: '80% warning & over-limit ticks',
  },
] as const;

const WORKFLOW_BUDGET_PREVIEW = SAMPLE_BUDGETS.map((budget) => {
  const spent = budget.id === 'dining' ? budget.spentMinor + EXPENSE_STEP_MINOR : budget.spentMinor;
  return {
    id: budget.id,
    name: budget.category,
    thresholdPct: budget.thresholdPct,
    percent: Math.round(getBudgetPercent(spent, budget.limitMinor)),
    status: getBudgetStatus(spent, budget.limitMinor, budget.thresholdPct),
  };
});

export function WorkflowAccordion(): React.JSX.Element {
  const [activeIndex, setActiveIndex] = useState<number>(0);

  return (
    <section aria-labelledby="workflow-heading" className="bg-[#fafaf9] px-4 py-24 sm:px-6 lg:py-32">
      <div className="mx-auto max-w-6xl">
        <div className="max-w-2xl">
          <h2 id="workflow-heading" className="text-balance text-2xl font-semibold leading-[1.15] tracking-[-0.025em] text-zinc-950 sm:text-3xl lg:text-4xl">
            Fast on your phone. Clear on your laptop.
          </h2>
          <p className="mt-3 text-base leading-7 text-zinc-600">
            Select or focus any workflow slice to inspect how Kuenta handles daily logging, reconciliation, and monthly guardrails.
          </p>
        </div>

        <div className="mt-10 flex flex-col gap-3 lg:min-h-[440px] lg:flex-row">
          {WORKFLOW_SLICES.map((slice, index) => {
            const isActive = activeIndex === index;
            return (
              <div
                key={slice.id}
                onMouseEnter={() => setActiveIndex(index)}
                className={`flex min-w-0 flex-col justify-between overflow-hidden rounded-md border transition-[flex-grow,background-color,border-color,box-shadow] duration-500 ease-out motion-reduce:transition-none ${
                  isActive
                    ? 'border-emerald-900/30 bg-white shadow-[0_8px_24px_rgba(9,9,11,0.05)] lg:flex-[2.2]'
                    : 'border-zinc-200 bg-white/75 hover:border-zinc-300 hover:bg-white lg:flex-1'
                }`}
              >
                <button
                  type="button"
                  aria-expanded={isActive}
                  aria-controls={`workflow-panel-${slice.id}`}
                  onClick={() => setActiveIndex(index)}
                  onFocus={() => setActiveIndex(index)}
                  className="flex w-full items-start justify-between gap-3 p-5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-800 sm:p-6"
                >
                  <div className="min-w-0">
                    <h3 className="text-base font-semibold tracking-tight text-zinc-950 sm:text-lg">{slice.title}</h3>
                    <p className="mt-2 text-sm leading-6 text-zinc-600">{slice.summary}</p>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-sm border text-xs transition-colors duration-200 ${
                      isActive ? 'border-emerald-900/20 bg-emerald-900 text-white' : 'border-zinc-200 bg-zinc-50 text-zinc-600'
                    }`}
                  >
                    <svg className={`h-3.5 w-3.5 transition-transform duration-300 motion-reduce:transition-none ${isActive ? 'rotate-45' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 5v14M5 12h14" />
                    </svg>
                  </span>
                </button>

                <div
                  id={`workflow-panel-${slice.id}`}
                  hidden={!isActive}
                  className="border-t border-zinc-200/80 bg-[#fafaf9]/70 px-5 pt-4 pb-5 sm:px-6 sm:pb-6"
                >
                  <p className="text-xs leading-5 text-zinc-600">{slice.detail}</p>

                  {slice.id === 'mobile' ? (
                    <div className="mt-4 rounded-sm border border-zinc-200 bg-white p-4">
                      <div className="grid grid-cols-3 gap-1 rounded-sm bg-zinc-100 p-1 text-center text-xs font-medium">
                        <span className="rounded-xs bg-emerald-900 py-1 text-white">Expense</span>
                        <span className="py-1 text-zinc-600">Income</span>
                        <span className="py-1 text-zinc-600">Transfer</span>
                      </div>
                      <div className="mt-3 flex items-baseline justify-between border-b border-zinc-200 pb-2.5">
                        <span className="text-xs font-medium text-zinc-600">Philippine peso</span>
                        <span className="text-xl font-semibold tabular-nums text-zinc-950">
                          {formatMoney(EXPENSE_STEP_MINOR, PREVIEW_CURRENCY)}
                        </span>
                      </div>
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600">
                        <span>GCash · Dining Out</span>
                        <span>Asia/Manila</span>
                      </div>
                    </div>
                  ) : null}

                  {slice.id === 'export' ? (
                    <div className="mt-4 overflow-hidden rounded-sm border border-zinc-200 bg-white">
                      <div className="flex items-center justify-between border-b border-zinc-200 bg-zinc-50 px-3 py-2 text-[11px] font-medium text-zinc-700">
                        <span>Filtered ledger · 2 matching entries</span>
                        <span className="font-medium text-emerald-900">Formula-safe CSV</span>
                      </div>
                      <div className="divide-y divide-zinc-200 text-xs">
                        <div className="flex items-center justify-between gap-3 px-3 py-2">
                          <div className="min-w-0">
                            <span className="font-medium text-zinc-950">BPI Savings → GCash</span>
                            <span className="ml-2 text-[11px] text-zinc-600">Counterpart Wallet</span>
                          </div>
                          <span className="shrink-0 font-semibold tabular-nums text-zinc-700">
                            {formatMoney(SAMPLE_TRANSFER_MINOR, PREVIEW_CURRENCY)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-3 px-3 py-2">
                          <div className="min-w-0">
                            <span className="font-medium text-zinc-950">GCash · Dining Out</span>
                            <span className="ml-2 text-[11px] text-zinc-600">Expense</span>
                          </div>
                          <span className="shrink-0 font-semibold tabular-nums text-zinc-950">
                            -{formatMoney(EXPENSE_STEP_MINOR, PREVIEW_CURRENCY)}
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {slice.id === 'runway' ? (
                    <div className="mt-4 space-y-3 rounded-sm border border-zinc-200 bg-white p-4">
                      {WORKFLOW_BUDGET_PREVIEW.map((item) => (
                        <div key={item.id} className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-zinc-950">{item.name}</span>
                              <BudgetStatusBadge status={item.status} />
                            </div>
                            <span className="font-medium tabular-nums text-zinc-600">{item.percent}%</span>
                          </div>
                          <BudgetRunwayBar
                            categoryName={item.name}
                            percent={item.percent}
                            status={item.status}
                            thresholdPct={item.thresholdPct}
                            percentLabel={`${item.percent}%`}
                          />
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>

                {!isActive ? (
                  <div className="hidden items-center justify-between gap-2 border-t border-zinc-200/80 bg-[#fafaf9]/60 px-6 py-3.5 text-xs text-zinc-600 lg:flex">
                    <span className="truncate">{slice.collapsedHint}</span>
                    <span className="shrink-0 font-medium text-emerald-900">Inspect</span>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
