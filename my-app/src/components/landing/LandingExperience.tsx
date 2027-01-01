'use client';

import React, { useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import {
  BUDGET_STATUS_META,
  BrandMark,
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
import type { AccountType } from '@/src/types/database.types';

if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger);
}

const PREVIEW_CURRENCY = 'PHP';
const EXPENSE_STEP_MINOR = 48000;
const TRANSFER_STEP_MINOR = 500000;

interface SampleWallet {
  id: 'cash' | 'bpi' | 'gcash' | 'card';
  name: string;
  type: AccountType;
  balanceMinor: number;
}

interface SampleBudget {
  id: 'groceries' | 'dining' | 'transport';
  category: string;
  spentMinor: number;
  limitMinor: number;
  thresholdPct: number;
}

interface WorkbenchActionState {
  kind: 'idle' | 'expense' | 'transfer' | 'reset';
  message: string;
  affectedWallets: ReadonlyArray<SampleWallet['id']>;
  affectedBudget: SampleBudget['id'] | null;
  transferCount: number;
  expenseCount: number;
}

const INITIAL_WALLETS: ReadonlyArray<SampleWallet> = [
  { id: 'cash', name: 'Cash', type: 'cash', balanceMinor: 485050 },
  { id: 'bpi', name: 'BPI Savings', type: 'bank', balanceMinor: 6420000 },
  { id: 'gcash', name: 'GCash', type: 'e_wallet', balanceMinor: 1245075 },
  { id: 'card', name: 'Credit Card', type: 'credit_card', balanceMinor: -832025 },
];

const INITIAL_BUDGETS: ReadonlyArray<SampleBudget> = [
  {
    id: 'groceries',
    category: 'Groceries',
    spentMinor: 560000,
    limitMinor: 1000000,
    thresholdPct: 80,
  },
  {
    id: 'dining',
    category: 'Dining Out',
    spentMinor: 380000,
    limitMinor: 500000,
    thresholdPct: 80,
  },
  {
    id: 'transport',
    category: 'Transport',
    spentMinor: 318000,
    limitMinor: 300000,
    thresholdPct: 80,
  },
];

const INITIAL_ACTION: WorkbenchActionState = {
  kind: 'idle',
  message:
    'Log a ₱480 GCash meal to watch Dining Out cross its 80% alert tick, or transfer ₱5,000 from BPI to GCash with zero budget impact.',
  affectedWallets: [],
  affectedBudget: null,
  transferCount: 0,
  expenseCount: 0,
};

const SCRUB_STATEMENT_WORDS = [
  'Integer',
  'centavos,',
  'Manila',
  'months,',
  'and',
  'isolated',
  'rows',
  '—',
  'so',
  'every',
  'peso',
  'reconciles.',
] as const;

const TRANSFER_STAGES = [
  {
    id: 'outflow',
    title: 'Outflow leg on BPI Savings',
    shortLabel: 'Outflow leg · BPI Savings',
    walletName: 'BPI Savings',
    walletType: 'Bank',
    amountLabel: '-₱5,000.00',
    amountTone: 'text-white',
    description:
      'Debits the source wallet with type transfer and records the shared transfer_group_id so both legs stay permanently linked.',
    tag: 'transfer_group_id: trf_8f2a9c',
    balanceTransition: '₱64,200.00 → ₱59,200.00',
  },
  {
    id: 'inflow',
    title: 'Inflow leg on GCash',
    shortLabel: 'Inflow leg · GCash',
    walletName: 'GCash',
    walletType: 'E-Wallet',
    amountLabel: '+₱5,000.00',
    amountTone: 'text-emerald-200',
    description:
      'Credits the destination e-wallet inside the exact same PostgreSQL transaction — no half-recorded transfers and no orphan legs.',
    tag: 'create_transfer() · atomic transaction',
    balanceTransition: '₱12,450.75 → ₱17,450.75',
  },
  {
    id: 'budget',
    title: 'Monthly Budget & Cashflow',
    shortLabel: 'Budget & Cashflow · ₱0.00 impact',
    walletName: 'Monthly guardrails',
    walletType: 'Excluded from spending',
    amountLabel: '₱0.00',
    amountTone: 'text-emerald-200',
    description:
      'Expense totals, income totals, net worth, and every monthly runway bar stay completely untouched. Edit or delete either leg and both update together.',
    tag: 'Budget expense delta · ₱0.00',
    balanceTransition: 'Net worth unchanged · ₱73,181.00',
  },
] as const;

interface WorkflowSlice {
  id: 'mobile' | 'export' | 'runway';
  title: string;
  summary: string;
  detail: string;
  collapsedHint: string;
}

const WORKFLOW_SLICES: ReadonlyArray<WorkflowSlice> = [
  {
    id: 'mobile',
    title: 'Quick add on mobile',
    summary:
      'Record an expense, income, or wallet transfer in seconds against your Asia/Manila clock.',
    detail:
      'One keyboard-friendly modal switches cleanly across Expense, Income, and Transfer without hunting through nested menus.',
    collapsedHint: 'Expense, income, or transfer',
  },
  {
    id: 'export',
    title: 'Filter & export on laptop',
    summary:
      'Slice your paginated ledger by wallet, category, or date and download a formula-safe RFC-4180 CSV.',
    detail:
      'Every transfer leg includes its Counterpart Wallet column, and cells starting with spreadsheet formula characters are neutralized on export.',
    collapsedHint: 'Filtered ledger & CSV export',
  },
  {
    id: 'runway',
    title: 'Catch pressure at 80%',
    summary:
      'Inline Budget Runway Bars flag OK, Warning, and Exceeded categories before the month slips away.',
    detail:
      'Color always pairs with numeric percentage, an explicit threshold tick mark, and a non-color status badge so pressure reads cleanly in daylight.',
    collapsedHint: '80% warning & over-limit ticks',
  },
];

