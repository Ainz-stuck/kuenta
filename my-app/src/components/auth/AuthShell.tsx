import React from 'react';
import Link from 'next/link';
import { BrandMark } from '@/src/components/ui/FinanceChrome';
import { formatMoney } from '@/src/lib/money';

export interface AuthShellProps {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}

const SAMPLE_SLIP_WALLETS: ReadonlyArray<{
  name: string;
  kind: string;
  amountMinor: number;
}> = [
  { name: 'BPI Savings', kind: 'Bank', amountMinor: 6420000 },
  { name: 'GCash', kind: 'E-Wallet', amountMinor: 1245075 },
  { name: 'Cash', kind: 'Cash', amountMinor: 485050 },
  { name: 'Credit Card', kind: 'Credit Card', amountMinor: -832025 },
];

const SAMPLE_NET_MINOR = SAMPLE_SLIP_WALLETS.reduce(
  (sum, item) => sum + BigInt(item.amountMinor),
  BigInt(0)
);

export function AuthShell({
  title,
  subtitle,
  children,
}: AuthShellProps): React.JSX.Element {
  return (
    <div className="min-h-dvh bg-[#fafaf9] font-sans text-zinc-950 lg:grid lg:grid-cols-12">
      {/* Left column: optical-white form workspace */}
      <div className="flex min-h-dvh flex-col bg-white lg:col-span-6 lg:border-r lg:border-zinc-200/80">
        <header className="border-b border-zinc-200/80 bg-white/85 backdrop-blur-md">
          <div className="mx-auto flex h-14 w-full max-w-xl items-center justify-between px-4 sm:px-6 lg:max-w-none lg:px-8">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-xs text-base font-semibold tracking-tight text-zinc-950 transition-opacity duration-150 hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
            >
              <BrandMark />
              <span>Kuenta</span>
            </Link>

            <Link
              href="/"
              className="rounded-sm px-2 py-1 text-xs font-medium text-zinc-600 transition-colors duration-150 hover:bg-zinc-100 hover:text-zinc-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-800 focus-visible:ring-offset-2"
            >
              Back to home
            </Link>
          </div>
        </header>

        <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 py-10 sm:px-6 sm:py-14">
          <div className="w-full space-y-6">
            <div className="space-y-2">
              <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
                {title}
              </h1>
              <p className="text-sm leading-6 text-zinc-600">{subtitle}</p>
            </div>

            {children}
          </div>
        </main>
      </div>

      {/* Right column: deep-jade BSP Mint Slip brand panel (desktop only) */}
      <aside
        aria-label="Kuenta sample ledger overview"
        className="hidden bg-[#042f2e] px-10 py-10 text-white lg:col-span-6 lg:flex lg:flex-col lg:justify-between xl:px-14 xl:py-12"
      >
        <div className="flex items-center justify-between gap-4 border-b border-emerald-200/15 pb-5">
          <span className="text-sm font-medium text-emerald-100">
            Philippine personal ledger
          </span>
          <span className="font-mono text-xs text-emerald-200/80">
            PHP (₱) · Asia/Manila
          </span>
        </div>

        <div className="my-auto py-8">
          <div className="mx-auto max-w-md space-y-6">
            <div className="space-y-2">
              <h2 className="text-2xl font-semibold leading-tight tracking-[-0.025em] text-white">
                Every wallet, one exact peso balance.
              </h2>
              <p className="text-sm leading-6 text-emerald-100/80">
                Track cash, bank accounts, e-wallets, and credit cards together
                without transfers distorting your monthly spending limits.
              </p>
            </div>

            {/* Clearly labeled illustrative mint slip */}
            <div className="rounded-md border border-emerald-200/15 bg-white/[0.04] p-5">
              <div className="flex items-baseline justify-between gap-2 border-b border-emerald-200/15 pb-3">
                <span className="text-xs font-medium text-emerald-100">
                  Sample slip
                </span>
                <span className="font-mono text-[11px] text-emerald-200/75">
                  Illustrative PHP figures
                </span>
              </div>

              <div className="flex items-baseline justify-between gap-3 py-4">
                <span className="text-xs font-medium text-emerald-200/80">
                  Net worth
                </span>
                <span className="text-2xl font-semibold tabular-nums tracking-tight text-white">
                  {formatMoney(SAMPLE_NET_MINOR, 'PHP')}
                </span>
              </div>

              <ul className="divide-y divide-emerald-200/10 border-y border-emerald-200/15">
                {SAMPLE_SLIP_WALLETS.map((wallet) => (
                  <li
                    key={wallet.name}
                    className="flex items-center justify-between gap-3 py-2.5 text-sm"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate font-medium text-white">
                        {wallet.name}
                      </span>
                      <span className="rounded-xs border border-emerald-200/20 bg-white/[0.05] px-1.5 py-0.5 text-[11px] text-emerald-100/90">
                        {wallet.kind}
                      </span>
                    </div>
                    <span
                      className={`shrink-0 font-semibold tabular-nums ${
                        wallet.amountMinor < 0
                          ? 'text-red-300'
                          : 'text-emerald-50'
                      }`}
                    >
                      {formatMoney(wallet.amountMinor, 'PHP')}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="mt-4 flex items-center justify-between gap-3 rounded-sm border border-emerald-200/15 bg-white/[0.04] px-3 py-2.5 text-xs">
                <div className="min-w-0">
                  <p className="font-medium text-white">
                    BPI Savings → GCash
                  </p>
                  <p className="mt-0.5 text-emerald-200/75">
                    Atomic transfer · Excluded from budgets
                  </p>
                </div>
                <span className="shrink-0 font-semibold tabular-nums text-emerald-100">
                  {formatMoney(500000, 'PHP')}
                </span>
              </div>
            </div>
          </div>
        </div>

        <dl className="grid grid-cols-3 gap-4 border-t border-emerald-200/15 pt-5 text-xs">
          <div>
            <dt className="font-mono font-medium text-emerald-200">BIGINT</dt>
            <dd className="mt-1 text-emerald-100/75">Exact centavo math</dd>
          </div>
          <div>
            <dt className="font-mono font-medium text-emerald-200">
              Asia/Manila
            </dt>
            <dd className="mt-1 text-emerald-100/75">Local month bounds</dd>
          </div>
          <div>
            <dt className="font-mono font-medium text-emerald-200">
              Postgres RLS
            </dt>
            <dd className="mt-1 text-emerald-100/75">Per-user isolation</dd>
          </div>
        </dl>
      </aside>
    </div>
  );
}