export interface LandingExperienceProps {
  heroCta: React.ReactNode;
  footerCta: React.ReactNode;
}

export function LandingExperience({
  heroCta,
  footerCta,
}: LandingExperienceProps): React.JSX.Element {
  const mainRef = useRef<HTMLElement>(null);
  const statementRef = useRef<HTMLDivElement>(null);
  const transferGridRef = useRef<HTMLDivElement>(null);
  const transferPinRef = useRef<HTMLDivElement>(null);
  const transferRailRef = useRef<HTMLDivElement>(null);

  const [wallets, setWallets] = useState<SampleWallet[]>(() =>
    INITIAL_WALLETS.map((wallet) => ({ ...wallet }))
  );
  const [budgets, setBudgets] = useState<SampleBudget[]>(() =>
    INITIAL_BUDGETS.map((budget) => ({ ...budget }))
  );
  const [actionState, setActionState] =
    useState<WorkbenchActionState>(INITIAL_ACTION);
  const [activeTransferStage, setActiveTransferStage] = useState<number>(0);
  const [activeWorkflowIndex, setActiveWorkflowIndex] = useState<number>(0);

  const netWorthMinor = wallets.reduce(
    (sum, wallet) => sum + BigInt(wallet.balanceMinor),
    BigInt(0)
  );
  const bpiBalanceMinor =
    wallets.find((wallet) => wallet.id === 'bpi')?.balanceMinor ?? 0;
  const canTransferBpi = bpiBalanceMinor >= TRANSFER_STEP_MINOR;
  const isSampleDirty =
    actionState.expenseCount > 0 || actionState.transferCount > 0;

  function handleLogDiningExpense(): void {
    const nextWallets = wallets.map((wallet) =>
      wallet.id === 'gcash'
        ? { ...wallet, balanceMinor: wallet.balanceMinor - EXPENSE_STEP_MINOR }
        : wallet
    );
    const nextBudgets = budgets.map((budget) =>
      budget.id === 'dining'
        ? { ...budget, spentMinor: budget.spentMinor + EXPENSE_STEP_MINOR }
        : budget
    );

    const updatedDining = nextBudgets.find((budget) => budget.id === 'dining');
    const diningPercent = updatedDining
      ? Math.round(
          getBudgetPercent(updatedDining.spentMinor, updatedDining.limitMinor)
        )
      : 0;
    const diningStatus = updatedDining
      ? getBudgetStatus(
          updatedDining.spentMinor,
          updatedDining.limitMinor,
          updatedDining.thresholdPct
        )
      : 'ok';

    setWallets(nextWallets);
    setBudgets(nextBudgets);
    setActionState((prev) => ({
      kind: 'expense',
      message: `Logged -${formatMoney(EXPENSE_STEP_MINOR, PREVIEW_CURRENCY)} Dining Out on GCash · Dining Out now at ${diningPercent}% (${BUDGET_STATUS_META[diningStatus].label}).`,
      affectedWallets: ['gcash'],
      affectedBudget: 'dining',
      transferCount: prev.transferCount,
      expenseCount: prev.expenseCount + 1,
    }));
  }

  function handleTransferBpiToGcash(): void {
    if (!canTransferBpi) {
      return;
    }

    const nextWallets = wallets.map((wallet) => {
      if (wallet.id === 'bpi') {
        return {
          ...wallet,
          balanceMinor: wallet.balanceMinor - TRANSFER_STEP_MINOR,
        };
      }
      if (wallet.id === 'gcash') {
        return {
          ...wallet,
          balanceMinor: wallet.balanceMinor + TRANSFER_STEP_MINOR,
        };
      }
      return wallet;
    });

    setWallets(nextWallets);
    setActionState((prev) => ({
      kind: 'transfer',
      message: `Transferred ${formatMoney(TRANSFER_STEP_MINOR, PREVIEW_CURRENCY)} from BPI Savings to GCash in one linked transfer_group_id · Net worth and monthly budgets unchanged.`,
      affectedWallets: ['bpi', 'gcash'],
      affectedBudget: null,
      transferCount: prev.transferCount + 1,
      expenseCount: prev.expenseCount,
    }));
  }

  function handleResetSample(): void {
    setWallets(INITIAL_WALLETS.map((wallet) => ({ ...wallet })));
    setBudgets(INITIAL_BUDGETS.map((budget) => ({ ...budget })));
    setActionState({
      ...INITIAL_ACTION,
      kind: 'reset',
      message: 'Sample balances and monthly budgets restored to initial PHP figures.',
    });
  }

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      mm.add('(prefers-reduced-motion: no-preference)', () => {
        const scrubWords = gsap.utils.toArray<HTMLElement>('.scrub-word');
        if (scrubWords.length > 0 && statementRef.current) {
          gsap.fromTo(
            scrubWords,
            { opacity: 0.2 },
            {
              opacity: 1,
              stagger: 0.08,
              ease: 'none',
              scrollTrigger: {
                trigger: statementRef.current,
                start: 'top 84%',
                end: 'bottom 45%',
                scrub: 0.5,
              },
            }
          );
        }

        const bentoCards = gsap.utils.toArray<HTMLElement>('.bento-card');
        bentoCards.forEach((card) => {
          gsap.fromTo(
            card,
            { y: 16, opacity: 0.9 },
            {
              y: 0,
              opacity: 1,
              ease: 'power2.out',
              scrollTrigger: {
                trigger: card,
                start: 'top 95%',
                end: 'top 65%',
                scrub: 0.25,
              },
            }
          );
        });
      });

      mm.add(
        '(min-width: 1024px) and (prefers-reduced-motion: no-preference)',
        () => {
          if (
            transferGridRef.current &&
            transferPinRef.current &&
            transferRailRef.current
          ) {
            ScrollTrigger.create({
              trigger: transferGridRef.current,
              start: 'top 112px',
              end: () => {
                const railHeight = transferRailRef.current?.offsetHeight ?? 0;
                const pinHeight = transferPinRef.current?.offsetHeight ?? 0;
                return `+=${Math.max(0, railHeight - pinHeight)}`;
              },
              pin: transferPinRef.current,
              pinSpacing: false,
              anticipatePin: 1,
              invalidateOnRefresh: true,
            });
          }

          const stageCards = gsap.utils.toArray<HTMLElement>(
            '.transfer-stage-card'
          );
          stageCards.forEach((card, index) => {
            gsap.fromTo(
              card,
              { scale: 0.95, opacity: 0.72 },
              {
                scale: 1,
                opacity: 1,
                ease: 'power2.out',
                scrollTrigger: {
                  trigger: card,
                  start: 'top 80%',
                  end: 'top 44%',
                  scrub: 0.4,
                  onEnter: () => setActiveTransferStage(index),
                  onEnterBack: () => setActiveTransferStage(index),
                },
              }
            );
          });
        }
      );

      return () => {
        mm.revert();
      };
    },
    { scope: mainRef }
  );

  return (
    <>
      <main
        ref={mainRef}
        className="w-full max-w-full flex-1 overflow-x-clip bg-[#fafaf9] text-zinc-950"
      >
        {/* Chapter 1: Attention — Wide Cinematic-Center Hero + Live Interactive PHP Workbench */}
        <section
          aria-labelledby="hero-heading"
          className="bg-[radial-gradient(ellipse_75%_40%_at_50%_-12%,rgba(6,78,59,0.06),transparent)] px-4 pt-14 pb-20 sm:px-6 sm:pt-20 sm:pb-24 lg:pt-24 lg:pb-28"
        >
          <div className="mx-auto max-w-5xl text-center">
            <h1
              id="hero-heading"
              className="mx-auto max-w-5xl text-balance text-[clamp(2.5rem,5vw,4.5rem)] font-semibold leading-[1.06] tracking-[-0.035em] text-zinc-950"
            >
              Know where every peso stands
              <br className="hidden sm:inline" /> before you spend.
            </h1>

            <p className="mx-auto mt-6 max-w-2xl text-base leading-7 text-zinc-600 sm:text-lg sm:leading-8">
              Bring cash on hand, local bank accounts, GCash, Maya, and credit
              cards into one centavo-exact ledger — with monthly category
              guardrails that never double-count transfers.
            </p>

            <div className="mt-8 flex justify-center">{heroCta}</div>
          </div>

          {/* Live Interactive PHP Workbench */}
          <div
            aria-label="Interactive PHP sample workbench"
            className="mx-auto mt-12 max-w-5xl overflow-hidden rounded-md border border-zinc-200 bg-white shadow-[0_8px_30px_rgba(9,9,11,0.06)] sm:mt-14"
          >
            {/* Workbench Header & Live Action Controls */}
            <div className="flex flex-col gap-3 border-b border-zinc-200 bg-zinc-50/90 px-4 py-3.5 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span className="text-xs font-semibold text-zinc-900">
                  Interactive PHP sample
                </span>
                <span className="text-zinc-300" aria-hidden="true">
                  /
                </span>
                <span className="text-xs text-zinc-600">
                  PHP · Asia/Manila
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleLogDiningExpense}
                  className="inline-flex items-center justify-center gap-1.5 rounded-sm bg-emerald-900 px-3 py-1.5 text-xs font-medium text-white transition-all duration-150 hover:bg-emerald-800 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 motion-reduce:transition-none"
                >
                  <span>+ Log ₱480 Dining Out (GCash)</span>
                </button>

                <button
                  type="button"
                  onClick={handleTransferBpiToGcash}
                  disabled={!canTransferBpi}
                  className="inline-flex items-center justify-center gap-1.5 rounded-sm border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-900 transition-all duration-150 hover:bg-zinc-100 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2 motion-reduce:transition-none"
                >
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
                  <span>Transfer ₱5,000 BPI → GCash</span>
                </button>

                <button
                  type="button"
                  onClick={handleResetSample}
                  disabled={!isSampleDirty}
                  className="inline-flex items-center justify-center rounded-sm border border-transparent px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-colors duration-150 hover:bg-zinc-200/70 hover:text-zinc-950 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
                >
                  Reset sample
                </button>
              </div>
            </div>

            {/* Workbench Main Split: Wallets + Monthly Budgets */}
            <div className="grid grid-cols-1 divide-y divide-zinc-200 lg:grid-cols-12 lg:divide-x lg:divide-y-0">
              {/* Wallets & Net Worth */}
              <div className="px-4 py-5 sm:px-6 lg:col-span-6">
                <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-zinc-200 pb-4">
                  <div>
                    <h2 className="text-sm font-semibold tracking-tight text-zinc-950">
                      Wallets
                    </h2>
                    <p className="mt-0.5 text-xs text-zinc-600">
                      4 Philippine account types · exact centavos
                    </p>
                  </div>

                  <div className="text-right">
                    <div className="text-[11px] font-medium text-zinc-600">
                      Net worth
                    </div>
                    <div className="mt-0.5 text-xl font-semibold tracking-[-0.02em] tabular-nums text-zinc-950 sm:text-2xl">
                      {formatMoney(netWorthMinor, PREVIEW_CURRENCY)}
                    </div>
                  </div>
                </div>

                <ul className="divide-y divide-zinc-200">
                  {wallets.map((wallet) => {
                    const isNegative = wallet.balanceMinor < 0;
                    const isHighlighted = actionState.affectedWallets.includes(
                      wallet.id
                    );
                    return (
                      <li
                        key={wallet.id}
                        className={`-mx-2 flex items-center justify-between gap-3 rounded-xs px-2 py-2.5 text-sm transition-colors duration-200 motion-reduce:transition-none ${
                          isHighlighted ? 'bg-emerald-50/70' : ''
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border border-zinc-200/80 bg-zinc-50">
                            <WalletTypeIcon type={wallet.type} />
                          </span>
                          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="truncate font-medium text-zinc-950">
                              {wallet.name}
                            </span>
                            <span className="shrink-0 rounded-xs border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-[11px] font-medium text-zinc-600">
                              {WALLET_TYPE_LABELS[wallet.type]}
                            </span>
                          </div>
                        </div>

                        <MoneyDisplay
                          amountMinor={wallet.balanceMinor}
                          currencyCode={PREVIEW_CURRENCY}
                          tone={isNegative ? 'negative' : 'default'}
                          className="shrink-0 text-right font-semibold"
                        />
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* Monthly Budgets & Runway Bars */}
              <div className="px-4 py-5 sm:px-6 lg:col-span-6">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-4">
                  <div>
                    <h2 className="text-sm font-semibold tracking-tight text-zinc-950">
                      Monthly budgets
                    </h2>
                    <p className="mt-0.5 text-xs text-zinc-600">
                      80% warning tick · transfers never inflate spending
                    </p>
                  </div>

                  <span
                    className={`inline-flex items-center rounded-xs border px-2 py-0.5 text-[11px] font-medium transition-colors duration-200 motion-reduce:transition-none ${
                      actionState.kind === 'transfer'
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                        : 'border-zinc-200 bg-zinc-50 text-zinc-600'
                    }`}
                  >
                    Excluded from budgets
                  </span>
                </div>

                <ul className="divide-y divide-zinc-200">
                  {budgets.map((budget) => {
                    const status = getBudgetStatus(
                      budget.spentMinor,
                      budget.limitMinor,
                      budget.thresholdPct
                    );
                    const percent = getBudgetPercent(
                      budget.spentMinor,
                      budget.limitMinor
                    );
                    const percentLabel = `${Math.round(percent)}%`;
                    const meta = BUDGET_STATUS_META[status];
                    const remainingMinor =
                      budget.limitMinor - budget.spentMinor;
                    const remainingText =
                      remainingMinor < 0
                        ? `Over by ${formatMoney(Math.abs(remainingMinor), PREVIEW_CURRENCY)}`
                        : `${formatMoney(remainingMinor, PREVIEW_CURRENCY)} left`;
                    const isHighlighted =
                      actionState.affectedBudget === budget.id;

                    return (
                      <li
                        key={budget.id}
                        className={`-mx-2 space-y-2 rounded-xs px-2 py-3 transition-colors duration-200 motion-reduce:transition-none ${
                          isHighlighted ? 'bg-amber-50/50' : ''
                        }`}
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-medium text-zinc-950">
                              {budget.category}
                            </span>
                            <BudgetStatusBadge status={status} />
                            <span className="text-xs font-medium tabular-nums text-zinc-600">
                              {percentLabel}
                            </span>
                          </div>

                          <div className="text-right text-xs tabular-nums">
                            <span className="font-semibold text-zinc-950">
                              {formatMoney(budget.spentMinor, PREVIEW_CURRENCY)}
                            </span>
                            <span className="mx-1 text-zinc-400">/</span>
                            <span className="text-zinc-600">
                              {formatMoney(budget.limitMinor, PREVIEW_CURRENCY)}
                            </span>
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
                          <span className="text-zinc-600">
                            Alert at {budget.thresholdPct}%
                          </span>
                          <span className={`font-medium ${meta.noteClass}`}>
                            {remainingText}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>

            {/* Live Activity Feedback Strip */}
            <div
              aria-live="polite"
              className={`flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 px-4 py-3 text-xs transition-colors duration-200 sm:px-6 motion-reduce:transition-none ${
                actionState.kind === 'transfer'
                  ? 'bg-emerald-50/70 text-emerald-950'
                  : 'bg-zinc-50/80 text-zinc-700'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    actionState.kind === 'expense'
                      ? 'bg-amber-600'
                      : actionState.kind === 'transfer'
                        ? 'bg-emerald-800'
                        : 'bg-zinc-400'
                  }`}
                  aria-hidden="true"
                />
                <p className="leading-5">{actionState.message}</p>
              </div>

              {actionState.kind === 'transfer' ? (
                <span className="shrink-0 rounded-xs border border-emerald-200 bg-white px-2 py-0.5 font-mono text-[11px] text-emerald-900">
                  transfer_group_id
                </span>
              ) : null}
            </div>
          </div>
        </section>

        {/* Chapter 2: Interest — Scrubbed Statement + Gapless 4-Cell grid-flow-dense Bento */}
        <section
          aria-labelledby="bento-statement-heading"
          className="border-t border-zinc-200/80 bg-white px-4 py-24 sm:px-6 lg:py-32"
        >
          <div className="mx-auto max-w-6xl">
            <div ref={statementRef} className="max-w-5xl">
              <h2
                id="bento-statement-heading"
                className="text-balance text-2xl font-semibold leading-[1.2] tracking-[-0.025em] text-zinc-950 sm:text-3xl lg:text-4xl"
              >
                {SCRUB_STATEMENT_WORDS.map((word, index) => (
                  <React.Fragment key={`${word}-${index}`}>
                    <span className="scrub-word inline-block">{word}</span>
                    {index < SCRUB_STATEMENT_WORDS.length - 1 ? ' ' : null}
                  </React.Fragment>
                ))}
              </h2>
            </div>

            {/* Gapless 4-Cell Bento: Row 1 (7 + 5 = 12), Row 2 (5 + 7 = 12) */}
            <div className="mt-12 grid grid-cols-1 grid-flow-dense gap-4 md:grid-cols-12 lg:mt-16">
              {/* Cell 1 (7/12): Centavo-Exact BIGINT Integer Math */}
              <article className="bento-card flex flex-col justify-between rounded-md border border-zinc-200/90 bg-[#fafaf9]/75 p-6 transition-[border-color,background-color,box-shadow] duration-200 ease-out hover:border-zinc-300 hover:bg-white hover:shadow-[0_10px_28px_rgba(9,9,11,0.06)] sm:p-7 md:col-span-7 motion-reduce:transition-none">
                <div>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-lg font-semibold tracking-tight text-zinc-950">
                      Centavo-exact integer math
                    </h3>
                    <span className="text-xs font-medium text-zinc-600">
                      64-bit integers
                    </span>
                  </div>
                  <p className="mt-2.5 max-w-[54ch] text-sm leading-6 text-zinc-600">
                    Every transaction, opening balance, and budget limit is
                    stored as signed integer centavos in PostgreSQL and
                    formatted with exact BigInt division so peso totals never
                    drift from floating-point rounding.
                  </p>
                </div>

                <div className="mt-6 rounded-sm border border-zinc-200 bg-white p-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-center">
                    <div className="rounded-xs border border-zinc-200/80 bg-[#fafaf9] px-3 py-2.5">
                      <div className="text-[11px] font-medium text-zinc-600">
                        Stored integer
                      </div>
                      <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-zinc-950">
                        15050
                      </div>
                    </div>

                    <div className="flex items-center justify-center text-xs text-zinc-600">
                      <span className="rounded-xs border border-emerald-200 bg-emerald-50 px-2 py-1 font-mono text-emerald-900">
                        minor / 100
                      </span>
                    </div>

                    <div className="rounded-xs border border-emerald-900/15 bg-emerald-50/50 px-3 py-2.5 text-left sm:text-right">
                      <div className="text-[11px] font-medium text-emerald-900">
                        Displayed peso
                      </div>
                      <div className="mt-1 text-base font-semibold tabular-nums text-zinc-950">
                        ₱150.50
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200/80 pt-3 text-xs">
                    <span className="font-mono text-[11px] text-zinc-600">
                      485050 + 6420000 + 1245075 - 832025 = 7318100
                    </span>
                    <span className="font-semibold tabular-nums text-emerald-900">
                      ₱73,181.00 · 0.00 drift
                    </span>
                  </div>
                </div>
              </article>

              {/* Cell 2 (5/12): Asia/Manila Local Month Boundary */}
              <article className="bento-card flex flex-col justify-between rounded-md border border-zinc-200/90 bg-[#fafaf9]/75 p-6 transition-[border-color,background-color,box-shadow] duration-200 ease-out hover:border-zinc-300 hover:bg-white hover:shadow-[0_10px_28px_rgba(9,9,11,0.06)] sm:p-7 md:col-span-5 motion-reduce:transition-none">
                <div>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-lg font-semibold tracking-tight text-zinc-950">
                      Local month boundaries
                    </h3>
                    <span className="text-xs font-medium text-zinc-600">
                      Asia/Manila
                    </span>
                  </div>
                  <p className="mt-2.5 text-sm leading-6 text-zinc-600">
                    A late-night purchase on March 31 stays inside your March
                    budget instead of shifting early into April on a UTC server
                    clock.
                  </p>
                </div>

                <div className="mt-6 rounded-sm border border-zinc-200 bg-white p-4">
                  <div className="flex items-center justify-between text-[11px] font-medium text-zinc-600">
                    <span>March budget</span>
                    <span>April budget</span>
                  </div>

                  <div className="relative mt-2.5 grid grid-cols-1 overflow-hidden rounded-xs border border-zinc-200 text-xs sm:grid-cols-2">
                    <div className="bg-emerald-50/70 px-3 py-2.5">
                      <div className="text-xs font-semibold tabular-nums text-emerald-950">
                        Mar 31 · 23:59
                      </div>
                      <div className="mt-0.5 text-[11px] text-emerald-900">
                        Stays in March
                      </div>
                    </div>
                    <div className="border-t-2 border-t-zinc-900 bg-zinc-50 px-3 py-2.5 sm:border-t-0 sm:border-l-2 sm:border-l-zinc-900">
                      <div className="text-xs font-semibold tabular-nums text-zinc-900">
                        Apr 01 · 00:00
                      </div>
                      <div className="mt-0.5 text-[11px] text-zinc-600">
                        Opens April
                      </div>
                    </div>
                  </div>

                  <p className="mt-2.5 text-xs tabular-nums text-zinc-600">
                    Manila time (UTC+08:00) · never rolls 8 hours early
                  </p>
                </div>
              </article>

              {/* Cell 3 (5/12): PostgreSQL RLS Isolation + Formula-Safe RFC-4180 CSV */}
              <article className="bento-card flex flex-col justify-between rounded-md border border-zinc-200/90 bg-[#fafaf9]/75 p-6 transition-[border-color,background-color,box-shadow] duration-200 ease-out hover:border-zinc-300 hover:bg-white hover:shadow-[0_10px_28px_rgba(9,9,11,0.06)] sm:p-7 md:col-span-5 motion-reduce:transition-none">
                <div>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-lg font-semibold tracking-tight text-zinc-950">
                      RLS isolation &amp; safe CSV
                    </h3>
                    <span className="text-xs font-medium text-zinc-600">
                      Per-user policies
                    </span>
                  </div>
                  <p className="mt-2.5 text-sm leading-6 text-zinc-600">
                    PostgreSQL Row-Level Security scopes every wallet, ledger
                    entry, category, and budget to your user ID. CSV exports
                    neutralize spreadsheet formula prefixes.
                  </p>
                </div>

                <div className="mt-6 space-y-2.5 rounded-sm border border-zinc-200 bg-white p-4">
                  <div className="flex items-center justify-between gap-2 border-b border-zinc-200/80 pb-2.5">
                    <span className="text-xs font-medium text-zinc-900">
                      Row policy
                    </span>
                    <code className="font-mono text-[11px] text-emerald-900">
                      auth.uid() = user_id
                    </code>
                  </div>

                  <div className="overflow-x-auto">
                    <div className="font-mono text-[11px] leading-5 text-zinc-600">
                      <div className="text-zinc-900">
                        Date,Wallet,Counterpart Wallet,Amount
                      </div>
                      <div>2026-04-14,BPI Savings,GCash,-5000.00</div>
                      <div className="text-emerald-900">
                        &quot;&apos;=SUM(A1)&quot; neutralized on export
                      </div>
                    </div>
                  </div>
                </div>
              </article>

              {/* Cell 4 (7/12): Unified 4-Wallet View */}
              <article className="bento-card flex flex-col justify-between rounded-md border border-zinc-200/90 bg-[#fafaf9]/75 p-6 transition-[border-color,background-color,box-shadow] duration-200 ease-out hover:border-zinc-300 hover:bg-white hover:shadow-[0_10px_28px_rgba(9,9,11,0.06)] sm:p-7 md:col-span-7 motion-reduce:transition-none">
                <div>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-lg font-semibold tracking-tight text-zinc-950">
                      Unified 4-wallet view
                    </h3>
                    <span className="text-xs font-medium text-zinc-600">
                      Four account types
                    </span>
                  </div>
                  <p className="mt-2.5 max-w-[54ch] text-sm leading-6 text-zinc-600">
                    Keep physical cash, Philippine bank accounts, GCash or Maya
                    e-wallets, and negative credit card balances reconciled side
                    by side without fragile third-party bank-sync logins.
                  </p>
                </div>

                <div className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {INITIAL_WALLETS.map((wallet) => {
                    const isNegative = wallet.balanceMinor < 0;
                    return (
                      <div
                        key={wallet.id}
                        className="flex items-center justify-between gap-3 rounded-sm border border-zinc-200 bg-white px-3.5 py-3"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border border-zinc-200/80 bg-zinc-50">
                            <WalletTypeIcon type={wallet.type} />
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-sm font-medium text-zinc-950">
                              {wallet.name}
                            </div>
                            <div className="text-[11px] text-zinc-600">
                              {WALLET_TYPE_LABELS[wallet.type]}
                            </div>
                          </div>
                        </div>

                        <MoneyDisplay
                          amountMinor={wallet.balanceMinor}
                          currencyCode={PREVIEW_CURRENCY}
                          tone={isNegative ? 'negative' : 'default'}
                          className="shrink-0 text-right text-sm font-semibold"
                        />
                      </div>
                    );
                  })}
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* Chapter 3: Desire — Deep-Jade #042f2e Pinned Split Transfer Walkthrough */}
        <section
          aria-labelledby="transfer-walkthrough-heading"
          className="border-y border-emerald-950 bg-[#042f2e] text-white"
        >
          <div className="mx-auto max-w-6xl px-4 py-24 sm:px-6 lg:py-32">
            <div
              ref={transferGridRef}
              className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start lg:gap-12"
            >
              {/* Left Pinned Editorial Column (outer grid cell stays unpinned) */}
              <div className="lg:col-span-5">
                <div ref={transferPinRef}>
                  <h2
                    id="transfer-walkthrough-heading"
                    className="text-balance text-3xl font-semibold leading-[1.12] tracking-[-0.03em] text-white lg:text-[2.125rem] xl:text-4xl"
                  >
                    Transfers should never look like spending.
                  </h2>

                  <p className="mt-5 text-base leading-7 text-emerald-100/85">
                    Cashing in from BPI to GCash or paying a credit card creates
                    two linked ledger rows in one atomic PostgreSQL call —
                    joined by a shared{' '}
                    <code className="rounded-xs bg-white/10 px-1.5 py-0.5 font-mono text-xs text-emerald-200">
                      transfer_group_id
                    </code>{' '}
                    and excluded from monthly expenses and budgets.
                  </p>

                  <ol className="mt-8 space-y-2.5 border-t border-emerald-200/15 pt-6">
                    {TRANSFER_STAGES.map((stage, index) => {
                      const isCurrent = activeTransferStage === index;
                      return (
                        <li
                          key={stage.id}
                          className={`flex items-center gap-3 text-sm transition-colors duration-200 motion-reduce:transition-none ${
                            isCurrent ? 'text-white' : 'text-emerald-100/75'
                          }`}
                        >
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full transition-colors duration-200 ${
                              isCurrent ? 'bg-emerald-300' : 'bg-emerald-200/35'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="font-medium">
                            {stage.shortLabel}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </div>

              {/* Right 3-Stage Scroll Rail */}
              <div
                ref={transferRailRef}
                className="space-y-6 lg:col-span-7 lg:space-y-8"
              >
                {TRANSFER_STAGES.map((stage, index) => {
                  const isCurrent = activeTransferStage === index;
                  return (
                    <article
                      key={stage.id}
                      className={`transfer-stage-card rounded-md border p-6 transition-colors duration-300 sm:p-7 motion-reduce:transition-none ${
                        isCurrent
                          ? 'border-emerald-300/45 bg-white/[0.07]'
                          : 'border-emerald-200/20 bg-white/[0.04]'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div className="min-w-0">
                          <h3 className="text-lg font-semibold tracking-tight text-white">
                            {stage.title}
                          </h3>
                          <p className="mt-1 text-xs text-emerald-200">
                            {stage.walletName} · {stage.walletType}
                          </p>
                        </div>

                        <span
                          className={`shrink-0 text-right text-xl font-semibold tabular-nums sm:text-2xl ${stage.amountTone}`}
                        >
                          {stage.amountLabel}
                        </span>
                      </div>

                      <p className="mt-4 text-sm leading-6 text-emerald-100/85">
                        {stage.description}
                      </p>

                      {stage.id === 'budget' ? (
                        <div className="mt-5 rounded-sm border border-emerald-200/15 bg-black/20 p-3.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-white">
                              Dining Out budget runway
                            </span>
                            <span className="text-xs font-medium tabular-nums text-emerald-200">
                              76% · unchanged
                            </span>
                          </div>
                          <div className="relative mt-2 h-2 w-full rounded-xs bg-white/15">
                            <div
                              className="h-full rounded-xs bg-emerald-300"
                              style={{ width: '76%' }}
                            />
                            <span
                              aria-hidden="true"
                              className="absolute -top-1 -bottom-1 w-0.5 -translate-x-1/2 bg-white"
                              style={{ left: '80%' }}
                            />
                          </div>
                        </div>
                      ) : null}

                      <div className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-emerald-200/15 pt-4 text-xs">
                        {stage.id === 'budget' ? (
                          <span className="font-medium tabular-nums text-emerald-200">
                            {stage.tag}
                          </span>
                        ) : (
                          <code className="break-words font-mono text-emerald-200">
                            {stage.tag}
                          </code>
                        )}
                        <span className="font-medium tabular-nums text-emerald-100/90">
                          {stage.balanceTransition}
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Chapter 4: Horizontal Workflow Accordion */}
        <section
          aria-labelledby="workflow-heading"
          className="bg-[#fafaf9] px-4 py-24 sm:px-6 lg:py-32"
        >
          <div className="mx-auto max-w-6xl">
            <div className="max-w-2xl">
              <h2
                id="workflow-heading"
                className="text-balance text-2xl font-semibold leading-[1.15] tracking-[-0.025em] text-zinc-950 sm:text-3xl lg:text-4xl"
              >
                Fast on your phone. Clear on your laptop.
              </h2>
              <p className="mt-3 text-base leading-7 text-zinc-600">
                Select or focus any workflow slice to inspect how Kuenta handles
                daily logging, reconciliation, and monthly guardrails.
              </p>
            </div>

            <div className="mt-10 flex flex-col gap-3 lg:min-h-[440px] lg:flex-row">
              {WORKFLOW_SLICES.map((slice, index) => {
                const isActive = activeWorkflowIndex === index;
                return (
                  <div
                    key={slice.id}
                    onMouseEnter={() => setActiveWorkflowIndex(index)}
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
                      onClick={() => setActiveWorkflowIndex(index)}
                      onFocus={() => setActiveWorkflowIndex(index)}
                      className="flex w-full items-start justify-between gap-3 p-5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-800 sm:p-6"
                    >
                      <div className="min-w-0">
                        <h3 className="text-base font-semibold tracking-tight text-zinc-950 sm:text-lg">
                          {slice.title}
                        </h3>
                        <p className="mt-2 text-sm leading-6 text-zinc-600">
                          {slice.summary}
                        </p>
                      </div>

                      <span
                        aria-hidden="true"
                        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-sm border text-xs transition-colors duration-200 ${
                          isActive
                            ? 'border-emerald-900/20 bg-emerald-900 text-white'
                            : 'border-zinc-200 bg-zinc-50 text-zinc-600'
                        }`}
                      >
                        <svg
                          className={`h-3.5 w-3.5 transition-transform duration-300 motion-reduce:transition-none ${
                            isActive ? 'rotate-45' : ''
                          }`}
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={1.75}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M12 5v14M5 12h14" />
                        </svg>
                      </span>
                    </button>

                    <div
                      id={`workflow-panel-${slice.id}`}
                      hidden={!isActive}
                      className="border-t border-zinc-200/80 bg-[#fafaf9]/70 px-5 pt-4 pb-5 sm:px-6 sm:pb-6"
                    >
                      <p className="text-xs leading-5 text-zinc-600">
                        {slice.detail}
                      </p>

                      {/* Slice 1 Preview: Quick Add Mobile */}
                      {slice.id === 'mobile' ? (
                        <div className="mt-4 rounded-sm border border-zinc-200 bg-white p-4">
                          <div className="grid grid-cols-3 gap-1 rounded-sm bg-zinc-100 p-1 text-center text-xs font-medium">
                            <span className="rounded-xs bg-emerald-900 py-1 text-white">
                              Expense
                            </span>
                            <span className="py-1 text-zinc-600">Income</span>
                            <span className="py-1 text-zinc-600">Transfer</span>
                          </div>
                          <div className="mt-3 flex items-baseline justify-between border-b border-zinc-200 pb-2.5">
                            <span className="text-xs font-medium text-zinc-600">
                              Philippine peso
                            </span>
                            <span className="text-xl font-semibold tabular-nums text-zinc-950">
                              ₱480.00
                            </span>
                          </div>
                          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600">
                            <span>GCash · Dining Out</span>
                            <span className="text-xs text-zinc-600">
                              Asia/Manila
                            </span>
                          </div>
                        </div>
                      ) : null}

                      {/* Slice 2 Preview: Filter & Export on Laptop */}
                      {slice.id === 'export' ? (
                        <div className="mt-4 overflow-hidden rounded-sm border border-zinc-200 bg-white">
                          <div className="flex items-center justify-between border-b border-zinc-200 bg-zinc-50 px-3 py-2 text-[11px] font-medium text-zinc-700">
                            <span>Filtered ledger · 2 matching entries</span>
                            <span className="font-medium text-emerald-900">
                              Formula-safe CSV
                            </span>
                          </div>
                          <div className="divide-y divide-zinc-200 text-xs">
                            <div className="flex items-center justify-between gap-3 px-3 py-2">
                              <div className="min-w-0">
                                <span className="font-medium text-zinc-950">
                                  BPI Savings → GCash
                                </span>
                                <span className="ml-2 text-[11px] text-zinc-600">
                                  Counterpart Wallet
                                </span>
                              </div>
                              <span className="shrink-0 font-semibold tabular-nums text-zinc-700">
                                ₱5,000.00
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-3 px-3 py-2">
                              <div className="min-w-0">
                                <span className="font-medium text-zinc-950">
                                  GCash · Dining Out
                                </span>
                                <span className="ml-2 text-[11px] text-zinc-600">
                                  Expense
                                </span>
                              </div>
                              <span className="shrink-0 font-semibold tabular-nums text-zinc-950">
                                -₱480.00
                              </span>
                            </div>
                          </div>
                        </div>
                      ) : null}

                      {/* Slice 3 Preview: Catch Pressure at 80% */}
                      {slice.id === 'runway' ? (
                        <div className="mt-4 space-y-3 rounded-sm border border-zinc-200 bg-white p-4">
                          {(
                            [
                              {
                                name: 'Groceries',
                                percent: 56,
                                status: 'ok' as const,
                              },
                              {
                                name: 'Dining Out',
                                percent: 86,
                                status: 'warning' as const,
                              },
                              {
                                name: 'Transport',
                                percent: 106,
                                status: 'exceeded' as const,
                              },
                            ] as const
                          ).map((item) => (
                            <div key={item.name} className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <div className="flex items-center gap-2">
                                  <span className="font-medium text-zinc-950">
                                    {item.name}
                                  </span>
                                  <BudgetStatusBadge status={item.status} />
                                </div>
                                <span className="font-medium tabular-nums text-zinc-600">
                                  {item.percent}%
                                </span>
                              </div>
                              <BudgetRunwayBar
                                categoryName={item.name}
                                percent={item.percent}
                                status={item.status}
                                thresholdPct={80}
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
                        <span className="shrink-0 font-medium text-emerald-900">
                          Inspect
                        </span>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Chapter 5: Action — Bold Final CTA Band */}
        <section
          aria-labelledby="final-cta-heading"
          className="border-t border-zinc-200/80 bg-white px-4 py-20 sm:px-6 lg:py-28"
        >
          <div className="mx-auto max-w-3xl text-center">
            <h2
              id="final-cta-heading"
              className="text-balance text-3xl font-semibold leading-[1.12] tracking-[-0.03em] text-zinc-950 sm:text-4xl"
            >
              Start your centavo-exact Kuenta ledger.
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-base leading-7 text-zinc-600">
              Sign up with an auto-provisioned Cash wallet in PHP, then add your
              Philippine banks, e-wallets, credit cards, and monthly category
              limits.
            </p>
            <div className="mt-8 flex justify-center">{footerCta}</div>
          </div>
        </section>
      </main>

      {/* Clean Minimal Footer */}
      <footer className="border-t border-zinc-200 bg-[#fafaf9]">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 py-8 text-center text-xs text-zinc-600 sm:flex-row sm:px-6 sm:text-left">
          <span className="inline-flex items-center gap-2 font-semibold text-zinc-950">
            <BrandMark />
            <span>Kuenta</span>
          </span>
          <span>
            Kuenta · Personal expense tracking &amp; budgeting · PHP (₱) ·
            Asia/Manila
          </span>
        </div>
      </footer>
    </>
  );
}
